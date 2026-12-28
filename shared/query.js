import { market } from './market.js'
import { bounds, fc, layerIds } from './geo.js'
export const categories = [
  'education',
  'healthcare',
  'food',
  'retail',
  'tourism',
  'transport',
  'finance',
  'services',
  'other',
]
export function fold(x) {
  return String(x ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim()
}
export function fault(status, code, message) {
  return Object.assign(Error(message), { status, code })
}
const invalid = (msg) => fault(400, 'INVALID_FILTER', msg)
export function validateQuery(manifest, q, search = false) {
  for (let [k, v] of Object.entries(q)) {
    if (
      !['category', 'industry', 'ward_code', ...(search ? ['q'] : [])].includes(k) ||
      typeof v !== 'string' ||
      !v.trim()
    )
      throw invalid('Tham số không hợp lệ')
    if (k === 'category' && !categories.includes(v)) throw invalid('Nhóm POI không hợp lệ')
    if (k === 'industry' && !manifest.industries.includes(v)) throw invalid('Ngành không hợp lệ')
    if (k === 'ward_code' && !manifest.wards.some((w) => w.ward_code === v))
      throw invalid('Mã đơn vị không hợp lệ')
  }
  if (search && (!fold(q.q) || q.q.trim().length > 100))
    throw fault(400, 'INVALID_QUERY', 'Từ khóa cần từ 1 đến 100 ký tự')
}
export function filtered(s, k, q) {
  const byCode =
    q.ward_code && k !== 'province' && (k !== 'roads' || s.manifest.roads_segmented_by_ward)
  const byCategory = k === 'poi' && q.category,
    byIndustry = k === 'companies' && q.industry
  if (!byCode && !byCategory && !byIndustry) return s.data[k]
  return fc(
    s.data[k].features.filter(
      ({ properties: p }) =>
        (!byCode || p.ward_code === q.ward_code) &&
        (!byCategory || p.category === q.category) &&
        (!byIndustry || p.industry === q.industry),
    ),
  )
}
function grouped(counts, key) {
  return [...counts]
    .map(([group, count]) => ({ [key]: group, count }))
    .sort((a, b) => b.count - a.count || String(a[key]).localeCompare(String(b[key]), 'vi'))
}
export function stats(s, q) {
  const has = (k) => s.manifest.layers[k].available
  const perWard = s.manifest.roads_segmented_by_ward
  const rows = new Map()
  let sum = 0,
    n = 0
  for (const { properties: p } of filtered(s, 'wards', q).features) {
    if (p.population != null) {
      sum += p.population
      n++
    }
    rows.set(p.ward_code, {
      ward_code: p.ward_code,
      name: p.name,
      population: p.population,
      poi_count: has('poi') ? 0 : null,
      company_count: has('companies') ? 0 : null,
      road_length_km: perWard && has('roads') ? 0 : null,
    })
  }
  const cats = new Map(),
    sectors = new Map()
  const poi = filtered(s, 'poi', q).features,
    companies = filtered(s, 'companies', q).features
  for (let [items, groups, col, key] of [
    [poi, cats, 'poi_count', 'category'],
    [companies, sectors, 'company_count', 'industry'],
  ]) {
    for (const { properties: p } of items) {
      const row = rows.get(p.ward_code)
      if (row) row[col]++
      groups.set(p[key], (groups.get(p[key]) || 0) + 1)
    }
  }
  let meters = 0
  const roads = filtered(s, 'roads', q).features
  if (!perWard && s.roadMeters != null) meters = s.roadMeters
  else if (!q.ward_code || perWard)
    for (const { properties: p } of roads) {
      meters += p.length_m
      if (perWard && rows.has(p.ward_code)) rows.get(p.ward_code).road_length_km += p.length_m / 1000
    }
  const round = (x) => Math.round(x * 1000) / 1000
  return {
    population_total: n ? sum : null,
    population_wards_count: n,
    poi_count: has('poi') ? poi.length : null,
    company_count: has('companies') ? companies.length : null,
    road_length_km: !has('roads') || (q.ward_code && !perWard) ? null : round(meters / 1000),
    by_ward: [...rows.values()].map((row) => ({
      ...row,
      road_length_km: row.road_length_km == null ? null : round(row.road_length_km),
    })),
    poi_by_category: grouped(cats, 'category'),
    company_by_industry: grouped(sectors, 'industry'),
  }
}
export function search(s, q) {
  const term = fold(q.q),
    hits = []
  for (let k of ['wards', 'poi', 'companies', 'roads']) {
    for (let { properties: p } of filtered(s, k, q).features) {
      if (!p.name) continue
      const name = fold(p.name)
      if (!name.includes(term)) continue
      hits.push({
        rank: name === term ? 0 : name.startsWith(term) ? 1 : 2,
        layer_id: k,
        feature_id: p.id,
        name: p.name,
        ward_code: p.ward_code ?? null,
      })
    }
  }
  return hits
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.layer_id.localeCompare(b.layer_id) ||
        a.feature_id.localeCompare(b.feature_id),
    )
    .slice(0, 50)
    .map(({ layer_id, feature_id, name, ward_code }) => ({ layer_id, feature_id, name, ward_code }))
}
// Gửi một trong hai mức chi tiết. Giữ đường đang chọn kể cả khi tìm ở mức tổng quan.
function roadView(s, q) {
  const { bbox, feature_id, overview, ...filters } = q
  validateQuery(s.manifest, filters)
  if (
    (overview !== undefined && overview !== '1') ||
    (feature_id !== undefined && typeof feature_id !== 'string') ||
    (bbox !== undefined && typeof bbox !== 'string')
  )
    throw invalid('Tham số giao thông sai')
  const list = filtered(s, 'roads', filters).features
  if (bbox !== undefined) {
    const values = bbox.split(',').map(Number),
      [a, b, c, d] = values
    if (
      values.length !== 4 ||
      !values.every(Number.isFinite) ||
      a >= c ||
      b >= d ||
      a < -180 ||
      b < -90 ||
      c > 180 ||
      d > 90
    )
      throw invalid('Khung bản đồ không hợp lệ')
    return fc(
      list.filter((f, i) => {
        const [[x, y], [u, v]] =
          list === s.data.roads.features && s.roadBoxes ? s.roadBoxes[i] : bounds(f.geometry)
        return f.id === feature_id || (x <= c && y <= d && u >= a && v >= b)
      }),
    )
  }
  if (overview === '1') {
    if (!feature_id && list === s.data.roads.features && s.overview) return fc(s.overview)
    return fc(list.filter((f) => f.properties.overview !== false || f.id === feature_id))
  }
  return fc(list)
}
export function answer(s, path, q = {}) {
  if (path === '/health') return { status: 'ok' }
  let data
  if (path === '/manifest') data = s.manifest
  else if (path === '/market/options' || path === '/market/analysis') data = market(s, path, q)
  else if (path === '/layers/roads') data = roadView(s, q)
  else {
    validateQuery(s.manifest, q, path === '/search')
    if (path === '/search') data = search(s, q)
    else if (path === '/stats') data = stats(s, q)
    else if (path.startsWith('/layers/') && layerIds.includes(path.slice(8)))
      data = filtered(s, path.slice(8), q)
    else throw fault(404, 'NOT_FOUND', 'Không có tài nguyên này')
  }
  return { dataset_version: s.manifest.dataset_version, data }
}
