import { createHash, randomUUID } from 'crypto'
import { shell } from 'electron'
import { Authflow, Titles } from 'prismarine-auth'
import type { DeviceCodeInfo, ShellAccount, SkinProfile, SkinUploadInput } from '../../shared/types'
import { microsoftLoginUrl } from '../../shared/auth'
import { EVT } from '../../shared/ipc'
import { broadcast } from '../broadcast'
import { accountsFilePath } from '../paths'
import { readJson, writeJsonAtomic } from '../util/fs'
import { AppError, errorMessage } from '../util/errors'
import { log } from '../util/logger'
import { clearAuthCache, createAuthCacheFactory } from './encryptedCache'
import { encryptionAvailable, restrictPathPermissions } from '../util/secureStorage'
import { settingsService } from './settings'
import {
  extractSkinInfo,
  fetchSkinProfile,
  uploadValidatedSkin,
  validateSkinUpload
} from './skins'

interface AccountsFile {
  version: number
  accounts: ShellAccount[]
}

/** Main-process only: contains a short-lived Minecraft access token. Never send this over IPC. */
export interface LaunchSession {
  name: string
  uuid: string
  accessToken: string
  userType: 'msa' | 'legacy'
  xuid?: string
}

interface MinecraftJavaResult {
  flow: Authflow
  token: string
  profile: {
    id?: string
    name?: string
    skins?: Array<{ id?: string; state?: string; url?: string; variant?: string }>
  }
}

const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/

function offlineUuid(name: string): string {
  return createHash('md5').update(`OfflinePlayer:${name}`, 'utf8').digest('hex')
}

class AccountService {
  private accounts: ShellAccount[] = []
  private pendingLogin: Promise<ShellAccount> | null = null
  private activeFlow: Authflow | null = null
  private cancelRequested = false

  async init(): Promise<void> {
    const data = await readJson<AccountsFile>(accountsFilePath(), { version: 1, accounts: [] })
    this.accounts = Array.isArray(data.accounts)
      ? data.accounts.filter(
          (account) => account && account.id && account.name && (account.type === 'microsoft' || account.type === 'offline')
        )
      : []
    const activeId = settingsService.get().activeAccountId
    if (activeId && !this.accounts.some((account) => account.id === activeId)) {
      await settingsService.setActiveAccount(this.accounts.find((account) => account.type === 'offline')?.id ?? null)
    }
    // Do not keep tokens for an account that is no longer in the account list.
    if (!this.accounts.some((account) => account.type === 'microsoft')) {
      await clearAuthCache()
    }
    log.info('Accounts loaded', { count: this.accounts.length })
  }

  private async persist(): Promise<void> {
    await writeJsonAtomic(accountsFilePath(), { version: 1, accounts: this.accounts })
    await restrictPathPermissions(accountsFilePath(), false)
  }

  list(): ShellAccount[] {
    return structuredClone(this.accounts)
  }

  getActive(): ShellAccount | null {
    const activeId = settingsService.get().activeAccountId
    return this.accounts.find((account) => account.id === activeId) ?? null
  }

  isLoginPending(): boolean {
    return Boolean(this.pendingLogin)
  }

  isEncryptionAvailable(): boolean {
    return encryptionAvailable()
  }

  private broadcastActive(): void {
    broadcast(EVT.authState, this.getActive())
  }

  private async setActiveInternal(id: string | null): Promise<void> {
    await settingsService.setActiveAccount(id)
    this.broadcastActive()
  }

  async addOffline(name: string): Promise<ShellAccount> {
    const trimmed = name.trim()
    if (!USERNAME_RE.test(trimmed)) {
      throw new AppError('INVALID_USERNAME', 'Username must be 3-16 characters using letters, numbers or underscores.')
    }
    const existing = this.accounts.find(
      (account) => account.type === 'offline' && account.name.toLowerCase() === trimmed.toLowerCase()
    )
    if (existing) {
      await this.setActiveInternal(existing.id)
      return structuredClone(existing)
    }
    const account: ShellAccount = {
      id: `offline_${randomUUID()}`,
      type: 'offline',
      name: trimmed,
      uuid: offlineUuid(trimmed),
      licensed: false,
      createdAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString()
    }
    this.accounts.unshift(account)
    await this.persist()
    await this.setActiveInternal(account.id)
    return structuredClone(account)
  }

  private makeFlow(
    onDeviceCode?: (info: DeviceCodeInfo) => void,
    onUnexpectedDeviceCode?: () => void
  ): Authflow {
    const cacheFactory = createAuthCacheFactory()
    return new Authflow(
      'microsoft-primary',
      cacheFactory,
      // Titles.MinecraftJava only works with the 'sisu' flow: with 'live', Xbox
      // rejects the title token request with "403 Forbidden {}".
      { flow: 'sisu', authTitle: Titles.MinecraftJava, deviceType: 'Win32', deviceVersion: '10.0' },
      (response) => {
        if (onUnexpectedDeviceCode) {
          log.warn('Microsoft refresh token expired during background token refresh')
          onUnexpectedDeviceCode()
          return
        }
        if (this.cancelRequested) return
        const info: DeviceCodeInfo = {
          userCode: response.user_code,
          verificationUri: response.verification_uri,
          expiresIn: response.expires_in,
          message: response.message
        }
        onDeviceCode?.(info)
        // Open Microsoft's sign-in page with the code prefilled so the user
        // never has to copy a device code manually.
        void shell.openExternal(microsoftLoginUrl(info)).catch((error) => {
          log.warn('Could not open the Microsoft sign-in page', { error: errorMessage(error) })
        })
      }
    )
  }

  /**
   * prismarine-auth retries its device-code flow after an error, which would
   * otherwise start a fresh code after the user has already cancelled. Guard
   * the underlying flow so retries fail immediately once cancellation is
   * requested and the pending login settles instead of polling for 15 minutes.
   */
  private installCancellationGuard(flow: Authflow): void {
    const internals = flow as unknown as {
      msa?: {
        polling?: boolean
        authDeviceCode?: (callback: (response: unknown) => void) => Promise<unknown>
      }
    }
    const msa = internals.msa
    if (!msa || typeof msa.authDeviceCode !== 'function') return
    const original = msa.authDeviceCode.bind(msa)
    msa.authDeviceCode = async (callback) => {
      if (this.cancelRequested) {
        throw new AppError('AUTH_CANCELLED', 'Microsoft sign-in was cancelled.')
      }
      return original(callback)
    }
  }

  async beginMicrosoft(): Promise<ShellAccount> {
    if (this.pendingLogin) {
      throw new AppError('AUTH_PENDING', 'A Microsoft sign-in is already in progress.')
    }
    this.cancelRequested = false
    const login = (async () => {
      // Always clear the token cache before an interactive sign-in. Stale
      // Microsoft/Xbox/Minecraft tokens from an expired or removed session
      // make prismarine-auth reuse old tokens or fail with a raw 403
      // instead of issuing a device code.
      log.info('Starting Microsoft sign-in with a clean token cache')
      await clearAuthCache()
      return this.performMicrosoftLogin()
    })()
    this.pendingLogin = login
    try {
      return await login
    } finally {
      this.pendingLogin = null
      this.activeFlow = null
    }
  }

  private async performMicrosoftLogin(): Promise<ShellAccount> {
    const flow = this.makeFlow((info) => {
      log.info('Microsoft device code generated')
      broadcast(EVT.deviceCode, info)
    })
    this.installCancellationGuard(flow)
    this.activeFlow = flow
    try {
      const result = await flow.getMinecraftJavaToken({ fetchProfile: true, fetchEntitlements: false })
      if (this.cancelRequested) throw new AppError('AUTH_CANCELLED', 'Microsoft sign-in was cancelled.')
      const profile = result.profile
      if (!profile?.id || !profile?.name) {
        throw new AppError(
          'MSA_NO_JAVA',
          'This Microsoft account does not own Minecraft: Java Edition. A valid Java Edition licence is required.'
        )
      }
      let xuid: string | undefined
      try {
        xuid = (await flow.getXboxToken()).userXUID
      } catch {
        /* profile is still usable if the XSTS lookup fails */
      }
      const existing = this.accounts.find((account) => account.type === 'microsoft' && account.uuid === profile.id)
      const account: ShellAccount = existing ?? {
        id: `msa_${profile.id}`,
        type: 'microsoft',
        name: profile.name,
        uuid: profile.id,
        licensed: true,
        createdAt: new Date().toISOString()
      }
      account.name = profile.name
      account.uuid = profile.id
      account.licensed = true
      account.xuid = xuid ?? account.xuid
      const skin = extractSkinInfo(profile)
      account.skinUrl = skin.skinUrl
      account.skinVariant = skin.variant
      account.lastUsedAt = new Date().toISOString()
      if (!existing) this.accounts.unshift(account)
      // PLETON supports one live Microsoft session at a time.
      this.accounts = this.accounts.filter(
        (entry) => entry.type !== 'microsoft' || entry.id === account.id
      )
      await this.persist()
      await this.setActiveInternal(account.id)
      log.info('Microsoft login completed', { uuid: account.uuid, licensed: true })
      return structuredClone(account)
    } catch (error) {
      if (this.cancelRequested) throw new AppError('AUTH_CANCELLED', 'Microsoft sign-in was cancelled.')
      if (error instanceof AppError) throw error
      const message = errorMessage(error)
      // Record only the name of the step that failed; never tokens or responses.
      const step = error instanceof Error ? /TokenManager\.(\w+)/.exec(error.stack ?? '')?.[1] : undefined
      log.warn('Microsoft sign-in failed', { step: step ?? 'unknown' })
      if (/does not own|404|profile/i.test(message)) {
        throw new AppError(
          'MSA_NO_JAVA',
          'This Microsoft account does not have a Minecraft: Java Edition licence, or its profile is unavailable.'
        )
      }
      if (/2148916233/.test(message)) {
        throw new AppError('MSA_NO_XBOX', 'This Microsoft account has no Xbox profile. Create one at xbox.com and try again.')
      }
      if (/2148916235/.test(message)) {
        throw new AppError('MSA_REGION', 'Xbox Live is not available in this account region.')
      }
      if (/2148916238/.test(message)) {
        throw new AppError('MSA_CHILD', 'This is a child account. An adult must add it to a Microsoft Family group first.')
      }
      throw new AppError('MSA_LOGIN_FAILED', message)
    }
  }

  async cancelMicrosoft(): Promise<void> {
    this.cancelRequested = true
    const flow = this.activeFlow
    if (flow) {
      try {
        const msa = (flow as unknown as { msa?: { polling?: boolean } }).msa
        if (msa) msa.polling = false
      } catch {
        /* best effort */
      }
    }
  }

  async setActive(id: string): Promise<ShellAccount> {
    const account = this.accounts.find((entry) => entry.id === id)
    if (!account) throw new AppError('ACCOUNT_NOT_FOUND', 'Account not found.')
    account.lastUsedAt = new Date().toISOString()
    await this.persist()
    await this.setActiveInternal(account.id)
    return structuredClone(account)
  }

  hasMicrosoftAccount(): boolean {
    return this.accounts.some((account) => account.type === 'microsoft')
  }

  async logout(): Promise<void> {
    await clearAuthCache()
    this.accounts = this.accounts.filter((account) => account.type !== 'microsoft')
    await this.persist()
    const offline = this.accounts.find((account) => account.type === 'offline')
    await this.setActiveInternal(offline?.id ?? null)
    log.info('Microsoft session closed')
  }

  async remove(id: string): Promise<void> {
    const account = this.accounts.find((entry) => entry.id === id)
    if (!account) return
    if (account.type === 'microsoft') {
      await clearAuthCache()
      this.accounts = this.accounts.filter((entry) => entry.type !== 'microsoft')
    } else {
      this.accounts = this.accounts.filter((entry) => entry.id !== id)
    }
    await this.persist()
    if (settingsService.get().activeAccountId === id) {
      const next = this.accounts.find((entry) => entry.type === 'offline') ?? this.accounts[0]
      await this.setActiveInternal(next?.id ?? null)
    } else {
      this.broadcastActive()
    }
  }

  private async getMicrosoftJavaResult(fetchProfile: boolean): Promise<MinecraftJavaResult> {
    let rejectNeedsLogin: ((error: Error) => void) | null = null
    const needsLogin = new Promise<never>((_, reject) => {
      rejectNeedsLogin = reject
    })
    let flowRef: Authflow | null = null
    const flow = this.makeFlow(undefined, () => {
      // The cached refresh token is no longer valid. Drop the stale cache so
      // the next sign-in starts clean and does not reuse expired tokens.
      void clearAuthCache()
      rejectNeedsLogin?.(
        new AppError('MSA_SESSION_EXPIRED', 'The Microsoft session has expired. Sign in again to continue.')
      )
      try {
        const msa = (flowRef as unknown as { msa?: { polling?: boolean } } | null)?.msa
        if (msa) msa.polling = false
      } catch {
        /* best effort */
      }
    })
    flowRef = flow
    const tokenPromise = flow.getMinecraftJavaToken({
      fetchProfile,
      fetchEntitlements: false
    })
    tokenPromise.catch(() => undefined)
    try {
      const result = await Promise.race([tokenPromise, needsLogin])
      if (!result.token) {
        throw new AppError('MSA_SESSION_EXPIRED', 'The Microsoft session has expired. Sign in again to continue.')
      }
      return {
        flow,
        token: result.token,
        profile: (result.profile ?? {}) as MinecraftJavaResult['profile']
      }
    } catch (error) {
      if (error instanceof AppError) throw error
      throw new AppError('MSA_SESSION_EXPIRED', `Microsoft session could not be refreshed: ${errorMessage(error)}`)
    }
  }

  private requireSkinAccount(): ShellAccount {
    const active = this.getActive()
    if (!active || active.type !== 'microsoft') {
      throw new AppError(
        'SKIN_ACCOUNT_REQUIRED',
        'Sign in with a Microsoft account that owns Minecraft: Java Edition to change your skin.'
      )
    }
    return active
  }

  private async applySkinProfile(accountId: string, profile: SkinProfile): Promise<void> {
    const account = this.accounts.find((entry) => entry.id === accountId)
    if (!account) return
    const nextName = profile.name || account.name
    const nextUrl = profile.skinUrl ?? undefined
    const nextVariant = profile.variant ?? undefined
    if (
      account.name === nextName &&
      account.skinUrl === nextUrl &&
      account.skinVariant === nextVariant
    ) {
      return
    }
    account.name = nextName
    account.skinUrl = nextUrl
    account.skinVariant = nextVariant
    await this.persist()
    this.broadcastActive()
  }

  async getSkinProfile(): Promise<SkinProfile> {
    const active = this.requireSkinAccount()
    const { token } = await this.getMicrosoftJavaResult(false)
    const profile = await fetchSkinProfile(token)
    await this.applySkinProfile(active.id, profile)
    return profile
  }

  async updateSkin(input: SkinUploadInput): Promise<SkinProfile> {
    const active = this.requireSkinAccount()
    const upload = validateSkinUpload(input)
    const { token } = await this.getMicrosoftJavaResult(false)
    const profile = await uploadValidatedSkin(token, upload)
    await this.applySkinProfile(active.id, profile)
    log.info('Minecraft skin updated', {
      account: active.id,
      variant: upload.variant,
      width: upload.width,
      height: upload.height
    })
    return profile
  }

  async getLaunchSession(): Promise<LaunchSession> {
    const active = this.getActive()
    if (!active) {
      throw new AppError('NO_ACCOUNT', 'Select an account before launching Minecraft.')
    }
    if (active.type === 'offline') {
      return {
        name: active.name,
        uuid: active.uuid ?? offlineUuid(active.name),
        accessToken: randomUUID().replace(/-/g, ''),
        userType: 'legacy'
      }
    }

    const { flow, token, profile } = await this.getMicrosoftJavaResult(true)
    if (!profile.id || !profile.name) {
      throw new AppError('MSA_NO_JAVA', 'This account no longer has access to Minecraft: Java Edition.')
    }
    let xuid = active.xuid
    try {
      const xbox = await flow.getXboxToken()
      if (xbox?.userXUID) xuid = xbox.userXUID
    } catch {
      /* the Java token is enough to launch; XUID is optional */
    }
    return {
      name: profile.name,
      uuid: profile.id,
      accessToken: token,
      userType: 'msa',
      xuid
    }
  }

  dispose(): void {
    this.cancelRequested = true
  }
}

export const accountService = new AccountService()
export { offlineUuid, USERNAME_RE }
