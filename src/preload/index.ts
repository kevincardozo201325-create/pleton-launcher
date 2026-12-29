/* Secure renderer bridge. Every call goes through the validated IPC layer in the main process. */
import { contextBridge, ipcRenderer } from 'electron'
import type {
  Bootstrap,
  BedrockPack,
  BedrockStatus,
  BootCore,
  ContentHit,
  ContentKind,
  ContentProject,
  ContentSearchQuery,
  ContentSearchResult,
  ContentVersion,
  ContentVersionsQuery,
  CustomFont,
  DeviceCodeInfo,
  DirectoryChoice,
  DownloadItem,
  Edition,
  ExternalLauncher,
  ExternalLauncherId,
  FavoriteEntry,
  ImportedInstanceResult,
  InstanceContentOverview,
  FileChoice,
  GameExitEvent,
  GameLogEvent,
  GameState,
  InstallContentRequest,
  InstallContentResult,
  InstalledContent,
  IpcResult,
  JavaEnvironment,
  JavaListResult,
  JavaRuntimeInfo,
  LoaderKind,
  LoaderVersionInfo,
  LogPreview,
  ModpackInstallRequest,
  ModpackInstallResult,
  ModsOverview,
  NewsItem,
  Profile,
  ProfileCreateInput,
  ProfileInstallState,
  ProfileUpdateInput,
  ProviderId,
  ResetOptions,
  ScreenshotEntry,
  SearchSuggestions,
  Settings,
  SettingsPatch,
  ShareExport,
  SharePreview,
  ShellAccount,
  SkinCatalogFile,
  SkinCatalogQuery,
  SkinCatalogResult,
  SkinProfile,
  SkinUploadInput,
  ToastPayload,
  UpdateStatus,
  WorldEntry
} from '../shared/types'
import type { FileDialogFilter, PletonApi } from '../shared/ipc'
import { EVT, IPC } from '../shared/ipc'

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T>
  if (!result || result.ok !== true) {
    const message = result && !result.ok ? result.error.message : 'Error inesperado de PLETON.'
    const error = new Error(message) as Error & { code?: string }
    error.code = result && !result.ok ? result.error.code : 'UNKNOWN'
    throw error
  }
  return result.data
}

function on<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: PletonApi = {
  bootstrap: () => invoke<Bootstrap>(IPC.bootstrap),
  boot: {
    core: () => invoke<BootCore>(IPC.bootCore)
  },
  window: {
    minimize: () => invoke<void>(IPC.windowMinimize),
    maximize: () => invoke<void>(IPC.windowMaximize),
    close: () => invoke<void>(IPC.windowClose),
    isMaximized: () => invoke<boolean>(IPC.windowIsMaximized)
  },
  shell: {
    openExternal: (url) => invoke<void>(IPC.openExternal, url),
    openPath: (path) => invoke<void>(IPC.openPath, path),
    showItem: (path) => invoke<void>(IPC.showItem, path)
  },
  dialogs: {
    pickDirectory: (title?: string, defaultPath?: string) =>
      invoke<DirectoryChoice>(IPC.pickDirectory, title, defaultPath),
    pickFiles: (title: string, filters: FileDialogFilter[], multi?: boolean) =>
      invoke<FileChoice>(IPC.pickFiles, title, filters, multi)
  },
  logs: () => invoke<LogPreview>(IPC.readLogs),
  update: {
    check: () => invoke<UpdateStatus>(IPC.checkUpdates),
    install: () => invoke<UpdateStatus>(IPC.installUpdate),
    status: () => invoke<UpdateStatus>(IPC.updateStatus)
  },
  settings: {
    update: (patch: SettingsPatch) => invoke<Settings>(IPC.settingsUpdate, patch),
    completeOnboarding: () => invoke<Settings>(IPC.settingsCompleteOnboarding),
    reset: (options: ResetOptions) => invoke<Settings>(IPC.settingsReset, options),
    migrateData: (newRoot: string) => invoke<Settings>(IPC.settingsMigrateData, newRoot)
  },
  fonts: {
    list: () => invoke<CustomFont[]>(IPC.fontsList),
    import: (title) => invoke<CustomFont | null>(IPC.fontsImport, title),
    read: (id) => invoke<string>(IPC.fontsRead, id),
    remove: (id) => invoke<void>(IPC.fontsRemove, id)
  },
  accounts: {
    beginMicrosoft: () => invoke<ShellAccount>(IPC.authBeginMicrosoft),
    cancelMicrosoft: () => invoke<void>(IPC.authCancelMicrosoft),
    addOffline: (name: string) => invoke<ShellAccount>(IPC.authAddOffline, name),
    list: () => invoke<ShellAccount[]>(IPC.authList),
    logout: () => invoke<void>(IPC.authLogout),
    setActive: (id: string) => invoke<ShellAccount>(IPC.authSetActive, id),
    remove: (id: string) => invoke<void>(IPC.authRemove, id)
  },
  skins: {
    profile: () => invoke<SkinProfile>(IPC.skinsProfile),
    update: (input: SkinUploadInput) => invoke<SkinProfile>(IPC.skinsUpdate, input),
    catalog: (query: SkinCatalogQuery) => invoke<SkinCatalogResult>(IPC.skinsCatalog, query),
    catalogDownload: (id: string) => invoke<SkinCatalogFile>(IPC.skinsCatalogDownload, id),
    readTexture: (url: string) => invoke<SkinCatalogFile>(IPC.skinsReadTexture, url)
  },
  profiles: {
    list: () => invoke<Profile[]>(IPC.profilesList),
    create: (input: ProfileCreateInput) => invoke<Profile>(IPC.profilesCreate, input),
    update: (id: string, patch: ProfileUpdateInput) =>
      invoke<Profile>(IPC.profilesUpdate, id, patch),
    remove: (id: string) => invoke<void>(IPC.profilesDelete, id),
    duplicate: (id: string) => invoke<Profile>(IPC.profilesDuplicate, id),
    status: (id: string) => invoke<ProfileInstallState>(IPC.profilesStatus, id),
    prepare: (id: string) => invoke<ProfileInstallState>(IPC.profilesPrepare, id),
    openFolder: (id: string, subfolder?: string) => invoke<void>(IPC.profilesOpenFolder, id, subfolder),
    readLog: (id: string) => invoke<LogPreview>(IPC.profilesReadLog, id),
    setDefault: (id: string) => invoke<void>(IPC.profilesSetDefault, id),
    importModpack: () => invoke<ModpackInstallResult | null>(IPC.profilesImportModpack),
    importFolder: (sourcePath: string) =>
      invoke<ImportedInstanceResult>(IPC.profilesImportFolder, sourcePath),
    externalLaunchers: () => invoke<ExternalLauncher[]>(IPC.profilesExternalLaunchers),
    externalInstances: (launcher: ExternalLauncherId) =>
      invoke<ExternalLauncher['instances']>(IPC.profilesExternalInstances, launcher),
    content: (id: string) => invoke<InstanceContentOverview>(IPC.profilesContent, id),
    removeContent: (id: string, relativePath: string) =>
      invoke<InstanceContentOverview>(IPC.profilesContentRemove, id, relativePath),
    screenshots: (id: string) => invoke<ScreenshotEntry[]>(IPC.profilesScreenshots, id)
  },
  share: {
    export: (profileId) => invoke<ShareExport>(IPC.shareExport, profileId),
    preview: (code) => invoke<SharePreview>(IPC.sharePreview, code),
    install: (code) => invoke<ModpackInstallResult>(IPC.shareInstall, code)
  },
  versions: {
    java: (force?: boolean) => invoke<JavaListResult>(IPC.versionsJava, force),
    loaders: (kind: LoaderKind, minecraftVersion: string) =>
      invoke<LoaderVersionInfo[]>(IPC.versionsLoaders, kind, minecraftVersion),
    loaderGames: (kind: LoaderKind) => invoke<string[]>(IPC.versionsLoaderGames, kind),
    javaEnvironment: () => invoke<JavaEnvironment>(IPC.versionsJavaEnvironment),
    installRuntime: (major: number) => invoke<JavaRuntimeInfo>(IPC.versionsInstallRuntime, major)
  },
  game: {
    launchJava: (profileId: string) => invoke<void>(IPC.launchJava, profileId),
    launchBedrock: () => invoke<void>(IPC.launchBedrock),
    stop: () => invoke<void>(IPC.stopGame),
    state: () => invoke<GameState>(IPC.gameState)
  },
  bedrock: {
    status: (force?: boolean) => invoke<BedrockStatus>(IPC.bedrockStatus, force),
    openStore: () => invoke<void>(IPC.bedrockOpenStore),
    openContent: () => invoke<void>(IPC.bedrockOpenContent),
    import: () =>
      invoke<{ imported: number; cancelled: boolean; message: string }>(IPC.bedrockImport),
    installDirect: (paths: string[]) =>
      invoke<{ installed: number; message: string }>(IPC.bedrockInstallDirect, paths),
    deletePack: (folder: string, type: BedrockPack['type']) =>
      invoke<void>(IPC.bedrockDeletePack, folder, type),
    packs: () => invoke<BedrockPack[]>(IPC.bedrockPacks)
  },
  content: {
    search: (query: ContentSearchQuery) => invoke<ContentSearchResult>(IPC.contentSearch, query),
    project: (provider: ProviderId, id: string) =>
      invoke<ContentProject>(IPC.contentProject, provider, id),
    installed: (profileId: string) => invoke<InstalledContent>(IPC.contentInstalled, profileId),
    versions: (query: ContentVersionsQuery) =>
      invoke<ContentVersion[]>(IPC.contentVersions, query),
    install: (request: InstallContentRequest) =>
      invoke<InstallContentResult>(IPC.contentInstall, request),
    installModpack: (request: ModpackInstallRequest) =>
      invoke<ModpackInstallResult>(IPC.contentInstallModpack, request),
    favorites: (edition?: Edition) => invoke<FavoriteEntry[]>(IPC.contentFavorites, edition),
    toggleFavorite: (entry: FavoriteEntry, favorite: boolean) =>
      invoke<FavoriteEntry[]>(IPC.contentToggleFavorite, entry, favorite),
    curseforgeStatus: () =>
      invoke<{ configured: boolean; valid: boolean | null; message?: string }>(
        IPC.contentCurseforgeStatus
      ),
    saveCurseforgeKey: (key: string) =>
      invoke<{ configured: boolean; valid: boolean; message?: string }>(
        IPC.contentCurseforgeSaveKey,
        key
      ),
    clearCurseforgeKey: () => invoke<void>(IPC.contentCurseforgeClearKey),
    suggestions: (edition: Edition, provider: ProviderId) =>
      invoke<SearchSuggestions>(IPC.contentSuggestions, edition, provider),
    worlds: (profileId: string) => invoke<WorldEntry[]>(IPC.contentWorlds, profileId),
    importWorld: (profileId: string, sourcePath: string, archive: boolean) =>
      invoke<WorldEntry>(IPC.contentImportWorld, profileId, sourcePath, archive)
  },
  mods: {
    overview: (profileId: string) => invoke<ModsOverview>(IPC.modsOverview, profileId),
    toggle: (profileId: string, fileName: string, enabled: boolean) =>
      invoke<ModsOverview>(IPC.modsToggle, profileId, fileName, enabled),
    delete: (profileId: string, fileName: string) =>
      invoke<ModsOverview>(IPC.modsDelete, profileId, fileName),
    import: (profileId: string) => invoke<ModsOverview>(IPC.modsImport, profileId),
    openFolder: (profileId: string) => invoke<void>(IPC.modsOpenFolder, profileId),
    installMissing: (profileId: string) =>
      invoke<ModsOverview>(IPC.modsInstallMissing, profileId)
  },
  downloads: {
    list: () => invoke<DownloadItem[]>(IPC.downloadsList),
    pause: (id: string) => invoke<void>(IPC.downloadsPause, id),
    resume: (id: string) => invoke<void>(IPC.downloadsResume, id),
    cancel: (id: string) => invoke<void>(IPC.downloadsCancel, id),
    retry: (id: string) => invoke<void>(IPC.downloadsRetry, id),
    clearHistory: () => invoke<void>(IPC.downloadsClearHistory)
  },
  news: {
    list: (force?: boolean) => invoke<NewsItem[]>(IPC.newsList, force)
  },
  events: {
    onDownloads: (callback: (items: DownloadItem[]) => void) => on(EVT.downloads, callback),
    onGameState: (callback: (state: GameState) => void) => on(EVT.gameState, callback),
    onGameLog: (callback: (event: GameLogEvent) => void) => on(EVT.gameLog, callback),
    onGameExit: (callback: (event: GameExitEvent) => void) => on(EVT.gameExit, callback),
    onDeviceCode: (callback: (info: DeviceCodeInfo) => void) => on(EVT.deviceCode, callback),
    onAuthState: (callback: (account: ShellAccount | null) => void) => on(EVT.authState, callback),
    onProfiles: (callback: (profiles: Profile[]) => void) => on(EVT.profiles, callback),
    onSettings: (callback: (settings: Settings) => void) => on(EVT.settings, callback),
    onToast: (callback: (toast: ToastPayload) => void) => on(EVT.toast, callback),
    onBedrock: (callback: (status: BedrockStatus) => void) => on(EVT.bedrock, callback),
    onUpdate: (callback: (status: UpdateStatus) => void) => on(EVT.update, callback),
    onWindowMaximized: (callback: (maximized: boolean) => void) =>
      on(EVT.windowMaximized, callback)
  }
}

contextBridge.exposeInMainWorld('pleton', api)

export type { ContentHit, ContentKind }
