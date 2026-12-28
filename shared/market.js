// The same immutable snapshot powers Express and the standalone HTML export.
const cache = new WeakMap()
const sources = { poi: 'category', companies: 'industry' }
const valid = (n) => Number.isFinite(n) && n >= 0
const ratio = (n, d) => valid(n) && valid(d) && d > 0 && Number.isFinite(n/d) ? n/d : null
const mean = (a, b) => valid(a) && valid(b) ? (a + b) / 2 : null
const axes = ['residents', 'roads', 'activity', 'sector']
const names = {
  residents: 'Quy mô dân cư', roads: 'Mật độ đường bộ',
  activity: 'Địa điểm và doanh nghiệp', sector: 'Cơ sở cùng lĩnh vực',
}

function reject(message, status = 400) {
  throw Object.assign(new Error(message), { status, code: status === 409 ? 'STALE' : 'INVALID_MARKET' })
}

// Min-Max keeps missing values separate from zero. A constant indicator gets 50.
export function scale(values) {
  const data = values.filter(valid)
  const min = Math.min(...data), max = Math.max(...data)
  return values.map(n => !valid(n) ? null : min === max ? 50 : 100 * ((n - min) / (max - min)))
}

export function level(n) {
  if (!valid(n)) return 'missing'
  return n >= 75 ? 'veryHigh' : n >= 50 ? 'high' : n >= 25 ? 'medium' : 'low'
}

function index(snapshot) {
  if (cache.has(snapshot)) return cache.get(snapshot)
  const { manifest: m, data, marketRoads } = snapshot
  const totals = {}, fields = { poi: [], companies: [] }
  const counts = new Map()
  for (const [source, field] of Object.entries(sources)) {
    if (!m.layers[source].available) continue
    const all = totals[source] = new Map()
    for (const {properties: p} of data[source].features) {
      const code = p.ward_code
      if (!code) continue
      all.set(code, (all.get(code) || 0) + 1)
      if (!p[field]) continue
      const key = source + ':' + p[field]
      if (!counts.has(key)) {
        counts.set(key, new Map())
        fields[source].push(p[field])
      }
      const group = counts.get(key)
      group.set(code, (group.get(code) || 0) + 1)
    }
    fields[source].sort((a,b) => a.localeCompare(b, 'vi'))
  }
  const base = data.wards.features.map(({properties: p}) => {
    const code = p.ward_code
    const area = valid(p.area_km2) && p.area_km2 > 0 ? p.area_km2 : null
    const pop = m.layers.population.available && valid(p.population) ? p.population : null
    const poi = totals.poi ? totals.poi.get(code) ?? 0 : null
    const companies = totals.companies ? totals.companies.get(code) ?? 0 : null
    const road = marketRoads?.[code]
    return {
      ward_code: code, name: p.name, population: pop, area_km2: area,
      population_density: ratio(pop, area),
      road_length_km: road?.road_length_km ?? null,
      road_density: road?.available ? road.road_density_km_km2 : null,
      poi_count: poi, company_count: companies,
      poi_density: ratio(poi, area), company_density: ratio(companies, area),
    }
  })
  const available = {
    residents: base.some(r => valid(r.population_density)),
    roads: base.some(r => valid(r.road_density)),
    activity: base.some(r => valid(r.poi_density) && valid(r.company_density)),
    sector: counts.size > 0 && base.some(r => valid(r.area_km2)),
  }
  const result = { base, counts, options: { fields, available } }
  cache.set(snapshot, result)
  return result
}

export function rank(rows, weights) {
  const scaled = key => scale(rows.map(r => r[key]))
  const pop = scaled('population'), density = scaled('population_density')
  const roads = scaled('road_density'), poi = scaled('poi_density')
  const companies = scaled('company_density'), sector = scaled('sector_density')
  const total = axes.reduce((sum, k) => sum + weights[k], 0)
  const ranked = rows.map((row, i) => {
    const scores = [mean(pop[i], density[i]), roads[i], mean(poi[i], companies[i]), sector[i]]
    // A missing indicator blocks ranking only when its weight is positive.
    const missing = axes.filter((k,j) => weights[k] && !valid(scores[j]))
    const score = missing.length ? null :
      axes.reduce((sum,k,j) => sum + (weights[k] ? weights[k] * scores[j] : 0), 0) / total
    return { score, ward: { ...row, level: level(score), missing } }
  })
  const ordered = ranked.filter(r => valid(r.score)).sort((a,b) =>
    b.score - a.score || (a.ward.name || '').localeCompare(b.ward.name || '', 'vi') ||
    a.ward.ward_code.localeCompare(b.ward.ward_code, 'vi'))
  return {
    wards: ranked.map(r => r.ward),
    coverage: ordered.length,
    top: ordered.slice(0, 10).map(r => r.ward.ward_code),
  }
}

export function market(snapshot, path, q) {
  const optionsOnly = path === '/market/options'
  const keys = optionsOnly ? ['version'] : ['version', 'source', 'field', ...axes]
  if (Object.keys(q).some(k => !keys.includes(k)) || keys.some(k => typeof q[k] !== 'string'))
    reject('Thiếu hoặc sai tham số phân tích.')
  if (q.version !== snapshot.manifest.dataset_version)
    reject('Phiên bản dữ liệu đã thay đổi. Vui lòng tải lại.', 409)
  const { options, base, counts } = index(snapshot)
  if (optionsOnly) return options
  const selected = counts.get(q.source + ':' + q.field)
  if (!Object.hasOwn(sources, q.source) || !selected) reject('Lĩnh vực không hợp lệ hoặc chưa có dữ liệu.')
  const weights = {}
  for (const k of axes) {
    if (!/^[0-3]$/.test(q[k])) reject('Mức ưu tiên không hợp lệ.')
    weights[k] = Number(q[k])
    if (weights[k] && !options.available[k]) reject(names[k] + ' chưa có dữ liệu. Hãy chọn Không xét.')
  }
  if (!axes.some(k => weights[k])) reject('Cần xét ít nhất một tiêu chí.')
  return rank(base.map(r => {
    const n = selected.get(r.ward_code) ?? 0
    const perPerson = ratio(n, r.population)
    return { ...r, sector_count: n, sector_density: ratio(n, r.area_km2),
      sector_per_1000: perPerson == null ? null : perPerson * 1000 }
  }), weights)
}
