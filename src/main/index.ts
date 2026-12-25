/* PLETON main process: application lifecycle, window, IPC bridge and game coordination. */
import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron'
import { cp, readFile, readdir, stat } from 'fs/promises'
import { extname, join, resolve, sep } from 'path'
import { ensureDir } from './util/fs'
import type {
  BootCore,
  Bootstrap,
  DirectoryChoice,
  Edition,
  FileChoice,
  GameState,
  InstallContentRequest,
  LoaderKind,
  ModpackInstallRequest,
  ProfileCreateInput,
  ProfileUpdateInput,
  ProviderId,
  SettingsPatch,
  ScreenshotEntry,
  SkinCatalogQuery,
  SkinUploadInput
} from '../shared/types'
import { EVT, IPC } from '../shared/ipc'
import type { FileDialogFilter } from '../shared/ipc'
import { broadcast } from './broadcast'
import { initLogger, log, readLogs } from './util/logger'
import { AppError, errorMessage, toAppError } from './util/errors'
import { hardenSensitiveStorage } from './util/secureStorage'
import { settingsService } from './services/settings'
import { customFontService } from './services/customFonts'
import { accountService } from './services/accounts'
import { downloadCatalogSkin, fetchRemoteSkinTexture, fetchSkinCatalog } from './services/skins'
import { profileService } from './services/profiles'
import { listExternalInstances, listExternalLaunchers } from './services/launcherImport'
import type { ExternalLauncherId } from '../shared/types'
import { downloadManager } from './services/downloads'
import { getJavaEnvironment, installJavaRuntime, invalidateJavaEnvironment } from './services/javaRuntime'
import {
  getGameState,
  launchJavaProfile,
  listJavaVersions,
  listLoaderGameVersions,
  listLoaderVersions,
  prepareProfile,
  stopGame
} from './services/minecraft'
import {
  deleteBedrockPack,
  getBedrockGameState,
  getBedrockStatus,
  importBedrockFiles,
  isBedrockRunning,
  launchBedrock,
  listBedrockPacks,
  openBedrockContent,
  openBedrockStore,
  stopBedrock
} from './services/bedrock'
import {
  clearCurseforgeKey,
  getContentProject,
  getContentProviderStatus,
  getContentSuggestions,
  getContentVersions,
  installContent,
  installLocalModpack,
  installModpack,
  installMissingMods,
  listFavorites,
  listWorlds,
  importJavaWorld,
  saveCurseforgeKey,
  searchContent,
  toggleFavorite
} from './services/content'
import { modsService } from './services/mods'
import { getNews } from './services/news'
import { updateService } from './services/updater'

const MICROSOFT_CLIENT_ID = '00000000402b5328'
const APP_ID = 'com.pleton.launcher'

let mainWindow: BrowserWindow | null = null
let launchInFlight = false

function currentGameState(): GameState {
  if (isBedrockRunning()) return getBedrockGameState()
  return getGameState()
}

function resolvePreload(): string {
  return join(__dirname, '../preload/index.js')
}

const UI_SCALE_BASE_WIDTH = 2800
const UI_SCALE_MAX = 1.75

// Keep the interface comfortable on ultrawide and large monitors by matching
// the CSS viewport to roughly a 2800px desktop canvas instead of leaving tiny
// controls and oversized empty margins on high-resolution screens.
function uiZoomForWidth(width: number): number {
  const raw = Math.max(1, Math.min(UI_SCALE_MAX, width / UI_SCALE_BASE_WIDTH))
  return Math.round(raw * 100) / 100
}

function syncResponsiveZoom(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  const width = win.getContentBounds().width
  const zoom = uiZoomForWidth(width)
  const contents = win.webContents
  if (contents.isDestroyed()) return
  if (Math.abs(contents.getZoomFactor() - zoom) > 0.001) {
    contents.setZoomFactor(zoom)
  }
}

function createWindow(): void {
  const lightTheme = settingsService.get().theme === 'light'
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    frame: false,
    backgroundColor: lightTheme ? '#f2f4f2' : '#0d0e11',
    title: 'PLETON',
    webPreferences: {
      preload: resolvePreload(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  })

  mainWindow.setMenuBarVisibility(false)
  const syncZoom = (): void => {
    if (mainWindow) syncResponsiveZoom(mainWindow)
  }
  mainWindow.on('resize', syncZoom)
  mainWindow.webContents.on('did-finish-load', syncZoom)
  syncZoom()
  mainWindow.on('ready-to-show', () => {
    syncZoom()
    mainWindow?.show()
  })
  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send(EVT.windowMaximized, true)
  })
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send(EVT.windowMaximized, false)
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow?.webContents.getURL()
    if (current && url === current) return
    event.preventDefault()
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
  })
  mainWindow.webContents.on('did-fail-load', (_event, code, description) => {
    log.error('Renderer failed to load', { code, description })
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

type IpcHandler = (...args: any[]) => unknown

function handle(channel: string, handler: IpcHandler): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]) => {
    try {
      return { ok: true, data: await handler(...args) }
    } catch (error) {
      const appError = toAppError(error)
      if (appError.code !== 'AUTH_CANCELLED') {
        log.warn(`IPC ${channel} failed`, { code: appError.code, message: appError.message })
      }
      return {
        ok: false,
        error: { code: appError.code, message: appError.message, details: appError.details }
      }
    }
  })
}

async function pickDirectory(title?: string, defaultPath?: string): Promise<DirectoryChoice> {
  const options = {
    title: title || 'Selecciona una carpeta',
    defaultPath,
    properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>
  }
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options)
  return { path: result.canceled || !result.filePaths[0] ? null : result.filePaths[0] }
}

async function pickFiles(
  title: string,
  filters: FileDialogFilter[],
  multi: boolean
): Promise<FileChoice> {
  const properties: Array<'openFile' | 'multiSelections'> = multi
    ? ['openFile', 'multiSelections']
    : ['openFile']
  const options = {
    title: title || 'Selecciona un archivo',
    filters: Array.isArray(filters) && filters.length ? filters : undefined,
    properties
  }
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options)
  return { paths: result.canceled ? [] : result.filePaths }
}

async function refreshBedrockStatus(): Promise<void> {
  const status = await getBedrockStatus(true)
  broadcast(EVT.bedrock, status)
}

async function migrateDataRoot(newRootInput: string): Promise<void> {
  const newRoot = resolve(String(newRootInput || '').trim())
  if (!newRoot) throw new AppError('INVALID_PATH', 'Choose a valid folder for the data directory.')
  const settings = settingsService.get()
  const oldRoot = resolve(settings.dataRoot)
  if (oldRoot.toLowerCase() === newRoot.toLowerCase()) return
  if (currentGameState().running) {
    throw new AppError('GAME_RUNNING', 'Cierra Minecraft antes de cambiar la carpeta de datos.')
  }
  if (
    newRoot.toLowerCase().startsWith(oldRoot.toLowerCase() + sep) ||
    oldRoot.toLowerCase().startsWith(newRoot.toLowerCase() + sep)
  ) {
    throw new AppError('INVALID_PATH', 'La nueva carpeta no puede estar dentro de la carpeta de datos actual (ni contenerla).')
  }
  if (!(await settingsService.validateRootWritable(newRoot))) {
    throw new AppError('INVALID_PATH', 'La carpeta seleccionada no se puede escribir.')
  }
  log.info('Migrating data folder', { from: oldRoot, to: newRoot })
  await cp(oldRoot, newRoot, { recursive: true, force: false, errorOnExist: false })
  await settingsService.applyDataRoot(newRoot)
  invalidateJavaEnvironment()
  log.info('Data folder migrated', { root: newRoot })
}

function readBootCore(): BootCore {
  const settings = settingsService.get()
  return {
    settings,
    accounts: accountService.list(),
    activeAccount: accountService.getActive(),
    appVersion: app.getVersion(),
    platform: process.platform,
    dataRoot: settings.dataRoot,
    microsoft: {
      available: true,
      encryptionAvailable: accountService.isEncryptionAvailable(),
      clientId: MICROSOFT_CLIENT_ID,
      pending: accountService.isLoginPending()
    },
    downloads: downloadManager.list(),
    game: currentGameState(),
    updateStatus: updateService.status()
  }
}

function registerIpc(): void {
  handle(IPC.bootstrap, async (): Promise<Bootstrap> => {
    const core = readBootCore()
    const [profiles, javaEnvironment, bedrock, curseforge] = await Promise.all([
      profileService.list(),
      getJavaEnvironment(),
      getBedrockStatus(),
      getContentProviderStatus()
    ])
    return {
      ...core,
      profiles,
      curseforge: { configured: curseforge.curseforge.configured },
      javaEnvironment,
      bedrock
    }
  })

  // The boot screen reads each stage on its own so a slow check cannot hold
  // settings, accounts or instances back.
  handle(IPC.bootCore, async (): Promise<BootCore> => readBootCore())

  handle(IPC.windowMinimize, () => {
    mainWindow?.minimize()
  })
  handle(IPC.windowMaximize, () => {
    if (!mainWindow) return
    if (mainWindow.isMaximized()) mainWindow.unmaximize()
    else mainWindow.maximize()
  })
  handle(IPC.windowClose, () => {
    mainWindow?.close()
  })
  handle(IPC.windowIsMaximized, () => mainWindow?.isMaximized() ?? false)

  handle(IPC.openExternal, async (url: string) => {
    if (!/^https?:\/\//i.test(String(url))) {
      throw new AppError('INVALID_URL', 'Only http and https links can be opened.')
    }
    await shell.openExternal(url)
  })
  handle(IPC.openPath, async (path: string) => {
    const result = await shell.openPath(String(path))
    if (result) throw new AppError('OPEN_PATH_FAILED', result)
  })
  handle(IPC.showItem, (path: string) => {
    shell.showItemInFolder(String(path))
  })
  handle(IPC.pickDirectory, (title?: string, defaultPath?: string) => pickDirectory(title, defaultPath))
  handle(IPC.pickFiles, (title: string, filters: FileDialogFilter[], multi?: boolean) =>
    pickFiles(title, filters, multi !== false)
  )
  handle(IPC.fontsList, () => customFontService.list())
  handle(IPC.fontsImport, async (title: string) => {
    const choice = await pickFiles(String(title || 'Selecciona una tipografía').slice(0, 120), [
      { name: 'Fonts', extensions: ['ttf', 'otf', 'woff', 'woff2'] }
    ], false)
    return choice.paths[0] ? customFontService.importFile(choice.paths[0]) : null
  })
  handle(IPC.fontsRead, (id: `custom:${string}`) => customFontService.read(id))
  handle(IPC.fontsRemove, async (id: `custom:${string}`) => {
    await customFontService.remove(id)
    if (settingsService.get().fontFamily === id) await settingsService.update({ fontFamily: 'pleton' })
  })
  handle(IPC.readLogs, () => readLogs())
  handle(IPC.checkUpdates, () => updateService.check())
  handle(IPC.installUpdate, () => updateService.install())
  handle(IPC.updateStatus, () => updateService.status())

  handle(IPC.settingsUpdate, async (patch: SettingsPatch) => {
    const previous = settingsService.get()
    const next = await settingsService.update(patch)
    if (next.downloads.concurrency !== previous.downloads.concurrency) {
      downloadManager.setConcurrency(next.downloads.concurrency)
    }
    if (next.java.defaultJavaPath !== previous.java.defaultJavaPath) {
      invalidateJavaEnvironment()
    }
    return next
  })
  handle(IPC.settingsCompleteOnboarding, () => settingsService.markOnboarded())
  handle(IPC.settingsReset, async (options) => {
    const reset = await settingsService.reset(options)
    downloadManager.setConcurrency(reset.downloads.concurrency)
    invalidateJavaEnvironment()
    return reset
  })
  handle(IPC.settingsMigrateData, async (newRoot: string) => {
    await migrateDataRoot(newRoot)
    return settingsService.get()
  })

  handle(IPC.authBeginMicrosoft, async () => {
    const account = await accountService.beginMicrosoft()
    return account
  })
  handle(IPC.authCancelMicrosoft, () => accountService.cancelMicrosoft())
  handle(IPC.authAddOffline, (name: string) => accountService.addOffline(name))
  handle(IPC.authList, () => accountService.list())
  handle(IPC.authLogout, () => accountService.logout())
  handle(IPC.authSetActive, (id: string) => accountService.setActive(id))
  handle(IPC.authRemove, (id: string) => accountService.remove(id))

  handle(IPC.skinsProfile, () => accountService.getSkinProfile())
  handle(IPC.skinsUpdate, (input: SkinUploadInput) => accountService.updateSkin(input))
  handle(IPC.skinsCatalog, (query: SkinCatalogQuery) => fetchSkinCatalog(query))
  handle(IPC.skinsCatalogDownload, (id: string) => downloadCatalogSkin(id))
  handle(IPC.skinsReadTexture, (url: string) => fetchRemoteSkinTexture(url))

  handle(IPC.profilesList, () => profileService.list())
  handle(IPC.profilesCreate, async (input: ProfileCreateInput) => {
    const profile = await profileService.create(input)
    broadcast(EVT.profiles, await profileService.list())
    return profile
  })
  handle(IPC.profilesUpdate, async (id: string, patch: ProfileUpdateInput) => {
    const profile = await profileService.update(id, patch)
    broadcast(EVT.profiles, await profileService.list())
    return profile
  })
  handle(IPC.profilesDelete, async (id: string) => {
    await profileService.remove(id)
    broadcast(EVT.profiles, await profileService.list())
  })
  handle(IPC.profilesDuplicate, async (id: string) => {
    const profile = await profileService.duplicate(id)
    broadcast(EVT.profiles, await profileService.list())
    return profile
  })
  handle(IPC.profilesImportFolder, async (sourcePath: string) => {
    const result = await profileService.importFolder(sourcePath)
    broadcast(EVT.profiles, await profileService.list())
    return result
  })
  handle(IPC.profilesExternalLaunchers, () => listExternalLaunchers())
  handle(IPC.profilesExternalInstances, (launcher: ExternalLauncherId) => listExternalInstances(launcher))
  handle(IPC.profilesContent, (id: string) => profileService.content(id))
  handle(IPC.profilesContentRemove, (id: string, relativePath: string) =>
    profileService.removeContent(id, relativePath)
  )
  handle(IPC.profilesScreenshots, async (id: string) => {
    const dir = join(await profileService.gameDir(id), 'screenshots')
    await ensureDir(dir)
    const entries = await readdir(dir, { withFileTypes: true })
    const imageExt = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif'])
    const mime: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif'
    }
    const files = entries.filter((entry) => entry.isFile() && imageExt.has(extname(entry.name).toLowerCase()))
    const result: ScreenshotEntry[] = []
    for (const file of files) {
      const path = join(dir, file.name)
      const info = await stat(path)
      const data = await readFile(path)
      result.push({
        name: file.name,
        path,
        modifiedAt: info.mtimeMs,
        size: info.size,
        dataUrl: `data:${mime[extname(file.name).toLowerCase()]};base64,${data.toString('base64')}`
      })
    }
    return result.sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, 60)
  })
  handle(IPC.profilesStatus, (id: string) => profileService.status(id))
  handle(IPC.profilesPrepare, async (id: string) => {
    const profile = await profileService.get(id)
    if (profile.edition !== 'java') {
      throw new AppError('NOT_JAVA_PROFILE', 'La preparación solo aplica a perfiles de Java Edition.')
    }
    const operationId = downloadManager.createOperation({
      title: `Preparando ${profile.name}`,
      subtitle: `${profile.java?.versionId ?? ''} ${profile.java?.loader ?? ''}`.trim(),
      kind: 'game',
      indeterminate: true
    })
    try {
      const state = await prepareProfile(profile, {
        onProgress: (progress) => {
          downloadManager.updateOperation(operationId, {
            progress: progress.progress,
            stage: progress.detail ? `${progress.stage} · ${progress.detail}` : progress.stage,
            indeterminate: progress.indeterminate
          })
        }
      })
      downloadManager.completeOperation(operationId, state.ready ? 'listo' : 'revisar')
      broadcast(EVT.profiles, await profileService.list())
      return state
    } catch (error) {
      downloadManager.failOperation(operationId, errorMessage(error))
      throw error
    }
  })
  handle(IPC.profilesOpenFolder, async (id: string, subfolder?: string) => {
    let dir = await profileService.gameDir(id)
    if (subfolder) {
      const allowed = new Set(['mods', 'config', 'defaultconfigs', 'saves', 'datapacks', 'resourcepacks', 'shaderpacks', 'logs', 'screenshots'])
      if (!allowed.has(subfolder)) throw new AppError('INVALID_PROFILE_FOLDER', 'Carpeta de instancia no válida.')
      dir = join(dir, subfolder)
    }
    const result = await shell.openPath(dir)
    if (result) throw new AppError('OPEN_PATH_FAILED', result)
  })
  handle(IPC.profilesReadLog, async (id: string) => {
    const profile = await profileService.get(id)
    if (profile.edition !== 'java') return { path: '', content: '' }
    const path = join(await profileService.gameDir(id), 'logs', 'latest.log')
    try {
      const content = await readFile(path, 'utf8')
      return { path, content: content.length > 350_000 ? content.slice(-350_000) : content }
    } catch {
      return { path, content: '' }
    }
  })
  handle(IPC.profilesSetDefault, (id: string) => profileService.setDefault(id))
  handle(IPC.profilesImportModpack, async () => {
    const choice = await pickFiles(
      'Importar modpack de Minecraft',
      [
        { name: 'Modpacks de Minecraft', extensions: ['mrpack', 'zip'] },
        { name: 'Todos los archivos', extensions: ['*'] }
      ],
      false
    )
    const archive = choice.paths[0]
    if (!archive) return null
    const result = await installLocalModpack(archive)
    broadcast(EVT.profiles, await profileService.list())
    broadcast(EVT.settings, settingsService.get())
    return result
  })

  handle(IPC.versionsJava, async (force?: boolean) => {
    const { manifest, installedVersions } = await listJavaVersions(Boolean(force))
    const profiles = await profileService.list()
    const installedProfiles = profiles
      .filter((profile) => profile.edition === 'java' && profile.java)
      .map((profile) => ({
        id: profile.id,
        name: profile.name,
        versionId: profile.java?.versionId ?? '',
        loader: (profile.java?.loader ?? 'vanilla') as LoaderKind
      }))
    return { manifest, installedVersions, installedProfiles }
  })
  handle(IPC.versionsLoaders, (kind: LoaderKind, minecraftVersion: string) =>
    listLoaderVersions(kind, minecraftVersion)
  )
  handle(IPC.versionsLoaderGames, (kind: LoaderKind) => listLoaderGameVersions(kind))
  handle(IPC.versionsJavaEnvironment, () => getJavaEnvironment())
  handle(IPC.versionsInstallRuntime, async (major: number) => {
    const operationId = downloadManager.createOperation({
      title: `Instalando Java ${major}`,
      subtitle: 'Eclipse Temurin JRE',
      kind: 'runtime',
      indeterminate: true
    })
    try {
      const runtime = await installJavaRuntime(major, (progress) => {
        const percent =
          progress.received !== undefined && progress.total
            ? Math.min(100, Math.round((progress.received / progress.total) * 100))
            : undefined
        downloadManager.updateOperation(operationId, {
          progress: percent,
          stage: progress.stage,
          indeterminate: percent === undefined,
          totalBytes: progress.total,
          downloadedBytes: progress.received
        })
      })
      downloadManager.completeOperation(operationId, 'instalado')
      return runtime
    } catch (error) {
      downloadManager.failOperation(operationId, errorMessage(error))
      throw error
    }
  })

  handle(IPC.launchJava, async (profileId: string) => {
    if (isBedrockRunning()) {
      throw new AppError('GAME_RUNNING', 'Cierra Minecraft Bedrock antes de iniciar Java Edition.')
    }
    if (getGameState().running || launchInFlight) {
      throw new AppError('GAME_RUNNING', 'Minecraft ya se está iniciando o está en ejecución.')
    }
    const profile = await profileService.get(profileId)
    if (profile.edition !== 'java') {
      throw new AppError('NOT_JAVA_PROFILE', 'Este perfil es de Bedrock Edition.')
    }
    launchInFlight = true
    const operationId = downloadManager.createOperation({
      title: `Iniciando ${profile.name}`,
      subtitle: `${profile.java?.versionId ?? ''} ${profile.java?.loader ?? ''}`.trim(),
      kind: 'game',
      indeterminate: true
    })
    try {
      await launchJavaProfile(profile, {
        onProgress: (progress) => {
          downloadManager.updateOperation(operationId, {
            progress: progress.progress,
            stage: progress.detail ? `${progress.stage} · ${progress.detail}` : progress.stage,
            indeterminate: progress.indeterminate
          })
        }
      })
      downloadManager.completeOperation(operationId, 'iniciado')
      broadcast(EVT.profiles, await profileService.list())
      const settings = settingsService.get()
      if (settings.java.closeLauncherOnPlay) mainWindow?.minimize()
    } catch (error) {
      downloadManager.failOperation(operationId, errorMessage(error))
      throw error
    } finally {
      launchInFlight = false
    }
  })
  handle(IPC.launchBedrock, async () => {
    if (launchInFlight || getGameState().running) {
      throw new AppError('GAME_RUNNING', 'Cierra Minecraft Java Edition antes de iniciar Bedrock.')
    }
    if (!accountService.hasMicrosoftAccount()) {
      throw new AppError('NO_MICROSOFT_ACCOUNT', 'Add a Microsoft account before launching Minecraft Bedrock.')
    }
    await launchBedrock()
    if (settingsService.get().java.closeLauncherOnPlay) mainWindow?.minimize()
  })
  handle(IPC.stopGame, async () => {
    if (isBedrockRunning()) await stopBedrock()
    else await stopGame()
  })
  handle(IPC.gameState, () => currentGameState())

  handle(IPC.bedrockStatus, (force?: boolean) => getBedrockStatus(Boolean(force)))
  handle(IPC.bedrockOpenStore, () => openBedrockStore())
  handle(IPC.bedrockOpenContent, () => openBedrockContent())
  handle(IPC.bedrockImport, async () => {
    const choice = await pickFiles(
      'Importar contenido de Minecraft Bedrock',
      [
        { name: 'Contenido de Minecraft', extensions: ['mcpack', 'mcaddon', 'mcworld', 'zip'] },
        { name: 'Todos los archivos', extensions: ['*'] }
      ],
      true
    )
    if (!choice.paths.length) {
      return { imported: 0, cancelled: true, message: 'Importación cancelada.' }
    }
    const result = await importBedrockFiles(choice.paths)
    await refreshBedrockStatus()
    return { ...result, cancelled: false }
  })
  handle(IPC.bedrockInstallDirect, async (paths: string[]) => {
    const result = await importBedrockFiles(Array.isArray(paths) ? paths : [])
    await refreshBedrockStatus()
    return { installed: result.imported, message: result.message }
  })
  handle(IPC.bedrockDeletePack, async (folder: string, type: 'resource' | 'behavior' | 'unknown') => {
    await deleteBedrockPack(folder, type)
    await refreshBedrockStatus()
  })
  handle(IPC.bedrockPacks, () => listBedrockPacks())

  handle(IPC.contentSearch, (query) => searchContent(query))
  handle(IPC.contentProject, (provider: ProviderId, id: string) => getContentProject(provider, id))
  handle(IPC.contentVersions, (query) => getContentVersions(query))
  handle(IPC.contentInstall, async (request: InstallContentRequest) => {
    const result = await installContent(request)
    broadcast(EVT.profiles, await profileService.list())
    broadcast(EVT.settings, settingsService.get())
    return result
  })
  handle(IPC.contentInstallModpack, async (request: ModpackInstallRequest) => {
    const result = await installModpack(request)
    broadcast(EVT.profiles, await profileService.list())
    broadcast(EVT.settings, settingsService.get())
    return result
  })
  handle(IPC.contentFavorites, (edition?: Edition) => listFavorites(edition))
  handle(IPC.contentToggleFavorite, (entry, favorite: boolean) => toggleFavorite(entry, favorite))
  handle(IPC.contentCurseforgeStatus, async () => (await getContentProviderStatus()).curseforge)
  handle(IPC.contentCurseforgeSaveKey, (key: string) => saveCurseforgeKey(String(key ?? '')))
  handle(IPC.contentCurseforgeClearKey, () => clearCurseforgeKey())
  handle(IPC.contentSuggestions, (edition: Edition, provider: ProviderId) =>
    getContentSuggestions(edition, provider)
  )
  handle(IPC.contentWorlds, (profileId: string) => listWorlds(profileId))
  handle(IPC.contentImportWorld, (profileId: string, sourcePath: string, archive: boolean) =>
    importJavaWorld(profileId, sourcePath, Boolean(archive))
  )

  handle(IPC.modsOverview, (profileId: string) => modsService.overview(profileId))
  handle(IPC.modsToggle, (profileId: string, fileName: string, enabled: boolean) =>
    modsService.toggle(profileId, fileName, Boolean(enabled))
  )
  handle(IPC.modsDelete, (profileId: string, fileName: string) =>
    modsService.delete(profileId, fileName)
  )
  handle(IPC.modsImport, async (profileId: string) => {
    const choice = await pickFiles(
      'Importar mods',
      [
        { name: 'Mods de Minecraft', extensions: ['jar', 'zip'] },
        { name: 'Todos los archivos', extensions: ['*'] }
      ],
      true
    )
    if (!choice.paths.length) return modsService.overview(profileId)
    return modsService.importFiles(profileId, choice.paths)
  })
  handle(IPC.modsOpenFolder, async (profileId: string) => {
    const dir = await modsService.profileModsPath(profileId)
    const result = await shell.openPath(dir)
    if (result) throw new AppError('OPEN_PATH_FAILED', result)
  })
  handle(IPC.modsInstallMissing, (profileId: string) => installMissingMods(profileId))

  handle(IPC.downloadsList, () => downloadManager.list())
  handle(IPC.downloadsPause, (id: string) => downloadManager.pause(id))
  handle(IPC.downloadsResume, (id: string) => downloadManager.resume(id))
  handle(IPC.downloadsCancel, (id: string) => downloadManager.cancel(id))
  handle(IPC.downloadsRetry, (id: string) => downloadManager.retry(id))
  handle(IPC.downloadsClearHistory, () => downloadManager.clearHistory())

  handle(IPC.newsList, (force?: boolean) => getNews(Boolean(force)))

}

async function bootstrap(): Promise<void> {
  app.setAppUserModelId(APP_ID)
  if (app.isPackaged) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https:; media-src 'self' https:; object-src 'none'; base-uri 'none'; form-action 'none'"
          ]
        }
      })
    })
  }
  await initLogger()
  await hardenSensitiveStorage()
  await settingsService.init()
  await accountService.init()
  await downloadManager.init(settingsService.get().downloads.concurrency)
  registerIpc()
  createWindow()
  log.info('PLETON ready', { version: app.getVersion() })
  // Warm expensive detections in the background so later calls are instant.
  void getJavaEnvironment().catch((error) => log.warn('Java detection failed', error))
  void getBedrockStatus().catch((error) => log.warn('Bedrock detection failed', error))
  void getNews().catch(() => undefined)

  // The updates toggle promises automatic checks against the GitHub repository.
  // Run one shortly after the window is up, then every six hours while PLETON stays open.
  if (app.isPackaged) {
    const runCheck = (label: string) => {
      if (!settingsService.get().updates.enabled) return
      void updateService.check().catch((error) => log.warn(label, error))
    }
    const timer = setTimeout(() => runCheck('Automatic update check failed'), 4000)
    timer.unref()
    const interval = setInterval(() => runCheck('Scheduled update check failed'), 6 * 60 * 60 * 1000)
    interval.unref()
  }
}

const singleInstance = app.requestSingleInstanceLock()
if (!singleInstance) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.whenReady().then(bootstrap).catch(async (error) => {
    log.error('PLETON failed to start', error)
    console.error(error)
    dialog.showErrorBox('PLETON', `No se pudo iniciar la aplicación.\n\n${errorMessage(error)}`)
    app.quit()
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  app.on('before-quit', () => {
    accountService.dispose()
  })

  process.on('uncaughtException', (error) => {
    log.error('Uncaught exception', error)
  })
  process.on('unhandledRejection', (reason) => {
    log.error('Unhandled rejection', reason)
  })
}
