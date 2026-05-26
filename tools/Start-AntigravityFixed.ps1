[CmdletBinding()]
param(
    [string]$AntigravityPath = 'D:\Antigravity\Antigravity.exe',
    [string]$Proxy,
    [int]$MaxAttempts = 30,
    [int]$DelaySeconds = 5,
    [switch]$Restart,
    [switch]$ChromiumProxy,
    [switch]$DryRun,
    [switch]$SkipNetworkCheck,
    [string]$LogPath = (Join-Path $env:USERPROFILE '.antigravity_proxy_launcher.log')
)

$ErrorActionPreference = 'Stop'

function Write-LauncherLog {
    param([string]$Message)
    $line = '{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Add-Content -LiteralPath $LogPath -Value $line
    Write-Host $line
}

function Normalize-Proxy {
    param([string]$RawProxy)

    if ([string]::IsNullOrWhiteSpace($RawProxy)) {
        return $null
    }

    $candidate = $RawProxy.Trim()
    if ($candidate -match '=') {
        $entries = @{}
        foreach ($part in ($candidate -split ';')) {
            if ($part -match '^\s*([^=]+)=(.+?)\s*$') {
                $entries[$matches[1].ToLowerInvariant()] = $matches[2]
            }
        }
        if ($entries.ContainsKey('https')) {
            $candidate = $entries['https']
        } elseif ($entries.ContainsKey('http')) {
            $candidate = $entries['http']
        }
    }

    if ($candidate -notmatch '^[a-zA-Z][a-zA-Z0-9+.-]*://') {
        $candidate = "http://$candidate"
    }

    return $candidate
}

function Get-SystemProxy {
    $settings = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction SilentlyContinue
    if ($settings -and $settings.ProxyEnable -eq 1) {
        return Normalize-Proxy $settings.ProxyServer
    }
    return $null
}

function Test-ProxyListener {
    param([string]$ProxyUrl)

    $uri = [Uri]$ProxyUrl
    $port = $uri.Port
    if ($port -lt 0) {
        $port = if ($uri.Scheme -eq 'https') { 443 } else { 80 }
    }

    try {
        $client = [System.Net.Sockets.TcpClient]::new()
        $task = $client.ConnectAsync($uri.Host, $port)
        if (-not $task.Wait(2000)) {
            $client.Dispose()
            return $false
        }
        $client.Dispose()
        return $true
    } catch {
        return $false
    }
}

function Test-GoogleEndpointViaProxy {
    param(
        [string]$ProxyUrl,
        [string]$Url
    )

    $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
    if (-not $curl) {
        throw 'curl.exe is required for proxy preflight checks.'
    }

    $previousErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $curl.Source --silent --show-error -I --proxy $ProxyUrl --max-time 20 --connect-timeout 10 $Url 2>&1
    } finally {
        $ErrorActionPreference = $previousErrorActionPreference
    }
    $text = ($output | Out-String)
    return ($LASTEXITCODE -eq 0 -and $text -match 'HTTP/1\.1 200 Connection established' -and $text -match 'HTTP/\d(\.\d)?\s+\d{3}')
}

function Wait-ForProxyRoute {
    param(
        [string]$ProxyUrl,
        [int]$Attempts,
        [int]$Delay
    )

    $targets = @(
        'https://accounts.google.com',
        'https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist',
        'https://cloudcode-pa.googleapis.com/v1internal/cascadeNuxes',
        'https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist',
        'https://www.googleapis.com/oauth2/v2/userinfo',
        'https://oauth2.googleapis.com/token'
    )

    for ($i = 1; $i -le $Attempts; $i++) {
        if (-not (Test-ProxyListener $ProxyUrl)) {
            Write-LauncherLog "Attempt $i/${Attempts}: proxy is not listening at $ProxyUrl"
        } else {
            $ok = $true
            foreach ($target in $targets) {
                if (-not (Test-GoogleEndpointViaProxy -ProxyUrl $ProxyUrl -Url $target)) {
                    Write-LauncherLog "Attempt $i/${Attempts}: endpoint check failed for $target"
                    $ok = $false
                    break
                }
            }
            if ($ok) {
                Write-LauncherLog "Proxy route is ready: $ProxyUrl"
                return $true
            }
        }

        if ($i -lt $Attempts) {
            Start-Sleep -Seconds $Delay
        }
    }

    return $false
}

function Stop-AntigravityGracefully {
    $processes = @(Get-Process -Name Antigravity -ErrorAction SilentlyContinue)
    if ($processes.Count -eq 0) {
        return
    }

    Write-LauncherLog "Restart requested; closing existing Antigravity processes."
    foreach ($process in ($processes | Where-Object { $_.MainWindowHandle -ne 0 })) {
        [void]$process.CloseMainWindow()
    }

    Start-Sleep -Seconds 8

    $remaining = @(Get-Process -Name Antigravity -ErrorAction SilentlyContinue)
    foreach ($process in $remaining) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    }
}

$Proxy = Normalize-Proxy ($(if ($Proxy) { $Proxy } else { Get-SystemProxy }))
if (-not $Proxy) {
    throw 'No proxy was provided and no enabled Windows user proxy was found.'
}

if (-not (Test-Path -LiteralPath $AntigravityPath)) {
    throw "Antigravity executable was not found: $AntigravityPath"
}

$environment = [ordered]@{
    HTTP_PROXY  = $Proxy
    HTTPS_PROXY = $Proxy
    ALL_PROXY   = $Proxy
    NO_PROXY    = 'localhost,127.0.0.1,::1,192.168.0.0/16,10.0.0.0/8,172.16.0.0/12'
}
$arguments = @()
if ($ChromiumProxy) {
    $bypassList = 'localhost;127.0.0.1;::1;<local>;192.168.*;10.*;172.16.*;172.17.*;172.18.*;172.19.*;172.20.*;172.21.*;172.22.*;172.23.*;172.24.*;172.25.*;172.26.*;172.27.*;172.28.*;172.29.*;172.30.*;172.31.*'
    $arguments = @(
        "--proxy-server=$Proxy",
        "--proxy-bypass-list=$bypassList"
    )
}

if ($DryRun) {
    [ordered]@{
        AntigravityPath = $AntigravityPath
        Proxy           = $Proxy
        Environment     = $environment
        Arguments       = $arguments
        WouldRestart    = [bool]$Restart
    } | ConvertTo-Json -Depth 4
    return
}

foreach ($key in $environment.Keys) {
    Set-Item -Path "Env:$key" -Value $environment[$key]
    Set-Item -Path ("Env:{0}" -f $key.ToLowerInvariant()) -Value $environment[$key]
}

if (-not $SkipNetworkCheck) {
    if (-not (Wait-ForProxyRoute -ProxyUrl $Proxy -Attempts $MaxAttempts -Delay $DelaySeconds)) {
        throw "Proxy route did not become ready after $MaxAttempts attempts: $Proxy"
    }
}

if ($Restart) {
    Stop-AntigravityGracefully
}

Write-LauncherLog "Starting Antigravity with proxy $Proxy"
$workingDirectory = [System.IO.Path]::GetDirectoryName($AntigravityPath)
if ($arguments.Count -gt 0) {
    Start-Process -FilePath $AntigravityPath -ArgumentList $arguments -WorkingDirectory $workingDirectory
} else {
    Start-Process -FilePath $AntigravityPath -WorkingDirectory $workingDirectory
}
