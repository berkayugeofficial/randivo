# Bu bilgisayarda her gun 03:00'te veritabani yedegi alan Windows gorevini kurar (yeniden calistirmak gunceller).
#   powershell -ExecutionPolicy Bypass -File scripts\install-backup-task.ps1
# Bilgisayar o saatte kapali/uykudaysa, acildiginda ilk firsatta calisir.
# Kaldirmak icin: Unregister-ScheduledTask -TaskName "Berber Randevu - Gunluk Yedek" -Confirm:$false
$name = "Berber Randevu - Gunluk Yedek"
$script = Join-Path $PSScriptRoot "backup-task.ps1"

$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Daily -At 3:00
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1) `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
  -Description "Berber Randevu veritabaninin gunluk yedegi (backups klasoru, son 14 yedek). Docker veritabani acik olmali." -Force | Out-Null
Write-Output "Gorev kuruldu: $name (her gun 03:00)"
