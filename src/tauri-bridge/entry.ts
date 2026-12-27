/* Tauri boot: expose window.pleton, emulate the frameless window behaviour, then start the UI. */
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import '../preload/index'

function dragRegion(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  const style = getComputedStyle(target)
  const value = style.getPropertyValue('-webkit-app-region') || style.getPropertyValue('app-region')
  return value.trim() === 'drag'
}

document.addEventListener('mousedown', (event) => {
  if (event.button !== 0 || !dragRegion(event.target)) return
  event.preventDefault()
  const win = getCurrentWindow()
  void (event.detail === 2 ? win.toggleMaximize() : win.startDragging())
})

function openExternal(url: string): void {
  void invoke('pleton', { channel: 'pleton:shell:open-external', args: [url] })
}

window.open = (url) => {
  if (url) openExternal(String(url))
  return null
}

document.addEventListener('click', (event) => {
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null
  const href = link?.getAttribute('href') ?? ''
  if (!/^https?:\/\//i.test(href) || event.defaultPrevented) return
  event.preventDefault()
  openExternal(href)
})

void import('../renderer/src/main')
