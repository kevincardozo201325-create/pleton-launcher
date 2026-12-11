import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import type { JavaVersionInfo } from '@shared/types'
import { useLocale, useT } from '../lib/useT'
import { formatDate } from '../lib/format'

interface VersionPickerProps {
  versions: JavaVersionInfo[]
  value?: string | null
  onChange: (version: string) => void
  loading?: boolean
  error?: string | null
  placeholder?: string
}

const TYPE_KEYS: Record<string, string> = {
  release: 'versions.versionTypeRelease',
  snapshot: 'versions.versionTypeSnapshot',
  old_beta: 'versions.versionTypeOldBeta',
  old_alpha: 'versions.versionTypeOldAlpha'
}

export function VersionPicker({
  versions,
  value,
  onChange,
  loading = false,
  error = null,
  placeholder
}: VersionPickerProps) {
  const t = useT()
  const locale = useLocale()
  const [search, setSearch] = useState('')

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    const list = query
      ? versions.filter((version) => version.id.toLowerCase().includes(query))
      : versions
    return list.slice(0, 80)
  }, [versions, search])

  if (loading) {
    return (
      <div className="version-empty">
        <span className="spinner sm" style={{ margin: '0 auto 8px' }} />
        {t('editor.loadingVersions')}
      </div>
    )
  }

  if (error) {
    return <div className="notice danger">{error}</div>
  }

  if (versions.length === 0) {
    return <div className="version-empty">{t('editor.versionsError')}</div>
  }

  return (
    <div className="version-picker">
      <div className="searchbar">
        <Search size={14} />
        <input
          value={search}
          placeholder={placeholder ?? t('editor.searchVersion')}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="version-picker-list">
        {filtered.length === 0 ? (
          <div className="version-empty">{t('common.noResults')}</div>
        ) : (
          filtered.map((version) => (
            <button
              key={version.id}
              type="button"
              className={`version-item ${value === version.id ? 'selected' : ''}`}
              onClick={() => onChange(version.id)}
            >
              <div className="version-item-top">
                <span className="version-item-name">{version.id}</span>
                <span className="tag">{t(TYPE_KEYS[version.type] ?? 'versions.versionTypeRelease')}</span>
              </div>
              <div className="version-item-meta">
                <span className="faint small">{formatDate(version.releaseTime, locale)}</span>
              </div>
            </button>
          ))
        )}
      </div>
      {value ? (
        <div className="hint">
          {t('common.selected')}: <strong className="mono">{value}</strong>
        </div>
      ) : null}
    </div>
  )
}
