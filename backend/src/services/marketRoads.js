import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const scripts = fileURLToPath(new URL('../../scripts/', import.meta.url))
const python = join(scripts, '..', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')

export function prepareMarket(dir, required = false) {
  if (!existsSync(python) && !required && !process.env.GIS_PYTHON) {
    console.warn('Chưa cài GIS. Chạy npm run prepare:roads sau khi cài thư viện theo README.')
    return
  }
  const run = spawnSync(process.env.GIS_PYTHON || (existsSync(python) ? python : 'python'),
    ['-B', join(scripts, 'market_roads.py'), dir], { stdio: 'inherit' })
  if (run.error || run.status !== 0) throw Error('Không tạo được mật độ đường bộ. Kiểm tra môi trường GIS.')
}

export function loadMarket(dir, manifest, wards) {
  const path = join(dir, 'market-roads.json')
  if (!existsSync(path)) return null
  const file = JSON.parse(readFileSync(path, 'utf8'))
  const good = n => Number.isFinite(n) && n >= 0
  if (file.version !== 1 || file.dataset_version !== manifest.dataset_version ||
      ['roads','wards'].some(k => file.hashes?.[k] !== manifest.layers[k].sha256)) {
    console.warn('Mật độ đường bộ khác phiên bản. Chạy lại prepare:roads.')
    return null
  }
  const rows = file.rows
  if (Object.keys(rows).length !== manifest.wards.length) throw Error('Sai số đơn vị đường bộ')
  for (const { properties: { ward_code: code, area_km2: area } } of wards.features) {
    const r = rows[code]
    const length = r?.road_length_km
    if (r?.ward_code !== code || typeof r.available !== 'boolean' ||
        (length !== null && !good(length)) ||
        (r.available ? !good(length) || !good(r.road_density_km_km2) || !(area > 0) ||
          Math.abs(length / area - r.road_density_km_km2) > 1e-8 : r.road_density_km_km2 !== null))
      throw Error('Sai mật độ đường bộ ' + code)
    if (length !== null) {
      const parts = Object.values(r.length_by_road_group)
      if (!parts.every(good) || Math.abs(parts.reduce((a,b) => a+b, 0) - length) > 1e-7)
        throw Error('Sai phân bổ đường bộ ' + code)
    }
  }
  return rows
}
