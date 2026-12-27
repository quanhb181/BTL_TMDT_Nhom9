import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { bounds } from '../../../shared/geo.js'
import { getFeature } from './mapAdapter'
import { layers, order, sourceOf, fillFor, highlight, poiColors, roadColors } from '../constants/layers'

// Xem trước GeoJSON tại máy, phép chiếu cục bộ để minh họa. Chỉ dùng số đo của API.
const project = ([lng, lat]) => [(lng - 106.5) * 935, (20.8 - lat) * 1000]
const original = ([x, y]) => [x / 935 + 106.5, 20.8 - y / 1000]
const cache = new WeakMap()
const important = [
  'Chí Linh',
  'Hải Dương',
  'Hồng Bàng',
  'Đồ Sơn',
  'Cát Hải',
  'Bạch Long Vĩ',
  'Vĩnh Bảo',
  'Thanh Miện',
  'Kinh Môn',
]
function shape(g) {
  if (cache.has(g)) return cache.get(g)
  const path = new Path2D(),
    c = g.coordinates
  const point = g.type === 'Point'
  const line = (points) => points.forEach((p, i) => path[i ? 'lineTo' : 'moveTo'](...project(p)))
  const poly = (rings) =>
    rings.forEach((r) => {
      line(r)
      path.closePath()
    })
  if (g.type === 'LineString') line(c)
  if (g.type === 'MultiLineString') c.forEach(line)
  if (g.type === 'Polygon') poly(c)
  if (g.type === 'MultiPolygon') c.forEach(poly)
  const [[a, d], [b, t]] = bounds(g).map(project)
  const result = { path, point, a, d, b, t }
  cache.set(g, result)
  return result
}
function frame(g, size, pad = 0.81) {
  const [[a, d], [b, t]] = bounds(g).map(project)
  return {
    x: (a + b) / 2,
    y: (d + t) / 2,
    s: Math.min(85, (pad * size.w) / (b - a), (pad * size.h) / (d - t)),
  }
}
function draw(ctx, cam, size, props) {
  const { visibleLayers: vis, dataByLayer: data, selectedFeature: sel, isDemo } = props
  const { w, h, ratio } = size,
    { x, y, s } = cam
  const left = x - w / (2 * s),
    top = y - h / (2 * s),
    right = x + w / (2 * s),
    bottom = y + h / (2 * s)
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.lineWidth = 1
  ctx.strokeStyle = '#5d9ca317'
  const gap = 100 * 2 ** Math.floor(Math.log2(0.92 / s)) * s
  ctx.beginPath()
  for (let px = (-left * s) % gap; px < w; px += gap) {
    ctx.moveTo(px, 0)
    ctx.lineTo(px, h)
  }
  for (let py = (-top * s) % gap; py < h; py += gap) {
    ctx.moveTo(0, py)
    ctx.lineTo(w, py)
  }
  ctx.stroke()
  ctx.setTransform(s * ratio, 0, 0, s * ratio, -left * s * ratio, -top * s * ratio)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const hits = []
  function render(k, f, active = false) {
    const p = f.properties,
      r = shape(f.geometry),
      road = k === 'roads'
    if (r.b < left || r.a > right || r.t > bottom || r.d < top) return
    const color = active
      ? highlight
      : k === 'population'
        ? fillFor(p.population_density)
        : (k === 'poi' ? poiColors[p.category] : road ? roadColors[p.road_group] : null) ||
          layers[k].color
    let path = r.path
    if (r.point) {
      path = new Path2D()
      const radius = active ? 8 : k === 'companies' ? 6 : s < 1 ? 2.6 : s < 3 ? 3.7 : 5.5
      path.arc(r.a, r.t, radius / s, 0, Math.PI * 2)
    }
    if (!road) {
      ctx.fillStyle = color
      ctx.globalAlpha = r.point
        ? 1
        : active
          ? 0.3
          : k === 'population'
            ? 0.92
            : vis.population
              ? 0.02
              : k === 'province'
                ? 0.14
                : 0.09
      ctx.fill(path, 'evenodd')
      ctx.globalAlpha = 1
    }
    ctx.lineWidth =
      (active
        ? 3.5
        : r.point
          ? s < 1
            ? 0.7
            : 1.4
          : road
            ? s < 1
              ? 0.72
              : 1.8
            : k === 'province'
              ? 2.3
              : 1) / s
    ctx.strokeStyle = r.point || k === 'population' ? 'white' : color
    ctx.stroke(path)
    if (!active) hits.push({ path, k, id: f.id, r })
  }
  for (const k of order) if (vis[k]) for (const f of data[sourceOf(k)]?.features || []) render(k, f)
  if (props.survey) {
    const { path } = shape(props.survey.circle.geometry)
    ctx.fillStyle = 'rgba(0,155,137,0.13)'
    ctx.fill(path)
    ctx.strokeStyle = '#00796b'
    ctx.lineWidth = 2.5 / s
    ctx.stroke(path)
    const [u, v] = project(props.survey.center)
    if (props.pin.current)
      props.pin.current.style.transform = `translate(${(u-left)*s}px, ${(v-top)*s}px)`
  }
  if (sel && (sel.surveyFeature || vis[sel.layerId])) {
    const f = getFeature(data, sel)
    if (f) render(sel.layerId, f, true)
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (!isDemo && s < 1.5) {
    const [u, v] = project([107.21, 20.41])
    ctx.font = 'italic 13px Arial'
    ctx.fillStyle = '#598fa7'
    ctx.fillText('V Ị N H   B Ắ C   B Ộ', (u - left) * s, (v - top) * s)
  }
  const used = []
  if (vis.wards || vis.population) {
    ctx.font = '600 ' + (w < 500 ? 11 : 13) + 'px Arial'
    ctx.lineWidth = 3.5
    ctx.strokeStyle = '#ffffffed'
    ctx.fillStyle = '#234c50'
    for (const f of data.wards?.features || []) {
      const p = f.properties,
        label = p.label_point || p.demo_label
      const name = (p.name || '').replace(/^(Phường|Xã|Đặc khu) /, '')
      if (
        !label ||
        (!isDemo && s < 1.55 && data.wards.features.length > 1 && !important.includes(name))
      )
        continue
      const [u, v] = project(label),
        dy = (v - top) * s
      const half = ctx.measureText(name).width / 2 + 4
      const px = (u - left) * s
      const dx = px > 0 && px < w ? Math.min(w - half, Math.max(half, px)) : px
      if (
        dx < half ||
        dx > w - half ||
        dy < 6 ||
        dy > h - 6 ||
        used.some((t) => Math.abs(t.y - dy) < 17 && Math.abs(t.x - dx) < t.half + half)
      )
        continue
      used.push({ x: dx, y: dy, half })
      ctx.strokeText(name, dx, dy)
      ctx.fillText(name, dx, dy)
    }
  }
  return (screenX, screenY) => {
    const mx = screenX / s + left,
      my = screenY / s + top
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.lineWidth = 8 / s
    for (let i = hits.length - 1; i >= 0; i--) {
      const { r, k, id, path } = hits[i],
        margin = 8 / s
      if (mx < r.a - margin || mx > r.b + margin || my < r.t - margin || my > r.d + margin) continue
      if (
        (k !== 'roads' && ctx.isPointInPath(path, mx, my, 'evenodd')) ||
        ctx.isPointInStroke(path, mx, my)
      )
        return { layerId: k, featureId: id }
    }
  }
}
const GeoPreview = forwardRef(function GeoPreview(props, ref) {
  const {
    survey, pin,
    focusFeature: focus,
    dataByLayer: data,
    onBounds,
    onFeatureClick,
    visibleLayers,
    selectedFeature,
    isDemo,
  } = props
  const surface = useRef(),
    drag = useRef(),
    hit = useRef(),
    last = useRef()
  const [cam, set] = useState(null),
    [size, resize] = useState(null)
  useEffect(() => {
    const canvas = surface.current
    const ro = new ResizeObserver(() => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight,
        ratio = Math.min(2, devicePixelRatio || 1)
      if (!w || !h) return
      canvas.width = w * ratio
      canvas.height = h * ratio
      last.current = null
      resize({ w, h, ratio })
    })
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (!size || !data.province?.features.length || !focus || last.current === focus.requestId) return
    const all = !focus.circle && focus.featureId == null
    const g = all
      ? { coordinates: data.province.features.map((f) => f.geometry.coordinates) }
      : focus.circle?.geometry || getFeature(data, focus)?.geometry
    if (!g) return
    last.current = focus.requestId
    const pos = frame(g, size, all ? 0.83 : 0.65)
    if (g.type === 'Point') pos.s = 38
    set(pos)
  }, [focus, data, size])
  useEffect(() => {
    if (!size || !cam) return
    const task = requestAnimationFrame(() => {
      hit.current = draw(surface.current.getContext('2d', { willReadFrequently: true }), cam, size, {
        dataByLayer: data,
        visibleLayers,
        selectedFeature,
        survey, pin,
        isDemo,
      })
    })
    return () => cancelAnimationFrame(task)
  }, [cam, size, visibleLayers, data, selectedFeature, isDemo, survey, pin])
  useEffect(() => {
    if (!cam || !size) return
    const { x, y, s } = cam
    if (s < 2.5) {
      onBounds('')
      return
    }
    const w = size.w / (2 * s),
      h = size.h / (2 * s)
    const limits = [...original([x - w, y + h]), ...original([x + w, y - h])]
    const timer = setTimeout(() => onBounds(limits.map((n) => n.toFixed(6)).join(',')), 95)
    return () => clearTimeout(timer)
  }, [cam, size, onBounds])
  const zoom = useCallback(
    (delta, mx = 0, my = 0) =>
      set((v) => {
        if (!v) return v
        const s = Math.min(200, Math.max(0.075, v.s * 1.45 ** delta))
        return { x: v.x + mx * (1 / v.s - 1 / s), y: v.y + my * (1 / v.s - 1 / s), s }
      }),
    [],
  )
  useImperativeHandle(ref, () => ({ zoom }), [zoom])
  function down(e) {
    if (!cam) return
    drag.current = { x: e.clientX, y: e.clientY, cam, move: false }
    surface.current.setPointerCapture(e.pointerId)
  }
  function move(e) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (Math.abs(dx) + Math.abs(dy) > 4) d.move = true
    if (d.move) set({ x: d.cam.x - dx / d.cam.s, y: d.cam.y - dy / d.cam.s, s: d.cam.s })
  }
  function up(e) {
    if (drag.current && !drag.current.move) {
      const item = hit.current?.(e.nativeEvent.offsetX, e.nativeEvent.offsetY)
      if (item) onFeatureClick(item)
    }
    drag.current = null
  }
  return (
    <canvas
      ref={surface}
      aria-label="Xem trước GeoJSON, dùng tìm kiếm để chọn đối tượng bằng bàn phím"
      className="geo"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => (drag.current = null)}
      onWheel={(e) =>
        size &&
        zoom(
          e.deltaY > 0 ? -0.6 : 0.6,
          e.nativeEvent.offsetX - size.w / 2,
          e.nativeEvent.offsetY - size.h / 2,
        )
      }
    />
  )
})
export default GeoPreview
