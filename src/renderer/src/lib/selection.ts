import type { Profile } from '@shared/types'

/** The instance Home and the play bar act on: the one picked, else the default, else the first. */
export function selectedProfile(state: {
  profiles: Profile[]
  selectedProfileId: string
  settings: { defaultProfileId?: string | null } | null
}): Profile | null {
  const { profiles, selectedProfileId, settings } = state
  return profiles.find((profile) => profile.id === selectedProfileId) ??
    profiles.find((profile) => profile.id === settings?.defaultProfileId) ?? profiles[0] ?? null
}
