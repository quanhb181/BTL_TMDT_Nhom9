import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
const shared = (path) => fileURLToPath(new URL(path, import.meta.url))
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    fs: {
      allow: [shared('.'), shared('../fixtures'), shared('../shared')],
    },
  },
  preview: { port: 4173, strictPort: true },
})
