import { BrowserWindow } from 'electron'
import type { ToastKind } from '../shared/types'

export function broadcast(channel: string, payload?: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.isDestroyed()) continue
    try {
      window.webContents.send(channel, payload)
    } catch {
      /* window is navigating/closed */
    }
  }
}

export function toast(kind: ToastKind, title: string, message?: string): void {
  broadcast('pleton:event:toast', { kind, title, message, durationMs: kind === 'error' ? 7000 : 4500 })
}

/** Broadcast a translatable toast. The renderer resolves the i18n keys. */
export function toastKey(
  kind: ToastKind,
  titleKey: string,
  messageKey?: string,
  params?: Record<string, string | number>
): void {
  broadcast('pleton:event:toast', {
    kind,
    title: titleKey,
    message: messageKey,
    titleKey,
    messageKey,
    params,
    durationMs: kind === 'error' ? 7000 : 4500
  })
}
