export function ContentSkeleton({ label }: { label?: string }) {
  return <div className="content-grid content-skeleton" role={label ? 'status' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {Array.from({ length: 4 }, (_, index) => <div className="skeleton-content-card" key={index}>
      <div className="skeleton-card-heading" aria-hidden="true"><span className="skeleton-square" /><div><span className="skeleton-line" /><span className="skeleton-line short" /></div></div>
      <span className="skeleton-line" /><span className="skeleton-line short" />
    </div>)}
  </div>
}

export function ProjectSkeleton({ label }: { label: string }) {
  return <div className="project-skeleton" role="status" aria-label={label}>
    <div aria-hidden="true">
      <div className="project-hero skeleton-project-hero">
        <span className="skeleton-project-icon" />
        <div className="skeleton-project-copy">
          <span className="skeleton-line skeleton-heading" />
          <span className="skeleton-line short" />
          <span className="skeleton-line" />
          <span className="skeleton-line short" />
        </div>
        <span className="skeleton-project-action" />
      </div>
      <div className="project-layout">
        <div className="panel skeleton-project-panel"><span className="skeleton-line short" /><span className="skeleton-project-media" /><span className="skeleton-line" /><span className="skeleton-line" /><span className="skeleton-line short" /></div>
        <div className="panel skeleton-project-panel"><span className="skeleton-line short" /><span className="skeleton-project-row" /><span className="skeleton-project-row" /><span className="skeleton-project-row" /></div>
      </div>
    </div>
  </div>
}

export function ListSkeleton({ label }: { label: string }) {
  return <div className="list-skeleton" role="status" aria-label={label}>
    <span className="sr-only">{label}</span>
    {Array.from({ length: 4 }, (_, index) => <div className="list-skeleton-row" aria-hidden="true" key={index}>
      <span className="list-skeleton-icon" /><span className="list-skeleton-copy"><i /><i /></span><span className="list-skeleton-action" />
    </div>)}
  </div>
}
