# Rebuilds the launcher and refreshes the installed copy used by the desktop shortcut.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$installDir = Join-Path $env:LOCALAPPDATA 'Programs\PLETON'
$installedAsar = Join-Path $installDir 'resources\app.asar'
$builtAsar = Join-Path $root 'dist\win-unpacked\resources\app.asar'
$builtUnpacked = Join-Path $root 'dist\win-unpacked\resources\app.asar.unpacked'
$desktop = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktop 'PLETON.lnk'

Push-Location $root
try {
  if (-not (Test-Path -LiteralPath $installedAsar)) {
    throw "No se encontró la instalación de PLETON en $installDir."
  }

  if (Get-Process -Name 'PLETON' -ErrorAction SilentlyContinue) {
    throw 'Cierra PLETON antes de actualizarlo.'
  }

  Write-Host 'Compilando PLETON...'
  & npm run build
  if ($LASTEXITCODE -ne 0) {
    throw 'La compilación falló.'
  }

  Write-Host 'Empaquetando la aplicación...'
  & npx electron-builder --win --x64 --dir
  if ($LASTEXITCODE -ne 0) {
    throw 'El empaquetado falló.'
  }

  Copy-Item -LiteralPath $builtAsar -Destination $installedAsar -Force
  $builtExecutable = Join-Path $root 'dist\win-unpacked\PLETON.exe'
  $installedExecutable = Join-Path $installDir 'PLETON.exe'
  Copy-Item -LiteralPath $builtExecutable -Destination $installedExecutable -Force
  $installedUnpacked = Join-Path $installDir 'resources\app.asar.unpacked'
  if (Test-Path -LiteralPath $builtUnpacked) {
    Copy-Item -LiteralPath $builtUnpacked -Destination $installedUnpacked -Recurse -Force
  }

  # Theme icons live outside app.asar so the shortcut and window can use them.
  $builtIcons = Join-Path $root 'dist\win-unpacked\resources\icons'
  $installedIcons = Join-Path $installDir 'resources\icons'
  if (Test-Path -LiteralPath $builtIcons) {
    New-Item -ItemType Directory -Path $installedIcons -Force | Out-Null
    Get-ChildItem -LiteralPath $builtIcons -Filter '*.ico' -File | ForEach-Object {
      Copy-Item -LiteralPath $_.FullName -Destination $installedIcons -Force
    }
  }

  # Refresh the shortcut target and point it at the icon for the active theme.
  $theme = 'aurora'
  $settingsPath = Join-Path $env:APPDATA 'pleton\settings.json'
  if (Test-Path -LiteralPath $settingsPath) {
    try {
      $theme = (Get-Content -LiteralPath $settingsPath -Raw | ConvertFrom-Json).theme
    } catch {
      $theme = 'aurora'
    }
  }
  $themeIcon = Join-Path $installedIcons "theme-$theme.ico"

  $shell = New-Object -ComObject WScript.Shell
  $exePath = Join-Path $installDir 'PLETON.exe'
  $shortcutPaths = @(
    $shortcutPath,
    (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\PLETON.lnk'),
    (Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\PLETON.lnk'),
    (Join-Path $env:PUBLIC 'Desktop\PLETON.lnk'),
    (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\PLETON.lnk')
  )

  foreach ($targetShortcut in $shortcutPaths) {
    if ($targetShortcut -ne $shortcutPath -and -not (Test-Path -LiteralPath $targetShortcut)) { continue }

    $shortcut = $shell.CreateShortcut($targetShortcut)
    $shortcut.TargetPath = $exePath
    $shortcut.WorkingDirectory = $installDir
    if (Test-Path -LiteralPath $themeIcon) {
      $shortcut.IconLocation = "$themeIcon,0"
    } else {
      $shortcut.IconLocation = "$exePath,0"
    }
    $shortcut.Description = 'PLETON - Minecraft Java & Bedrock launcher'
    $shortcut.Save()
    Write-Host "Acceso directo actualizado: $targetShortcut"
  }

  # Ask Explorer to refresh cached shortcut/icon data after replacing the app.
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class PletonShellNotify {
  [DllImport("shell32.dll")] public static extern void SHChangeNotify(uint wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);
}
"@
  [PletonShellNotify]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)

  Write-Host "Instalación actualizada: $installedAsar"
  Write-Host "Iconos de tema instalados: $installedIcons"
}
finally {
  Pop-Location
}
