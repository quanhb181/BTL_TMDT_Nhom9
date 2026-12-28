import { loadMarket } from './marketRoads.js'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { bounds, layerIds, validateGeometry } from '../../../shared/geo.js'
import { categories } from '../../../shared/query.js'
export function makeManifest(data, details = {}) {
  const {
    is_demo = false,
    dataset_version = 'demo-v1',
    boundary_version = 'illustration',
    expected_wards = null,
    roads_segmented_by_ward = false,
    meta = {},
  } = details
  const wards = data.wards.features
    .map(({ properties: { ward_code, name, id } }) => ({ ward_code, name, feature_id: id }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'vi'))
  const industries = [
    ...new Set(data.companies.features.map((f) => f.properties.industry).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, 'vi'))
  const layers = {}
  for (const k of layerIds) {
    layers[k] = {
      file: k + '.geojson',
      count: data[k].features.length,
      available: true,
      source: is_demo ? 'Mô phỏng' : null,
      method: is_demo ? 'Tự tạo để kiểm thử' : null,
      coverage: is_demo ? 'Minh họa' : null,
      license: null,
      collected_at: null,
      ...meta[k],
    }
  }
  layers.population = {
    ...layers.wards,
    ...meta.population,
    source_layer: 'wards',
    available: data.wards.features.some((f) => f.properties.population != null),
    count: data.wards.features.filter((f) => f.properties.population != null).length,
  }
  return {
    schema_version: '1.0',
    dataset_version,
    is_demo,
    boundary_version,
    expected_wards,
    roads_segmented_by_ward,
    wards,
    industries,
    categories,
    poi_categories: [...new Set(data.poi.features.map((f) => f.properties.category))],
    layers,
  }
}
export function validateSnapshot({ data, manifest: m }) {
  if (
    !m?.dataset_version ||
    m.schema_version !== '1.0' ||
    m.layers?.population?.source_layer !== 'wards'
  )
    throw Error('Manifest thiếu phiên bản hoặc lớp dân số')
  const codes = new Set()
  for (let k of layerIds) {
    const layer = data[k],
      meta = m.layers[k]
    if (
      layer?.type !== 'FeatureCollection' ||
      !Array.isArray(layer.features) ||
      layer.features.length !== meta?.count ||
      typeof meta.available !== 'boolean' ||
      (!meta.available && meta.count)
    )
      throw Error('Sai số lượng hoặc metadata ' + k)
    if (['province', 'wards'].includes(k) && !meta.count) throw Error('Thiếu lớp bắt buộc ' + k)
    const ids = new Set()
    for (let f of layer.features) {
      const p = f.properties
      if (
        f.type !== 'Feature' ||
        !p ||
        typeof p.id !== 'string' ||
        !p.id ||
        f.id !== p.id ||
        ids.has(p.id) ||
        !(typeof p.name === 'string' || p.name === null)
      )
        throw Error('Sai hoặc trùng id/name ' + k)
      ids.add(p.id)
      validateGeometry(k, f.geometry)
      if (k === 'wards') {
        if (
          !p.ward_code ||
          typeof p.ward_code !== 'string' ||
          codes.has(p.ward_code) ||
          (p.population !== null && (!Number.isSafeInteger(p.population) || p.population < 0)) ||
          (p.area_km2 !== null && !(Number.isFinite(p.area_km2) && p.area_km2 > 0))
        )
          throw Error('Sai thuộc tính xã ' + p.id)
        codes.add(p.ward_code)
        const density =
          p.population != null && p.area_km2
            ? Math.round((p.population / p.area_km2) * 100) / 100
            : null
        if (
          p.population_density !== density ||
          ![null, 'ward', 'commune', 'special_zone'].includes(p.admin_type)
        )
          throw Error('Sai mật độ/loại đơn vị ' + p.id)
      }
      if (k !== 'province' && p.ward_code !== null && !codes.has(p.ward_code))
        throw Error('Sai mã đơn vị ' + p.id)
      if (
        k === 'roads' &&
        (!Number.isFinite(p.length_m) ||
          p.length_m < 0 ||
          !p.road_class ||
          (m.roads_segmented_by_ward && !p.ward_code))
      )
        throw Error('Sai thuộc tính đường ' + p.id)
      if (k === 'poi' && !categories.includes(p.category)) throw Error('Sai nhóm POI ' + p.id)
      if (
        k === 'companies' &&
        (!['unknown', 'verified', 'approximate'].includes(p.coord_quality) ||
          ['industry', 'address', 'tax_code'].some(
            (col) => p[col] !== null && typeof p[col] !== 'string',
          ))
      )
        throw Error('Sai thuộc tính doanh nghiệp ' + p.id)
    }
  }
  const check = makeManifest(data)
  if (
    JSON.stringify(check.wards) !== JSON.stringify(m.wards) ||
    JSON.stringify(check.industries) !== JSON.stringify(m.industries) ||
    check.layers.population.count !== m.layers.population.count
  )
    throw Error('Danh mục trong manifest không khớp')
  return { data, manifest: m }
}
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
export function loadSnapshot(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')),
    data = {}
  for (const k of layerIds) {
    const meta = manifest.layers[k],
      path = join(dir, k + '.geojson')
    const bytes = readFileSync(path)
    if (
      meta.file !== k + '.geojson' ||
      statSync(path).size !== meta.size_bytes ||
      digest(bytes) !== meta.sha256
    )
      throw Error('File đã thay đổi: ' + k)
    data[k] = JSON.parse(bytes.toString('utf8'))
  }
  const snapshot = validateSnapshot({ data, manifest })
  snapshot.marketRoads = loadMarket(dir, manifest, data.wards)
  snapshot.roadBoxes = data.roads.features.map((f) => bounds(f.geometry))
  snapshot.overview = data.roads.features.filter((f) => f.properties.overview !== false)
  snapshot.roadMeters = data.roads.features.reduce((n, f) => n + f.properties.length_m, 0)
  return snapshot
}
