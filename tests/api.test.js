import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { once } from 'node:events'
import { createApp } from '../backend/src/routes/api.js'
import { validateSnapshot, loadSnapshot } from '../backend/src/services/snapshot.js'
import { answer, fold, stats, search } from '../shared/query.js'
import { relation, validateGeometry, locator } from '../shared/geo.js'
import { normalize } from '../backend/src/services/normalize.js'
import { dir, root } from '../backend/src/config.js'
const read = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'))
const demo = read('fixtures/demo.json')
const copy = () => structuredClone(demo)
async function api(t, s) {
  const server = createApp(s).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return (path) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/v1' + path, {
      headers: { Origin: 'http://localhost:5173' },
    })
}
test('Dữ liệu mẫu độc lập, có đủ 6 lớp', () => {
  validateSnapshot(demo)
  assert.equal(Object.keys(demo.manifest.layers).length, 6)
  assert.deepEqual(stats(demo, {}), read('fixtures/expected.json'))
})
test('Đầu ra REST, CORS, trạng thái sức khỏe, phiên bản và lỗi đầu vào', async (t) => {
  const get = await api(t, demo)
  const res = await get('/health')
  assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  assert.deepEqual(await res.json(), { status: 'ok' })
  for (const uri of ['/manifest', '/layers/wards', '/layers/poi', '/stats', '/search?q=duong']) {
    const r = await get(uri)
    assert.equal(r.status, 200)
    assert.equal((await r.json()).dataset_version, demo.manifest.dataset_version)
  }
  for (const uri of [
    '/search',
    '/search?q=%20',
    '/search?q=' + 'a'.repeat(101),
    '/layers/poi?category=abc',
    '/stats?category=food&category=finance',
    '/stats?ward_code=999',
    '/stats?category=all',
    '/layers/roads?bbox=a',
  ]) {
    const r = await get(uri)
    assert.equal(r.status, 400)
    assert.ok((await r.json()).error.message)
  }
  assert.equal((await get('/layers/population')).status, 404)
  assert.equal((await get('/layers/fake')).status, 404)
})
test('Snapshot không hợp lệ trả 503', async (t) => {
  const get = await api(t, null)
  assert.equal((await get('/health')).status, 503)
  assert.equal((await get('/manifest')).status, 503)
})
test('Bỏ dấu, ưu tiên tên khớp, giới hạn kết quả', () => {
  assert.equal(fold(' ĐÔNG   Hải '), 'dong hai')
  const s = copy()
  s.data.poi.features[0].properties.name = 'Đông'
  s.data.poi.features[1].properties.name = 'Đông Nam'
  const r = search(s, { q: 'dong' })
  assert.equal(r[0].name, 'Đông')
  assert.ok(r[1].name.startsWith('Đông'))
  assert.ok(search(s, { q: 'a' }).length <= 50)
})
test('Lọc POI không đổi doanh nghiệp, lọc ngành không đổi POI', () => {
  const all = stats(demo, {}),
    food = stats(demo, { category: 'food' })
  assert.equal(food.company_count, all.company_count)
  assert.ok(food.poi_count < all.poi_count)
  const sector = stats(demo, { industry: demo.manifest.industries[0] })
  assert.equal(sector.poi_count, all.poi_count)
  assert.ok(sector.company_count < all.company_count)
  assert.equal(stats(demo, { ward_code: '001' }).road_length_km, null)
})
test('Giá trị chưa biết và số 0 được phân biệt', () => {
  const s = copy()
  s.manifest.layers.companies.available = false
  s.data.companies.features = []
  assert.equal(stats(s, {}).company_count, null)
  assert.equal(stats(s, { ward_code: '009' }).population_total, null)
  s.data.wards.features[8].properties.population = 0
  assert.equal(stats(s, { ward_code: '009' }).population_total, 0)
})
test('Có dữ liệu doanh nghiệp nhưng không có cơ sở khớp cả hai bộ lọc', () => {
  const ward_code = '001'
  const industry = 'Bán lẻ'
  assert.ok(stats(demo, { ward_code }).company_count > 0)
  assert.ok(stats(demo, { industry }).company_count > 0)
  assert.equal(stats(demo, { ward_code, industry }).company_count, 0)
})
test('Phát hiện điểm ngoài, biên, lỗ và đảo', () => {
  const ring = (x, y, size) => [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
    [x, y],
  ]
  const g = {
    type: 'MultiPolygon',
    coordinates: [[ring(106, 20, 1), ring(106.2, 20.2, 0.3)], [ring(107, 21, 0.2)]],
  }
  assert.equal(relation([106.3, 20.3], g), 0)
  assert.equal(relation([107.1, 21.1], g), 1)
  const hit = locator([{ geometry: g, properties: { ward_code: '00001' } }])
  assert.equal(hit([106, 20.2]).location_flag, 'boundary')
  assert.equal(hit([107.1, 21.1]).ward_code, '00001')
  assert.equal(hit([108, 21.3]).location_flag, 'outside')
})
test('Từ chối hình học hỏng hoặc ID trùng', () => {
  assert.throws(() => validateGeometry('poi', { type: 'Point', coordinates: [20.8, 106.8] }))
  assert.throws(() => validateGeometry('roads', { type: 'LineString', coordinates: [[106, 20]] }))
  const s = copy()
  s.data.poi.features[1] = s.data.poi.features[0]
  assert.throws(() => validateSnapshot(s))
})
test('Nhập doanh nghiệp, gán mã qua tọa độ và giữ mã số thuế có số 0 đầu', () => {
  const p = demo.data.wards.features[0].properties
  const company = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: p.demo_label },
    properties: {
      id: 'test',
      ten_doanh_nghiep: 'Cơ sở kiểm thử',
      ma_so_thue: '001234',
      nganh_nghe: 'Vận tải',
    },
  }
  const data = normalize(
    { wards: demo.data.wards, companies: { features: [company] } },
    { expected_wards: 18 },
    { counts: {}, examples: {} },
  )
  const f = data.companies.features[0].properties
  assert.equal(f.ward_code, p.ward_code)
  assert.equal(f.tax_code, '001234')
  assert.equal(f.industry, 'Vận tải')
})
test(
  'Đối chiếu bộ dữ liệu tích hợp ngày 25/12/2026',
  { skip: !existsSync(join(dir, 'manifest.json')) || !process.env.HP_BASELINE },
  () => {
    const s = loadSnapshot(dir),
      a = stats(s, {})
    assert.equal(a.population_total, 4244050)
    assert.equal(a.population_wards_count, 114)
    assert.equal(a.poi_count, 4168)
    assert.equal(a.by_ward.filter((x) => x.poi_count > 0).length, 104)
    assert.equal(a.company_count, 224)
    assert.equal(s.data.companies.features.length, 224)
    assert.equal(s.manifest.layers.companies.available, true)
    assert.equal(s.manifest.industries.length, 9)
    assert.equal(a.by_ward.filter((x) => x.company_count > 0).length, 37)
    assert.equal(s.data.roads.features.length, 101637)
    assert.equal(a.road_length_km, 21473.997)
    assert.equal(answer(s, '/layers/roads', { overview: '1' }).data.features.length, 6107)
    const local = answer(s, '/layers/roads', { bbox: '106.31,20.91,106.35,20.97' }).data.features
    assert.ok(local.length > 0 && local.length < 101637)
    assert.equal(stats(s, { ward_code: '10507', category: 'education' }).poi_count, 3)
    assert.equal(stats(s, { ward_code: '10507' }).population_total, 48487)
    assert.equal(s.data.province.features[0].properties.population_average_2025, 4149900)
  },
)
