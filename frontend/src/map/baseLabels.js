import { relation } from '../../../shared/geo.js'
import { cityScale, overviewLimit } from './cartography.js'

// WeMap accepts both legacy property filters and style expressions.
// Preserve the syntax of the provider's filter when adding an exclusion.
function expression([op, ...args]) {
  if (['all', 'any'].includes(op)) return args.some(expression)
  if (['==', '!=', '>', '>=', '<', '<=', 'in'].includes(op)) return args.some(Array.isArray)
  return !['none', '!in', 'has', '!has'].includes(op)
}

function exclusion(feature, original) {
  const { properties: p, geometry, layer } = feature
  if (layer.type !== 'symbol' || layer['source-layer'] !== 'place' ||
      !layer.layout?.['text-field'] || geometry.type !== 'Point' ||
      !['city', 'province', 'state'].includes(p.class)) return
  const field = ['name', 'name:vi', 'name_vi'].find(k => p[k]?.toUpperCase?.() === 'HẢI DƯƠNG')
  if (!field) return
  const modern = original && expression(original)
  const read = k => modern ? ['get', k] : k
  const keep = ['any', ['!=', read(field), p[field]], ['!=', read('class'), p.class]]
  if (Number.isSafeInteger(feature.id) || typeof feature.id === 'string')
    keep.push(['!=', modern ? ['id'] : '$id', feature.id])
  return original ? ['all', original, keep] : keep
}

export function baseLabels(map, getProps) {
  const saved = new Map()
  const overview = () => cityScale(map.getZoom()) < overviewLimit
  function restore() {
    for (const [id, filter] of saved) {
      if (map.getLayer(id)) map.setFilter(id, filter ?? null)
    }
    saved.clear()
  }
  function zoom() {
    if (saved.size && !overview()) restore()
  }
  function inspect() {
    const props = getProps()
    const city = props?.dataByLayer.province?.features[0]
    if (!city || props.isDemo || !overview() ||
        !['province','wards','population'].some(k => props.visibleLayers[k])) {
      if (saved.size) restore()
      return
    }
    const layers = map.getStyle().layers.filter(l => l.type === 'symbol' &&
      l['source-layer'] === 'place' && l.layout?.['text-field'] && !saved.has(l.id))
    if (!layers.length) return
    for (const f of map.queryRenderedFeatures({ layers: layers.map(l => l.id) })) {
      const id = f.layer.id
      if (saved.has(id) || !layers.some(l => l.id === id)) continue
      if (f.properties?.class == null || !f.geometry) continue
      const original = map.getFilter(id)
      const next = exclusion(f, original)
      if (!next || relation(f.geometry.coordinates, city.geometry) !== 1) continue
      saved.set(id, original)
      map.setFilter(id, next)
    }
  }
  if (!['getStyle','getLayer','getFilter','setFilter','queryRenderedFeatures','getZoom']
    .every(k => typeof map[k] === 'function')) return () => {}
  map.on('idle', inspect)
  map.on('zoom', zoom)
  return () => {
    map.off('idle', inspect)
    map.off('zoom', zoom)
    restore()
  }
}
