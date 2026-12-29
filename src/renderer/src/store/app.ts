import { create } from 'zustand'
import type {
  BedrockStatus,
  CrashDiagnosis,
  ContentKind,
  DeviceCodeInfo,
  DownloadItem,
  Edition,
  FavoriteEntry,
  GameState,
  GameLogEvent,
  JavaEnvironment,
  JavaListResult,
  MicrosoftStatus,
  ModpackInstallResult,
  NewsItem,
  Profile,
  ProviderId,
  Settings,
  ShellAccount,
  ToastKind,
  UpdateStatus
} from '@shared/types'

export type Page =
  | 'home'
  | 'discover'
  | 'enchantments'
  | 'project'
  | 'profiles'
  | 'skins'
  | 'instance'
  | 'downloads'
  | 'settings'

export interface Route {
  page: Page
  edition?: Edition
  section?: 'news'
  project?: { provider: ProviderId; id: string; edition?: Edition; kind?: ContentKind }
  origin?: Page
  instanceId?: string
}

export type ModalState =
  | { type: 'account' }
  | { type: 'profile'; profileId?: string; edition?: Edition; versionId?: string }
  | { type: 'install'; provider: ProviderId; projectId: string; kind: ContentKind; versionId?: string; edition?: Edition; targetProfileId?: string }
  | {
      type: 'confirm'
      title: string
      body?: string
      confirmLabel?: string
      danger?: boolean
      hold?: boolean
      onConfirm: () => Promise<void> | void
    }
  | { type: 'logs' }
  | { type: 'share'; profileId: string }
  | { type: 'code'; code?: string }
  | { type: 'crash'; profileId: string; diagnosis: CrashDiagnosis | null; code: number | null }
  | { type: 'support' }

export interface ToastItem {
  id: string
  kind: ToastKind
  title: string
  message?: string
  durationMs?: number
}

export const BOOT_STAGE_IDS = ['settings', 'profiles', 'java', 'bedrock', 'providers'] as const
export type BootStageId = (typeof BOOT_STAGE_IDS)[number]
export type BootStageStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped'

export interface BootFailure {
  stage: BootStageId
  timedOut: boolean
  detail?: string
}

const REQUIRED_STAGES: BootStageId[] = ['settings', 'profiles']
// Local checks get more time than the network check, which the user can skip.
const STAGE_TIMEOUT_MS: Record<BootStageId, number> = {
  settings: 15000,
  profiles: 15000,
  java: 8000,
  bedrock: 8000,
  providers: 5000
}

function initialBootStages(): Record<BootStageId, BootStageStatus> {
  return { settings: 'pending', profiles: 'pending', java: 'pending', bedrock: 'pending', providers: 'pending' }
}

class BootTimeoutError extends Error {}

async function runWithTimeout<T>(task: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      task,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new BootTimeoutError()), ms)
      })
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

interface AppStore {
  ready: boolean
  fatalError: string | null
  bootStages: Record<BootStageId, BootStageStatus>
  bootFailures: BootFailure[]
  settings: Settings | null
  accounts: ShellAccount[]
  activeAccount: ShellAccount | null
  profiles: Profile[]
  javaEnvironment: JavaEnvironment | null
  bedrock: BedrockStatus | null
  downloads: DownloadItem[]
  game: GameState
  gameLogs: Record<string, string[]>
  updateStatus: UpdateStatus | null
  appVersion: string
  platform: string
  microsoft: MicrosoftStatus | null
  news: NewsItem[]
  favorites: FavoriteEntry[]
  versions: JavaListResult | null
  versionsLoading: boolean
  versionsError: string | null
  route: Route
  modal: ModalState | null
  modalHistory: ModalState[]
  toasts: ToastItem[]
  deviceCode: DeviceCodeInfo | null
  authBusy: boolean
  init: () => Promise<void>
  retryBoot: () => Promise<void>
  continueOffline: () => void
  refreshAccounts: () => Promise<void>
  refreshProfiles: () => Promise<void>
  refreshSettings: () => Promise<void>
  refreshDownloads: () => Promise<void>
  refreshBedrock: (force?: boolean) => Promise<void>
  launchBedrock: () => Promise<void>
  refreshJava: () => Promise<void>
  refreshNews: (force?: boolean) => Promise<void>
  refreshFavorites: () => Promise<void>
  loadVersions: (force?: boolean) => Promise<JavaListResult | null>
  setSettings: (settings: Settings) => void
  setProfiles: (profiles: Profile[]) => void
  setAccounts: (accounts: ShellAccount[]) => void
  setActiveAccount: (account: ShellAccount | null) => void
  setDownloads: (downloads: DownloadItem[]) => void
  setGame: (game: GameState) => void
  appendGameLog: (event: GameLogEvent) => void
  setBedrock: (status: BedrockStatus) => void
  setUpdateStatus: (status: UpdateStatus) => void
  setNews: (news: NewsItem[]) => void
  setFavorites: (favorites: FavoriteEntry[]) => void
  setDeviceCode: (info: DeviceCodeInfo | null) => void
  setAuthBusy: (busy: boolean) => void
  selectedProfileId: string
  selectProfile: (id: string) => void
  navigate: (route: Route) => void
  openModal: (modal: ModalState) => void
  closeModal: () => void
  pushToast: (toast: Omit<ToastItem, 'id'>) => void
  dismissToast: (id: string) => void
  afterModpackInstalled: (result: ModpackInstallResult) => Promise<void>
}

function newId(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `toast_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  }
}

export const useApp = create<AppStore>((set, get) => {
  const setStage = (stage: BootStageId, status: BootStageStatus): void => {
    set((state) => ({ bootStages: { ...state.bootStages, [stage]: status } }))
  }

  const runStage = async (stage: BootStageId, task: () => Promise<void>): Promise<BootFailure | null> => {
    setStage(stage, 'running')
    try {
      await runWithTimeout(task(), STAGE_TIMEOUT_MS[stage])
      setStage(stage, 'done')
      return null
    } catch (error) {
      setStage(stage, 'failed')
      return {
        stage,
        timedOut: error instanceof BootTimeoutError,
        detail: error instanceof Error ? error.message : String(error)
      }
    }
  }

  const optionalTasks: Record<'java' | 'bedrock' | 'providers', () => Promise<void>> = {
    java: async () => {
      const javaEnvironment = await window.pleton.versions.javaEnvironment()
      set({ javaEnvironment })
    },
    bedrock: async () => {
      const bedrock = await window.pleton.bedrock.status()
      set({ bedrock })
    },
    providers: async () => {
      const status = await window.pleton.content.curseforgeStatus()
      if (status.configured && status.valid === false) {
        throw new Error(status.message ?? 'CurseForge validation failed.')
      }
    }
  }

  const runOptionalStages = async (stages: BootStageId[]): Promise<BootFailure[]> => {
    const failures = await Promise.all(
      stages
        .filter((stage): stage is 'java' | 'bedrock' | 'providers' => stage in optionalTasks)
        .map((stage) => runStage(stage, optionalTasks[stage]))
    )
    return failures.filter((failure): failure is BootFailure => failure !== null)
  }

  const finishBoot = (): void => {
    set({ ready: true, fatalError: null, bootFailures: [] })
    void get().refreshNews()
    void get().refreshFavorites()
  }

  return {
  ready: false,
  fatalError: null,
  bootStages: initialBootStages(),
  bootFailures: [],
  settings: null,
  accounts: [],
  activeAccount: null,
  profiles: [],
  javaEnvironment: null,
  bedrock: null,
  downloads: [],
  game: { running: false, edition: null, profileId: null, startedAt: null },
  gameLogs: {},
  updateStatus: null,
  appVersion: '',
  platform: '',
  microsoft: null,
  news: [],
  favorites: [],
  versions: null,
  versionsLoading: false,
  versionsError: null,
  route: { page: 'home' },
  modal: null,
  modalHistory: [],
  toasts: [],
  deviceCode: null,
  authBusy: false,

  init: async () => {
    set({ fatalError: null, bootFailures: [], bootStages: initialBootStages(), ready: false })
    const coreFailure = await runStage('settings', async () => {
      const core = await window.pleton.boot.core()
      set({
        settings: core.settings,
        accounts: core.accounts,
        activeAccount: core.activeAccount,
        downloads: core.downloads,
        game: core.game,
        updateStatus: core.updateStatus,
        appVersion: core.appVersion,
        platform: core.platform,
        microsoft: core.microsoft
      })
    })
    if (coreFailure) {
      set({
        fatalError: coreFailure.timedOut ? 'timeout' : coreFailure.detail ?? 'boot',
        bootFailures: [coreFailure]
      })
      return
    }
    const profilesFailure = await runStage('profiles', async () => {
      set({ profiles: await window.pleton.profiles.list() })
    })
    if (profilesFailure) {
      set({
        fatalError: profilesFailure.timedOut ? 'timeout' : profilesFailure.detail ?? 'boot',
        bootFailures: [profilesFailure]
      })
      return
    }
    const failures = await runOptionalStages(['java', 'bedrock', 'providers'])
    if (failures.length > 0) {
      set({ bootFailures: failures })
      return
    }
    finishBoot()
  },

  retryBoot: async () => {
    if (get().fatalError) {
      await get().init()
      return
    }
    const failed = get().bootFailures
      .map((failure) => failure.stage)
      .filter((stage) => !REQUIRED_STAGES.includes(stage))
    if (failed.length === 0) return
    set({ bootFailures: [] })
    set((state) => {
      const bootStages = { ...state.bootStages }
      for (const stage of failed) bootStages[stage] = 'pending'
      return { bootStages }
    })
    const failures = await runOptionalStages(failed)
    if (failures.length > 0) {
      set({ bootFailures: failures })
      return
    }
    finishBoot()
  },

  continueOffline: () => {
    const failures = get().bootFailures
    if (failures.length === 0) return
    if (failures.some((failure) => REQUIRED_STAGES.includes(failure.stage))) return
    set((state) => {
      const bootStages = { ...state.bootStages }
      for (const failure of failures) bootStages[failure.stage] = 'skipped'
      return { bootStages, bootFailures: [] }
    })
    finishBoot()
  },

  refreshAccounts: async () => {
    try {
      set({ accounts: await window.pleton.accounts.list() })
    } catch {
      /* non critical */
    }
  },
  refreshProfiles: async () => {
    try {
      set({ profiles: await window.pleton.profiles.list() })
    } catch {
      /* non critical */
    }
  },
  refreshSettings: async () => {
    try {
      const core = await window.pleton.boot.core()
      set({ settings: core.settings, activeAccount: core.activeAccount, accounts: core.accounts })
    } catch {
      /* non critical */
    }
  },
  refreshDownloads: async () => {
    try {
      set({ downloads: await window.pleton.downloads.list() })
    } catch {
      /* non critical */
    }
  },
  selectedProfileId: '',
  selectProfile: (id) => set({ selectedProfileId: id }),
  launchBedrock: async () => {
    // Checked here too because contextBridge drops the error code of the main process.
    if (!get().accounts.some((account) => account.type === 'microsoft')) {
      get().openModal({ type: 'account' })
      throw Object.assign(new Error('Microsoft account required.'), { code: 'NO_MICROSOFT_ACCOUNT' })
    }
    await window.pleton.game.launchBedrock()
  },
  refreshBedrock: async (force = false) => {
    try {
      set({ bedrock: await window.pleton.bedrock.status(force) })
    } catch {
      /* non critical */
    }
  },
  refreshJava: async () => {
    try {
      set({ javaEnvironment: await window.pleton.versions.javaEnvironment() })
    } catch {
      /* non critical */
    }
  },
  refreshNews: async (force = false) => {
    try {
      set({ news: await window.pleton.news.list(force) })
    } catch {
      /* news is optional */
    }
  },
  refreshFavorites: async () => {
    try {
      set({ favorites: await window.pleton.content.favorites() })
    } catch {
      /* non critical */
    }
  },
  loadVersions: async (force = false) => {
    const current = get().versions
    if (!force && current) return current
    if (get().versionsLoading) return current
    set({ versionsLoading: true, versionsError: null })
    try {
      const versions = await window.pleton.versions.java(force)
      set({ versions, versionsLoading: false })
      return versions
    } catch (error) {
      set({
        versionsLoading: false,
        versionsError: error instanceof Error ? error.message : String(error)
      })
      return null
    }
  },

  setSettings: (settings) => set({ settings }),
  setProfiles: (profiles) => set({ profiles }),
  setAccounts: (accounts) => set({ accounts }),
  setActiveAccount: (activeAccount) => set({ activeAccount }),
  setDownloads: (downloads) => set({ downloads }),
  setGame: (game) => set({ game }),
  appendGameLog: (event) => set((state) => {
    const current = state.gameLogs[event.profileId] ?? []
    const lines = event.lines.map((line) => `[${event.stream}] ${line}`)
    return { gameLogs: { ...state.gameLogs, [event.profileId]: [...current, ...lines].slice(-800) } }
  }),
  setBedrock: (bedrock) => set({ bedrock }),
  setUpdateStatus: (updateStatus) => set({ updateStatus }),
  setNews: (news) => set({ news }),
  setFavorites: (favorites) => set({ favorites }),
  setDeviceCode: (deviceCode) => set({ deviceCode }),
  setAuthBusy: (authBusy) => set({ authBusy }),

  navigate: (route) => set({ route }),
  openModal: (modal) => set((state) => ({
    modal,
    modalHistory: state.modal ? [...state.modalHistory, state.modal] : state.modalHistory
  })),
  closeModal: () => set((state) => ({
    modal: state.modalHistory.at(-1) ?? null,
    modalHistory: state.modalHistory.slice(0, -1)
  })),

  pushToast: (toast) => {
    const id = newId()
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }))
    const duration = toast.durationMs ?? (toast.kind === 'error' ? 7000 : 4500)
    setTimeout(() => get().dismissToast(id), duration)
  },
  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }))
  },

  afterModpackInstalled: async (result) => {
    await get().refreshProfiles()
    await get().refreshSettings()
    set({
      route: { page: 'profiles' }
    })
  }
  }
})
