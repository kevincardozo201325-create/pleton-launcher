/* Application updates through electron-updater. Completely inert in development. */
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateStatus } from '../../shared/types'
import { EVT } from '../../shared/ipc'
import { broadcast } from '../broadcast'
import { log } from '../util/logger'
import { settingsService } from './settings'

class UpdateService {
  private current: UpdateStatus = { state: 'idle' }
  private configuredFeed: string | null = null
  private wired = false

  status(): UpdateStatus {
    return { ...this.current }
  }

  private set(status: UpdateStatus): UpdateStatus {
    this.current = status
    broadcast(EVT.update, this.status())
    return this.status()
  }

  private wire(): void {
    if (this.wired) return
    this.wired = true
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('checking-for-update', () => {
      this.set({ state: 'checking', version: app.getVersion() })
    })
    autoUpdater.on('update-available', (info) => {
      this.set({ state: 'available', version: app.getVersion(), availableVersion: info.version })
    })
    autoUpdater.on('update-not-available', (info) => {
      this.set({
        state: 'not-available',
        version: app.getVersion(),
        availableVersion: info.version
      })
    })
    autoUpdater.on('download-progress', (progress) => {
      this.set({
        state: 'downloading',
        version: app.getVersion(),
        availableVersion: this.current.availableVersion,
        progress: Math.round(progress.percent)
      })
    })
    autoUpdater.on('update-downloaded', (info) => {
      this.set({
        state: 'downloaded',
        version: app.getVersion(),
        availableVersion: info.version,
        progress: 100,
        message: 'La actualización se instalará al cerrar PLETON.'
      })
    })
    autoUpdater.on('error', (error) => {
      log.warn('Update check failed', error)
      this.set({
        state: 'error',
        version: app.getVersion(),
        message: error?.message ?? 'No se pudo comprobar si hay actualizaciones.'
      })
    })
  }

  async check(): Promise<UpdateStatus> {
    const settings = settingsService.get()
    if (!settings.updates.enabled) {
      return this.set({ state: 'unconfigured', message: 'Las actualizaciones están desactivadas.' })
    }
    if (!app.isPackaged) {
      return this.set({
        state: 'unconfigured',
        message: 'La comprobación de actualizaciones se activa en la versión instalada.'
      })
    }
    const feedUrl = settings.updates.feedUrl?.trim() || null
    if (!feedUrl) {
      return this.set({
        state: 'unconfigured',
        message: 'Configura la URL de actualizaciones en Ajustes → Actualizaciones.'
      })
    }
    this.wire()
    if (this.configuredFeed !== feedUrl) {
      try {
        autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl })
        this.configuredFeed = feedUrl
      } catch (error) {
        return this.set({
          state: 'error',
          version: app.getVersion(),
          message: error instanceof Error ? error.message : 'URL de actualizaciones no válida.'
        })
      }
    }
    this.set({ state: 'checking', version: app.getVersion() })
    try {
      await autoUpdater.checkForUpdates()
    } catch (error) {
      this.set({
        state: 'error',
        version: app.getVersion(),
        message: error instanceof Error ? error.message : 'No se pudo comprobar si hay actualizaciones.'
      })
    }
    return this.status()
  }
}

export const updateService = new UpdateService()
