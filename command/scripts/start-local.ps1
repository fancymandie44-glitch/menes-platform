# Start MENES COMMAND locally on Windows. No VPS.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Find-OpenSsl {
  $cmd = Get-Command openssl -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $git = "C:\Program Files\Git\usr\bin\openssl.exe"
  if (Test-Path $git) { return $git }
  return $null
}

function New-HexSecret([string]$Path) {
  if (Test-Path $Path) { return }
  $bytes = New-Object byte[] 24
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $hex = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
  Set-Content -Path $Path -Value $hex -NoNewline
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker Desktop doit etre installe et demarre."
}

$py = Get-Command py -ErrorAction SilentlyContinue
if ($py) { & py -3 (Join-Path $PSScriptRoot "write-icons.py") }
elseif (Get-Command python -ErrorAction SilentlyContinue) { & python (Join-Path $PSScriptRoot "write-icons.py") }

New-Item -ItemType Directory -Force -Path (Join-Path $Root "secrets") | Out-Null
New-HexSecret (Join-Path $Root "secrets\pg_password")
New-HexSecret (Join-Path $Root "secrets\redis_password")
New-HexSecret (Join-Path $Root "secrets\session_secret")
New-HexSecret (Join-Path $Root "secrets\owner_password")

if (-not (Test-Path (Join-Path $Root ".env"))) {
  Copy-Item (Join-Path $Root ".env.example") (Join-Path $Root ".env")
}

$openssl = Find-OpenSsl
if (-not $openssl) {
  throw "openssl est introuvable. Installez Git for Windows, puis relancez START-COMMAND.bat."
}

$certDir = Join-Path $Root "certs"
New-Item -ItemType Directory -Force -Path $certDir | Out-Null
$caKey = Join-Path $certDir "ca.key"
$caPem = Join-Path $certDir "ca.pem"
$keyPem = Join-Path $certDir "key.pem"
$certPem = Join-Path $certDir "cert.pem"
$csr = Join-Path $certDir "server.csr"
$ext = Join-Path $certDir "server.ext"

$ips = @("127.0.0.1")
Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike "127.*" -and $_.PrefixOrigin -ne "WellKnown" } |
  ForEach-Object { $ips += $_.IPAddress }
$ips = $ips | Select-Object -Unique
$sanParts = @("DNS:localhost", "DNS:command.local") + ($ips | ForEach-Object { "IP:$_" })
$san = $sanParts -join ","

if (-not (Test-Path $caKey) -or -not (Test-Path $caPem)) {
  & $openssl req -x509 -newkey rsa:2048 -sha256 -days 825 -nodes -keyout $caKey -out $caPem -subj "/CN=MENES COMMAND Local CA"
}
& $openssl req -newkey rsa:2048 -sha256 -nodes -keyout $keyPem -out $csr -subj "/CN=command.local"
@"
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=$san
"@ | Set-Content -Path $ext -Encoding ascii
& $openssl x509 -req -in $csr -CA $caPem -CAkey $caKey -CAcreateserial -out $certPem -days 825 -sha256 -extfile $ext
Remove-Item $csr, $ext -ErrorAction SilentlyContinue

docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
if ($LASTEXITCODE -ne 0) { throw "docker compose a echoue." }

Write-Host ""
Write-Host "COMMAND local demarre."
Write-Host "  PC: http://127.0.0.1:8088/"
Write-Host "  Login: mucci514"
Write-Host "  Mot de passe: command\secrets\owner_password"
foreach ($ip in $ips) {
  if ($ip -eq "127.0.0.1") { continue }
  if ($ip -like "172.*") { continue }
  Write-Host "  iPad HTTP:  http://${ip}:8088/"
  Write-Host "  iPad HTTPS: https://${ip}:8443/"
  Write-Host "  Certificat: http://${ip}:8088/local-ca.pem"
}
Write-Host "iPad: meme Wi-Fi. Installer le certificat, puis Safari → Partager → Sur l'ecran d'accueil."
Start-Process "http://127.0.0.1:8088/"
