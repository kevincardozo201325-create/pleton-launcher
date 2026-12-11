import type { JavaEnvironment, Settings } from '@shared/types'
import { useApp } from '../store/app'

/** Settings guaranteed by the app shell (rendered only after bootstrap). */
export function useSettings(): Settings {
  const settings = useApp((state) => state.settings)
  if (!settings) throw new Error('PLETON settings are not ready yet.')
  return settings
}

export function useJavaEnvironment(): JavaEnvironment | null {
  return useApp((state) => state.javaEnvironment)
}
