import { app, BrowserWindow, shell } from 'electron'
import { existsSync } from 'fs'
import { dirname, join } from 'path'
import type { ThemeId } from '../shared/types'
import { log } from './util/logger'

const APP_USER_MODEL_ID = 'com.pleton.launcher'
const SHORTCUT_DESCRIPTION = 'PLETON - Minecraft Java & Bedrock launcher'

function themeIconDir(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'icons')
    : join(app.getAppPath(), 'build', 'icons')
}

export function themeIconPath(theme: ThemeId): string {
  return join(themeIconDir(), `theme-${theme}.ico`)
}

function shortcutPaths(): string[] {
  return [
    join(app.getPath('desktop'), 'PLETON.lnk'),
    join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'PLETON.lnk'),
    join(
      app.getPath('appData'),
      'Microsoft',
      'Internet Explorer',
      'Quick Launch',
      'User Pinned',
      'TaskBar',
      'PLETON.lnk'
    )
  ]
}

function updateShortcutIcon(shortcutPath: string, iconPath: string): void {
  if (!existsSync(shortcutPath)) return
  try {
    shell.writeShortcutLink(shortcutPath, 'update', {
      target: process.execPath,
      cwd: dirname(process.execPath),
      icon: iconPath,
      iconIndex: 0,
      description: SHORTCUT_DESCRIPTION,
      appUserModelId: APP_USER_MODEL_ID
    })
  } catch (error) {
    log.warn('No se pudo actualizar el icono del acceso directo', { shortcutPath, error })
  }
}

/** Applies the theme icon to every window and, when installed, to the Windows shortcuts. */
export function applyThemeIcon(theme: ThemeId): void {
  const iconPath = themeIconPath(theme)
  if (!existsSync(iconPath)) {
    log.warn('Falta el icono del tema', { theme, iconPath })
    return
  }

  for (const window of BrowserWindow.getAllWindows()) {
    try {
      window.setIcon(iconPath)
    } catch (error) {
      log.warn('No se pudo cambiar el icono de la ventana', { theme, error })
    }
  }

  if (!app.isPackaged || process.platform !== 'win32') return
  for (const shortcutPath of shortcutPaths()) {
    updateShortcutIcon(shortcutPath, iconPath)
  }
}
