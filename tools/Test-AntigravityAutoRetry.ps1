$ErrorActionPreference = 'Stop'

$autoRetryPath = Join-Path $PSScriptRoot 'AntigravityAutoRetry.ps1'
$launcherPath = Join-Path $PSScriptRoot 'Start-AntigravityWithAutoRetry.ps1'
$continueMessage = [string]::Concat([char]0x7ee7, [char]0x7eed)

if (-not (Test-Path -LiteralPath $autoRetryPath)) {
    throw "Expected auto retry script at $autoRetryPath"
}

if (-not (Test-Path -LiteralPath $launcherPath)) {
    throw "Expected launcher script at $launcherPath"
}

$autoRetryJson = & $autoRetryPath `
    -DryRun `
    -ProcessName 'Antigravity' `
    -ButtonName 'Retry' `
    -PollMilliseconds 750 `
    -CooldownSeconds 4 `
    -QuotaIdlePollMilliseconds 60000 `
    -QuotaLeadSeconds 3 `
    -ContinueMessage $continueMessage `
    -InputNamePattern 'Ask anything' `
    -SubmitButtonName 'Send' `
    -LogPath "$env:TEMP\antigravity-auto-retry-test.log"

$autoRetry = $autoRetryJson | ConvertFrom-Json

if ($autoRetry.ProcessName -ne 'Antigravity') {
    throw 'Auto retry watcher should target Antigravity by default.'
}

if ($autoRetry.ButtonName -ne 'Retry') {
    throw 'Auto retry watcher should target the Retry button.'
}

if ($autoRetry.CooldownSeconds -ne 4) {
    throw 'Auto retry watcher should expose click cooldown.'
}

if ($autoRetry.Strategy -ne 'UIAutomation.InvokePattern') {
    throw 'Auto retry watcher should use UI Automation InvokePattern, not coordinate clicks.'
}

if (-not $autoRetry.SingletonEnabled) {
    throw 'Auto retry watcher should avoid duplicate watcher processes by default.'
}

if (-not $autoRetry.QuotaHandlingEnabled) {
    throw 'Auto retry watcher should enable quota handling by default.'
}

if ($autoRetry.QuotaIdlePollMilliseconds -ne 60000) {
    throw 'Auto retry watcher should expose low-frequency quota idle polling.'
}

if ($autoRetry.QuotaLeadSeconds -ne 3) {
    throw 'Auto retry watcher should expose quota resume lead time.'
}

if (-not $autoRetry.ContinueOnQuotaEnabled) {
    throw 'Auto retry watcher should continue the conversation automatically after quota refresh.'
}

if ($autoRetry.ContinueMessage -ne $continueMessage) {
    throw 'Auto retry watcher should expose the quota continuation message.'
}

if ($autoRetry.InputNamePattern -ne 'Ask anything') {
    throw 'Auto retry watcher should expose the chat input locator.'
}

if ($autoRetry.SubmitButtonName -ne 'Send') {
    throw 'Auto retry watcher should expose an optional submit button locator.'
}

$autoRetryText = Get-Content -LiteralPath $autoRetryPath -Raw
if ($autoRetryText -match 'mouse_event|SetCursorPos') {
    throw 'Auto retry watcher must not use coordinate mouse clicks.'
}

$launcherJson = & $launcherPath `
    -DryRun `
    -AntigravityPath 'D:\Antigravity\Antigravity.exe' `
    -AutoRetryPath $autoRetryPath `
    -PollMilliseconds 750 `
    -CooldownSeconds 4 `
    -ContinueMessage $continueMessage

$launcher = $launcherJson | ConvertFrom-Json

if ($launcher.AntigravityPath -ne 'D:\Antigravity\Antigravity.exe') {
    throw 'Launcher should preserve the Antigravity executable path.'
}

if ($launcher.AutoRetryPath -ne $autoRetryPath) {
    throw 'Launcher should point at the auto retry watcher.'
}

if (-not ($launcher.AutoRetryArguments -contains '-ButtonName')) {
    throw 'Launcher should pass the Retry button name to the watcher.'
}

if (-not ($launcher.AutoRetryArguments -contains 'Retry')) {
    throw 'Launcher should pass Retry as the button name.'
}

if (-not ($launcher.AutoRetryArguments -contains '-ContinueMessage')) {
    throw 'Launcher should pass the quota continuation message to the watcher.'
}

if (-not ($launcher.AutoRetryArguments -contains $continueMessage)) {
    throw 'Launcher should pass the configured quota continuation message.'
}

if ($launcher.PowerShellArgumentLine -notmatch '"Ask anything"') {
    throw 'Launcher should quote watcher arguments that contain spaces.'
}

$markerPath = Join-Path $env:TEMP ('antigravity-auto-retry-clicked-{0}.txt' -f ([Guid]::NewGuid().ToString('N')))
$windowTitle = 'AntigravityAutoRetryTest'
$formScript = @"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
`$form = [System.Windows.Forms.Form]::new()
`$form.Text = '$windowTitle'
`$form.Width = 320
`$form.Height = 160
`$button = [System.Windows.Forms.Button]::new()
`$button.Text = 'Retry'
`$button.Width = 100
`$button.Height = 36
`$button.Left = 100
`$button.Top = 45
`$button.Add_Click({
    Set-Content -LiteralPath '$markerPath' -Value 'clicked'
    `$form.Close()
})
`$form.Controls.Add(`$button)
`$form.TopMost = `$true
[void]`$form.ShowDialog()
"@

$encodedFormScript = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($formScript))
$formProcess = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $encodedFormScript) -PassThru
try {
    Start-Sleep -Seconds 2
    & $autoRetryPath `
        -ProcessName 'powershell' `
        -WindowNamePattern $windowTitle `
        -ButtonName 'Retry' `
        -NoSingleton `
        -Once `
        -MaxClicks 1 `
        -CooldownSeconds 0 `
        -LogPath "$env:TEMP\antigravity-auto-retry-integration.log" | Out-Null

    Start-Sleep -Seconds 1
    if (-not (Test-Path -LiteralPath $markerPath)) {
        throw 'Auto retry watcher did not invoke a real Retry button via UI Automation.'
    }
} finally {
    if ($formProcess -and -not $formProcess.HasExited) {
        Stop-Process -Id $formProcess.Id -Force -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $markerPath -Force -ErrorAction SilentlyContinue
}

$quotaMarkerPath = Join-Path $env:TEMP ('antigravity-auto-retry-quota-continued-{0}.txt' -f ([Guid]::NewGuid().ToString('N')))
$quotaWindowTitle = 'AntigravityAutoRetryQuotaTest'
$quotaRefreshAt = (Get-Date).AddSeconds(2).ToString('M/d/yyyy, h:mm:ss tt', [System.Globalization.CultureInfo]::GetCultureInfo('en-US'))
$quotaFormScript = @"
Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase
`$window = [System.Windows.Window]::new()
`$window.Title = '$quotaWindowTitle'
`$window.Width = 520
`$window.Height = 220
`$canvas = [System.Windows.Controls.Canvas]::new()
`$title = [System.Windows.Controls.TextBlock]::new()
`$title.Text = 'Baseline model quota reached'
[System.Windows.Controls.Canvas]::SetLeft(`$title, 18)
[System.Windows.Controls.Canvas]::SetTop(`$title, 18)
`$message = [System.Windows.Controls.TextBlock]::new()
`$message.Text = 'Your plan''s baseline quota will refresh on $quotaRefreshAt. You are subscribed to the best plan.'
`$message.Width = 470
[System.Windows.Controls.Canvas]::SetLeft(`$message, 18)
[System.Windows.Controls.Canvas]::SetTop(`$message, 48)
`$input = [System.Windows.Controls.TextBox]::new()
[System.Windows.Automation.AutomationProperties]::SetName(`$input, 'Ask anything, @ to mention, / for workflows')
`$input.Width = 360
`$input.Height = 28
[System.Windows.Controls.Canvas]::SetLeft(`$input, 18)
[System.Windows.Controls.Canvas]::SetTop(`$input, 100)
`$send = [System.Windows.Controls.Button]::new()
`$send.Content = 'Send'
`$send.Width = 90
`$send.Height = 28
[System.Windows.Controls.Canvas]::SetLeft(`$send, 390)
[System.Windows.Controls.Canvas]::SetTop(`$send, 100)
`$send.Add_Click({
    Set-Content -LiteralPath '$quotaMarkerPath' -Value `$input.Text
    `$window.Close()
})
[void]`$canvas.Children.Add(`$title)
[void]`$canvas.Children.Add(`$message)
[void]`$canvas.Children.Add(`$input)
[void]`$canvas.Children.Add(`$send)
`$window.Content = `$canvas
`$window.Topmost = `$true
[void]`$window.ShowDialog()
"@

$encodedQuotaFormScript = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($quotaFormScript))
$quotaFormProcess = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $encodedQuotaFormScript) -PassThru
$quotaWatcherProcess = $null
$quotaWatcherOutputPath = Join-Path $env:TEMP ('antigravity-auto-retry-quota-watcher-{0}.out' -f ([Guid]::NewGuid().ToString('N')))
$quotaWatcherErrorPath = Join-Path $env:TEMP ('antigravity-auto-retry-quota-watcher-{0}.err' -f ([Guid]::NewGuid().ToString('N')))
try {
    Start-Sleep -Milliseconds 700
    $quotaWatcherProcess = Start-Process -FilePath 'powershell.exe' -ArgumentList @(
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        $autoRetryPath,
        '-ProcessName',
        'powershell',
        '-WindowNamePattern',
        $quotaWindowTitle,
        '-ButtonName',
        'Retry',
        '-NoSingleton',
        '-MaxClicks',
        '1',
        '-PollMilliseconds',
        '200',
        '-CooldownSeconds',
        '0',
        '-QuotaIdlePollMilliseconds',
        '250',
        '-QuotaLeadSeconds',
        '0',
        '-ContinueMessage',
        $continueMessage,
        '-InputNamePattern',
        'Ask',
        '-SubmitButtonName',
        'Send',
        '-MaxContinues',
        '1',
        '-LogPath',
        "$env:TEMP\antigravity-auto-retry-quota-integration.log"
    ) -RedirectStandardOutput $quotaWatcherOutputPath -RedirectStandardError $quotaWatcherErrorPath -PassThru

    Start-Sleep -Milliseconds 900
    if (Test-Path -LiteralPath $quotaMarkerPath) {
        throw 'Quota watcher continued the conversation before the advertised refresh time.'
    }

    $quotaWatcherProcess.Refresh()
    if (-not $quotaWatcherProcess.HasExited) {
        Wait-Process -Id $quotaWatcherProcess.Id -Timeout 8 -ErrorAction Stop
    }
    if (-not (Test-Path -LiteralPath $quotaMarkerPath)) {
        $watcherOutput = Get-Content -LiteralPath $quotaWatcherOutputPath -Raw -ErrorAction SilentlyContinue
        $watcherError = Get-Content -LiteralPath $quotaWatcherErrorPath -Raw -ErrorAction SilentlyContinue
        throw "Quota watcher did not submit the continuation message after the advertised refresh time. Output: $watcherOutput Error: $watcherError"
    }

    $watcherOutput = Get-Content -LiteralPath $quotaWatcherOutputPath -Raw -ErrorAction SilentlyContinue
    if ($watcherOutput -notmatch 'Submitted quota continuation message') {
        throw 'Quota watcher did not report submitting the continuation message.'
    }
} finally {
    if ($quotaWatcherProcess -and -not $quotaWatcherProcess.HasExited) {
        Stop-Process -Id $quotaWatcherProcess.Id -Force -ErrorAction SilentlyContinue
    }
    if ($quotaFormProcess -and -not $quotaFormProcess.HasExited) {
        Stop-Process -Id $quotaFormProcess.Id -Force -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $quotaMarkerPath -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $quotaWatcherOutputPath -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $quotaWatcherErrorPath -Force -ErrorAction SilentlyContinue
}

'Antigravity auto retry dry-run test passed.'
