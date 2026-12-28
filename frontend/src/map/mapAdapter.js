import {
  layers,
  order,
  poiColors,
  roadColors,
  empty,
  highlight,
  sourceOf,
  ramp,
  thresholds,
  noDensity,
} from '../constants/layers.js'
import { overview, labels, companyIcon, pick, focusPadding } from './cartography.js'
import { baseLabels } from './baseLabels.js'
import { cityScale } from './cartography.js'
import { bounds } from '../../../shared/geo.js'

// Nạp SDK khi có khóa trình duyệt để bản đồ ngoại tuyến không phụ thuộc WeMap.
const JS = 'https://wemap.asia/assets/js/wemap-gl.js'
const CSS = 'https://wemap.asia/assets/css/wemap.min.css'
let sdk
export function loadSdk() {
  if (window.wemapgl?.WeMap) return Promise.resolve(window.wemapgl)
  if (!sdk)
    sdk = new Promise((resolve, reject) => {
      const script = document.createElement('script'),
        style = document.createElement('style')
      if (!document.querySelector('style[data-wemap]')) {
        style.textContent = '@import url("' + CSS + '") layer(wemap);'
        style.dataset.wemap = ''
        document.head.prepend(style)
      }
      const fail = () => {
        clearTimeout(timer)
        script.remove()
        sdk = null
        reject(Error('Không tải được WeMap SDK.'))
      }
      const timer = setTimeout(fail, 15000)
      script.src = JS
      script.async = true
      script.onerror = fail
      script.onload = () => {
        clearTimeout(timer)
        if (window.wemapgl?.WeMap) resolve(window.wemapgl)
        else fail()
      }
      document.head.append(script)
    })
  return sdk
}
const stroke = (color, width) => ({ 'line-color': color, 'line-width': width })
const dot = (color, size) => ({
  'circle-color': color,
  'circle-radius': size,
  'circle-stroke-color': '#fff',
  'circle-stroke-width': 1.8,
})
const density = [
  'case',
  ['==', ['get', 'population_density'], null],
  noDensity,
  [
    'step',
    ['to-number', ['get', 'population_density'], 0],
    ramp[0],
    ...thresholds.flatMap((t, i) => [t, ramp[i + 1]]),
  ],
]
const match = (key, colors, fallback) => [
  'match',
  ['get', key],
  ...Object.entries(colors).flat(),
  fallback,
]
const specs = [
  ['population', 'fill', { 'fill-color': density, 'fill-opacity': 0.68 }],
  ['province', 'fill', { 'fill-color': layers.province.color, 'fill-opacity': 0.035 }],
  ['wards', 'fill', { 'fill-color': layers.wards.color, 'fill-opacity': 0.055 }],
  ['wards', 'line', stroke(layers.wards.color, 0.95)],
  ['province', 'line', stroke(layers.province.color, 2.8)],
  [
    'roads',
    'line',
    {
      ...stroke(match('road_group', roadColors, layers.roads.color), 2),
      'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.7, 14, 3],
    },
  ],
  ['poi', 'circle', dot(match('category', poiColors, layers.poi.color), 5)],
  ['companies', 'symbol', {}],
]
const id = (k, type) => 'hp-' + k + '-' + type
export function getFeature(data, ref) {
  if (!ref) return null
  if (ref.surveyFeature) return ref.surveyFeature
  const list = data[sourceOf(ref.layerId)]?.features
  return list?.find((f) => f.properties.id === ref.featureId) ?? null
}
export function mountMap(gl, container, key, callbacks) {
  const map = new gl.WeMap({
    container,
    key,
    center: [106.55, 20.84],
    zoom: 8,
    reverse: false,
    traffic: false,
    satellite: false,
    urlController: false,
  })
  let loaded = false,
    props = null,
    lastFocus = null,
    manual = false,
    selected,
    dead = false,
    failed = false
  const last = {},
    visibility = {}
  const fail = () => {
    if (!dead && !failed) {
      failed = true
      callbacks.error('Không mở được bản đồ WeMap. Hãy kiểm tra kết nối và tải lại trang.')
    }
  }
  const timer = setTimeout(fail, 24000)
  const overlay = container.parentElement?.querySelector('.hp-map-labels')
  function drawLabels() {
    if (!overlay || !loaded || dead || !props) return
    const w = container.clientWidth, h = container.clientHeight
    if (!w || !h) return
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    if (overlay.width !== Math.round(w*ratio) || overlay.height !== Math.round(h*ratio)) {
      overlay.width = Math.round(w*ratio)
      overlay.height = Math.round(h*ratio)
    }
    const ctx = overlay.getContext('2d')
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.clearRect(0,0,w,h)
    labels(ctx, props, point => {
      const {x,y} = map.project(point)
      return [x,y]
    }, w, h, cityScale(map.getZoom()))
  }
  function positionPin() {
    drawLabels()
    if (!props?.survey || dead) return
    const { x, y } = map.project(props.survey.center)
    callbacks.pin(x, y)
  }
  function sync(next) {
    props = next
    if (!loaded || dead) return
    const { visibleLayers: vis, dataByLayer: data, focusFeature: focus, selectedFeature: sel } = props
    try {
      for (const k of order) {
        if (k === 'population') continue
        const fc = data[k] || empty
        if (fc !== last[k]) {
          map.getSource('hp-' + k).setData(fc)
          last[k] = fc
        }
      }
      for (const [k, type] of specs) {
        const name = id(k, type),
          value = vis[k] ? 'visible' : 'none'
        if (visibility[name] !== value) {
          map.setLayoutProperty(name, 'visibility', value)
          visibility[name] = value
        }
      }
      drawLabels()
      const circle = props.survey?.circle
      if (circle !== last.circle) {
        map.getSource('hp-survey').setData(circle || empty)
        last.circle = circle
        map.resize()
        positionPin()
      }
      const target = sel && (sel.surveyFeature || vis[sel.layerId]) ? getFeature(data, sel) : null
      if (selected !== target) {
        map.getSource('hp-selected').setData(target || empty)
        selected = target
      }
      if (focus && focus.requestId !== lastFocus && container.clientWidth && container.clientHeight) {
        const all = focus.layerId === 'province' && focus.featureId == null
        const f = focus.circle || (all ? data.province?.features[0] : getFeature(data, focus))
        if (!f) return
        manual = false
        lastFocus = focus.requestId
        if (f.geometry.type === 'Point')
          map.flyTo({ center: f.geometry.coordinates.slice(0, 2), zoom: 15, duration: 650 })
        else {
          const g = all
            ? overview(data, props.isDemo)
            : f.geometry
          map.fitBounds(bounds(g), {
            padding: focusPadding(container, all),
            maxZoom: 16,
            duration: 550,
          })
        }
      }
    } catch {
      fail()
    }
  }
  function ready() {
    if (dead || loaded) return
    clearTimeout(timer)
    try {
      for (let k of [...order.filter((k) => k !== 'population'), 'selected', 'survey'])
        map.addSource('hp-' + k, { type: 'geojson', data: empty })
      if (map.addImage && !map.hasImage?.('hp-business'))
        map.addImage('hp-business', companyIcon(), { pixelRatio: 2 })
      for (const [k, type, paint] of specs)
        map.addLayer({
          id: id(k, type),
          source: 'hp-' + sourceOf(k),
          type,
          paint: props?.market && k === 'wards' && type === 'fill' ? {
            'fill-color': ['case', ['has', 'marketColor'], ['get', 'marketColor'], '#afdbd6'],
            'fill-opacity': ['case', ['has', 'marketColor'], 0.8, 0.12],
          } : props?.market && k === 'wards' && type === 'line'
            ? stroke('#668d92', 1) : paint,
          layout: type === 'symbol' ? {
            visibility: 'none', 'icon-image': 'hp-business',
            'icon-allow-overlap': true, 'icon-ignore-placement': true,
          } : { visibility: 'none' },
        })
      map.addLayer({
        id: 'hp-survey-fill', source: 'hp-survey', type: 'fill',
        paint: { 'fill-color': '#009b89', 'fill-opacity': 0.13 },
      })
      map.addLayer({
        id: 'hp-survey-edge', source: 'hp-survey', type: 'line', paint: stroke('#00796b', 2.5),
      })
      for (let [type, geom, paint] of [
        ['fill', 'Polygon', { 'fill-color': highlight, 'fill-opacity': props?.market ? 0 : 0.24 }],
        ['line', ['Polygon', 'LineString'], stroke(props?.market ? '#183652' : '#d88200', 4)],
        ['circle', 'Point', { ...dot('transparent', 8), 'circle-stroke-color': '#ff9f00', 'circle-stroke-width': 3 }],
      ]) {
        map.addLayer({
          id: 'hp-focus-' + type,
          source: 'hp-selected',
          type,
          paint,
          filter: Array.isArray(geom) ? ['in', '$type', ...geom] : ['==', '$type', geom],
        })
      }
      loaded = true
      if (props) sync(props)
      if (!failed) callbacks.ready()
    } catch {
      fail()
    }
  }
  const hit = (e) => {
    if (!loaded || !props) return
    const names = specs.filter(([k]) => props.visibleLayers[k]).map(([k, t]) => id(k, t))
    if (!names.length) return
    const matches = map.queryRenderedFeatures(e.point, { layers: names })
      .filter(f => !props.market || !f.layer.id.startsWith('hp-province-'))
      .map(f => ({
        layerId: f.layer.id.split('-')[1], featureId: String(f.properties.id),
      }))
    const item = pick(matches, props.selectedFeature, ref => {
      const feature = getFeature(props.dataByLayer, ref)
      if (!feature) return Infinity
      const {x,y} = map.project(feature.geometry.coordinates)
      return Math.hypot(x-e.point.x, y-e.point.y)
    })
    if (item) callbacks.click(item)
  }
  const error = (e) => {
    const status = e?.error?.status
    if (!loaded || status === 401 || status === 403) fail()
    else callbacks.warn('Một phần bản đồ không tải được. Hãy kiểm tra kết nối mạng.')
  }
  function viewport() {
    const b = map.getBounds()
    callbacks.bounds(
      map.getZoom() >= 12
        ? [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n) => n.toFixed(6)).join(',')
        : '',
    )
  }
  function cameraChanged(event) {
    if (event.originalEvent) manual = true
  }
  const clearBaseLabels = baseLabels(map, () => loaded && !dead ? props : null)
  map.on('movestart', cameraChanged)
  map.on('move', positionPin)
  map.on('resize', positionPin)
  map.on('moveend', viewport)
  map.on('error', error)
  map.on('load', ready)
  map.on('click', hit)
  const ro = new ResizeObserver(() => {
    if (dead) return
    map.resize()
    if (loaded && props && !manual) {
      lastFocus = null
      sync(props)
    }
  })
  ro.observe(container)
  return {
    sync,
    zoom(delta) {
      manual = true
      map.zoomTo(map.getZoom() + delta, { duration: 260 })
    },
    destroy() {
      dead = true
      clearTimeout(timer)
      ro.disconnect()
      clearBaseLabels()
      map.off('load', ready)
      map.off('movestart', cameraChanged)
      map.off('move', positionPin)
      map.off('resize', positionPin)
      map.off('moveend', viewport)
      map.off('click', hit)
      map.off('error', error)
      map.remove()
    },
  }
}
