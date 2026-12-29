import { useEffect, useState } from 'react'
import type { ContentKind, InstalledContent, Profile } from '@shared/types'
import { useApp } from '../store/app'

const EMPTY: Record<string, InstalledContent> = {}

/**
 * Which of these instances already hold a project. Read again after every install,
 * since installing refreshes the profile list.
 */
export function useInstalledIn(profiles: Profile[]) {
  const [found, setFound] = useState(EMPTY)
  const revision = useApp((state) => state.profiles)
  const ids = profiles.map((profile) => profile.id).join('|')

  useEffect(() => {
    let cancelled = false
    void Promise.all(
      ids.split('|').filter(Boolean).map(async (id) => [id, await window.pleton.content.installed(id)] as const)
    )
      .then((entries) => {
        if (!cancelled) setFound(Object.fromEntries(entries))
      })
      // Without the list the buttons stay as before; the install itself still refuses a repeat.
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [ids, revision])

  return (kind: ContentKind, projectId: string, world?: string): Profile[] =>
    profiles.filter((profile) => {
      const content = found[profile.id]
      if (!content) return false
      if (kind === 'datapack') return Boolean(world && content.worlds[world]?.includes(projectId))
      return (kind === 'mod' || kind === 'resourcepack' || kind === 'shader') && content.ids.includes(projectId)
    })
}
