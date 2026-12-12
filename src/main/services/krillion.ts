/* Daily Minecraft Krillion. The round and score live locally and rotate at local midnight. */
import type {
  KrillionActionResult,
  KrillionAnswer,
  KrillionGame,
  KrillionRarity
} from '../../shared/types'
import { krillionFilePath } from '../paths'
import { readJson, writeJsonAtomic } from '../util/fs'
import { settingsService } from './settings'
import {
  findBankPrompt,
  localDateKey,
  matchKrillionAnswer,
  nextLocalMidnight,
  previousDateKey,
  promptMaxPoints,
  selectPromptIds
} from './krillionData'

interface StoredAnswer {
  answer: string | null
  skipped: boolean
  points: number
  rarity: KrillionRarity | null
}

interface StoredDay {
  date: string
  promptIds: string[]
  answers: Record<string, StoredAnswer>
  completedAt: string | null
  currentStreak: number
  longestStreak: number
  lastCompletedDate: string | null
}

interface StoreFile {
  version: number
  day: StoredDay | null
}

const RARITIES: KrillionRarity[] = ['common', 'uncommon', 'rare', 'deepCut', 'krillion']
const PROMPTS_PER_DAY = 7
const MAX_ANSWER_LENGTH = 80

function sanitizeAnswer(value: unknown): StoredAnswer | null {
  if (!value || typeof value !== 'object') return null
  const input = value as Partial<StoredAnswer>
  const points = Number(input.points)
  if (!Number.isFinite(points) || points < 0 || points > 100) return null
  const skipped = Boolean(input.skipped)
  const answer = typeof input.answer === 'string' ? input.answer.slice(0, MAX_ANSWER_LENGTH) : null
  if (!skipped && !answer) return null
  const rarity = input.rarity && RARITIES.includes(input.rarity) ? input.rarity : skipped ? null : rarityForStoredPoints(points)
  return { answer: skipped ? null : answer, skipped, points: skipped ? 0 : Math.round(points), rarity }
}

function rarityForStoredPoints(points: number): KrillionRarity | null {
  if (points <= 0) return null
  if (points >= 90) return 'krillion'
  if (points >= 70) return 'deepCut'
  if (points >= 40) return 'rare'
  if (points >= 20) return 'uncommon'
  return 'common'
}

function sanitizeDay(value: unknown): StoredDay | null {
  if (!value || typeof value !== 'object') return null
  const input = value as Partial<StoredDay>
  if (typeof input.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return null
  if (!Array.isArray(input.promptIds) || input.promptIds.length !== PROMPTS_PER_DAY) return null
  const promptIds = input.promptIds.filter((id): id is string => typeof id === 'string')
  if (promptIds.length !== PROMPTS_PER_DAY || new Set(promptIds).size !== PROMPTS_PER_DAY) return null
  const answers: Record<string, StoredAnswer> = {}
  const rawAnswers = input.answers && typeof input.answers === 'object' ? input.answers : {}
  for (const promptId of promptIds) {
    const answer = sanitizeAnswer((rawAnswers as Record<string, unknown>)[promptId])
    if (answer) answers[promptId] = answer
  }
  const currentStreak = Number.isFinite(Number(input.currentStreak)) ? Math.max(0, Math.floor(Number(input.currentStreak))) : 0
  const longestStreak = Number.isFinite(Number(input.longestStreak)) ? Math.max(0, Math.floor(Number(input.longestStreak))) : 0
  return {
    date: input.date,
    promptIds,
    answers,
    completedAt: typeof input.completedAt === 'string' ? input.completedAt : null,
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    lastCompletedDate: typeof input.lastCompletedDate === 'string' ? input.lastCompletedDate : null
  }
}

class KrillionService {
  private file: StoreFile = { version: 1, day: null }
  private operation: Promise<void> = Promise.resolve()

  async init(): Promise<void> {
    const raw = await readJson<Partial<StoreFile> | null>(krillionFilePath(), null)
    const day = raw && typeof raw === 'object' ? sanitizeDay(raw.day) : null
    this.file = { version: 1, day }
    await this.ensureToday()
  }

  async get(): Promise<KrillionGame> {
    return this.serialize(async () => {
      const day = await this.ensureToday()
      return this.view(day)
    })
  }

  async submit(promptId: string, rawAnswer: string): Promise<KrillionActionResult> {
    return this.serialize(async () => {
      const day = await this.ensureToday()
      const answer = String(rawAnswer ?? '').trim().slice(0, MAX_ANSWER_LENGTH)
      if (!answer) return { accepted: false, reason: 'empty', game: this.view(day) }
      if (!day.promptIds.includes(promptId) || !findBankPrompt(promptId)) {
        return { accepted: false, reason: 'invalid', game: this.view(day) }
      }
      if (day.answers[promptId]) {
        return { accepted: false, reason: 'already-answered', game: this.view(day) }
      }
      const match = matchKrillionAnswer(promptId, answer)
      if (!match) return { accepted: false, reason: 'unknown', game: this.view(day) }
      const stored: StoredAnswer = {
        answer,
        skipped: false,
        points: match.points,
        rarity: match.rarity
      }
      day.answers[promptId] = stored
      this.finishIfNeeded(day)
      await this.persist()
      return { accepted: true, answer: stored, game: this.view(day) }
    })
  }

  async skip(promptId: string): Promise<KrillionActionResult> {
    return this.serialize(async () => {
      const day = await this.ensureToday()
      if (!day.promptIds.includes(promptId) || !findBankPrompt(promptId)) {
        return { accepted: false, reason: 'invalid', game: this.view(day) }
      }
      if (day.answers[promptId]) {
        return { accepted: false, reason: 'already-answered', game: this.view(day) }
      }
      const stored: StoredAnswer = { answer: null, skipped: true, points: 0, rarity: null }
      day.answers[promptId] = stored
      this.finishIfNeeded(day)
      await this.persist()
      return { accepted: true, answer: stored, game: this.view(day) }
    })
  }

  private serialize<T>(action: () => Promise<T>): Promise<T> {
    const result = this.operation.then(action, action)
    this.operation = result.then(() => undefined, () => undefined)
    return result
  }

  private async ensureToday(): Promise<StoredDay> {
    const today = localDateKey()
    const existing = this.file.day
    const validPrompts = existing?.promptIds.every((id) => Boolean(findBankPrompt(id))) ?? false
    if (existing && existing.date === today && validPrompts) {
      return existing
    }

    const lastCompleted = existing?.lastCompletedDate ?? null
    const streakStillAlive = lastCompleted === today || lastCompleted === previousDateKey(today)
    const currentStreak = existing && streakStillAlive ? existing.currentStreak : 0
    const day: StoredDay = {
      date: today,
      promptIds: selectPromptIds(today, PROMPTS_PER_DAY),
      answers: {},
      completedAt: null,
      currentStreak,
      longestStreak: Math.max(existing?.longestStreak ?? 0, currentStreak),
      lastCompletedDate: lastCompleted
    }
    this.file = { version: 1, day }
    await this.persist()
    return day
  }

  private finishIfNeeded(day: StoredDay): void {
    if (day.completedAt) return
    const answered = day.promptIds.filter((promptId) => Boolean(day.answers[promptId])).length
    if (answered < day.promptIds.length) return

    const today = localDateKey()
    day.completedAt = new Date().toISOString()
    if (day.lastCompletedDate === today) return
    if (day.lastCompletedDate === previousDateKey(today)) {
      day.currentStreak += 1
    } else {
      day.currentStreak = 1
    }
    day.lastCompletedDate = today
    day.longestStreak = Math.max(day.longestStreak, day.currentStreak)
  }

  private view(day: StoredDay): KrillionGame {
    const locale = settingsService.get().locale
    const prompts = day.promptIds.flatMap((id) => {
      const prompt = findBankPrompt(id)
      if (!prompt) return []
      return [{
        id,
        category: prompt.category[locale],
        prompt: prompt.prompt[locale],
        answer: day.answers[id] ?? null
      }]
    })
    const answeredCount = prompts.filter((prompt) => Boolean(prompt.answer)).length
    const totalPoints = prompts.reduce((sum, prompt) => sum + (prompt.answer?.points ?? 0), 0)
    const maxPoints = prompts.reduce((sum, prompt) => {
      const bankPrompt = findBankPrompt(prompt.id)
      return sum + (bankPrompt ? promptMaxPoints(bankPrompt) : 100)
    }, 0)
    return {
      date: day.date,
      prompts,
      answeredCount,
      totalPoints,
      maxPoints,
      completed: Boolean(day.completedAt) && answeredCount === prompts.length,
      completedAt: day.completedAt,
      currentStreak: day.currentStreak,
      longestStreak: day.longestStreak,
      nextResetAt: nextLocalMidnight()
    }
  }

  private async persist(): Promise<void> {
    await writeJsonAtomic(krillionFilePath(), this.file)
  }
}

export const krillionService = new KrillionService()
