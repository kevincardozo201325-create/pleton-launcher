import { GITHUB_OWNER, GITHUB_REPO } from '@shared/catalog'

export interface Supporter {
  name: string
  amount: number
  currency: string
}

/** The list lives in the repository so the owner can update it without a new release. */
export const SUPPORTERS_URL = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/docs/supporters.json`

let cache: Supporter[] | null = null

export function parseSupporters(data: unknown): Supporter[] {
  if (!Array.isArray(data)) throw new Error('Invalid supporters list')
  const list: Supporter[] = []
  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    const amount = typeof record.amount === 'number' ? record.amount : Number(record.amount)
    const currency = typeof record.currency === 'string' && /^[A-Za-z]{3}$/.test(record.currency) ? record.currency.toUpperCase() : 'USD'
    if (!name || !Number.isFinite(amount) || amount <= 0) continue
    list.push({ name, amount, currency })
  }
  return list.sort((a, b) => b.amount - a.amount)
}

export function forgetSupporters(): void {
  cache = null
}

export async function loadSupporters(): Promise<Supporter[]> {
  if (cache) return cache
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(SUPPORTERS_URL, { signal: controller.signal, cache: 'no-store' })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const list = parseSupporters(await response.json())
    cache = list
    return list
  } finally {
    clearTimeout(timer)
  }
}
