import { useMemo, useState } from 'react'
import { Anvil, Check, Plus, RotateCcw, Sparkles, X } from 'lucide-react'
import { useT } from '../lib/useT'
import { ENCHANTMENTS, GEAR, planEnchantments, type Gear } from '../lib/enchantmentPlanner'

export function EnchantmentPlannerPage() {
  const t = useT()
  const [gear, setGear] = useState<Gear>('sword')
  const [levels, setLevels] = useState<Record<string, number>>({})
  const [existingLevels, setExistingLevels] = useState<Record<string, number>>({})
  const [hasExisting, setHasExisting] = useState(false)
  const [existingCandidate, setExistingCandidate] = useState('')
  const [query, setQuery] = useState('')

  const selected = useMemo(() => Object.entries(levels).map(([id, level]) => ({ id, level })), [levels])
  const selectedLevel = new Map(selected.map(({ id, level }) => [id, level]))
  const prior = useMemo(() => hasExisting ? existingLevels : {}, [hasExisting, existingLevels])
  const plan = useMemo(() => planEnchantments(selected, prior), [selected, prior])
  const compatibleWith = (id: string, selection: Record<string, number>) =>
    !ENCHANTMENTS.find((enchantment) => enchantment.id === id)?.conflicts?.some((conflict) => selection[conflict])
  const clear = () => setLevels({})

  const enchantments = ENCHANTMENTS.filter((enchantment) => enchantment.gear.includes(gear))
  const bookOptions = enchantments.filter((enchantment) => !levels[enchantment.id])
    .filter((enchantment) => t(`enchantments.names.${enchantment.id}`).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const existingOptions = enchantments.filter((enchantment) => !existingLevels[enchantment.id] && compatibleWith(enchantment.id, { ...existingLevels, ...levels }))

  const changeGear = (nextGear: Gear) => {
    setGear(nextGear)
    setLevels({})
    setExistingLevels({})
    setHasExisting(false)
    setExistingCandidate('')
    setQuery('')
  }

  return (
    <div className="page enchant-planner-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('enchantments.title')}</h1>
          <p className="page-subtitle">{t('enchantments.subtitle')}</p>
        </div>
        <span className="enchant-edition"><Anvil size={15} />{t('enchantments.edition')}</span>
      </div>

      <div className="enchant-layout">
        <section className="panel enchant-input-panel">
          <div className="enchant-section-head">
            <div>
              <h2>{t('enchantments.item')}</h2>
              <p>{t('enchantments.itemHint')}</p>
            </div>
          </div>
          <label className="field enchant-gear-field">
            <span className="label">{t('enchantments.itemType')}</span>
            <select className="select" value={gear} onChange={(event) => changeGear(event.target.value as Gear)}>
              {GEAR.map((item) => <option key={item} value={item}>{t(`enchantments.items.${item}`)}</option>)}
            </select>
          </label>

          <div className="enchant-existing-area">
            <label className="enchant-existing-toggle">
              <input type="checkbox" checked={hasExisting} onChange={(event) => {
                setHasExisting(event.target.checked)
                if (!event.target.checked) {
                  setExistingLevels({})
                  setExistingCandidate('')
                }
              }} />
              <span><strong>{t('enchantments.existingTitle')}</strong><small>{t('enchantments.existingHint')}</small></span>
            </label>
            {hasExisting ? (
              <div className="enchant-existing-content">
                <div className="enchant-existing-add">
                  <select className="select" value={existingCandidate} onChange={(event) => setExistingCandidate(event.target.value)} aria-label={t('enchantments.existingTitle')}>
                    <option value="">{t('enchantments.existingSelect')}</option>
                    {existingOptions.map((enchantment) => <option key={enchantment.id} value={enchantment.id}>{t(`enchantments.names.${enchantment.id}`)}</option>)}
                  </select>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!existingCandidate || !compatibleWith(existingCandidate, { ...existingLevels, ...levels })}
                    onClick={() => {
                      if (!existingCandidate || !compatibleWith(existingCandidate, { ...existingLevels, ...levels })) return
                      setExistingLevels((current) => ({ ...current, [existingCandidate]: 1 }))
                      setExistingCandidate('')
                    }}
                  ><Plus size={15} />{t('enchantments.addExisting')}</button>
                </div>
                {Object.entries(existingLevels).length ? (
                  <div className="enchant-existing-list">
                    {Object.entries(existingLevels).map(([id, level]) => {
                      const enchantment = ENCHANTMENTS.find((entry) => entry.id === id)
                      if (!enchantment) return null
                      return (
                        <div className="enchant-picked-row" key={id}>
                          <span>{t(`enchantments.names.${id}`)}</span>
                          <select className="select select-sm enchant-level" aria-label={`${t(`enchantments.names.${id}`)} ${t('enchantments.maxLevel')}`} value={level} onChange={(event) => setExistingLevels((current) => ({ ...current, [id]: Number(event.target.value) }))}>
                            {Array.from({ length: enchantment.max }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{value}</option>)}
                          </select>
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`${t('common.remove')} ${t(`enchantments.names.${id}`)}`} onClick={() => setExistingLevels((current) => { const next = { ...current }; delete next[id]; return next })}><X size={14} /></button>
                        </div>
                      )
                    })}
                  </div>
                ) : <p className="enchant-existing-empty">{t('enchantments.existingEmpty')}</p>}
              </div>
            ) : null}
          </div>

          <div className="enchant-section-head enchant-list-heading">
            <div>
              <h2>{t('enchantments.chooseTitle')}</h2>
              <p>{t('enchantments.chooseEnchantments')}</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={clear} disabled={!selected.length}>
              <RotateCcw size={14} />{t('enchantments.reset')}
            </button>
          </div>
          <div className="enchant-picker">
            <input
              className="input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('enchantments.search')}
              aria-label={t('enchantments.search')}
            />
            {query.trim() ? (
              <div className="enchant-picker-results" role="listbox" aria-label={t('enchantments.searchResults')}>
                {bookOptions.map((enchantment) => {
                  const compatible = compatibleWith(enchantment.id, { ...levels, ...prior })
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="enchant-picker-option"
                      disabled={!compatible || selected.length >= 12}
                      key={enchantment.id}
                      onClick={() => {
                        setLevels((current) => ({ ...current, [enchantment.id]: 1 }))
                        setQuery('')
                      }}
                    >
                      <span><strong>{t(`enchantments.names.${enchantment.id}`)}</strong><small>{t('enchantments.maxLevel')} {enchantment.max}</small></span>
                      {!compatible ? <small>{t('enchantments.incompatible')}</small> : selected.length >= 12 ? <small>{t('enchantments.limitReached')}</small> : <Plus size={16} />}
                    </button>
                  )
                })}
                {!bookOptions.length ? <p className="enchant-picker-empty">{t('enchantments.noSearchResults')}</p> : null}
              </div>
            ) : <p className="enchant-picker-hint">{t('enchantments.searchHint')}</p>}
          </div>

          {selected.length ? (
            <div className="enchant-picked-list">
              <div className="enchant-picked-heading"><strong>{t('enchantments.selected')}</strong><span>{selected.length}/12</span></div>
              {selected.map(({ id, level }) => {
                const enchantment = ENCHANTMENTS.find((entry) => entry.id === id)
                if (!enchantment) return null
                return (
                  <div className="enchant-picked-row" key={id}>
                    <span>{t(`enchantments.names.${id}`)}</span>
                    <select className="select select-sm enchant-level" aria-label={`${t(`enchantments.names.${id}`)} ${t('enchantments.maxLevel')}`} value={level} onChange={(event) => setLevels((current) => ({ ...current, [id]: Number(event.target.value) }))}>
                      {Array.from({ length: enchantment.max }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`${t('common.remove')} ${t(`enchantments.names.${id}`)}`} onClick={() => setLevels((current) => { const next = { ...current }; delete next[id]; return next })}><X size={14} /></button>
                  </div>
                )
              })}
            </div>
          ) : <div className="enchant-picked-empty"><Sparkles size={17} /><span>{t('enchantments.noBooksYet')}</span></div>}
          <p className="enchant-method-note">{t('enchantments.javaNote')}</p>
        </section>

        <section className="panel enchant-plan-panel" aria-live="polite">
          <div className="enchant-plan-header">
            <div>
              <span className="enchant-plan-icon"><Sparkles size={17} /></span>
              <div><h2>{t('enchantments.plan')}</h2><p>{t('enchantments.total')}</p></div>
            </div>
            {selected.length > 0 && plan ? <strong className="enchant-total">{plan.total} <small>{t('enchantments.levels')}</small></strong> : null}
          </div>

          {selected.length === 0 ? (
            <div className="enchant-plan-empty">
              <Anvil size={26} />
              <strong>{t('enchantments.emptyTitle')}</strong>
              <span>{t('enchantments.emptyBody')}</span>
            </div>
          ) : plan ? (
            <ol className="enchant-steps">
              {plan.steps.map((step, index) => (
                <li className="enchant-step" key={`${step.kind}-${index}-${step.ids.join('-')}`}>
                  <span className="enchant-step-index">{index + 1}</span>
                  <span className="enchant-step-copy">
                    <strong>
                      {step.kind === 'combine'
                        ? t('enchantments.combineBooks', {
                            target: (step.targetIds ?? []).map((id) => `${t(`enchantments.names.${id}`)} ${selectedLevel.get(id) ?? 1}`).join(' + '),
                            sacrifice: (step.sacrificeIds ?? []).map((id) => `${t(`enchantments.names.${id}`)} ${selectedLevel.get(id) ?? 1}`).join(' + ')
                          })
                        : t('enchantments.applyBooks', { books: step.ids.map((id) => `${t(`enchantments.names.${id}`)} ${selectedLevel.get(id) ?? 1}`).join(' + ') })}
                    </strong>
                    <small>{t('enchantments.step')} {index + 1}</small>
                  </span>
                  <span className="enchant-step-cost">{step.cost} {t('enchantments.levels')}</span>
                  <Check size={15} className="enchant-step-check" />
                </li>
              ))}
            </ol>
          ) : (
            <div className="notice danger enchant-plan-error"><Anvil size={17} /><span>{selected.length > 12 ? t('enchantments.tooMany') : t('enchantments.noPlan')}</span></div>
          )}
          <p className="enchant-plan-footnote">{t('enchantments.costNote')}</p>
        </section>
      </div>
    </div>
  )
}
