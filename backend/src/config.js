import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
export const base = fileURLToPath(new URL('../', import.meta.url))
export const root = resolve(base, '..')
if (existsSync(join(base, '.env'))) process.loadEnvFile(join(base, '.env'))
export const dir = resolve(base, process.env.DATA_DIR || 'data/approved')
export const port = Number(process.env.PORT || 3001)
export const allowed = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:4173')
  .split(',')
  .map((x) => x.trim())
