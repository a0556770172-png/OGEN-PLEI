# מתקין את מנוע האנדרואיד (Windows Subsystem for Android) שארוז בתוך עוגן פליי.
# רץ כמנהל (ווינדוס מבקש אישור פעם אחת). קודי יציאה: 0 הצליח, 3010 הצליח וצריך הפעלה מחדש, 1 נכשל.
param(
    [Parameter(Mandatory = $true)][string]$Source,
    [Parameter(Mandatory = $true)][string]$Target,
    [Parameter(Mandatory = $true)][string]$Log
)

$ErrorActionPreference = 'Stop'
function Add-Log($text) { Add-Content -LiteralPath $Log -Value "$(Get-Date -Format s)  $text" -Encoding UTF8 }
Set-Content -LiteralPath $Log -Value "$(Get-Date -Format s)  start" -Encoding UTF8

try {
    $needRestart = $false

    # רכיב ההפעלה הווירטואלי של ווינדוס - בלעדיו אנדרואיד לא עולה
    if ((Get-WindowsOptionalFeature -Online -FeatureName 'VirtualMachinePlatform').State -ne 'Enabled') {
        Add-Log 'enabling VirtualMachinePlatform'
        $null = Enable-WindowsOptionalFeature -Online -NoRestart -FeatureName 'VirtualMachinePlatform'
        $needRestart = $true
    }

    # החבילה נרשמת מקבצים רגילים, וזה דורש את ההרשאה הזו
    reg add 'HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock' /t REG_DWORD /f /v AllowDevelopmentWithoutDevLicense /d 1 | Out-Null

    Add-Log "copying engine to $Target"
    New-Item -ItemType Directory -Force -Path $Target | Out-Null
    & robocopy $Source $Target /E /NFL /NDL /NJH /NJS /NP | Out-Null
    # robocopy מחזיר 0-7 כשההעתקה הצליחה
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $LASTEXITCODE" }

    [xml]$xml = Get-Content -LiteralPath "$Target\AppxManifest.xml"
    $arch = $xml.Package.Identity.ProcessorArchitecture
    foreach ($dep in $xml.Package.Dependencies.PackageDependency) {
        $have = Get-AppxPackage -Name $dep.Name | Where-Object { $_.Architecture -eq $arch } |
            Sort-Object Version | Select-Object -ExpandProperty Version -Last 1
        if (-not $have -or [version]$have -lt [version]$dep.MinVersion) {
            Add-Log "installing dependency $($dep.Name)"
            Add-AppxPackage -ForceApplicationShutdown -ForceUpdateFromAnyVersion -Path "$Target\$($dep.Name)_$arch.appx"
        }
    }

    Add-Log 'registering package'
    Add-AppxPackage -ForceApplicationShutdown -ForceUpdateFromAnyVersion -Register "$Target\AppxManifest.xml"
    Add-Log 'done'
    if ($needRestart) { exit 3010 }
    exit 0
}
catch {
    Add-Log "error: $($_.Exception.Message)"
    exit 1
}
