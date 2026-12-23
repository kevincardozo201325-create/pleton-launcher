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
  $builtUpdateConfig = Join-Path $root 'dist\win-unpacked\resources\app-update.yml'
  $installedUpdateConfig = Join-Path $installDir 'resources\app-update.yml'
  if (Test-Path -LiteralPath $builtUpdateConfig) {
    Copy-Item -LiteralPath $builtUpdateConfig -Destination $installedUpdateConfig -Force
  } else {
    # --dir packages do not emit app-update.yml; write the GitHub provider
    # metadata so the installed copy never keeps a stale manual feed.
    $packageJson = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
    $publish = @($packageJson.build.publish) | Where-Object { $_.provider -eq 'github' } | Select-Object -First 1
    if ($publish) {
      $lines = @(
        "provider: $($publish.provider)",
        "owner: $($publish.owner)",
        "repo: $($publish.repo)",
        'updaterCacheDirName: pleton-updater'
      )
      Set-Content -LiteralPath $installedUpdateConfig -Value $lines -Encoding Ascii
    }
  }

  # Older builds installed per-theme shortcut icons; the launcher now uses one icon.
  $installedIcons = Join-Path $installDir 'resources\icons'
  if (Test-Path -LiteralPath $installedIcons) {
    Remove-Item -LiteralPath $installedIcons -Recurse -Force
  }

  # Refresh the shortcut target and point it at the application icon.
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
    $shortcut.IconLocation = "$exePath,0"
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
}
finally {
  Pop-Location
}
