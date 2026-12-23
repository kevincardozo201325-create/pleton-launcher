import type { DownloadItem } from '@shared/types'
import { useApp } from '../store/app'
import type { DownloadButtonStatus } from '../components/DownloadButton'
import { percent } from './format'

const ACTIVE = new Set(['queued', 'downloading', 'paused', 'verifying', 'installing'])

export interface DownloadState {
  id: string | null
  status: DownloadButtonStatus
  progress: number | null
  /** The launcher's own multi-step operations cannot be stopped half way. */
  cancellable: boolean
}

const isActive = (item: DownloadItem) => ACTIVE.has(item.status)
const isOperation = (item: DownloadItem) => Boolean(item.meta?.operation)

/** Active before finished, a whole operation before one of its files, then the newest. */
const outranks = (a: DownloadItem, b: DownloadItem) =>
  isActive(a) !== isActive(b) ? isActive(a)
    : isActive(a) && isOperation(a) !== isOperation(b) ? isOperation(a)
      : a.createdAt > b.createdAt

/** Operations are titled "Instalando <project>" by the main process. */
export const isDownloadOf = (title: string) => (item: DownloadItem) =>
  item.title === title || (isOperation(item) && item.title.endsWith(` ${title}`))

/** Real state of the download that matches. Progress is null while the total is unknown. */
export function useDownloadState(match: (item: DownloadItem) => boolean): DownloadState {
  const downloads = useApp((state) => state.downloads)
  let found: DownloadItem | null = null
  for (const item of downloads) if (match(item) && (!found || outranks(item, found))) found = item

  if (!found) return { id: null, status: 'idle', progress: null, cancellable: false }
  if (!isActive(found)) return { id: found.id, status: found.status === 'completed' ? 'done' : 'idle', progress: null, cancellable: false }
  return {
    id: found.id,
    status: 'downloading',
    progress: found.indeterminate ? null : percent(found.progress),
    cancellable: !isOperation(found)
  }
}
