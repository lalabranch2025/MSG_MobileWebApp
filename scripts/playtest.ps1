<#
  SportVerse playtest server (Windows PowerShell).

  Builds the app and serves it on every network interface so other devices
  on the same Wi-Fi can join. With -Tunnel it also opens a temporary
  Cloudflare Quick Tunnel for an HTTPS address that remote players and phone
  microphones need. Anyone who knows that address can open the lounge while
  the tunnel runs: share it only with participants and stop it afterwards.

  Usage (from the project folder):
    powershell -ExecutionPolicy Bypass -File scripts\playtest.ps1
    powershell -ExecutionPolicy Bypass -File scripts\playtest.ps1 -Tunnel
    powershell -ExecutionPolicy Bypass -File scripts\playtest.ps1 -NoBuild -Port 4400
  Press Ctrl+C to stop. Rooms live in server memory and end when it stops.
#>
param(
  [int]$Port = 4400,
  [switch]$NoBuild,
  [switch]$Tunnel,
  # A public STUN server lets browsers on different networks find each other for voice.
  [string]$Stun = 'stun:stun.l.google.com:19302'
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
  throw "포트 $Port 를 이미 다른 프로그램이 쓰고 있습니다. -Port 로 다른 번호를 지정하세요."
}
if (-not $NoBuild) {
  Write-Host '빌드 중...'
  npm.cmd run build | Out-Host
  if ($LASTEXITCODE -ne 0) { throw '빌드에 실패했습니다.' }
}

$env:HOST = '0.0.0.0'
$env:PORT = "$Port"
$env:VOICE_STUN_URLS = $Stun
$server = Start-Process -FilePath 'node' -ArgumentList '--env-file-if-exists=.env', 'dist/server/src/start.js' -PassThru -NoNewWindow
try {
  $healthy = $false
  for ($i = 0; $i -lt 40 -and -not $healthy; $i++) {
    Start-Sleep -Milliseconds 250
    try { $healthy = (Invoke-RestMethod "http://127.0.0.1:$Port/health").status -eq 'ok' } catch { }
  }
  if (-not $healthy) { throw '서버가 응답하지 않습니다. 위의 오류를 확인하세요.' }

  $lan = Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
    $_.IPAddress -match '^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Loopback'
  } | Select-Object -ExpandProperty IPAddress
  Write-Host ''
  Write-Host '플레이테스트 서버가 준비됐습니다.'
  Write-Host "  이 PC:        http://127.0.0.1:$Port"
  foreach ($ip in $lan) { Write-Host "  같은 Wi-Fi:   http://${ip}:$Port   (음성은 이 PC의 브라우저나 HTTPS 주소에서만)" }

  if ($Tunnel) {
    $cloudflared = Get-Command cloudflared -ErrorAction SilentlyContinue
    if (-not $cloudflared) {
      Write-Warning 'cloudflared가 없습니다. 직접 설치한 뒤 다시 실행하세요: winget install --id Cloudflare.cloudflared'
      Write-Host '터널 없이 서버만 실행합니다. Ctrl+C로 종료하세요.'
      Wait-Process -Id $server.Id
    } else {
      Write-Host '임시 HTTPS 터널을 엽니다. 아래 출력의 https://...trycloudflare.com 주소를 참가자에게만 보내세요.'
      & $cloudflared.Source tunnel --url "http://127.0.0.1:$Port"
    }
  } else {
    Write-Host 'Ctrl+C로 종료하세요.'
    Wait-Process -Id $server.Id
  }
} finally {
  if (-not $server.HasExited) { Stop-Process -Id $server.Id -Force }
  Write-Host '플레이테스트 서버를 종료했습니다. 열려 있던 방은 모두 사라졌습니다.'
}
