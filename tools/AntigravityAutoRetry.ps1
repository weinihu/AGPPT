[CmdletBinding()]
param(
    [string]$ProcessName = 'Antigravity',
    [string]$WindowNamePattern = '',
    [string]$ButtonName = 'Retry',
    [int]$PollMilliseconds = 5000,
    [int]$CooldownSeconds = 5,
    [string]$QuotaTitle = 'Baseline model quota reached',
    [int]$QuotaIdlePollMilliseconds = 60000,
    [int]$QuotaLeadSeconds = 5,
    [string]$DismissButtonName = 'Dismiss',
    [string]$ContinueMessage = ([string]::Concat([char]0x7ee7, [char]0x7eed)),
    [string]$InputNamePattern = 'Ask anything',
    [string]$SubmitButtonName = 'Send',
    [switch]$DisableQuotaHandling,
    [switch]$DisableContinueOnQuota,
    [switch]$DisableKeyboardFallback,
    [int]$MaxClicks = 0,
    [int]$MaxContinues = 0,
    [int]$DurationSeconds = 0,
    [switch]$Once,
    [switch]$DryRun,
    [switch]$NoSingleton,
    [string]$LogPath = (Join-Path $env:USERPROFILE '.antigravity_auto_retry.log')
)

$ErrorActionPreference = 'Stop'

function Write-AutoRetryLog {
    param([string]$Message)

    $line = '{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Add-Content -LiteralPath $LogPath -Value $line
    Write-Host $line
}

function Import-UiAutomation {
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
}

function ConvertTo-AutomationElementArray {
    param($Elements)

    @($Elements | ForEach-Object { $_ })
}

function Get-TargetWindows {
    param([string]$Name)

    Get-Process -Name $Name -ErrorAction SilentlyContinue |
        Where-Object { $_.MainWindowHandle -ne 0 } |
        Sort-Object Id -Unique
}

function Get-TargetAutomationWindows {
    param([string]$TargetProcessName)

    $processIds = @{}
    foreach ($process in (Get-Process -Name $TargetProcessName -ErrorAction SilentlyContinue)) {
        $processIds[[int]$process.Id] = $true
    }

    if ($processIds.Count -eq 0) {
        return
    }

    $root = [System.Windows.Automation.AutomationElement]::RootElement
    $windows = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
    $seenHandles = @{}

    foreach ($window in (ConvertTo-AutomationElementArray -Elements $windows)) {
        $processId = [int]$window.Current.ProcessId
        if (-not $processIds.ContainsKey($processId)) {
            continue
        }

        if (-not [string]::IsNullOrWhiteSpace($WindowNamePattern) -and
            -not (Test-TextContains -Text $window.Current.Name -Needle $WindowNamePattern)) {
            continue
        }

        $nativeHandle = [int]$window.Current.NativeWindowHandle
        if ($seenHandles.ContainsKey($nativeHandle)) {
            continue
        }
        $seenHandles[$nativeHandle] = $true

        [pscustomobject]@{
            ProcessId = $processId
            Window    = $window
        }
    }
}

function Get-RetryButtons {
    param(
        [string]$TargetProcessName,
        [string]$TargetButtonName
    )

    $buttonCondition = [System.Windows.Automation.AndCondition]::new(
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::NameProperty,
            $TargetButtonName
        ),
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::Button
        ),
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::IsEnabledProperty,
            $true
        )
    )

    foreach ($targetWindow in (Get-TargetAutomationWindows -TargetProcessName $TargetProcessName)) {
        $window = $targetWindow.Window
        $buttons = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $buttonCondition)
        foreach ($button in (ConvertTo-AutomationElementArray -Elements $buttons)) {
            if (-not $button.Current.IsOffscreen) {
                [pscustomobject]@{
                    ProcessId = $targetWindow.ProcessId
                    Window    = $window.Current.Name
                    Element   = $button
                }
            }
        }
    }
}

function Get-VisibleText {
    param([string]$TargetProcessName)

    $textBearingCondition = [System.Windows.Automation.OrCondition]::new(
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::Text
        ),
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::Pane
        ),
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::Button
        ),
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::Edit
        ),
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::Document
        ),
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::Hyperlink
        )
    )

    foreach ($targetWindow in (Get-TargetAutomationWindows -TargetProcessName $TargetProcessName)) {
        $window = $targetWindow.Window
        $elements = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $textBearingCondition)
        foreach ($element in (ConvertTo-AutomationElementArray -Elements $elements)) {
            $name = $element.Current.Name
            if (-not [string]::IsNullOrWhiteSpace($name) -and -not $element.Current.IsOffscreen) {
                [pscustomobject]@{
                    ProcessId = $targetWindow.ProcessId
                    Window    = $window.Current.Name
                    Text      = $name
                }
            }
        }
    }
}

function Test-TextContains {
    param(
        [string]$Text,
        [string]$Needle
    )

    if ([string]::IsNullOrWhiteSpace($Needle)) {
        return $true
    }

    if ([string]::IsNullOrWhiteSpace($Text)) {
        return $false
    }

    return $Text.IndexOf($Needle, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
}

function Get-ElementSearchText {
    param([System.Windows.Automation.AutomationElement]$Element)

    $parts = @(
        $Element.Current.Name,
        $Element.Current.AutomationId,
        $Element.Current.ClassName,
        $Element.Current.HelpText
    )

    $valuePattern = $null
    if ($Element.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$valuePattern)) {
        $parts += $valuePattern.Current.Value
    }

    return (($parts | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }) -join ' ')
}

function Test-HasWritableValuePattern {
    param([System.Windows.Automation.AutomationElement]$Element)

    $valuePattern = $null
    if (-not $Element.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$valuePattern)) {
        return $false
    }

    return -not $valuePattern.Current.IsReadOnly
}

function Get-ChatInputCandidates {
    param(
        [string]$TargetProcessName,
        [string]$TargetInputNamePattern
    )

    foreach ($targetWindow in (Get-TargetAutomationWindows -TargetProcessName $TargetProcessName)) {
        $window = $targetWindow.Window
        $elements = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
        foreach ($element in (ConvertTo-AutomationElementArray -Elements $elements)) {
            try {
                if (-not $element.Current.IsEnabled -or $element.Current.IsOffscreen) {
                    continue
                }

                $controlType = $element.Current.ControlType
                $searchText = Get-ElementSearchText -Element $element
                $matchesInputName = Test-TextContains -Text $searchText -Needle $TargetInputNamePattern
                $hasWritableValue = Test-HasWritableValuePattern -Element $element
                $isEditLike = $controlType -eq [System.Windows.Automation.ControlType]::Edit -or
                    $controlType -eq [System.Windows.Automation.ControlType]::Document

                if (-not $matchesInputName -and -not $isEditLike -and -not $hasWritableValue) {
                    continue
                }

                if (-not $hasWritableValue -and -not $isEditLike -and -not $element.Current.IsKeyboardFocusable) {
                    continue
                }

                $score = 0
                if ($matchesInputName) { $score += 100 }
                if ($controlType -eq [System.Windows.Automation.ControlType]::Edit) { $score += 80 }
                if ($controlType -eq [System.Windows.Automation.ControlType]::Document) { $score += 50 }
                if ($hasWritableValue) { $score += 30 }
                if ($element.Current.IsKeyboardFocusable) { $score += 20 }

                [pscustomobject]@{
                    ProcessId     = $targetWindow.ProcessId
                    Window        = $window.Current.Name
                    WindowElement = $window
                    Element       = $element
                    Score         = $score
                    SearchText    = $searchText
                }
            } catch {
                continue
            }
        }
    }
}

function Set-InputTextViaValuePattern {
    param(
        [System.Windows.Automation.AutomationElement]$Element,
        [string]$Text
    )

    $valuePattern = $null
    if (-not $Element.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$valuePattern)) {
        return $false
    }

    if ($valuePattern.Current.IsReadOnly) {
        return $false
    }

    $valuePattern.SetValue($Text)
    return $true
}

function Get-SubmitButtons {
    param(
        [System.Windows.Automation.AutomationElement]$Window,
        [string[]]$TargetButtonNames
    )

    $buttonCondition = [System.Windows.Automation.AndCondition]::new(
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::Button
        ),
        [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::IsEnabledProperty,
            $true
        )
    )

    $names = @($TargetButtonNames | Where-Object { -not [string]::IsNullOrWhiteSpace($_) } | Select-Object -Unique)
    if ($names.Count -eq 0) {
        return
    }

    $buttons = $Window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $buttonCondition)
    foreach ($button in (ConvertTo-AutomationElementArray -Elements $buttons)) {
        if ($button.Current.IsOffscreen) {
            continue
        }

        $searchText = Get-ElementSearchText -Element $button
        foreach ($name in $names) {
            if (Test-TextContains -Text $searchText -Needle $name) {
                $button
                break
            }
        }
    }
}

function Get-FocusTarget {
    param([System.Windows.Automation.AutomationElement]$Element)

    if ($Element.Current.IsKeyboardFocusable) {
        return $Element
    }

    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    $current = $Element
    for ($i = 0; $i -lt 6; $i++) {
        $current = $walker.GetParent($current)
        if ($null -eq $current) {
            return $null
        }

        if ($current.Current.IsEnabled -and -not $current.Current.IsOffscreen -and $current.Current.IsKeyboardFocusable) {
            return $current
        }
    }

    return $null
}

function Import-NativeWindowMethods {
    if ('AntigravityAutoRetry.NativeMethods' -as [type]) {
        return
    }

    Add-Type -TypeDefinition @'
namespace AntigravityAutoRetry {
    using System;
    using System.Runtime.InteropServices;

    public static class NativeMethods {
        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, string lParam);
    }
}
'@
}

function Set-ForegroundForElement {
    param([System.Windows.Automation.AutomationElement]$Element)

    Import-NativeWindowMethods
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    $current = $Element

    for ($i = 0; $i -lt 8 -and $null -ne $current; $i++) {
        $handle = [int]$current.Current.NativeWindowHandle
        if ($handle -ne 0 -and $current.Current.ControlType -eq [System.Windows.Automation.ControlType]::Window) {
            $ptr = [IntPtr]$handle
            [void][AntigravityAutoRetry.NativeMethods]::ShowWindow($ptr, 5)
            [void][AntigravityAutoRetry.NativeMethods]::SetForegroundWindow($ptr)
            Start-Sleep -Milliseconds 100
            return $true
        }

        $current = $walker.GetParent($current)
    }

    return $false
}

function Set-InputTextViaWindowMessage {
    param(
        [System.Windows.Automation.AutomationElement]$Element,
        [string]$Text
    )

    $handle = [int]$Element.Current.NativeWindowHandle
    if ($handle -eq 0) {
        return $false
    }

    Import-NativeWindowMethods
    $wmSetText = 0x000C
    [void][AntigravityAutoRetry.NativeMethods]::SendMessage([IntPtr]$handle, $wmSetText, [IntPtr]::Zero, $Text)
    return $true
}

function Set-InputTextViaKeyboard {
    param(
        [System.Windows.Automation.AutomationElement]$Element,
        [string]$Text
    )

    Add-Type -AssemblyName System.Windows.Forms
    $focusTarget = Get-FocusTarget -Element $Element
    if ($null -eq $focusTarget) {
        return $false
    }

    [void](Set-ForegroundForElement -Element $focusTarget)
    $focusTarget.SetFocus()
    Start-Sleep -Milliseconds 100

    $previousClipboardText = $null
    $hadClipboardText = $false
    try {
        $previousClipboardText = [System.Windows.Forms.Clipboard]::GetText()
        $hadClipboardText = -not [string]::IsNullOrEmpty($previousClipboardText)
    } catch {
        $hadClipboardText = $false
    }

    try {
        [System.Windows.Forms.Clipboard]::SetText($Text)
        [System.Windows.Forms.SendKeys]::SendWait('^a')
        Start-Sleep -Milliseconds 50
        [System.Windows.Forms.SendKeys]::SendWait('^v')
        Start-Sleep -Milliseconds 100
    } finally {
        if ($hadClipboardText) {
            try {
                [System.Windows.Forms.Clipboard]::SetText($previousClipboardText)
            } catch {
            }
        }
    }

    return $true
}

function Invoke-KeyboardSubmit {
    param(
        [System.Windows.Automation.AutomationElement]$Element,
        [string]$Text,
        [switch]$TextAlreadySet
    )

    Add-Type -AssemblyName System.Windows.Forms
    if (-not $TextAlreadySet) {
        if (-not (Set-InputTextViaKeyboard -Element $Element -Text $Text)) {
            return $false
        }
    } else {
        $focusTarget = Get-FocusTarget -Element $Element
        if ($null -eq $focusTarget) {
            return $false
        }
        [void](Set-ForegroundForElement -Element $focusTarget)
        $focusTarget.SetFocus()
        Start-Sleep -Milliseconds 100
    }

    [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
    return $true
}

function ConvertFrom-QuotaRefreshText {
    param([string]$Text)

    if ([string]::IsNullOrWhiteSpace($Text)) {
        return $null
    }

    $pattern = 'refresh on\s+(?<stamp>\d{1,2}/\d{1,2}/\d{4},\s+\d{1,2}:\d{2}:\d{2}\s*(?:AM|PM))'
    if ($Text -notmatch $pattern) {
        return $null
    }

    $culture = [System.Globalization.CultureInfo]::GetCultureInfo('en-US')
    $styles = [System.Globalization.DateTimeStyles]::AssumeLocal
    [string[]]$formats = @(
        'M/d/yyyy, h:mm:ss tt',
        'M/dd/yyyy, h:mm:ss tt',
        'MM/d/yyyy, h:mm:ss tt',
        'MM/dd/yyyy, h:mm:ss tt'
    )

    $parsed = [DateTime]::MinValue
    if ([DateTime]::TryParseExact($matches['stamp'], $formats, $culture, $styles, [ref]$parsed)) {
        return $parsed
    }

    return $null
}

function Get-QuotaNotice {
    param(
        [string]$TargetProcessName,
        [string]$TargetQuotaTitle
    )

    $texts = @(Get-VisibleText -TargetProcessName $TargetProcessName)
    if ($texts.Count -eq 0) {
        return $null
    }

    $joinedText = ($texts.Text -join ' ')
    if ($joinedText -notlike "*$TargetQuotaTitle*") {
        return $null
    }

    $refreshAt = ConvertFrom-QuotaRefreshText -Text $joinedText
    [pscustomobject]@{
        RefreshAt = $refreshAt
        Text      = $joinedText
    }
}

function Invoke-RetryButton {
    param([System.Windows.Automation.AutomationElement]$Button)

    $pattern = $null
    if (-not $Button.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
        return $false
    }

    $pattern.Invoke()
    return $true
}

function Invoke-ContinuePrompt {
    param(
        [string]$TargetProcessName,
        [string]$TargetInputNamePattern,
        [string]$Message,
        [string]$TargetSubmitButtonName,
        [switch]$NoKeyboardFallback
    )

    $submitNames = @($TargetSubmitButtonName, 'Send', 'Submit')
    $candidates = @(Get-ChatInputCandidates -TargetProcessName $TargetProcessName -TargetInputNamePattern $TargetInputNamePattern |
        Sort-Object Score -Descending)

    foreach ($candidate in $candidates) {
        try {
            $setByWindowMessage = Set-InputTextViaWindowMessage -Element $candidate.Element -Text $Message
            $setByValuePattern = Set-InputTextViaValuePattern -Element $candidate.Element -Text $Message
            $setByKeyboard = $false
            if (-not $NoKeyboardFallback) {
                $setByKeyboard = Set-InputTextViaKeyboard -Element $candidate.Element -Text $Message
            }

            if ($setByWindowMessage -or $setByValuePattern -or $setByKeyboard) {
                Start-Sleep -Milliseconds 100
                foreach ($submitButton in @(Get-SubmitButtons -Window $candidate.WindowElement -TargetButtonNames $submitNames)) {
                    if (Invoke-RetryButton -Button $submitButton) {
                        return $true
                    }
                }

                if (-not $NoKeyboardFallback) {
                    return (Invoke-KeyboardSubmit -Element $candidate.Element -Text $Message -TextAlreadySet)
                }
            }

            continue
        } catch {
            Write-AutoRetryLog "Failed to submit continuation through candidate '$($candidate.SearchText)': $($_.Exception.Message)"
        }
    }

    return $false
}

if ($DryRun) {
    [ordered]@{
        ProcessName      = $ProcessName
        WindowNamePattern = $WindowNamePattern
        ButtonName       = $ButtonName
        PollMilliseconds = $PollMilliseconds
        CooldownSeconds  = $CooldownSeconds
        QuotaHandlingEnabled = -not [bool]$DisableQuotaHandling
        QuotaTitle       = $QuotaTitle
        QuotaIdlePollMilliseconds = $QuotaIdlePollMilliseconds
        QuotaLeadSeconds = $QuotaLeadSeconds
        DismissButtonName = $DismissButtonName
        ContinueOnQuotaEnabled = -not [bool]$DisableContinueOnQuota
        ContinueMessage = $ContinueMessage
        InputNamePattern = $InputNamePattern
        SubmitButtonName = $SubmitButtonName
        KeyboardFallbackEnabled = -not [bool]$DisableKeyboardFallback
        MaxClicks        = $MaxClicks
        MaxContinues     = $MaxContinues
        DurationSeconds  = $DurationSeconds
        Once             = [bool]$Once
        LogPath          = $LogPath
        Strategy         = 'UIAutomation.InvokePattern'
        SingletonEnabled = -not [bool]$NoSingleton
    } | ConvertTo-Json -Depth 4
    return
}

$mutex = $null
$createdNew = $false

try {
    Import-UiAutomation

    if (-not $NoSingleton) {
        $mutexName = 'Local\AntigravityAutoRetry-{0}' -f $env:USERNAME
        $mutex = [System.Threading.Mutex]::new($true, $mutexName, [ref]$createdNew)
        if (-not $createdNew) {
            Write-AutoRetryLog 'Another Antigravity auto retry watcher is already running.'
            return
        }
    }

    Write-AutoRetryLog "Watching for '$ButtonName' buttons in $ProcessName windows."

    $clickCount = 0
    $continueCount = 0
    $lastClickAt = [DateTime]::MinValue
    $quotaResumeAt = $null
    $nextQuotaScanAt = [DateTime]::MinValue
    $deadline = if ($DurationSeconds -gt 0) {
        (Get-Date).AddSeconds($DurationSeconds)
    } else {
        [DateTime]::MaxValue
    }

    do {
        $now = Get-Date

        if (-not $DisableQuotaHandling -and $now -ge $nextQuotaScanAt) {
            $quotaNotice = Get-QuotaNotice -TargetProcessName $ProcessName -TargetQuotaTitle $QuotaTitle
            if ($quotaNotice -and $quotaNotice.RefreshAt) {
                if ($quotaResumeAt -ne $quotaNotice.RefreshAt) {
                    $quotaResumeAt = $quotaNotice.RefreshAt
                    Write-AutoRetryLog "Quota notice detected. Waiting until $($quotaResumeAt.ToString('yyyy-MM-dd HH:mm:ss'))."
                }
            }
            $nextQuotaScanAt = $now.AddMilliseconds($PollMilliseconds)
        }

        if ($quotaResumeAt) {
            $resumeScanAt = $quotaResumeAt.AddSeconds(-1 * $QuotaLeadSeconds)
            if ($now -lt $resumeScanAt) {
                $sleepUntil = $now.AddMilliseconds($QuotaIdlePollMilliseconds)
                if ($sleepUntil -gt $resumeScanAt) {
                    $sleepUntil = $resumeScanAt
                }

                $sleepMs = [Math]::Max(1000, [int]($sleepUntil - $now).TotalMilliseconds)
                Start-Sleep -Milliseconds $sleepMs
                continue
            }

            if ($now -lt $quotaResumeAt) {
                $sleepMs = [Math]::Max(250, [int]($quotaResumeAt - $now).TotalMilliseconds)
                Start-Sleep -Milliseconds $sleepMs
                continue
            }

            foreach ($dismissButton in @(Get-RetryButtons -TargetProcessName $ProcessName -TargetButtonName $DismissButtonName)) {
                try {
                    if (Invoke-RetryButton -Button $dismissButton.Element) {
                        Write-AutoRetryLog "Dismissed quota notice in process $($dismissButton.ProcessId), window '$($dismissButton.Window)'."
                    }
                } catch {
                    Write-AutoRetryLog "Failed to dismiss quota notice: $($_.Exception.Message)"
                }
            }

            if (-not $DisableContinueOnQuota) {
                if (Invoke-ContinuePrompt `
                        -TargetProcessName $ProcessName `
                        -TargetInputNamePattern $InputNamePattern `
                        -Message $ContinueMessage `
                        -TargetSubmitButtonName $SubmitButtonName `
                        -NoKeyboardFallback:$DisableKeyboardFallback) {
                    $continueCount++
                    $lastClickAt = Get-Date
                    Write-AutoRetryLog "Submitted quota continuation message. Count: $continueCount"

                    if ($MaxContinues -gt 0 -and $continueCount -ge $MaxContinues) {
                        return
                    }
                } else {
                    Write-AutoRetryLog 'Quota refresh time reached, but no chat input was found for continuation.'
                }
            }

            Write-AutoRetryLog 'Quota refresh time reached. Resuming Retry scans.'
            $quotaResumeAt = $null
            $nextQuotaScanAt = (Get-Date).AddMilliseconds($QuotaIdlePollMilliseconds)
        }

        $buttons = @(Get-RetryButtons -TargetProcessName $ProcessName -TargetButtonName $ButtonName)

        foreach ($button in $buttons) {
            if ((New-TimeSpan -Start $lastClickAt -End $now).TotalSeconds -lt $CooldownSeconds) {
                continue
            }

            try {
                if (Invoke-RetryButton -Button $button.Element) {
                    $clickCount++
                    $lastClickAt = Get-Date
                    Write-AutoRetryLog "Clicked '$ButtonName' in process $($button.ProcessId), window '$($button.Window)'. Count: $clickCount"

                    if ($MaxClicks -gt 0 -and $clickCount -ge $MaxClicks) {
                        return
                    }
                }
            } catch {
                Write-AutoRetryLog "Failed to click '$ButtonName': $($_.Exception.Message)"
            }
        }

        if ($Once) {
            return
        }

        Start-Sleep -Milliseconds $PollMilliseconds
    } while ((Get-Date) -lt $deadline)
} finally {
    if ($mutex -and $createdNew) {
        $mutex.ReleaseMutex()
        $mutex.Dispose()
    }
}
