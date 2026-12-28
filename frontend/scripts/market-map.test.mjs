import test from 'node:test'
import assert from 'node:assert/strict'
import { mountMap } from '../src/map/mapAdapter.js'

test('Mô phỏng WeMap: màu theo vùng, chọn vùng, cập nhật và dọn listener', t => {
  const sources = new Map(), layers = new Map(), events = new Map()
  let clicked, removed = false
  const previous = globalThis.ResizeObserver
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  t.after(() => {
    if (previous) globalThis.ResizeObserver = previous
    else delete globalThis.ResizeObserver
  })
  class WeMap {
    on(k, fn) { events.set(k, fn) }
    off(k, fn) { assert.equal(events.get(k), fn); events.delete(k) }
    addSource(key) {
      assert.ok(!sources.has(key))
      sources.set(key, { setData(value) { this.value = value } })
    }
    getSource(key) { return sources.get(key) }
    addLayer(layer) {
      assert.ok(!layers.has(layer.id))
      layers.set(layer.id, layer)
    }
    setLayoutProperty() {}
    queryRenderedFeatures() {
      return [{ layer: {id: 'hp-wards-fill'}, properties: {id:'001'} }]
    }
    remove() { removed = true }
  }
  const map = mountMap({ WeMap }, {}, null, {
    click: item => { clicked = item }, ready() {}, error: msg => assert.fail(msg),
  })
  const update = color => map.sync({
    market: true, visibleLayers: { wards: true },
    dataByLayer: { wards: { features: [{ properties: {id:'001', marketColor:color} }] } },
  })
  update('#00665c')
  events.get('load')()
  assert.match(JSON.stringify(layers.get('hp-wards-fill').paint), /marketColor/)
  assert.equal(layers.get('hp-focus-fill').paint['fill-opacity'], 0)
  events.get('click')({point:{}})
  assert.deepEqual(clicked, {layerId:'wards', featureId:'001'})
  update('#ffcc76')
  assert.equal(sources.get('hp-wards').value.features[0].properties.marketColor, '#ffcc76')
  map.destroy()
  assert.equal(events.size, 0)
  assert.ok(removed)
})
