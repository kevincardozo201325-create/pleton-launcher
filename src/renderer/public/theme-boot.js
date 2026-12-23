// Applies the cached light/dark mode before the first paint so the boot screen
// and the window background match the chosen mode. Kept as an external file
// because the packaged app's CSP does not allow inline scripts.
;(() => {
  try {
    const theme = localStorage.getItem('pleton.theme')
    document.documentElement.classList.toggle('dark', theme !== 'light')
    const font = localStorage.getItem('pleton.font')
    if (font && !font.startsWith('custom:')) document.documentElement.dataset.font = font
    const animations = localStorage.getItem('pleton.animations')
    if (animations) document.documentElement.dataset.animations = animations
  } catch {
    /* keep the default dark mode */
  }
})()
