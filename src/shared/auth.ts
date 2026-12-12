import type { DeviceCodeInfo } from './types'

/**
 * Builds the Microsoft sign-in URL with the device code already attached.
 * Microsoft's `otc` parameter pre-fills the code, so the user only has to
 * sign in instead of copying the code into the page.
 */
export function microsoftLoginUrl(info: Pick<DeviceCodeInfo, 'verificationUri' | 'userCode'>): string {
  try {
    const url = new URL(info.verificationUri)
    url.protocol = 'https:'
    url.searchParams.set('otc', info.userCode)
    return url.toString()
  } catch {
    return `https://microsoft.com/link?otc=${encodeURIComponent(info.userCode)}`
  }
}
