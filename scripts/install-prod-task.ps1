# Oturum acilinca canli uygulamayi baslatan Windows gorevini kurar (deploy-local.ps1 ilk seferde kendisi cagirir).
# Kaldirmak icin: Unregister-ScheduledTask -TaskName "Randivo - Canli" -Confirm:$false
$name = "Randivo - Canli"
$script = Join-Path $PSScriptRoot "prod-run.ps1"

$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`"" `
  -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -MultipleInstances IgnoreNew -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
  -Description "Randivo canli: veritabani, uygulama (127.0.0.1:3200), hatirlatma zamanlayicisi ve Cloudflare Tunnel." -Force | Out-Null
Write-Output "Gorev kuruldu: $name (oturum acilinca baslar)"
