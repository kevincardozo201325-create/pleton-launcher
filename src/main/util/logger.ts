import { app } from 'electron'
import { appendFile, mkdir, rename, stat, readFile } from 'fs/promises'
import { join } from 'path'
import { errorMessage } from './errors'

let logDir = ''
let logFile = ''
let consoleBroken = false
const MAX_LOG_BYTES = 4 * 1024 * 1024

function safeConsole(level: 'log' | 'warn' | 'error', line: string): void {
  if (consoleBroken) return
  try {
    console[level](line)
  } catch {
    // A detached or closed stdout pipe must never take the launcher down.
    consoleBroken = true
  }
}

function redact(value: string): string {
  return value
    .replace(/(access[_-]?token["'=:\s]+)[A-Za-z0-9._~+/=-]{20,}/gi, '$1[redacted]')
    .replace(/(refresh[_-]?token["'=:\s]+)[A-Za-z0-9._~+/=-]{20,}/gi, '$1[redacted]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{20,}/gi, '$1[redacted]')
    .replace(/(x-api-key["'=:\s]+)[^\s"']+/gi, '$1[redacted]')
}

export async function initLogger(): Promise<void> {
  process.stdout.on('error', () => {
    consoleBroken = true
  })
  process.stderr.on('error', () => {
    consoleBroken = true
  })
  logDir = join(app.getPath('userData'), 'logs')
  logFile = join(logDir, 'pleton.log')
  await mkdir(logDir, { recursive: true }).catch(() => undefined)
  try {
    const info = await stat(logFile)
    if (info.size > MAX_LOG_BYTES) {
      await rename(logFile, join(logDir, `pleton-${Date.now()}.log`)).catch(() => undefined)
    }
  } catch {
    /* no log yet */
  }
  write('INFO', 'PLETON starting', { version: app.getVersion(), platform: process.platform, electron: process.versions.electron })
}

function write(level: string, message: string, data?: unknown): void {
  const extra = data === undefined ? '' : ` ${typeof data === 'string' ? data : JSON.stringify(data)}`
  const line = `${new Date().toISOString()} [${level}] ${redact(message)}${redact(extra)}\n`
  if (level === 'ERROR') safeConsole('error', line.trimEnd())
  else if (level === 'WARN') safeConsole('warn', line.trimEnd())
  else safeConsole('log', line.trimEnd())
  if (logFile) appendFile(logFile, line).catch(() => undefined)
}

export const log = {
  info(message: string, data?: unknown): void {
    write('INFO', message, data)
  },
  warn(message: string, data?: unknown): void {
    write('WARN', message, data)
  },
  error(message: string, error?: unknown): void {
    write('ERROR', message, error instanceof Error ? { message: error.message, stack: error.stack } : error)
  },
  debug(message: string, data?: unknown): void {
    if (process.env.PLETON_DEBUG) write('DEBUG', message, data)
    else if (levelEnabled()) write('DEBUG', message, data)
  }
}

function levelEnabled(): boolean {
  return process.env.NODE_ENV === 'development'
}

export async function readLogs(): Promise<{ path: string; content: string }> {
  if (!logFile) return { path: '', content: '' }
  try {
    const content = await readFile(logFile, 'utf8')
    const lines = content.split(/\r?\n/)
    return { path: logFile, content: lines.slice(-800).join('\n') }
  } catch (error) {
    return { path: logFile, content: `No log available: ${errorMessage(error)}` }
  }
}

export function getLogPath(): string {
  return logFile
}
