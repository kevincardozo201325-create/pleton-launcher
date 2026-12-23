import { create } from 'zustand'
import type {
  BedrockStatus,
  Bootstrap,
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

export interface ToastItem {
  id: string
  kind: ToastKind
  title: string
  message?: string
  durationMs?: number
}

interface AppStore {
  ready: boolean
  fatalError: string | null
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

export const useApp = create<AppStore>((set, get) => ({
  ready: false,
  fatalError: null,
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
    set({ fatalError: null })
    try {
      const boot: Bootstrap = await window.pleton.bootstrap()
      set({
        ready: true,
        settings: boot.settings,
        accounts: boot.accounts,
        activeAccount: boot.activeAccount,
        profiles: boot.profiles,
        javaEnvironment: boot.javaEnvironment,
        bedrock: boot.bedrock,
        downloads: boot.downloads,
        game: boot.game,
        updateStatus: boot.updateStatus,
        appVersion: boot.appVersion,
        platform: boot.platform,
        microsoft: boot.microsoft,
      })
      void get().refreshNews()
      void get().refreshFavorites()
    } catch (error) {
      set({
        ready: true,
        fatalError: error instanceof Error ? error.message : String(error)
      })
    }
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
      const boot = await window.pleton.bootstrap()
      set({ settings: boot.settings, activeAccount: boot.activeAccount, accounts: boot.accounts })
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
}))
