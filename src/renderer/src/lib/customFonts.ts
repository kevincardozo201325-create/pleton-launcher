import type { CustomFont } from '@shared/types'

const loaded = new Map<CustomFont['id'], Promise<FontFace>>()

export async function loadCustomFont(id: CustomFont['id']): Promise<FontFace> {
  let pending = loaded.get(id)
  if (!pending) {
    pending = (async () => {
      const source = await window.pleton.fonts.read(id)
      const face = new FontFace(`PletonCustom-${id.slice('custom:'.length)}`, `url("${source}")`)
      await face.load()
      document.fonts.add(face)
      return face
    })()
    loaded.set(id, pending)
    void pending.catch(() => loaded.delete(id))
  }
  return pending
}

export async function forgetCustomFont(id: CustomFont['id']): Promise<void> {
  const pending = loaded.get(id)
  loaded.delete(id)
  if (pending) {
    const face = await pending.catch(() => null)
    if (face) document.fonts.delete(face)
  }
}
