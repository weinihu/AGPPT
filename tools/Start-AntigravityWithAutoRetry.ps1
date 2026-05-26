[CmdletBinding()]
param(
    [string]$AntigravityPath = 'D:\Antigravity\Antigravity.exe',
    [string]$AutoRetryPath,
    [int]$PollMilliseconds = 5000,
    [int]$CooldownSeconds = 5,
    [int]$QuotaIdlePollMilliseconds = 60000,
    [int]$QuotaLeadSeconds = 5,
    [string]$ContinueMessage = ([string]::Concat([char]0x7ee7, [char]0x7eed)),
    [string]$InputNamePattern = 'Ask anything',
    [string]$SubmitButtonName = 'Send',
    [switch]$Restart,
    [switch]$DryRun,
    [string]$LogPath = (Join-Path $env:USERPROFILE '.antigravity_auto_retry.log')
)

$ErrorActionPreference = 'Stop'

$scriptRoot = if (-not [string]::IsNullOrWhiteSpace($PSScriptRoot)) {
    $PSScriptRoot
} else {
    Split-Path -Parent $MyInvocation.MyCommand.Path
}

if ([string]::IsNullOrWhiteSpace($AutoRetryPath)) {
    $AutoRetryPath = Join-Path $scriptRoot 'AntigravityAutoRetry.ps1'
}

function Stop-AntigravityGracefully {
    $processes = @(Get-Process -Name Antigravity -ErrorAction SilentlyContinue)
    if ($processes.Count -eq 0) {
        return
    }

    foreach ($process in ($processes | Where-Object { $_.MainWindowHandle -ne 0 })) {
        [void]$process.CloseMainWindow()
    }

    Start-Sleep -Seconds 5

    foreach ($process in (Get-Process -Name Antigravity -ErrorAction SilentlyContinue)) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    }
}

function ConvertTo-ProcessArgumentLine {
    param([string[]]$Arguments)

    ($Arguments | ForEach-Object {
        $argument = [string]$_
        if ($argument -match '[\s"]') {
            '"' + ($argument -replace '"', '\"') + '"'
        } else {
            $argument
        }
    }) -join ' '
}

if (-not (Test-Path -LiteralPath $AntigravityPath)) {
    throw "Antigravity executable was not found: $AntigravityPath"
}

if (-not (Test-Path -LiteralPath $AutoRetryPath)) {
    throw "Auto retry script was not found: $AutoRetryPath"
}

$autoRetryArguments = @(
    '-STA',
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    $AutoRetryPath,
    '-ProcessName',
    'Antigravity',
    '-ButtonName',
    'Retry',
    '-PollMilliseconds',
    "$PollMilliseconds",
    '-CooldownSeconds',
    "$CooldownSeconds",
    '-QuotaIdlePollMilliseconds',
    "$QuotaIdlePollMilliseconds",
    '-QuotaLeadSeconds',
    "$QuotaLeadSeconds",
    '-ContinueMessage',
    $ContinueMessage,
    '-InputNamePattern',
    $InputNamePattern,
    '-SubmitButtonName',
    $SubmitButtonName,
    '-LogPath',
    $LogPath
)

$scriptArguments = @(
    '-ProcessName',
    'Antigravity',
    '-ButtonName',
    'Retry',
    '-PollMilliseconds',
    "$PollMilliseconds",
    '-CooldownSeconds',
    "$CooldownSeconds",
    '-QuotaIdlePollMilliseconds',
    "$QuotaIdlePollMilliseconds",
    '-QuotaLeadSeconds',
    "$QuotaLeadSeconds",
    '-ContinueMessage',
    $ContinueMessage,
    '-InputNamePattern',
    $InputNamePattern,
    '-SubmitButtonName',
    $SubmitButtonName,
    '-LogPath',
    $LogPath
)

if ($DryRun) {
    [ordered]@{
        AntigravityPath    = $AntigravityPath
        AutoRetryPath      = $AutoRetryPath
        AutoRetryArguments = $scriptArguments
        PowerShellArgs     = $autoRetryArguments
        PowerShellArgumentLine = ConvertTo-ProcessArgumentLine -Arguments $autoRetryArguments
        WouldRestart       = [bool]$Restart
    } | ConvertTo-Json -Depth 4
    return
}

if ($Restart) {
    Stop-AntigravityGracefully
}

$autoRetryArgumentLine = ConvertTo-ProcessArgumentLine -Arguments $autoRetryArguments
Start-Process -FilePath 'powershell.exe' -ArgumentList $autoRetryArgumentLine -WindowStyle Hidden

$workingDirectory = [System.IO.Path]::GetDirectoryName($AntigravityPath)
Start-Process -FilePath $AntigravityPath -WorkingDirectory $workingDirectory
