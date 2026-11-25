# Uygulamayi bu bilgisayarda CANLI olarak yayinlar (Cloudflare Tunnel ile randivo.tr).
# Gelistirme klasorunden ayri bir klasore (varsayilan C:\Randivo) kopyalar; ayri veritabani (port 5441) kullanir.
#   powershell -ExecutionPolicy Bypass -File scripts\deploy-local.ps1
# Her kod degisikliginden sonra tekrar calistirin: kopyalar, migration yapar, derler, yeniden baslatir (~1-2 dk kesinti).
param([string]$Target = "C:\Randivo")
$ErrorActionPreference = "Stop"
$src = Split-Path -Parent $PSScriptRoot
$task = "Randivo - Canli"

function Invoke-Step([string]$title, [scriptblock]$block) {
  Write-Output "==> $title"
  & $block
  if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "$title basarisiz (cikis kodu $LASTEXITCODE)" }
}

# 1) Calisan uygulamayi durdur (dosyalar kilitli kalmasin). Tunel (cloudflared) calismaya devam eder.
Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
# Calistirici, uygulama ve zamanlayici: komut satirinda hedef klasor ya da (eski surum icin) 3200 portu / zamanlayici betigi gecer
Get-CimInstance Win32_Process |
  Where-Object {
    $_.ProcessId -ne $PID -and $_.Name -in @("node.exe", "cmd.exe", "powershell.exe", "cloudflared.exe") -and $_.CommandLine -and
    ($_.CommandLine -like "*$Target*" -or $_.CommandLine -like "*next start -p 3200*" -or $_.CommandLine -like "*scripts\reminder-worker.ts*")
  } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep 2  # Windows dosya kilitlerini birakana kadar

# 2) Kodu kopyala. Hedefteki .env.local, yedekler, loglar, tunel ayari ve node_modules korunur.
New-Item -ItemType Directory -Force $Target | Out-Null
robocopy $src $Target /MIR /NFL /NDL /NJH /NJS /NP `
  /XD node_modules .next .git backups graphify-out tests .claude .github docs logs tunnel .deploy `
  /XF .env.local .env.production.local tsconfig.tsbuildinfo | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Kopyalama basarisiz (robocopy $LASTEXITCODE)" }
$global:LASTEXITCODE = 0

Set-Location $Target
New-Item -ItemType Directory -Force logs, .deploy | Out-Null

# 3) Ilk kurulum: bagimsiz gizli anahtarlar ve canli ayarlar
$lockHash = (Get-FileHash package-lock.json).Hash
if (-not (Test-Path node_modules) -or (Get-Content .deploy\lock.sha -ErrorAction SilentlyContinue) -ne $lockHash) {
  Invoke-Step "Paketler kuruluyor" { npm.cmd ci --no-audit --no-fund }
  Set-Content .deploy\lock.sha $lockHash
}
if (-not (Test-Path .env.local)) {
  Invoke-Step "Gizli anahtarlar olusturuluyor" { npm.cmd run setup }
  $envText = (Get-Content .env.local -Raw) `
    -replace "127\.0\.0\.1:5440", "127.0.0.1:5441" `
    -replace "(?m)^APP_ORIGIN=.*$", "APP_ORIGIN=https://randivo.tr" `
    -replace "(?m)^VAPID_SUBJECT=.*$", "VAPID_SUBJECT=https://randivo.tr"
  $envText += @"

# Canli (bu bilgisayar): ayri veritabani portu, Cloudflare arkasinda gercek IP basligi
DB_PORT=5441
CLIENT_IP_HEADER=cf-connecting-ip
REMINDER_TARGET=http://127.0.0.1:3200

# Bot korumasi: Cloudflare Turnstile anahtarlarini buraya yapistirin, sonra deploy'u tekrar calistirin
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
"@
  [IO.File]::WriteAllText((Join-Path $Target ".env.local"), $envText, (New-Object Text.UTF8Encoding $false))
}

# 4) Veritabani, migration, derleme
Invoke-Step "Veritabani baslatiliyor" { docker compose --env-file .env.local up -d --wait }
Invoke-Step "Migration" { npm.cmd run db:migrate }
Invoke-Step "Derleniyor" { npm.cmd run build }

# 5) Baslat (gorev kurulu degilse kur)
if (-not (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue)) {
  & (Join-Path $Target "scripts\install-prod-task.ps1")
}
Start-ScheduledTask -TaskName $task
Write-Output "Tamam: uygulama $Target klasorunden calisiyor (http://127.0.0.1:3200, loglar: $Target\logs)."
