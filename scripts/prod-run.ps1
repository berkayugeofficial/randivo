# Canli calistirici (install-prod-task.ps1 oturum acilinca baslatir). Kapanan parcayi 20 sn icinde yeniden baslatir:
#   - Veritabani (Docker), uygulama (next start, 127.0.0.1:3200), hatirlatma zamanlayicisi,
#   - Cloudflare Tunnel (tunnel\config.yml varsa).
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
New-Item -ItemType Directory -Force logs | Out-Null
$sup = Join-Path $root "logs\calistirici.log"
function Write-Log([string]$m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $m" | Out-File -Append -Encoding utf8 $sup }

# Log 5 MB'i gecerse eskisini sakla
Get-ChildItem logs\*.log -ErrorAction SilentlyContinue | Where-Object Length -gt 5MB | ForEach-Object { Move-Item -Force $_.FullName "$($_.FullName).old" }

# Docker Desktop oturum acildiktan sonra gec baslayabilir: veritabani ayaga kalkana kadar dene
while ($true) {
  docker compose --env-file .env.local up -d --wait 2>&1 | Out-Null
  if ($LASTEXITCODE -eq 0) { break }
  Write-Log "veritabani bekleniyor (Docker acik mi?)"
  Start-Sleep 15
}
Write-Log "veritabani hazir"

# Komut satirlarinda tam yol olsun: deploy-local.ps1 calisan surecleri bu yoldan bulup durdurur
$parts = [ordered]@{
  uygulama = "node `"$root\node_modules\next\dist\bin\next`" start -p 3200 -H 127.0.0.1 >> logs\uygulama.log 2>&1"
  zamanlayici = "node `"$root\node_modules\tsx\dist\cli.mjs`" `"$root\scripts\reminder-worker.ts`" >> logs\zamanlayici.log 2>&1"
}
if (Test-Path tunnel\config.yml) {
  $parts.tunel = "cloudflared tunnel --no-autoupdate --config `"$root\tunnel\config.yml`" run >> logs\tunel.log 2>&1"
}

$procs = @{}
while ($true) {
  foreach ($name in $parts.Keys) {
    $p = $procs[$name]
    if (-not $p -or $p.HasExited) {
      if ($p) { Write-Log "$name kapandi (cikis $($p.ExitCode)), yeniden baslatiliyor" }
      $procs[$name] = Start-Process cmd.exe -ArgumentList "/d /c $($parts[$name])" -WorkingDirectory $root -WindowStyle Hidden -PassThru
      Write-Log "$name basladi"
      if ($name -eq "uygulama") { Start-Sleep 8 }  # zamanlayici ilk istegi uygulama acildiktan sonra atsin
    }
  }
  Start-Sleep 20
}
