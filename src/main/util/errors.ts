export class AppError extends Error {
  readonly code: string
  readonly details?: unknown
  constructor(code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.details = details
  }
}

export function toAppError(error: unknown, fallbackCode = 'UNKNOWN', fallbackMessage = 'Something went wrong'): AppError {
  if (error instanceof AppError) return error
  if (error instanceof Error) {
    const message = error.message || fallbackMessage
    let code = fallbackCode
    if (/ENOENT/.test(message)) code = 'FILE_NOT_FOUND'
    else if (/EACCES|EPERM/.test(message)) code = 'ACCESS_DENIED'
    else if (/ETIMEDOUT|timeout/i.test(message)) code = 'TIMEOUT'
    else if (/ENOTFOUND|ECONNREFUSED|fetch failed/i.test(message)) code = 'NETWORK'
    else if (/404/.test(message)) code = 'NOT_FOUND'
    else if (/403/.test(message)) code = 'FORBIDDEN'
    else if (/401/.test(message)) code = 'UNAUTHORIZED'
    return new AppError(code, message, error.stack)
  }
  return new AppError(fallbackCode, fallbackMessage, error)
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
}
