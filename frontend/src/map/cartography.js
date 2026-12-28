import { labelPoint } from '../../../shared/geo.js'
import { layers } from '../constants/layers.js'

// Khung mặc định chỉ bao quanh đất liền và cụm đảo Cát Hải.
export function overview(data, demo) {
  const coordinates = data.province.features.map(f => f.geometry.coordinates)
  return !demo && data.province.features.some(f => f.properties.name?.includes('Hải Phòng'))
    ? { coordinates: [[106.12, 20.59], [107.22, 21.24]] }
    : { coordinates }
}

const anchors = new WeakMap()
function area(ring) {
  let sum = 0
  for (let i = 1; i < ring.length; i++)
    sum += ring[i-1][0] * ring[i][1] - ring[i][0] * ring[i-1][1]
  return Math.abs(sum)
}

export function anchor(geometry) {
  if (!anchors.has(geometry)) {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
    const main = polygons.reduce((a,b) => area(a[0]) >= area(b[0]) ? a : b)
    anchors.set(geometry, labelPoint({ type: 'Polygon', coordinates: main }))
  }
  return anchors.get(geometry)
}

export const cityScale = zoom => 512 * 2 ** zoom / (360 * 935)
export const overviewLimit = 1.65

export function labels(ctx, props, project, w, h, scale) {
  const { visibleLayers: vis, dataByLayer: data, selectedFeature: sel } = props
  const wards = vis.wards || vis.population ? data.wards?.features || [] : []
  const chosen = sel && wards.find(f => f.properties.id === sel.featureId &&
    (sel.layerId === 'wards' || sel.layerId === 'population'))
  const used = []
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  function place(feature, kind) {
    const point = anchor(feature.geometry)
    if (!point) return
    const [x,y] = project(point)
    const active = kind === 'active', city = kind === 'city'
    let name = feature.properties.name
    if (!name) return
    if (city) name = name.replace(/^Thành phố /, '').toUpperCase()
    else if (!active && scale < 4 && name !== 'Phường Hải Dương') name = name.replace(/^(Phường|Xã|Đặc khu) /, '')
    ctx.font = (active || city ? 'bold ' : '600 ') +
      (city ? 18 : active ? 14 : w < 500 ? 11 : 13) + 'px Arial'
    const half = ctx.measureText(name).width / 2 + 7
    if (x < 0 || x > w || y < 0 || y > h) return
    const dx = active ? Math.max(half, Math.min(x,w-half)) : x
    const dy = active ? Math.max(14, Math.min(y,h-14)) : y
    if (!active && (x < half || x > w-half || y < 12 || y > h-12 ||
      used.some(t => Math.abs(y-t.y) < 27 && Math.abs(x-t.x) < half+t.half))) return
    used.push({x:dx,y:dy,half})
    if (active) {
      ctx.beginPath()
      ctx.roundRect(dx-half,dy-13,2*half,26,6)
      ctx.fillStyle = '#fff'
      ctx.fill()
      ctx.strokeStyle = '#00665c'
      ctx.lineWidth = 1.5
      ctx.stroke()
    } else {
      ctx.strokeStyle = '#ffffffef'
      ctx.lineWidth = city ? 5 : 3.5
      ctx.strokeText(name,x,y)
    }
    ctx.fillStyle = active || city ? '#00564e' : '#234c50'
    ctx.fillText(name,dx,dy)
  }
  if (chosen) place(chosen,'active')
  const city = data.province?.features[0]
  if (city && (vis.province || vis.wards || vis.population) && scale < overviewLimit) place(city,'city')
  if (scale >= 1.15 || props.isDemo)
    for (const f of wards) if (f !== chosen) place(f,'ward')
  ctx.restore()
}

// Chỉ đổi thứ tự chọn khi nhiều điểm cùng nằm dưới con trỏ.
export function pick(items, selected, distance) {
  const points = items.filter(i => i.layerId === 'poi' || i.layerId === 'companies')
  if (!points.length) return items[0]
  const nearest = Math.min(...points.map(distance))
  const group = points.filter(i => distance(i) <= nearest + 0.001)
  const current = group.findIndex(i => i.layerId === selected?.layerId && i.featureId === selected.featureId)
  const { layerId, featureId } = group[(current + 1) % group.length]
  return { layerId, featureId }
}

export function companyIcon() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 24
  const ctx = canvas.getContext('2d')
  ctx.roundRect(1.5,1.5,21,21,4)
  ctx.fillStyle = layers.companies.color
  ctx.fill()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 3
  ctx.stroke()
  return ctx.getImageData(0,0,24,24)
}

export function focusPadding(element, all) {
  const w = element.clientWidth, h = element.clientHeight
  const pad = Math.min(all ? 24 : 48, w/10, h/10)
  const panel = element.closest('.mapStage')?.querySelector('.details')
  const padding = {top:pad, left:pad, right:pad, bottom:pad}
  if (panel && !all) {
    const rect = panel.getBoundingClientRect(), box = element.getBoundingClientRect()
    if (rect.width > w * 0.7) padding.bottom = Math.min(h*0.65, box.bottom-rect.top+8)
    else padding.right = Math.min(w*0.65, box.right-rect.left+8)
  } else if (all) {
    padding.bottom = Math.min(h*0.22, pad + (element.parentElement.querySelector('.legend')?.offsetHeight || 0))
  }
  return padding
}
