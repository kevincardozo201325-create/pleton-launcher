import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Check, Clock3, Flame, Gem, SkipForward, Sparkles, Trophy } from 'lucide-react'
import type {
  KrillionActionResult,
  KrillionAnswer,
  KrillionGame,
  KrillionPrompt,
  KrillionRarity,
  KrillionReason
} from '@shared/types'
import { useLocale, useT } from '../lib/useT'
import { formatEta, formatNumber } from '../lib/format'
import { KrillionBackdrop } from './KrillionBackdrop'

interface Feedback {
  prompt: KrillionPrompt
  answer: KrillionAnswer
}

type RankKey = 'rankStone' | 'rankMiner' | 'rankExplorer' | 'rankVeteran' | 'rankMaster' | 'rankKrillion'

function rankFor(totalPoints: number, maxPoints: number): RankKey {
  const ratio = maxPoints > 0 ? totalPoints / maxPoints : 0
  if (ratio >= 0.95) return 'rankKrillion'
  if (ratio >= 0.85) return 'rankMaster'
  if (ratio >= 0.65) return 'rankVeteran'
  if (ratio >= 0.45) return 'rankExplorer'
  if (ratio >= 0.25) return 'rankMiner'
  return 'rankStone'
}

function rankRarity(rank: RankKey): string {
  if (rank === 'rankKrillion') return 'rarity-krillion'
  if (rank === 'rankMaster') return 'rarity-deepCut'
  if (rank === 'rankVeteran') return 'rarity-rare'
  if (rank === 'rankExplorer') return 'rarity-uncommon'
  return 'rarity-common'
}

function rarityClass(rarity: KrillionRarity): string {
  return `rarity-${rarity}`
}

export function KrillionCard() {
  const t = useT()
  const locale = useLocale()
  const [game, setGame] = useState<KrillionGame | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const inputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    try {
      const next = await window.pleton.krillion.get()
      setGame(next)
      setNow(Date.now())
      setLoadError(false)
      return next
    } catch {
      setLoadError(true)
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setFeedback(null)
    setDraft('')
    void load(true)
  }, [locale, load])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!game) return
    const delay = Math.max(1000, game.nextResetAt - Date.now() + 750)
    const timer = window.setTimeout(() => {
      setFeedback(null)
      setDraft('')
      void load()
    }, Math.min(delay, 2_147_000_000))
    return () => window.clearTimeout(timer)
  }, [game?.nextResetAt, load])

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void load()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load])

  const current = game?.prompts.find((prompt) => !prompt.answer) ?? null
  const currentIndex = current && game ? game.prompts.findIndex((prompt) => prompt.id === current.id) : -1

  useEffect(() => {
    if (!current || feedback || busy) return
    inputRef.current?.focus()
  }, [current?.id, feedback, busy])

  const reasonText = (reason?: KrillionReason): string => {
    if (reason === 'empty') return t('krillion.empty')
    if (reason === 'already-answered') return t('krillion.already')
    if (reason === 'unknown') return t('krillion.unknown')
    return t('krillion.invalid')
  }

  const handleResult = (result: KrillionActionResult, prompt: KrillionPrompt): void => {
    setGame(result.game)
    if (result.accepted && result.answer) {
      setNotice(null)
      setDraft('')
      setFeedback({ prompt, answer: result.answer })
      return
    }
    setNotice(reasonText(result.reason))
    if (result.reason === 'already-answered') {
      setDraft('')
      setFeedback(null)
    }
    if (result.reason === 'invalid') void load()
  }

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!current || busy) return
    const value = draft.trim()
    if (!value) {
      setNotice(t('krillion.empty'))
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      handleResult(await window.pleton.krillion.submit(current.id, value), current)
    } catch {
      setNotice(t('krillion.invalid'))
    } finally {
      setBusy(false)
    }
  }

  const skip = async (): Promise<void> => {
    if (!current || busy) return
    setBusy(true)
    setNotice(null)
    try {
      handleResult(await window.pleton.krillion.skip(current.id), current)
    } catch {
      setNotice(t('krillion.invalid'))
    } finally {
      setBusy(false)
    }
  }

  const advance = (): void => {
    setFeedback(null)
    setNotice(null)
    setDraft('')
  }

  const resetIn = formatEta(Math.max(0, Math.ceil(((game?.nextResetAt ?? now) - now) / 1000)))
  const rank = game ? rankFor(game.totalPoints, game.maxPoints) : 'rankStone'
  const rankPercent = game && game.maxPoints > 0
    ? Math.min(100, Math.max(0, Math.round((game.totalPoints / game.maxPoints) * 100)))
    : 0

  return (
    <section className="krillion-section" aria-labelledby="krillion-title">
      <div className="krillion-header">
        <KrillionBackdrop />
        <div className="krillion-heading">
          <div className="krillion-mark" aria-hidden="true"><Gem size={22} /></div>
          <div className="krillion-heading-copy">
            <p className="home-kicker">{t('krillion.kicker')}</p>
            <h2 id="krillion-title">{t('krillion.title')}</h2>
            <p className="krillion-subtitle">{t('krillion.subtitle')}</p>
          </div>
        </div>
        <div className="krillion-stats">
          {game ? (
            <>
              <div className="krillion-stat">
                <span><Flame size={13} />{t(game.currentStreak === 1 ? 'krillion.streakOne' : 'krillion.streak', { count: game.currentStreak })}</span>
                <strong>{t('krillion.score', { points: formatNumber(game.totalPoints, locale), max: formatNumber(game.maxPoints, locale) })}</strong>
                <small>{t('krillion.scoreHint')}</small>
              </div>
              <div className="krillion-stat">
                <span><Clock3 size={13} />{t('krillion.resetIn', { time: resetIn })}</span>
                <small>{game.completed ? t('krillion.comeBack') : t('krillion.dailyHint')}</small>
              </div>
            </>
          ) : <div className="krillion-stat"><span><Clock3 size={13} />{t('krillion.loading')}</span></div>}
        </div>
      </div>

      {game ? (
        <div className="krillion-progress-wrap">
          <div className="krillion-progress" role="progressbar" aria-label={t('krillion.progressLabel')} aria-valuemin={0} aria-valuemax={game.prompts.length} aria-valuenow={game.answeredCount}>
            {game.prompts.map((prompt, index) => {
              const done = Boolean(prompt.answer)
              const active = !done && prompt.id === current?.id
              return <span
                key={prompt.id}
                className={`krillion-progress-block${done ? ' done' : ''}${active ? ' current' : ''}${prompt.answer?.skipped ? ' skipped' : ''}`}
                title={t('krillion.questionShort', { current: index + 1 })}
              />
            })}
          </div>
          <span className="krillion-answered-count">{t('krillion.answered', { count: game.answeredCount, total: game.prompts.length })}</span>
        </div>
      ) : null}

      <div className="krillion-body">
        {loading && !game ? (
          <div className="krillion-loading"><span className="spinner" />{t('krillion.loading')}</div>
        ) : loadError && !game ? (
          <div className="krillion-loading krillion-loading-error">
            <p>{t('krillion.error')}</p>
            <button type="button" className="btn btn-secondary" onClick={() => void load(true)}>{t('krillion.retry')}</button>
          </div>
        ) : feedback && game ? (
          <div className={`krillion-feedback${feedback.answer.skipped ? ' skipped' : ''}`} role="status" aria-live="polite">
            <div className="krillion-feedback-icon" aria-hidden="true">{feedback.answer.skipped ? <SkipForward size={20} /> : <Check size={20} />}</div>
            <div className="krillion-feedback-copy">
              <p className="krillion-feedback-kicker">{feedback.answer.skipped ? t('krillion.skipped') : t('krillion.accepted')}</p>
              {feedback.answer.answer ? <p className="krillion-feedback-answer">“{feedback.answer.answer}”</p> : null}
              <div className="krillion-feedback-meta">
                {feedback.answer.rarity ? <span className={`krillion-rarity ${rarityClass(feedback.answer.rarity)}`}>{t(`krillion.rarity.${feedback.answer.rarity}`)}</span> : null}
                <strong>{feedback.answer.points > 0 ? t('krillion.points', { points: feedback.answer.points }) : t('krillion.zeroPoints')}</strong>
              </div>
            </div>
            <button type="button" className="btn btn-secondary" onClick={advance}>
              {game.completed ? t('krillion.seeResults') : t('krillion.next')}<ArrowRight size={14} />
            </button>
          </div>
        ) : game && game.completed ? (
          <div className="krillion-result">
            <div className="krillion-result-main">
              <span className="krillion-result-badge"><Trophy size={15} />{t('krillion.completed')}</span>
              <div className="krillion-final-score">
                <strong>{formatNumber(game.totalPoints, locale)}</strong>
                <span>/ {formatNumber(game.maxPoints, locale)} pts</span>
              </div>
              <div className="krillion-rank-row">
                <span className={`krillion-rarity ${rankRarity(rank)}`}>{t(`krillion.${rank}`)}</span>
                <span>{t('krillion.rankHint', { percent: rankPercent })}</span>
              </div>
              <p className="krillion-comeback">{t('krillion.comeBack')}</p>
            </div>
            <div className="krillion-breakdown">
              <h3>{t('krillion.breakdown')}</h3>
              {game.prompts.map((prompt, index) => (
                <div key={prompt.id} className="krillion-breakdown-row">
                  <span className="krillion-breakdown-num">{index + 1}</span>
                  <div className="krillion-breakdown-prompt">
                    <strong>{prompt.prompt}</strong>
                    <small>{prompt.category}</small>
                  </div>
                  <span className="krillion-breakdown-answer">{prompt.answer?.skipped ? t('krillion.skippedAnswer') : prompt.answer?.answer ?? t('krillion.noAnswer')}</span>
                  <span className="krillion-breakdown-points"><strong>{prompt.answer?.points ?? 0}</strong><small>pts</small></span>
                </div>
              ))}
            </div>
            <div className="krillion-result-footer">
              <span><Flame size={13} />{t('krillion.bestStreak', { count: game.longestStreak })}</span>
              <span><Clock3 size={13} />{t('krillion.resetIn', { time: resetIn })}</span>
              <span className="krillion-privacy">{t('krillion.privacy')}</span>
            </div>
          </div>
        ) : current && game ? (
          <div className="krillion-prompt-card">
            <div className="krillion-prompt-top">
              <span className="krillion-question-number">{t('krillion.question', { current: currentIndex + 1, total: game.prompts.length })}</span>
              <span className="krillion-category">{current.category}</span>
            </div>
            <h3 className="krillion-prompt">{current.prompt}</h3>
            <form className="krillion-form" onSubmit={(event) => void submit(event)}>
              <input
                ref={inputRef}
                className="input krillion-input"
                value={draft}
                onChange={(event) => { setDraft(event.target.value); if (notice) setNotice(null) }}
                placeholder={t('krillion.placeholder')}
                maxLength={80}
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                aria-label={current.prompt}
              />
              <button type="submit" className="btn btn-primary krillion-submit" disabled={busy || !draft.trim()}>
                {busy ? <span className="spinner sm" /> : <Sparkles size={15} />}
                {busy ? t('krillion.checking') : t('krillion.submit')}
              </button>
            </form>
            {notice ? <p className="error-text krillion-notice" role="alert">{notice}</p> : null}
            <div className="krillion-prompt-footer">
              <span className="hint">{t('krillion.skipHint')}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void skip()} disabled={busy}>
                <SkipForward size={13} />{t('krillion.skip')}
              </button>
            </div>
            <div className="krillion-rarity-ladder" aria-hidden="true">
              {(['common', 'uncommon', 'rare', 'deepCut', 'krillion'] as const).map((rarity) => (
                <span key={rarity} className={`krillion-rarity rarity-${rarity}`}>{t(`krillion.rarity.${rarity}`)}</span>
              ))}
            </div>
            <p className="krillion-privacy">{t('krillion.privacy')}</p>
          </div>
        ) : (
          <div className="krillion-loading"><span className="spinner" />{t('krillion.loading')}</div>
        )}
      </div>
    </section>
  )
}
