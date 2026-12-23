import type { TFunction } from './i18n'

const CODES: Record<string, string> = {
  GAME_RUNNING: 'errors.gameRunning',
  NO_ACCOUNT: 'errors.noAccount',
  NO_MICROSOFT_ACCOUNT: 'errors.noMicrosoftAccount',
  MSA_SESSION_EXPIRED: 'errors.msaSessionExpired',
  MSA_NO_JAVA: 'errors.msaNoJava',
  MSA_NO_XBOX: 'errors.msaNoXbox',
  MSA_REGION: 'errors.msaRegion',
  MSA_CHILD: 'errors.msaChild',
  MSA_LOGIN_FAILED: 'errors.msaLoginFailed',
  AUTH_CANCELLED: 'errors.authCancelled',
  AUTH_PENDING: 'errors.authPending',
  CF_NO_KEY: 'errors.cfNoKey',
  CF_KEY_INVALID: 'errors.cfKeyInvalid',
  BEDROCK_NOT_INSTALLED: 'errors.bedrockNotInstalled',
  BEDROCK_LAUNCH_FAILED: 'errors.bedrockLaunchFailed',
  PROFILE_REQUIRED: 'errors.profileRequired',
  WORLD_REQUIRED: 'errors.worldRequired',
  DOWNLOAD_UNAVAILABLE: 'errors.downloadUnavailable',
  NETWORK: 'errors.network',
  TIMEOUT: 'errors.timeout',
  FILE_NOT_FOUND: 'errors.fileNotFound',
  ACCESS_DENIED: 'errors.accessDenied',
  JAVA_MISSING: 'errors.javaMissing',
  JAVA_TOO_OLD: 'errors.javaTooOld',
  JAVA_INVALID: 'errors.javaInvalid',
  INSTALL_INCOMPLETE: 'errors.installIncomplete',
  PROFILE_NOT_READY: 'errors.profileNotReady',
  NOT_JAVA_PROFILE: 'errors.notJavaProfile',
  INVALID_PATH: 'errors.invalidPath',
  INVALID_URL: 'errors.invalidPath',
  MAP_INVALID: 'errors.mapInvalid',
  MODPACK_INVALID: 'errors.modpackInvalid',
  MODPACK_FILE_INVALID: 'errors.modpackInvalid',
  DOWNLOAD_FAILED: 'errors.downloadFailed',
  INVALID_USERNAME: 'errors.invalidUsername',
  SKIN_ACCOUNT_REQUIRED: 'errors.skinAccountRequired',
  SKIN_FILE_INVALID: 'errors.skinFileInvalid',
  SKIN_DIMENSIONS_INVALID: 'errors.skinDimensionsInvalid',
  SKIN_FILE_TOO_LARGE: 'errors.skinFileTooLarge',
  SKIN_PROFILE_FAILED: 'errors.skinProfileFailed',
  SKIN_UPLOAD_FAILED: 'errors.skinUploadFailed',
  SKIN_RATE_LIMITED: 'errors.skinRateLimited',
  SKIN_COMPOSE_FAILED: 'errors.skinComposeFailed',
  SKIN_CATALOG_FILE_FAILED: 'errors.skinCatalogFileFailed',
  FONT_INVALID: 'settings.fontInvalid',
  FONT_NOT_FOUND: 'settings.fontLoadError'
}

export function errorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code
    return typeof code === 'string' ? code : undefined
  }
  return undefined
}

export function friendlyError(error: unknown, t: TFunction): string {
  const code = errorCode(error)
  if (code && CODES[code]) return t(CODES[code])
  if (error instanceof Error && error.message) return error.message
  if (typeof error === 'string' && error) return error
  return t('errors.unknown')
}
