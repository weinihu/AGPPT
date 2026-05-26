$ErrorActionPreference = 'Stop'

$scriptPath = Join-Path $PSScriptRoot 'Start-AntigravityFixed.ps1'
if (-not (Test-Path -LiteralPath $scriptPath)) {
    throw "Expected launcher script at $scriptPath"
}

$json = & $scriptPath `
    -DryRun `
    -SkipNetworkCheck `
    -Proxy 'http://127.0.0.1:7897' `
    -AntigravityPath 'D:\Antigravity\Antigravity.exe'

$config = $json | ConvertFrom-Json

if ($config.Proxy -ne 'http://127.0.0.1:7897') {
    throw "Proxy was not preserved in dry-run output."
}

if ($config.Environment.HTTP_PROXY -ne 'http://127.0.0.1:7897') {
    throw "HTTP_PROXY was not configured."
}

if ($config.Environment.HTTPS_PROXY -ne 'http://127.0.0.1:7897') {
    throw "HTTPS_PROXY was not configured."
}

if ($config.Arguments.Count -ne 0) {
    throw "Chromium proxy arguments should be disabled by default."
}

$jsonWithChromiumProxy = & $scriptPath `
    -DryRun `
    -SkipNetworkCheck `
    -Proxy 'http://127.0.0.1:7897' `
    -AntigravityPath 'D:\Antigravity\Antigravity.exe' `
    -ChromiumProxy

$configWithChromiumProxy = $jsonWithChromiumProxy | ConvertFrom-Json

if (-not ($configWithChromiumProxy.Arguments -contains '--proxy-server=http://127.0.0.1:7897')) {
    throw "Chromium proxy argument is missing when explicitly requested."
}

if (-not ($configWithChromiumProxy.Arguments | Where-Object { $_ -like '--proxy-bypass-list=*localhost*' })) {
    throw "Proxy bypass list does not include localhost when Chromium proxy is explicitly requested."
}

'Start-AntigravityFixed dry-run test passed.'
