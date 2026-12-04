#Requires -Version 5.1
<#
.SYNOPSIS
  Start a Cursor My Machines worker for the current (or specified) git repo.

.EXAMPLE
  cd D:\project\logtool
  .\scripts\start-cursor-agent-worker.ps1

.EXAMPLE
  cd D:\other\repo
  D:\project\logtool\scripts\start-cursor-agent-worker.ps1 -Name "other-pc"
#>
param(
    [string]$Name,
    [string]$WorkerDir = (Get-Location).Path,
    [string]$Proxy = $(if ($env:CURSOR_WORKER_HTTP_PROXY) { $env:CURSOR_WORKER_HTTP_PROXY } else { 'http://10.88.0.2:7897' }),
    [switch]$Login
)

$ErrorActionPreference = 'Stop'

$resolvedDir = (Resolve-Path -LiteralPath $WorkerDir).Path
if (-not $Name) {
    $Name = '{0}-pc' -f (Split-Path -Leaf $resolvedDir)
}

$env:HTTP_PROXY = $Proxy
$env:HTTPS_PROXY = $Proxy
$env:http_proxy = $Proxy
$env:https_proxy = $Proxy
$env:NODE_USE_ENV_PROXY = '1'

Write-Host "Proxy     : $Proxy"
Write-Host "WorkerDir : $resolvedDir"
Write-Host "Name      : $Name"

$agent = Get-Command agent -ErrorAction SilentlyContinue
if (-not $agent) {
    throw 'Cursor CLI `agent` is not on PATH. Install it, then reopen this terminal.'
}

if ($Login) {
    & agent login
}

& agent worker start --name $Name --worker-dir $resolvedDir
