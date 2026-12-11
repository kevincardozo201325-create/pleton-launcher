import type { PletonApi } from '../../shared/ipc'

declare global {
  interface Window {
    pleton: PletonApi
  }
}

export {}
