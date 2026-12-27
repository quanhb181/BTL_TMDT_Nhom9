import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { distanceKm, nearby, surveyCircle, validPoint } from '../src/radius.js'

const point = coordinates => ({ geometry: { type: 'Point', coordinates }, properties: {} })

test('Phân biệt thiếu dữ liệu, vùng trống, tâm và điểm trên biên', () => {
  const center = [106.5, 20.8]
  const edge = [106.51, 20.8]
  const data = { features: [point(edge), point(center), point([NaN, 20]), point([106, 91])] }
  assert.equal(validPoint(point(['106', 20]).geometry), false)
  assert.equal(validPoint({ type: 'LineString', coordinates: center }), false)
  assert.equal(nearby(null, center, 1, 'category'), null)
  assert.deepEqual(nearby(data, [107, 21], 5, 'category').rows, [])
  const km = distanceKm(center, edge)
  assert.deepEqual(nearby(data, center, km, 'category').rows.map(r => r.distance), [0, km])
  assert.equal(nearby(data, center, km - 1e-6, 'category').rows.length, 1)
})

// Kiểm chứng độc lập bằng góc giữa hai vectơ đơn vị trong không gian 3D.
function referenceKm(a, b) {
  function unit([lng, lat]) {
    const x = lng * Math.PI / 180
    const y = lat * Math.PI / 180
    return [Math.cos(y) * Math.cos(x), Math.cos(y) * Math.sin(x), Math.sin(y)]
  }
  const [x, y, z] = unit(a)
  const [u, v, w] = unit(b)
  return 6371.0088 * Math.atan2(Math.hypot(y*w-z*v, z*u-x*w, x*v-y*u), x*u+y*v+z*w)
}

const radii = [0.5, 1, 2, 5]
test('Đường tròn khép kín ở cả bốn mức bán kính', () => {
  for (const km of radii) {
    const center = [106.7, 20.85]
    const [ring] = surveyCircle(center, km).geometry.coordinates
    assert.deepEqual(ring[0], ring.at(-1))
    for (const xy of ring) assert.ok(Math.abs(referenceKm(center, xy) - km) < 1e-8)
  }
})

const dir = new URL('../../backend/data/approved/', import.meta.url)
test('Đối chiếu các lớp thực tế ở tâm POI và doanh nghiệp', {
  skip: !existsSync(new URL('manifest.json', dir)),
}, () => {
  const layers = ['poi', 'companies'].map(k => JSON.parse(readFileSync(new URL(k + '.geojson', dir))))
  for (const source of layers) {
    const origin = source.features.find(f => f.properties.name?.includes('WinMart')) || source.features[0]
    if (!origin) continue
    const center = origin.geometry.coordinates
    for (const layer of layers) {
      let previous = 0
      for (const km of radii) {
        const { rows, counts } = nearby(layer, center, km, layer === layers[0] ? 'category' : 'industry')
        const expected = layer.features.filter(f => referenceKm(center, f.geometry.coordinates) <= km)
        assert.deepEqual(new Set(rows.map(r => r.feature.id)), new Set(expected.map(f => f.id)))
        assert.equal([...counts.values()].reduce((a, b) => a + b, 0), rows.length)
        assert.ok(rows.length >= previous)
        if (layer === source) assert.ok(rows.some(r => r.feature === origin && r.distance === 0))
        rows.forEach(({ feature, distance }, i) => {
          assert.ok(!i || rows[i-1].distance <= distance)
          assert.ok(Math.abs(referenceKm(center, feature.geometry.coordinates) - distance) < 1e-8)
        })
        previous = rows.length
      }
    }
  }
})
