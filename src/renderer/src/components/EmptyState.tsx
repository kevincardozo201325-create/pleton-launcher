import type { ReactNode } from 'react'
import { Mascot } from './Mascot'

interface EmptyStateProps {
  title: string
  body?: string
  action?: ReactNode
}

export function EmptyState({ title, body, action }: EmptyStateProps) {
  return (
    <div className="empty">
      <Mascot spot="empty" />
      <div className="empty-title">{title}</div>
      {body ? <p className="empty-body">{body}</p> : null}
      {action ? <div className="mt-10">{action}</div> : null}
    </div>
  )
}
