import { app } from 'electron'
import { join } from 'path'

export function configDir(): string {
  return app.getPath('userData')
}

export function defaultDataRoot(): string {
  return join(app.getPath('appData'), 'PLETON', 'data')
}

export function javaRoot(dataRoot: string): string {
  return join(dataRoot, 'java')
}

export function instancesRoot(dataRoot: string): string {
  return join(dataRoot, 'instances')
}

export function profileDir(dataRoot: string, id: string): string {
  return join(instancesRoot(dataRoot), id)
}

export function profileGameDir(dataRoot: string, id: string): string {
  return join(profileDir(dataRoot, id), 'game')
}

export function profileFilePath(dataRoot: string, id: string): string {
  return join(profileDir(dataRoot, id), 'profile.json')
}

export function runtimesRoot(dataRoot: string): string {
  return join(dataRoot, 'runtimes')
}

export function cacheRoot(dataRoot: string): string {
  return join(dataRoot, 'cache')
}

export function downloadsRoot(dataRoot: string): string {
  return join(dataRoot, 'cache', 'downloads')
}

export function modpacksCacheRoot(dataRoot: string): string {
  return join(dataRoot, 'cache', 'modpacks')
}

export function bedrockStagingRoot(dataRoot: string): string {
  return join(dataRoot, 'bedrock-staging')
}

export function authCacheDir(): string {
  return join(configDir(), 'auth')
}

export function accountsFilePath(): string {
  return join(configDir(), 'accounts.json')
}

export function favoritesFilePath(): string {
  return join(configDir(), 'favorites.json')
}

export function downloadHistoryFilePath(): string {
  return join(configDir(), 'download-history.json')
}

export function settingsFilePath(): string {
  return join(configDir(), 'settings.json')
}

export function krillionFilePath(): string {
  return join(configDir(), 'krillion.json')
}

export function secretsFilePath(): string {
  return join(configDir(), 'secrets.bin')
}

export function trashRoot(dataRoot: string): string {
  return join(dataRoot, 'trash')
}
