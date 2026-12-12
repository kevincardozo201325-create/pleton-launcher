/*
 * Security helpers for credential storage.
 *
 * PLETON never receives or stores the user's Microsoft password: sign-in
 * happens on Microsoft's website. The only secrets kept by the launcher are
 * short-lived OAuth/session tokens and the optional CurseForge API key.
 *
 * Tokens and keys are encrypted with Electron safeStorage (DPAPI on Windows).
 * If the OS cannot provide secure encryption, callers keep them in memory
 * only. On top of that, the launcher configuration directory is restricted to
 * the current OS user so other local accounts cannot read even the encrypted
 * files or account metadata.
 */
import { execFile } from 'child_process'
import { chmod, mkdir } from 'fs/promises'
import { join } from 'path'
import { promisify } from 'util'
import { safeStorage } from 'electron'
import { authCacheDir, configDir } from '../paths'
import { pathExists } from './fs'
import { errorMessage } from './errors'
import { log } from './logger'

const execFileAsync = promisify(execFile)
const windowsSystem32 =
  process.platform === 'win32'
    ? join(process.env.SystemRoot ?? process.env.WINDIR ?? 'C:\\Windows', 'System32')
    : ''
let principalPromise: Promise<string | null> | undefined

/**
 * Returns true only when safeStorage is actually protecting data. On Linux,
 * Electron can fall back to "basic_text" (a fixed key) when no keyring is
 * available; that is not secure enough for session tokens.
 */
export function encryptionAvailable(): boolean {
  try {
    if (!safeStorage.isEncryptionAvailable()) return false
    if (process.platform === 'linux') {
      const backend = (
        safeStorage as unknown as { getSelectedStorageBackend?: () => string }
      ).getSelectedStorageBackend?.()
      if (backend === 'basic_text') return false
    }
    return true
  } catch {
    return false
  }
}

function currentWindowsPrincipal(): Promise<string | null> {
  if (process.platform !== 'win32') return Promise.resolve(null)
  if (!principalPromise) {
    principalPromise = (async () => {
      try {
        const { stdout } = await execFileAsync(
          join(windowsSystem32, 'whoami.exe'),
          ['/user', '/fo', 'csv', '/nh'],
          { windowsHide: true, timeout: 5000 }
        )
        // Example: "DESKTOP\name","S-1-5-21-..."
        const sid = stdout.match(/"(S-\d+(?:-\d+)+)"/)?.[1]
        if (sid) return `*${sid}`
      } catch {
        /* fall back to the account name below */
      }
      const username = process.env.USERNAME
      if (!username) return null
      return process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\${username}` : username
    })()
  }
  return principalPromise
}

/**
 * Remove inherited access and grant the current user (plus SYSTEM and local
 * Administrators) full control. Called only on files we own; errors are
 * non-fatal because some filesystems (e.g. FAT) do not support ACLs.
 */
async function restrictWindows(path: string, directory: boolean): Promise<void> {
  const principal = await currentWindowsPrincipal()
  if (!principal) return
  const suffix = directory ? ':(OI)(CI)F' : ':F'
  await execFileAsync(
    join(windowsSystem32, 'icacls.exe'),
    [
      path,
      '/inheritance:r',
      '/grant:r',
      `${principal}${suffix}`,
      `*S-1-5-18${suffix}`,
      `*S-1-5-32-544${suffix}`,
      '/C',
      '/Q'
    ],
    { windowsHide: true, timeout: 15000 }
  )
}

export async function restrictPathPermissions(path: string, directory: boolean): Promise<void> {
  if (!(await pathExists(path))) return
  try {
    if (process.platform === 'win32') await restrictWindows(path, directory)
    else await chmod(path, directory ? 0o700 : 0o600)
  } catch (error) {
    log.warn('Could not restrict permissions for a sensitive PLETON path', {
      error: errorMessage(error)
    })
  }
}

/**
 * Defense-in-depth: keep the launcher config, auth cache, account metadata and
 * local secrets readable only by the current user. This does not replace OS
 * encryption; it protects against other local Windows users.
 */
export async function hardenSensitiveStorage(): Promise<void> {
  try {
    await mkdir(configDir(), { recursive: true })
    // Changing the parent DACL propagates to existing children, while new
    // files inherit it. Restricting the auth directory explicitly also covers
    // installations where it was created before this update.
    await restrictPathPermissions(configDir(), true)
    await restrictPathPermissions(authCacheDir(), true)
  } catch (error) {
    log.warn('Could not harden PLETON storage permissions', { error: errorMessage(error) })
  }
}
