import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { once } from 'node:events'
import { scale, level, rank } from '../shared/market.js'
import { answer } from '../shared/query.js'
import { createApp } from '../backend/src/routes/api.js'
import { loadSnapshot } from '../backend/src/services/snapshot.js'
import { dir } from '../backend/src/config.js'
import { join } from 'node:path'

const demo = JSON.parse(readFileSync(new URL('../fixtures/demo.json', import.meta.url)))
const off = { residents: 0, roads: 0, activity: 0, sector: 0 }
const request = { version: demo.manifest.dataset_version, source: 'poi', field: 'food',
  residents: '2', roads: '0', activity: '2', sector: '2' }
const analyze = (s, q = {}) => answer(s, '/market/analysis', { ...request, ...q }).data

test('Min-Max toàn thành phố, hằng số và biên nhãn', () => {
  assert.deepEqual(scale([null, 0, 10, 40, -1, Infinity, NaN]), [null,0,25,100,null,null,null])
  assert.deepEqual(scale([0, 0, null]), [50,50,null])
  assert.deepEqual([null,0,24.99,25,49.99,50,74.99,75,100].map(level),
    ['missing','low','low','medium','medium','high','high','veryHigh','veryHigh'])
})

test('Hai thành phần có ảnh hưởng ngang nhau, thiếu một chỉ số khác với không ghi nhận', () => {
  const rows = [0,1].map(n => ({
    ward_code: String(n), population:n, population_density:1-n,
    poi_density:n, company_density:1-n, road_density:n, sector_density:1-n,
  }))
  for (const k of ['residents','activity']) {
    const r = rank(rows, {...off, [k]:2})
    assert.deepEqual(r.wards.map(w => w.level), ['high','high'])
  }
  rows[1].company_density = null
  assert.deepEqual(rank(rows, {...off, activity:2}).top,['0'])
  assert.deepEqual(rank(rows, {...off, roads:3, sector:1}).top,['1','0'])
  assert.deepEqual(rank(rows, {...off, roads:1, sector:3}).top,['0','1'])
})

test('Thứ tự ổn định khi đồng điểm, giới hạn 10 và không tự nâng mức', () => {
  const rows = Array.from({length:14}, (_,i) => ({
    ward_code:String(i).padStart(2,'0'), name:i === 12 ? 'An' : 'Bình', road_density:i === 13 ? null : 2,
  }))
  const result = rank(rows, {...off, roads:1})
  assert.equal(result.top.length,10)
  assert.deepEqual(result.top.slice(0,3), ['12','00','01'])
  assert.equal(result.coverage,13)
  assert.equal(result.wards[0].level,'high')
  assert.equal(result.wards[13].level,'missing')
  assert.deepEqual(rank(rows.reverse(), {...off,roads:1}).top,result.top)
})

test('Chọn đúng nguồn, đúng ngành, không coi thiếu lớp là 0', () => {
  const a = analyze(demo)
  assert.deepEqual(a,analyze(demo))
  const field = demo.manifest.industries[0]
  const b = analyze(demo,{source:'companies',field})
  assert.notDeepEqual(a.wards.map(r => r.sector_count), b.wards.map(r => r.sector_count))
  assert.equal(b.wards.reduce((sum,r) => sum+r.sector_count,0),
    demo.data.companies.features.filter(f => f.properties.industry === field).length)
  const s = structuredClone(demo)
  s.manifest.layers.companies.available = false
  assert.throws(() => analyze(s), /Không xét/)
  const result = analyze(s,{activity:'0'})
  assert.ok(result.wards.every(r => r.company_count === null))
  assert.ok(result.wards.some(r => r.sector_count === 0))
  assert.throws(() => analyze(demo,{roads:'2'}), /Không xét/)
})

test('REST từ chối sai nguồn, phiên bản, mức ưu tiên, tham số lặp và bỏ hết tiêu chí', async t => {
  const server = createApp(demo).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1/market/'
  const query = (q,extra='') => fetch(base+'analysis?'+new URLSearchParams({...request,...q})+extra)
  const options = await fetch(base+'options?version='+request.version)
  assert.equal((await options.json()).data.available.roads,false)
  assert.equal((await query({})).status,200)
  assert.equal((await query({version:'old'})).status,409)
  for (const q of [off,{source:'roads'},{residents:4},{sector:-1},{field:'__invalid'},{other:1}])
    assert.equal((await query(q)).status,400)
  assert.equal((await query({},'&sector=1')).status,400)
})

test('Đối chiếu GIS với snapshot, không lộ điểm, đúng mã và phạm vi', {
  skip: !existsSync(join(dir, 'market-roads.json')),
}, () => {
  const s = loadSnapshot(dir)
  const version = s.manifest.dataset_version
  const {fields} = answer(s,'/market/options',{version}).data
  assert.deepEqual(Object.keys(s.marketRoads).sort(),s.manifest.wards.map(w=>w.ward_code).sort())
  for (const [source, values] of Object.entries(fields)) for (const field of values) {
    const r = analyze(s,{version,source,field,roads:'2'})
    assert.ok(r.top.length <= 10)
    assert.equal(r.wards.length,s.manifest.wards.length)
    assert.ok(r.wards.every(w => !('score' in w) && w.road_density >= 0))
  }
})
