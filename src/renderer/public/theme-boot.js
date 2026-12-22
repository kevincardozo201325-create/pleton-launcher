// Applies the cached theme before the first paint so the boot screen and the
// window background match the palette chosen in Settings. Kept as an external
// file because the packaged app's CSP does not allow inline scripts.
;(() => {
  try {
    const theme = localStorage.getItem('pleton.theme')
    if (theme) document.documentElement.dataset.theme = theme
    const font = localStorage.getItem('pleton.font')
    if (font && !font.startsWith('custom:')) document.documentElement.dataset.font = font
    const animations = localStorage.getItem('pleton.animations')
    if (animations) document.documentElement.dataset.animations = animations
  } catch {
    /* keep the default Aurora theme */
  }
})()
