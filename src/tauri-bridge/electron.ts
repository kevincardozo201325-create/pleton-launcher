/* Stands in for the `electron` module so the same preload API runs on Tauri. */
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'

type Listener = (event: unknown, payload: any) => void
const listeners = new Map<Listener, Promise<UnlistenFn>>()

export const contextBridge = {
  exposeInMainWorld(key: string, value: unknown): void {
    ;(window as unknown as Record<string, unknown>)[key] = value
  }
}

export const ipcRenderer = {
  invoke(channel: string, ...args: unknown[]): Promise<unknown> {
    return invoke('pleton', { channel, args: args.map((arg) => arg ?? null) })
  },
  on(channel: string, listener: Listener): void {
    listeners.set(listener, listen(channel, (event) => listener(null, event.payload)))
  },
  removeListener(_channel: string, listener: Listener): void {
    void listeners.get(listener)?.then((unlisten) => unlisten())
    listeners.delete(listener)
  }
}
