import { join, resolve, relative, dirname } from 'node:path'
import { existsSync, readFileSync, mkdirSync, writeFileSync, renameSync, mkdtempSync } from 'node:fs'
import { dir, root } from '../src/config.js'
import { layerIds } from '../../shared/geo.js'
import { normalize } from '../src/services/normalize.js'
import { makeManifest, validateSnapshot, digest } from '../src/services/snapshot.js'

import { prepareMarket } from '../src/services/marketRoads.js'

const json = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
const opt = process.argv.slice(2)
const onlyInspect = opt.includes('--inspect')
const config = json(join(root, 'configs/sources.json'))
const sourceRoot = resolve(process.env.SOURCE_ROOT || root)
let overviewIds = null
const report = { counts: {}, examples: {}, inputs: {} },
  raw = {},
  meta = {}
function run() {
  if (opt.includes('--if-missing') && existsSync(join(dir, 'manifest.json'))) {
    console.log('Đã có dữ liệu. Khi nguồn thay đổi, dừng backend rồi chạy npm run update:data.')
    return
  }

  for (let key of ['province', 'wards', 'population', 'roads', 'poi', 'companies']) {
    const full =
      key === 'roads' &&
      !opt.includes('--web-only') &&
      existsSync(join(sourceRoot, config.sources.roads_full))
    const src = full ? 'roads_full' : key
    if (full && existsSync(join(sourceRoot, config.sources.roads))) {
      overviewIds = new Set(
        json(join(sourceRoot, config.sources.roads)).features.map((f) => String(f.id)),
      )
      console.log('Tổng quan giao thông:', overviewIds.size)
    }
    const filename = config.sources[src],
      path = join(sourceRoot, filename)
    const available = existsSync(path)
    meta[key] = { ...config.metadata[src], input: available ? filename : null, available }
    if (!available) {
      if (key === 'companies')
        console.log('Chưa có tệp 06 của doanh nghiệp. Các lớp còn lại vẫn hoạt động.')
      else console.warn('Thiếu', filename)
      continue
    }
    const obj = json(path)
    if (
      obj.type !== 'FeatureCollection' ||
      !Array.isArray(obj.features) ||
      obj.features.some(
        (f) => f.type !== 'Feature' || !f.properties || typeof f.properties !== 'object',
      )
    )
      throw Error('Cần FeatureCollection có properties trong ' + filename)
    report.inputs[key] = {
      filename,
      count: obj.features.length,
      columns: [...new Set(obj.features.slice(0, 30).flatMap((f) => Object.keys(f.properties)))],
    }
    console.log(
      `${key} • ${obj.features.length} bản ghi • ${filename}`,
      report.inputs[key].columns.join(', '),
    )
    if (!onlyInspect) raw[key] = obj
  }
  if (onlyInspect) return
  if (!raw.province || !raw.wards)
    throw Error(
      'Cần cả 01 và 02 để tích hợp dữ liệu thật. Xem configs/sources.json hoặc dùng npm run demo.',
    )
  const data = normalize(raw, config, report)
  if (overviewIds) {
    let count = 0
    for (let f of data.roads.features) {
      f.properties.overview = overviewIds.has(f.id)
      if (f.properties.overview) count++
    }
    if (count !== overviewIds.size) throw Error('Một số ID bản web không khớp với bản đầy đủ.')
    meta.roads.overview_count = count
  }
  const files = {}
  for (let k of layerIds) {
    const str = JSON.stringify(data[k])
    files[k] = str
    Object.assign(meta[k], { size_bytes: Buffer.byteLength(str), sha256: digest(str) })
  }
  meta.population = {
    ...meta.population,
    source: meta.population.source ?? meta.wards.source,
    method: 'Ghép ward_code, ưu tiên 03, dùng 02 khi thiếu',
    size_bytes: meta.wards.size_bytes,
  }
  const version = 'hp-' + digest(JSON.stringify([meta, config])).slice(0, 12)
  const manifest = makeManifest(data, { ...config, meta, dataset_version: version })
  validateSnapshot({ manifest, data })
  const issues = Object.keys(report.counts)
  if (issues.length) console.warn('Cần rà soát:', report.counts)
  if (opt.includes('--strict')) {
    if (
      !raw.population ||
      !raw.poi ||
      !raw.roads ||
      !raw.companies ||
      manifest.layers.population.count !== config.expected_wards ||
      manifest.wards.length !== config.expected_wards ||
      issues.some((k) => /outside|boundary|mismatch|unmatched|conflict|orphan|missing_area/.test(k))
    )
      throw Error('Chưa đủ điều kiện kiểm tra nghiêm ngặt')
    for (const k in meta)
      for (let prop of ['source', 'collected_at', 'license', 'method', 'coverage'])
        if (!meta[k][prop]) throw Error('Thiếu metadata ' + k + '.' + prop)
  }
  if (existsSync(dir) && !existsSync(join(dir, 'manifest.json'))) {
    // Không nhận một thư mục bất kỳ làm nơi sao lưu tự động.
    throw Error('DATA_DIR đã tồn tại nhưng thiếu manifest.json. Hãy chọn thư mục đích mới.')
  }
  if (existsSync(dir) && !opt.includes('--replace'))
    throw Error(
      'Đã có snapshot. Dùng npm run prepare:data -- --replace để sao lưu bản trước và tạo lại.',
    )
  mkdirSync(dirname(dir), { recursive: true })
  const stage = mkdtempSync(dir + '-tmp-')
  for (let [k, str] of Object.entries(files)) writeFileSync(join(stage, k + '.geojson'), str)
  writeFileSync(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2))
  writeFileSync(join(stage, 'validation.json'), JSON.stringify(report, null, 2))
  if (meta.roads.input && meta.roads.input === config.sources.roads_full) prepareMarket(stage)
  const backup = dir + '-backup-' + Date.now()
  if (existsSync(dir)) renameSync(dir, backup)
  try {
    renameSync(stage, dir)
  } catch (e) {
    if (existsSync(backup)) renameSync(backup, dir)
    throw e
  }
  console.log(
    'Đã tạo',
    version,
    relative(root, dir),
    '• Xem validation.json và xác minh với người phụ trách trước khi công bố.',
  )
}
try {
  run()
} catch (e) {
  console.error('Không thể nhập dữ liệu:', e.message.slice(0, 260))
  process.exitCode = 1
}
