import type {
  BedrockPack,
  BedrockStatus,
  BootCore,
  Bootstrap,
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
} from './types'

export const IPC = {
  bootstrap: 'pleton:app:bootstrap',
  bootCore: 'pleton:app:boot-core',
  windowMinimize: 'pleton:window:minimize',
  windowMaximize: 'pleton:window:maximize',
  windowClose: 'pleton:window:close',
  windowIsMaximized: 'pleton:window:is-maximized',
  openExternal: 'pleton:shell:open-external',
  openPath: 'pleton:shell:open-path',
  showItem: 'pleton:shell:show-item',
  pickDirectory: 'pleton:dialog:directory',
  pickFiles: 'pleton:dialog:files',
  readLogs: 'pleton:app:logs',
  checkUpdates: 'pleton:app:update-check',
  installUpdate: 'pleton:app:update-install',
  updateStatus: 'pleton:app:update-status',

  settingsUpdate: 'pleton:settings:update',
  settingsReset: 'pleton:settings:reset',
  settingsMigrateData: 'pleton:settings:migrate-data',
  settingsCompleteOnboarding: 'pleton:settings:complete-onboarding',
  fontsList: 'pleton:fonts:list',
  fontsImport: 'pleton:fonts:import',
  fontsRead: 'pleton:fonts:read',
  fontsRemove: 'pleton:fonts:remove',

  authBeginMicrosoft: 'pleton:auth:begin-microsoft',
  authCancelMicrosoft: 'pleton:auth:cancel-microsoft',
  authAddOffline: 'pleton:auth:add-offline',
  authList: 'pleton:auth:list',
  authLogout: 'pleton:auth:logout',
  authSetActive: 'pleton:auth:set-active',
  authRemove: 'pleton:auth:remove',

  skinsProfile: 'pleton:skins:profile',
  skinsUpdate: 'pleton:skins:update',
  skinsCatalog: 'pleton:skins:catalog',
  skinsCatalogDownload: 'pleton:skins:catalog-download',
  skinsReadTexture: 'pleton:skins:read-texture',

  profilesList: 'pleton:profiles:list',
  profilesCreate: 'pleton:profiles:create',
  profilesUpdate: 'pleton:profiles:update',
  profilesDelete: 'pleton:profiles:delete',
  profilesDuplicate: 'pleton:profiles:duplicate',
  profilesStatus: 'pleton:profiles:status',
  profilesPrepare: 'pleton:profiles:prepare',
  profilesOpenFolder: 'pleton:profiles:open-folder',
  profilesSetDefault: 'pleton:profiles:set-default',
  profilesImportModpack: 'pleton:profiles:import-modpack',
  profilesImportFolder: 'pleton:profiles:import-folder',
  shareExport: 'pleton:share:export',
  sharePreview: 'pleton:share:preview',
  shareInstall: 'pleton:share:install',
  profilesExternalLaunchers: 'pleton:profiles:external-launchers',
  profilesExternalInstances: 'pleton:profiles:external-instances',
  profilesContent: 'pleton:profiles:content',
  profilesContentRemove: 'pleton:profiles:content-remove',
  profilesScreenshots: 'pleton:profiles:screenshots',
  profilesReadLog: 'pleton:profiles:read-log',

  versionsJava: 'pleton:versions:java',
  versionsLoaders: 'pleton:versions:loaders',
  versionsLoaderGames: 'pleton:versions:loader-games',
  versionsJavaEnvironment: 'pleton:versions:java-environment',
  versionsInstallRuntime: 'pleton:versions:install-runtime',

  launchJava: 'pleton:launch:java',
  launchBedrock: 'pleton:launch:bedrock',
  stopGame: 'pleton:launch:stop',
  gameState: 'pleton:launch:state',

  bedrockStatus: 'pleton:bedrock:status',
  bedrockOpenStore: 'pleton:bedrock:open-store',
  bedrockOpenContent: 'pleton:bedrock:open-content',
  bedrockImport: 'pleton:bedrock:import',
  bedrockInstallDirect: 'pleton:bedrock:install-direct',
  bedrockDeletePack: 'pleton:bedrock:delete-pack',
  bedrockPacks: 'pleton:bedrock:packs',

  contentSearch: 'pleton:content:search',
  contentProject: 'pleton:content:project',
  contentVersions: 'pleton:content:versions',
  contentInstall: 'pleton:content:install',
  contentInstalled: 'pleton:content:installed',
  contentInstallModpack: 'pleton:content:install-modpack',
  contentFavorites: 'pleton:content:favorites',
  contentToggleFavorite: 'pleton:content:toggle-favorite',
  contentCurseforgeStatus: 'pleton:content:curseforge-status',
  contentCurseforgeSaveKey: 'pleton:content:curseforge-save-key',
  contentCurseforgeClearKey: 'pleton:content:curseforge-clear-key',
  contentSuggestions: 'pleton:content:suggestions',
  contentWorlds: 'pleton:content:worlds',
  contentImportWorld: 'pleton:content:import-world',

  modsOverview: 'pleton:mods:overview',
  modsToggle: 'pleton:mods:toggle',
  modsDelete: 'pleton:mods:delete',
  modsImport: 'pleton:mods:import',
  modsOpenFolder: 'pleton:mods:open-folder',
  modsInstallMissing: 'pleton:mods:install-missing',

  downloadsList: 'pleton:downloads:list',
  downloadsPause: 'pleton:downloads:pause',
  downloadsResume: 'pleton:downloads:resume',
  downloadsCancel: 'pleton:downloads:cancel',
  downloadsRetry: 'pleton:downloads:retry',
  downloadsClearHistory: 'pleton:downloads:clear-history',

  newsList: 'pleton:news:list',

} as const

export const EVT = {
  downloads: 'pleton:event:downloads',
  gameState: 'pleton:event:game-state',
  gameLog: 'pleton:event:game-log',
  gameExit: 'pleton:event:game-exit',
  deviceCode: 'pleton:event:auth-device-code',
  authState: 'pleton:event:auth-state',
  profiles: 'pleton:event:profiles',
  settings: 'pleton:event:settings',
  toast: 'pleton:event:toast',
  bedrock: 'pleton:event:bedrock',
  update: 'pleton:event:update',
  windowMaximized: 'pleton:event:window-maximized'
} as const

export interface FileDialogFilter {
  name: string
  extensions: string[]
}

export interface PletonApi {
  bootstrap(): Promise<Bootstrap>
  boot: {
    core(): Promise<BootCore>
  }
  window: {
    minimize(): Promise<void>
    maximize(): Promise<void>
    close(): Promise<void>
    isMaximized(): Promise<boolean>
  }
  shell: {
    openExternal(url: string): Promise<void>
    openPath(path: string): Promise<void>
    showItem(path: string): Promise<void>
  }
  dialogs: {
    pickDirectory(title?: string, defaultPath?: string): Promise<DirectoryChoice>
    pickFiles(title: string, filters: FileDialogFilter[], multi?: boolean): Promise<FileChoice>
  }
  logs(): Promise<LogPreview>
  update: {
    check(): Promise<UpdateStatus>
    install(): Promise<UpdateStatus>
    status(): Promise<UpdateStatus>
  }
  settings: {
    update(patch: SettingsPatch): Promise<Settings>
    completeOnboarding(): Promise<Settings>
    reset(options: ResetOptions): Promise<Settings>
    migrateData(newRoot: string): Promise<Settings>
  }
  fonts: {
    list(): Promise<CustomFont[]>
    import(title: string): Promise<CustomFont | null>
    read(id: CustomFont['id']): Promise<string>
    remove(id: CustomFont['id']): Promise<void>
  }
  accounts: {
    beginMicrosoft(): Promise<ShellAccount>
    cancelMicrosoft(): Promise<void>
    addOffline(name: string): Promise<ShellAccount>
    list(): Promise<ShellAccount[]>
    logout(): Promise<void>
    setActive(id: string): Promise<ShellAccount>
    remove(id: string): Promise<void>
  }
  skins: {
    profile(): Promise<SkinProfile>
    update(input: SkinUploadInput): Promise<SkinProfile>
    catalog(query: SkinCatalogQuery): Promise<SkinCatalogResult>
    catalogDownload(id: string): Promise<SkinCatalogFile>
    readTexture(url: string): Promise<SkinCatalogFile>
  }
  profiles: {
    list(): Promise<Profile[]>
    create(input: ProfileCreateInput): Promise<Profile>
    update(id: string, patch: ProfileUpdateInput): Promise<Profile>
    remove(id: string): Promise<void>
    duplicate(id: string): Promise<Profile>
    status(id: string): Promise<ProfileInstallState>
    prepare(id: string): Promise<ProfileInstallState>
    openFolder(id: string, subfolder?: string): Promise<void>
    readLog(id: string): Promise<LogPreview>
    setDefault(id: string): Promise<void>
    importModpack(): Promise<ModpackInstallResult | null>
    importFolder(sourcePath: string): Promise<ImportedInstanceResult>
    externalLaunchers(): Promise<ExternalLauncher[]>
    externalInstances(launcher: ExternalLauncherId): Promise<ExternalLauncher['instances']>
    content(id: string): Promise<InstanceContentOverview>
    removeContent(id: string, relativePath: string): Promise<InstanceContentOverview>
    screenshots(id: string): Promise<ScreenshotEntry[]>
  }
  share: {
    export(profileId: string): Promise<ShareExport>
    preview(code: string): Promise<SharePreview>
    install(code: string): Promise<ModpackInstallResult>
  }
  versions: {
    java(force?: boolean): Promise<JavaListResult>
    loaders(kind: LoaderKind, minecraftVersion: string): Promise<LoaderVersionInfo[]>
    loaderGames(kind: LoaderKind): Promise<string[]>
    javaEnvironment(): Promise<JavaEnvironment>
    installRuntime(major: number): Promise<JavaRuntimeInfo>
  }
  game: {
    launchJava(profileId: string): Promise<void>
    launchBedrock(): Promise<void>
    stop(): Promise<void>
    state(): Promise<GameState>
  }
  bedrock: {
    status(force?: boolean): Promise<BedrockStatus>
    openStore(): Promise<void>
    openContent(): Promise<void>
    import(): Promise<{ imported: number; cancelled: boolean; message: string }>
    installDirect(paths: string[]): Promise<{ installed: number; message: string }>
    deletePack(folder: string, type: BedrockPack['type']): Promise<void>
    packs(): Promise<BedrockPack[]>
  }
  content: {
    search(query: ContentSearchQuery): Promise<ContentSearchResult>
    project(provider: ProviderId, id: string): Promise<ContentProject>
    versions(query: ContentVersionsQuery): Promise<ContentVersion[]>
    install(request: InstallContentRequest): Promise<InstallContentResult>
    installModpack(request: ModpackInstallRequest): Promise<ModpackInstallResult>
    favorites(edition?: Edition): Promise<FavoriteEntry[]>
    toggleFavorite(entry: FavoriteEntry, favorite: boolean): Promise<FavoriteEntry[]>
    curseforgeStatus(): Promise<{ configured: boolean; valid: boolean | null; message?: string }>
    saveCurseforgeKey(key: string): Promise<{ configured: boolean; valid: boolean; message?: string }>
    clearCurseforgeKey(): Promise<void>
    suggestions(edition: Edition, provider: ProviderId): Promise<SearchSuggestions>
    worlds(profileId: string): Promise<WorldEntry[]>
    installed(profileId: string): Promise<InstalledContent>
    importWorld(profileId: string, sourcePath: string, archive: boolean): Promise<WorldEntry>
  }
  mods: {
    overview(profileId: string): Promise<ModsOverview>
    toggle(profileId: string, fileName: string, enabled: boolean): Promise<ModsOverview>
    delete(profileId: string, fileName: string): Promise<ModsOverview>
    import(profileId: string): Promise<ModsOverview>
    openFolder(profileId: string): Promise<void>
    installMissing(profileId: string): Promise<ModsOverview>
  }
  downloads: {
    list(): Promise<DownloadItem[]>
    pause(id: string): Promise<void>
    resume(id: string): Promise<void>
    cancel(id: string): Promise<void>
    retry(id: string): Promise<void>
    clearHistory(): Promise<void>
  }
  news: {
    list(force?: boolean): Promise<NewsItem[]>
  }
  events: {
    onDownloads(callback: (items: DownloadItem[]) => void): () => void
    onGameState(callback: (state: GameState) => void): () => void
    onGameLog(callback: (event: GameLogEvent) => void): () => void
    onGameExit(callback: (event: GameExitEvent) => void): () => void
    onDeviceCode(callback: (info: DeviceCodeInfo) => void): () => void
    onAuthState(callback: (account: ShellAccount | null) => void): () => void
    onProfiles(callback: (profiles: Profile[]) => void): () => void
    onSettings(callback: (settings: Settings) => void): () => void
    onToast(callback: (toast: ToastPayload) => void): () => void
    onBedrock(callback: (status: BedrockStatus) => void): () => void
    onUpdate(callback: (status: UpdateStatus) => void): () => void
    onWindowMaximized(callback: (maximized: boolean) => void): () => void
  }
}

export type { ContentHit, ContentKind, ContentVersion }
