# Windows Gorev Zamanlayici icin gunluk yedek betigi (scripts/install-backup-task.ps1 kurar).
# Proje klasorune gecer, npm run db:backup calistirir, ciktiyi backups/yedek.log dosyasina yazar.
$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [Text.Encoding]::UTF8  # Turkce karakterli yollar logda bozulmasin
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
New-Item -ItemType Directory -Force (Join-Path $root "backups") | Out-Null
$log = Join-Path $root "backups\yedek.log"

# Log 1 MB'i gecerse eskisini sakla, yenisine basla
if ((Test-Path $log) -and (Get-Item $log).Length -gt 1MB) { Move-Item -Force $log "$log.old" }

"$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') yedek basliyor" | Out-File -Append -Encoding utf8 $log
$out = & npm.cmd run db:backup 2>&1
$out | Out-File -Append -Encoding utf8 $log
"$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') bitti (cikis kodu $LASTEXITCODE)" | Out-File -Append -Encoding utf8 $log
exit $LASTEXITCODE
