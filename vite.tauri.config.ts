import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  server: { port: 5183, strictPort: true, fs: { allow: [__dirname] } },
  build: { outDir: resolve(__dirname, 'out/tauri'), emptyOutDir: true },
  resolve: {
    alias: {
      electron: resolve(__dirname, 'src/tauri-bridge/electron.ts'),
      '@': resolve(__dirname, 'src/renderer/src'),
      '@shared': resolve(__dirname, 'src/shared'),
      '@renderer': resolve(__dirname, 'src/renderer/src')
    }
  },
  plugins: [
    {
      name: 'pleton-tauri-entry',
      transformIndexHtml: {
        order: 'pre',
        handler: (html: string) => html.replace('/src/main.tsx', '/../tauri-bridge/entry.ts')
      }
    },
    react(),
    tailwindcss()
  ]
})
