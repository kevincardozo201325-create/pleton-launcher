import type { ContentKind, ContentVersion, Profile, ProviderId } from '@shared/types'
import { useApp } from '../store/app'
import { friendlyError } from './errors'
import type { TFunction } from './i18n'

/** Kinds that install into an existing instance with no extra choices, so the dialog can be skipped. */
export function canInstallDirect(kind: ContentKind): boolean {
  return kind === 'mod' || kind === 'resourcepack' || kind === 'shader'
}

const pending = new Set<string>()

/** Installs the newest version compatible with the instance, or the preferred one when given. */
export async function installIntoInstance(options: {
  provider: ProviderId
  projectId: string
  kind: ContentKind
  profile: Profile
  preferredVersionId?: string
  t: TFunction
}): Promise<void> {
  const { provider, projectId, kind, profile, preferredVersionId, t } = options
  const java = profile.java
  if (profile.edition !== 'java' || !java) return
  const key = `${profile.id}:${provider}:${projectId}:${kind}`
  if (pending.has(key)) return
  pending.add(key)
  const store = useApp.getState()
  try {
    const versions = await window.pleton.content.versions({
      provider,
      projectId,
      edition: 'java',
      gameVersion: java.versionId,
      loader: kind === 'mod' ? java.loader : null,
      kind
    })
    const version: ContentVersion | undefined =
      (preferredVersionId
        ? versions.find((entry) => entry.id === preferredVersionId)
        : undefined) ??
      versions.find((entry) => entry.isPrimary) ??
      versions[0]
    if (!version) {
      store.pushToast({ kind: 'error', title: t('install.noVersions') })
      return
    }
    const result = await window.pleton.content.install({
      provider,
      projectId,
      versionId: version.id,
      profileId: profile.id,
      kind,
      worldFolder: null,
      installDependencies: true
    })
    await store.refreshDownloads()
    await store.refreshProfiles()
    store.pushToast({
      kind: 'success',
      title: t('install.success'),
      message: t('install.successBody', { count: result.installed.length })
    })
    if (result.skipped.length > 0) {
      store.pushToast({
        kind: 'warning',
        title: t('install.skipped'),
        message: result.skipped.map((entry) => `${entry.title}: ${entry.reason}`).join('\n')
      })
    }
  } catch (error) {
    store.pushToast({ kind: 'error', title: friendlyError(error, t) })
  } finally {
    pending.delete(key)
  }
}
