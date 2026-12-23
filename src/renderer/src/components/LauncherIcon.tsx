import type { ReactNode } from 'react'
import type { Page } from '../store/app'

// Hand-drawn duotone icons: rounded outlines with a soft filled core.
const icons: Partial<Record<Page, ReactNode>> = {
  home: (
    <>
      <path
        d="M3.8 11.1 10.2 4.8a2.5 2.5 0 0 1 3.6 0l6.4 6.3v6.3a2.6 2.6 0 0 1-2.6 2.6H6.4a2.6 2.6 0 0 1-2.6-2.6z"
        fill="currentColor"
        fillOpacity=".12"
      />
      <path d="M9.2 20v-4.5a2.8 2.8 0 0 1 5.6 0V20" fill="currentColor" fillOpacity=".24" />
      <circle cx="12" cy="10.4" r="1.35" fill="currentColor" fillOpacity=".7" stroke="none" />
    </>
  ),
  discover: (
    <>
      <circle cx="12" cy="12" r="8.7" fill="currentColor" fillOpacity=".1" />
      <path d="M3.4 12h17.2" opacity=".7" />
      <ellipse cx="12" cy="12" rx="4.1" ry="8.7" />
    </>
  ),
  enchantments: (
    <>
      <path
        d="M12 6.6C10.1 5.2 7.7 4.6 4.9 4.8A1.3 1.3 0 0 0 3.7 6.1v9.3c0 .7.6 1.3 1.3 1.2 2.6-.1 4.8.5 6.6 1.7"
        fill="currentColor"
        fillOpacity=".13"
      />
      <path
        d="M12 6.6c1.9-1.4 4.3-2 7.1-1.8a1.3 1.3 0 0 1 1.2 1.3v9.3c0 .7-.6 1.3-1.3 1.2-2.6-.1-4.8.5-6.6 1.7"
        fill="currentColor"
        fillOpacity=".13"
      />
      <path d="M12 6.6v11.7" opacity=".7" />
      <path
        d="m16.4 8.2.65 1.6 1.6.65-1.6.65-.65 1.6-.65-1.6-1.6-.65 1.6-.65z"
        fill="currentColor"
        fillOpacity=".9"
        stroke="none"
      />
    </>
  ),
  profiles: (
    <>
      <path d="M12 3.5 20.2 7.7 12 12 3.8 7.7Z" fill="currentColor" fillOpacity=".17" />
      <path d="M3.8 12.1 12 16.3l8.2-4.2" opacity=".82" />
      <path d="M3.8 15.8 12 20l8.2-4.2" opacity=".55" />
    </>
  ),
  skins: (
    <>
      <path
        d="M8.4 4.4 4.9 6.2 3.5 10l2.9 1.2 1-2.2V20h11.2v-11l1 2.2 2.9-1.2-1.4-3.8-3.5-1.8a4.2 4.2 0 0 1-9.2 0Z"
        fill="currentColor"
        fillOpacity=".13"
      />
      <path d="M8.4 4.4a4.2 4.2 0 0 0 9.2 0" opacity=".75" />
    </>
  ),
  downloads: (
    <>
      <path
        d="M4.2 14.2v2.9a2.4 2.4 0 0 0 2.4 2.4h10.8a2.4 2.4 0 0 0 2.4-2.4v-2.9"
        fill="currentColor"
        fillOpacity=".12"
      />
      <path d="M12 3.8v10.5" />
      <path d="m8.1 10.5 3.9 3.9 3.9-3.9" />
    </>
  ),
  settings: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" fill="currentColor" fillOpacity=".22" />
    </>
  )
}

export function LauncherIcon({ page }: { page: Page }) {
  return (
    <svg
      className="launcher-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {icons[page]}
    </svg>
  )
}
