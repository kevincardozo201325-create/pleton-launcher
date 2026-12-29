/* PLETON shared domain types. Used by main, preload and renderer. */

export type Edition = 'java' | 'bedrock'
export type ProviderId = 'modrinth' | 'curseforge'
export type LoaderKind = 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt'
export type ThemeId = 'light' | 'dark'
export const BUILTIN_FONT_IDS = [
  'pleton', 'inter', 'segoe', 'mono', 'space-grotesk', 'manrope', 'outfit', 'jetbrains-mono', 'roboto-slab'
] as const
export type BuiltinFontId = (typeof BUILTIN_FONT_IDS)[number]
export type FontId = BuiltinFontId | `custom:${string}`
export type CustomFontFormat = 'ttf' | 'otf' | 'woff' | 'woff2'
export interface CustomFont {
  id: `custom:${string}`
  name: string
  format: CustomFontFormat
}
export type Locale = 'es' | 'en'

export type ContentKind =
  | 'mod'
  | 'modpack'
  | 'datapack'
  | 'resourcepack'
  | 'shader'
  | 'addon'
  | 'behaviorpack'
  | 'map'
  | 'skin'

export type AccountType = 'microsoft' | 'offline'
export type SkinVariant = 'classic' | 'slim'

/**
 * Account metadata only. This object is persisted as plain JSON and sent to the
 * renderer, so never add Microsoft passwords, OAuth tokens or refresh tokens.
 * Session tokens stay in the encrypted cache and in the main process only.
 */
export interface ShellAccount {
  id: string
  type: AccountType
  name: string
  uuid?: string
  skinUrl?: string
  skinVariant?: SkinVariant
  xuid?: string
  licensed?: boolean
  createdAt: string
  lastUsedAt?: string
}

export interface SkinProfile {
  id: string
  name: string
  skinUrl: string | null
  variant: SkinVariant | null
}

export interface SkinUploadInput {
  fileName: string
  dataBase64: string
  variant: SkinVariant
}

export type SkinCatalogArms = 'classic' | 'slim'
export type SkinCatalogCategory = 'girls' | 'boys' | 'characters' | 'creatures'
export type SkinCatalogSort = 'new' | 'popular' | 'downloads'

export interface SkinCatalogQuery {
  query?: string
  arms?: SkinCatalogArms
  category?: SkinCatalogCategory
  sort?: SkinCatalogSort
  page?: number
  per?: number
}

export interface SkinCatalogItem {
  id: string
  name: string
  by: string | null
  picture: string
  arms: SkinCatalogArms
  license: string | null
  page: string | null
}

export interface SkinCatalogResult {
  items: SkinCatalogItem[]
  page: number
  pages: number
  total: number
  credit: { text: string; url: string }
}

export interface SkinCatalogFile {
  dataBase64: string
  width: number
  height: number
  sizeBytes: number
}

export interface MicrosoftStatus {
  available: boolean
  encryptionAvailable: boolean
  clientId: string
  pending: boolean
}

export interface DeviceCodeInfo {
  userCode: string
  verificationUri: string
  expiresIn: number
  message: string
}

export interface Settings {
  version: number
  onboarded: boolean
  locale: Locale
  theme: ThemeId
  fontFamily: FontId
  animations: boolean
  mascot: boolean
  editions: { java: boolean; bedrock: boolean }
  dataRoot: string
  defaultEdition: Edition
  activeAccountId: string | null
  defaultProfileId: string | null
  java: {
    defaultMemoryMb: number
    defaultJvmArgs: string
    defaultJavaPath: string | null
    resolution: { width: number; height: number; fullscreen: boolean }
    closeLauncherOnPlay: boolean
    showSnapshots: boolean
  }
  downloads: { concurrency: number }
  updates: { enabled: boolean }
  curseforge: { enabled: boolean }
  advanced: { useSystemJava: boolean }
}

export interface Resolution {
  width: number
  height: number
  fullscreen: boolean
}

export interface JavaProfileData {
  versionId: string
  resolvedVersionId?: string
  loader: LoaderKind
  loaderVersion?: string
  memoryMb: number
  /** The player fixed memoryMb; otherwise the launcher picks it. */
  memoryManual?: boolean
  minMemoryMb?: number
  jvmArgs: string
  resolution: Resolution
  javaPath?: string
}

export interface BedrockProfileData {
  packageFamilyName?: string
  note?: string
}

export interface Profile {
  id: string
  name: string
  edition: Edition
  icon: string | null
  /** The source of the displayed icon, supplied when the profile is loaded. */
  iconSource?: 'custom' | 'mod'
  createdAt: string
  updatedAt: string
  lastPlayedAt: string | null
  playCount: number
  playTimeMs: number
  java?: JavaProfileData
  bedrock?: BedrockProfileData
}

export interface ProfileInstallState {
  edition: Edition
  baseVersionInstalled: boolean
  loaderInstalled: boolean
  assetsReady: boolean
  javaReady: boolean
  ready: boolean
  missing: string[]
  runtimePath?: string | null
  resolvedVersionId?: string | null
}

export interface JavaVersionInfo {
  id: string
  type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha' | string
  releaseTime: string
  url?: string
  sha1?: string
}

export interface VersionManifest {
  latest: { release: string; snapshot: string }
  versions: JavaVersionInfo[]
  fetchedAt: number
}

export interface LoaderVersionInfo {
  kind: LoaderKind
  version: string
  label?: string
  stable: boolean
  minecraftVersion: string
}

export interface JavaRuntimeInfo {
  major: number
  path: string
  version: string
  vendor: string
  source: 'managed' | 'system' | 'custom'
}

export interface JavaEnvironment {
  runtimes: JavaRuntimeInfo[]
  managedRuntimes: Array<{ major: number; path: string; version: string }>
  detected: boolean
  totalMemoryMb: number
  recommendedMemoryMb: number
}

export interface BedrockStatus {
  installed: boolean
  running: boolean
  packageName?: string
  version?: string
  packageFamilyName?: string
  installLocation?: string
  contentPath?: string | null
  contentReady: boolean
  storeProductId: string
  packs: BedrockPack[]
  checkedAt: number
  error?: string
}

export interface BedrockPack {
  id: string
  name: string
  description: string
  version: string
  uuid: string
  folder: string
  type: 'resource' | 'behavior' | 'unknown'
  iconDataUrl?: string | null
  sizeBytes?: number
  installedAt?: string
}

export type DownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'installing'

export type DownloadKind = 'content' | 'modpack' | 'runtime' | 'game' | 'loader' | 'other'

export interface DownloadItem {
  id: string
  title: string
  subtitle?: string
  provider?: ProviderId | 'pleton'
  kind: DownloadKind
  status: DownloadStatus
  progress: number
  downloadedBytes: number
  totalBytes: number
  speedBps: number
  etaSeconds: number | null
  resumable: boolean
  indeterminate: boolean
  destination?: string
  error?: string | null
  createdAt: number
  completedAt?: number | null
  batchId?: string
  batchTitle?: string
  stage?: string
  iconUrl?: string
  meta?: Record<string, unknown>
}

export interface ContentSearchQuery {
  provider: ProviderId
  edition: Edition
  kind: ContentKind | 'all'
  query: string
  gameVersion?: string | null
  loader?: LoaderKind | null
  sort: 'relevance' | 'downloads' | 'newest' | 'updated'
  offset: number
  limit: number
}

export interface ContentHit {
  provider: ProviderId
  id: string
  slug: string
  title: string
  author: string
  description: string
  iconUrl: string | null
  downloads: number
  follows?: number
  categories: string[]
  gameVersions: string[]
  loaders?: string[]
  kind: ContentKind
  projectType: string
  dateModified: string
  url: string
}

export interface ContentSearchResult {
  hits: ContentHit[]
  total: number
  offset: number
  limit: number
  provider: ProviderId
  edition: Edition
  suggestedVersions?: string[]
}

export interface ContentGalleryImage {
  url: string
  title?: string
  featured?: boolean
}

export interface ContentProject extends ContentHit {
  body: string
  bodyFormat: 'markdown' | 'html' | 'text'
  gallery: ContentGalleryImage[]
  published: string
  updated: string
  license: string
  sourceUrl?: string
  issuesUrl?: string
  wikiUrl?: string
  discordUrl?: string
  clientSide?: string
  serverSide?: string
}

export interface ContentDependency {
  provider: ProviderId
  projectId?: string
  versionId?: string
  fileName?: string
  type: 'required' | 'optional' | 'incompatible' | 'embedded' | 'unknown'
  title?: string
}

export interface ContentVersion {
  provider: ProviderId
  id: string
  projectId: string
  name: string
  versionNumber: string
  gameVersions: string[]
  loaders: string[]
  datePublished: string
  channel: string
  fileName: string
  fileSize: number
  downloadUrl: string | null
  websiteUrl?: string
  sha1?: string
  sha512?: string
  dependencies: ContentDependency[]
  kind: ContentKind
  isPrimary?: boolean
}

export interface ContentVersionsQuery {
  provider: ProviderId
  projectId: string
  edition: Edition
  gameVersion?: string | null
  loader?: LoaderKind | null
  kind?: ContentKind
}

export interface InstallContentRequest {
  provider: ProviderId
  projectId: string
  versionId?: string
  profileId: string
  kind: ContentKind
  worldFolder?: string | null
  installDependencies?: boolean
}

export interface InstallContentResult {
  installed: Array<{ title: string; fileName: string; path: string; versionNumber?: string }>
  skipped: Array<{ title: string; reason: string }>
  needsRestart: boolean
  profileId: string
}

export interface ModpackInstallRequest {
  provider: ProviderId
  projectId: string
  versionId?: string
  name: string
  memoryMb?: number
}

export interface ModpackInstallResult {
  profileId: string
  profileName: string
  fileCount: number
  skipped: number
  warnings: string[]
}

export interface ImportedInstanceResult {
  profileId: string
  profileName: string
  source: string
}

export type ExternalLauncherId = 'kindyr' | 'minecraft' | 'modrinth' | 'curseforge' | 'prism' | 'multimc' | 'gdlauncher' | 'atlauncher' | 'technic'

export interface ExternalLauncherInstance {
  id: string
  name: string
  path: string
}

export interface ExternalLauncher {
  id: ExternalLauncherId
  name: string
  installed: boolean
  instances: ExternalLauncherInstance[]
}

export interface InstalledContentEntry {
  fileName: string
  relativePath: string
  title?: string
  description?: string
  author?: string
  iconDataUrl?: string | null
  iconUrl?: string | null
  versionNumber?: string
}

export interface InstanceContentOverview {
  mods: string[]
  datapacks: InstalledContentEntry[]
  resourcepacks: InstalledContentEntry[]
  shaders: InstalledContentEntry[]
}

export interface FavoriteEntry {
  provider: ProviderId
  id: string
  title: string
  description: string
  iconUrl: string | null
  kind: ContentKind
  edition: Edition
  addedAt: number
}

/** Project ids already in an instance; datapacks are kept apart by world folder. */
export interface InstalledContent {
  ids: string[]
  worlds: Record<string, string[]>
}

export interface InstalledModMeta {
  provider: ProviderId
  projectId?: string
  versionId?: string
  title?: string
  versionNumber?: string
  iconUrl?: string
  downloads?: number
  requiredDependencies?: Array<{ provider: ProviderId; projectId?: string; versionId?: string; title?: string }>
  incompatible?: Array<{ provider: ProviderId; projectId?: string; title?: string }>
}

export interface InstalledMod {
  fileName: string
  enabled: boolean
  sizeBytes: number
  modifiedAt: number
  name: string
  iconDataUrl?: string | null
  modId: string | null
  version: string | null
  authors: string[]
  description: string
  loaderHint: 'fabric' | 'quilt' | 'forge' | 'neoforge' | 'unknown'
  incompatibility: string | null
  dependencies: Array<{ id: string; mandatory: boolean; installed: boolean }>
  meta?: InstalledModMeta | null
}

export interface ModsOverview {
  mods: InstalledMod[]
  missingDependencies: Array<{ modName: string; dependencyId: string; mandatory: boolean }>
  incompatibilities: Array<{ a: string; b: string; reason: string }>
  modsPath: string
  loader: LoaderKind
}

export interface NewsItem {
  id: string
  title: string
  category: string
  date: string
  text: string
  imageUrl: string | null
  link: string | null
  editionTags: string[]
}

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error' | 'unconfigured'
  version?: string
  availableVersion?: string
  releaseUrl?: string
  progress?: number
  message?: string
}

export interface Bootstrap {
  settings: Settings
  accounts: ShellAccount[]
  activeAccount: ShellAccount | null
  profiles: Profile[]
  appVersion: string
  platform: string
  dataRoot: string
  microsoft: MicrosoftStatus
  curseforge: { configured: boolean }
  javaEnvironment: JavaEnvironment
  bedrock: BedrockStatus
  downloads: DownloadItem[]
  game: GameState
  updateStatus: UpdateStatus
}

/** Local data already loaded in the main process when the boot window opens. */
export interface BootCore {
  settings: Settings
  accounts: ShellAccount[]
  activeAccount: ShellAccount | null
  appVersion: string
  platform: string
  dataRoot: string
  microsoft: MicrosoftStatus
  downloads: DownloadItem[]
  game: GameState
  updateStatus: UpdateStatus
}

export interface GameState {
  running: boolean
  edition: Edition | null
  profileId: string | null
  profileName?: string
  startedAt: number | null
  pid?: number | null
}

export interface GameLogEvent {
  profileId: string
  edition: Edition
  lines: string[]
  stream: 'stdout' | 'stderr' | 'system'
}

export interface GameExitEvent {
  profileId: string
  edition: Edition
  code: number | null
  crashed: boolean
  logPath: string | null
  diagnosis?: CrashDiagnosis | null
}

export type CrashCode =
  | 'memory' | 'memoryReserve' | 'javaVersion' | 'missingDependency' | 'duplicateMods'
  | 'graphics' | 'modConflict' | 'incompatibleMods'

export interface CrashDiagnosis {
  code: CrashCode
  detail: string[]
}

export interface ShareExport {
  code: string
  name: string
  included: number
  missing: string[]
}

export interface SharePreview {
  name: string
  minecraft: string
  loader: LoaderKind
  files: Array<{ title: string; kind: 'mod' | 'resourcepack' | 'shader' }>
  unavailable: number
  omitted: string[]
}

export type ToastKind = 'success' | 'error' | 'info' | 'warning'

export interface ToastPayload {
  kind: ToastKind
  title: string
  message?: string
  durationMs?: number
  titleKey?: string
  messageKey?: string
  params?: Record<string, string | number>
}

export interface AppErrorPayload {
  code: string
  message: string
  details?: unknown
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: AppErrorPayload }

export interface ProfileCreateInput {
  name: string
  edition: Edition
  iconDataUrl?: string | null
  java?: {
    versionId: string
    loader: LoaderKind
    loaderVersion?: string
    memoryMb?: number
    jvmArgs?: string
    resolution?: Resolution
    javaPath?: string
  }
}

export interface ProfileUpdateInput {
  name?: string
  iconDataUrl?: string | null
  java?: Partial<JavaProfileData>
  bedrock?: Partial<BedrockProfileData>
}

export interface JavaListResult {
  manifest: VersionManifest
  installedVersions: string[]
  installedProfiles: Array<{ id: string; name: string; versionId: string; loader: LoaderKind }>
}

export interface DirectoryChoice {
  path: string | null
}

export interface FileChoice {
  paths: string[]
}

export interface WorldEntry {
  folder: string
  name: string
  path: string
  lastModified: number
}

export interface ScreenshotEntry {
  name: string
  path: string
  modifiedAt: number
  size: number
  dataUrl: string
}

export interface ContentProviderStatus {
  modrinth: { available: true }
  curseforge: { configured: boolean; valid: boolean | null; message?: string }
}

export interface SearchSuggestions {
  javaVersions: string[]
  bedrockVersions: string[]
}

export interface SettingsPatch {
  locale?: Locale
  theme?: ThemeId
  fontFamily?: FontId
  animations?: boolean
  mascot?: boolean
  editions?: { java: boolean; bedrock: boolean }
  defaultEdition?: Edition
  dataRoot?: string
  java?: Partial<Settings['java']>
  downloads?: Partial<Settings['downloads']>
  updates?: Partial<Settings['updates']>
  curseforge?: Partial<Settings['curseforge']>
  advanced?: Partial<Settings['advanced']>
}

export interface ResetOptions {
  resetAppearance: boolean
  resetJava: boolean
  resetDownloads: boolean
  resetUpdates: boolean
}

export interface LogPreview {
  path: string
  content: string
}
