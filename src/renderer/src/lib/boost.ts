import type { Profile } from '@shared/types'

/** Client performance mods. They change how fast the game draws, not how it plays. */
const BOOST_MODS = [
  { slug: 'sodium', modId: 'sodium' },
  { slug: 'lithium', modId: 'lithium' },
  { slug: 'ferrite-core', modId: 'ferritecore' },
  { slug: 'entityculling', modId: 'entityculling' },
  { slug: 'immediatelyfast', modId: 'immediatelyfast' }
]

export function canBoost(profile: Profile): boolean {
  const loader = profile.java?.loader
  return loader === 'fabric' || loader === 'quilt' || loader === 'neoforge'
}

/**
 * Installs the performance mods the instance does not have yet. Some do not exist
 * for every version, so one failure does not stop the rest.
 */
export async function boostInstance(profileId: string): Promise<{ installed: number; present: number; failed: number }> {
  const overview = await window.pleton.mods.overview(profileId)
  const have = new Set(overview.mods.map((mod) => mod.modId))
  const result = { installed: 0, present: 0, failed: 0 }
  for (const mod of BOOST_MODS) {
    if (have.has(mod.modId)) {
      result.present += 1
      continue
    }
    try {
      await window.pleton.content.install({ provider: 'modrinth', projectId: mod.slug, profileId, kind: 'mod', installDependencies: true })
      result.installed += 1
    } catch (error) {
      if ((error as { code?: string }).code === 'ALREADY_INSTALLED') result.present += 1
      else result.failed += 1
    }
  }
  return result
}
