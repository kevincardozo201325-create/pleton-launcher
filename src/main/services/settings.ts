import { app } from 'electron'
import { mkdir } from 'fs/promises'
import type { FontId, Locale, Settings, SettingsPatch, ThemeId } from '../../shared/types'
import { BUILTIN_FONT_IDS } from '../../shared/types'
import { DEFAULT_JVM_ARGS, MAX_MEMORY_MB, MIN_MEMORY_MB } from '../../shared/catalog'
import { EVT } from '../../shared/ipc'
import { broadcast } from '../broadcast'
import { defaultDataRoot, javaRoot, instancesRoot, runtimesRoot, settingsFilePath } from '../paths'
import { ensureDir, pathExists, readJson, writeJsonAtomic } from '../util/fs'
import { log } from '../util/logger'

const LOCALES: Locale[] = ['es', 'en']
const THEMES: ThemeId[] = ['light', 'dark']
function isFontId(value: unknown): value is FontId {
  return typeof value === 'string' && (
    (BUILTIN_FONT_IDS as readonly string[]).includes(value) ||
    /^custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
  )
}

export function defaultSettings(): Settings {
  return {
    version: 1,
    onboarded: false,
    locale: 'es',
    theme: 'dark',
    fontFamily: 'pleton',
    animations: true,
    mascot: false,
    editions: { java: true, bedrock: true },
    dataRoot: defaultDataRoot(),
    defaultEdition: 'java',
    activeAccountId: null,
    defaultProfileId: null,
    java: {
      defaultMemoryMb: 4096,
      defaultJvmArgs: DEFAULT_JVM_ARGS,
      defaultJavaPath: null,
      resolution: { width: 1280, height: 720, fullscreen: false },
      closeLauncherOnPlay: false,
      showSnapshots: false
    },
    downloads: { concurrency: 3 },
    updates: { enabled: true },
    curseforge: { enabled: true },
    advanced: { useSystemJava: true }
  }
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.min(max, Math.max(min, Math.round(numeric)))
}

function sanitizeSettings(input: Partial<Settings>, base: Settings): Settings {
  const merged: Settings = {
    ...base,
    ...input,
    editions: { ...base.editions, ...(input.editions ?? {}) },
    java: { ...base.java, ...(input.java ?? {}) },
    downloads: { ...base.downloads, ...(input.downloads ?? {}) },
    updates: { ...base.updates, ...(input.updates ?? {}) },
    curseforge: { ...base.curseforge, ...(input.curseforge ?? {}) },
    advanced: { ...base.advanced, ...(input.advanced ?? {}) }
  }
  merged.version = 1
  merged.locale = LOCALES.includes(merged.locale) ? merged.locale : 'es'
  merged.theme = THEMES.includes(merged.theme) ? merged.theme : 'dark'
  merged.fontFamily = isFontId(merged.fontFamily) ? merged.fontFamily : 'pleton'
  // The Minecraft Launcher style was removed; drop the old persisted flag.
  delete (merged as Settings & { minecraftStyle?: boolean }).minecraftStyle
  merged.animations = Boolean(merged.animations)
  merged.mascot = Boolean(merged.mascot)
  merged.editions.java = Boolean(merged.editions.java)
  merged.editions.bedrock = Boolean(merged.editions.bedrock)
  if (!merged.editions.java && !merged.editions.bedrock) merged.editions.java = true
  merged.defaultEdition = merged.editions[merged.defaultEdition] ? merged.defaultEdition : merged.editions.java ? 'java' : 'bedrock'
  merged.java.defaultMemoryMb = clamp(merged.java.defaultMemoryMb, MIN_MEMORY_MB, MAX_MEMORY_MB, 4096)
  merged.java.resolution.width = clamp(merged.java.resolution.width, 320, 7680, 1280)
  merged.java.resolution.height = clamp(merged.java.resolution.height, 240, 4320, 720)
  merged.java.resolution.fullscreen = Boolean(merged.java.resolution.fullscreen)
  merged.java.defaultJvmArgs = String(merged.java.defaultJvmArgs ?? DEFAULT_JVM_ARGS)
  merged.java.showSnapshots = Boolean(merged.java.showSnapshots)
  merged.downloads.concurrency = clamp(merged.downloads.concurrency, 1, 8, 3)
  // Drop the old manual feed URL; updates always come from the GitHub repository.
  merged.updates = { enabled: Boolean(merged.updates.enabled) }
  merged.curseforge.enabled = Boolean(merged.curseforge.enabled)
  merged.advanced.useSystemJava = Boolean(merged.advanced.useSystemJava)
  if (!merged.dataRoot || typeof merged.dataRoot !== 'string') merged.dataRoot = defaultDataRoot()
  return merged
}

class SettingsService {
  private data: Settings = defaultSettings()
  private initialized = false
  private writeChain: Promise<void> = Promise.resolve()

  async init(): Promise<void> {
    const raw = await readJson<Partial<Settings>>(settingsFilePath(), {})
    this.data = sanitizeSettings(raw, defaultSettings())
    await this.ensureDirectories()
    await this.persist()
    this.initialized = true
    log.info('Settings loaded', { dataRoot: this.data.dataRoot, locale: this.data.locale, editions: this.data.editions })
  }

  get(): Settings {
    return structuredClone(this.data)
  }

  getDataRoot(): string {
    return this.data.dataRoot
  }

  isInitialized(): boolean {
    return this.initialized
  }

  private async ensureDirectories(): Promise<void> {
    const root = this.data.dataRoot
    await Promise.all([
      ensureDir(root),
      ensureDir(javaRoot(root)),
      ensureDir(instancesRoot(root)),
      ensureDir(runtimesRoot(root)),
      mkdir(app.getPath('userData'), { recursive: true })
    ])
  }

  private async persist(): Promise<void> {
    this.writeChain = this.writeChain
      .then(() => writeJsonAtomic(settingsFilePath(), this.data))
      .catch((error) => log.error('Failed to persist settings', error))
    await this.writeChain
  }

  async update(patch: SettingsPatch): Promise<Settings> {
    const merged = sanitizeSettings({ ...this.data, ...patch } as Partial<Settings>, defaultSettings())
    // Keep non-patchable internal fields from being overwritten accidentally.
    merged.onboarded = this.data.onboarded
    merged.activeAccountId = this.data.activeAccountId
    merged.defaultProfileId = this.data.defaultProfileId
    this.data = merged
    await this.ensureDirectories()
    await this.persist()
    broadcast(EVT.settings, this.get())
    return this.get()
  }

  async markOnboarded(): Promise<Settings> {
    this.data.onboarded = true
    await this.persist()
    broadcast(EVT.settings, this.get())
    return this.get()
  }

  async setActiveAccount(id: string | null): Promise<void> {
    this.data.activeAccountId = id
    await this.persist()
    broadcast(EVT.settings, this.get())
  }

  async setDefaultProfile(id: string | null): Promise<void> {
    this.data.defaultProfileId = id
    await this.persist()
    broadcast(EVT.settings, this.get())
  }

  async reset(reset: { resetAppearance: boolean; resetJava: boolean; resetDownloads: boolean; resetUpdates: boolean }): Promise<Settings> {
    const defaults = defaultSettings()
    if (reset.resetAppearance) {
      this.data.locale = defaults.locale
      this.data.theme = defaults.theme
      this.data.fontFamily = defaults.fontFamily
      this.data.animations = defaults.animations
      this.data.mascot = defaults.mascot
    }
    if (reset.resetJava) this.data.java = defaults.java
    if (reset.resetDownloads) this.data.downloads = defaults.downloads
    if (reset.resetUpdates) this.data.updates = defaults.updates
    await this.persist()
    broadcast(EVT.settings, this.get())
    return this.get()
  }

  async applyDataRoot(newRoot: string): Promise<Settings> {
    this.data.dataRoot = newRoot
    await this.ensureDirectories()
    await this.persist()
    broadcast(EVT.settings, this.get())
    return this.get()
  }

  async validateRootWritable(path: string): Promise<boolean> {
    try {
      await ensureDir(path)
      return await pathExists(path)
    } catch {
      return false
    }
  }
}

export const settingsService = new SettingsService()
