export const types = {
  province: ['Polygon', 'MultiPolygon'],
  wards: ['Polygon', 'MultiPolygon'],
  roads: ['LineString', 'MultiLineString'],
  poi: ['Point'],
  companies: ['Point'],
}
export const layerIds = Object.keys(types)
export const fc = (features) => ({ type: 'FeatureCollection', features })
export function eachPoint(arr, visit) {
  if (!Array.isArray(arr)) throw Error('Thiếu tọa độ')
  if (typeof arr[0] === 'number') visit(arr)
  else for (let part of arr) eachPoint(part, visit)
}
export function bounds(geometry) {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity
  eachPoint(geometry.coordinates, ([x, y]) => {
    a = Math.min(a, x)
    b = Math.min(b, y)
    c = Math.max(c, x)
    d = Math.max(d, y)
  })
  return [
    [a, b],
    [c, d],
  ]
}
export function validateGeometry(layer, g) {
  if (!types[layer]?.includes(g?.type)) throw Error('Kiểu hình học sai ở ' + layer + ': ' + g?.type)
  function point(p) {
    if (
      !Array.isArray(p) ||
      p.length < 2 ||
      p.length > 3 ||
      !p.every(Number.isFinite) ||
      p[0] < 105 ||
      p[0] > 109 ||
      p[1] < 19 ||
      p[1] > 23
    )
      throw Error('Kiểm tra tọa độ Hải Phòng [kinh độ, vĩ độ] WGS84')
  }
  function list(x, min, fn) {
    if (!Array.isArray(x) || x.length < min) throw Error('Hình học rỗng hoặc quá ít điểm')
    x.forEach(fn)
  }
  function line(x) {
    list(x, 2, point)
  }
  function ring(r) {
    list(r, 4, point)
    if (r[0].some((v, i) => v !== r.at(-1)[i])) throw Error('Vòng polygon chưa khép kín')
    let area = 0
    for (let i = 1; i < r.length; i++)
      area +=
        (r[i][0] - r[0][0]) * (r[i - 1][1] - r[0][1]) - (r[i - 1][0] - r[0][0]) * (r[i][1] - r[0][1])
    if (Math.abs(area) < 1e-14) throw Error('Vòng polygon suy biến')
  }
  function polygon(x) {
    list(x, 1, ring)
  }
  const c = g.coordinates
  switch (g.type) {
    case 'Point':
      return point(c)
    case 'LineString':
      return line(c)
    case 'MultiLineString':
      return list(c, 1, line)
    case 'Polygon':
      return polygon(c)
    case 'MultiPolygon':
      return list(c, 1, polygon)
  }
}

// 0 ngoài, 1 trong, -1 chạm biên. Kiểm tra cả vòng lỗ.
function inRing([x, y], ring) {
  let inside = false
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = ring[i - 1],
      [c, d] = ring[i]
    const dx = c - a,
      dy = d - b
    if (dx === 0 && dy === 0) continue
    if (
      Math.abs((x - a) * dy - (y - b) * dx) <= 1e-9 * (Math.abs(dx) + Math.abs(dy)) &&
      x >= Math.min(a, c) - 1e-9 &&
      x <= Math.max(a, c) + 1e-9 &&
      y >= Math.min(b, d) - 1e-9 &&
      y <= Math.max(b, d) + 1e-9
    )
      return -1
    if (b > y !== d > y && x < a + ((y - b) * dx) / dy) inside = !inside
  }
  return Number(inside)
}
export function relation(p, g) {
  for (let poly of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
    const outer = inRing(p, poly[0])
    if (outer === -1) return -1
    if (!outer) continue
    let hole = false
    for (let j = 1; j < poly.length; j++) {
      const v = inRing(p, poly[j])
      if (v === -1) return -1
      if (v === 1) hole = true
    }
    if (!hole) return 1
  }
  return 0
}
export function locator(wards) {
  const boxes = wards.map((f) => ({ f, box: bounds(f.geometry) }))
  return ([x, y]) => {
    let code = null
    for (const {
      f,
      box: [[x0, y0], [x1, y1]],
    } of boxes) {
      if (x < x0 || x > x1 || y < y0 || y > y1) continue
      const hit = relation([x, y], f.geometry)
      if (hit === -1 || (hit === 1 && code)) return { ward_code: null, location_flag: 'boundary' }
      if (hit === 1) code = f.properties.ward_code
    }
    return { ward_code: code, location_flag: code ? null : 'outside' }
  }
}
// Tổng khoảng cách cung tròn trên mặt cầu, chỉ dùng nếu nguồn thiếu length_m.
export function lengthMeters(g) {
  let m = 0
  const r = Math.PI / 180
  for (let line of g.type === 'LineString' ? [g.coordinates] : g.coordinates)
    for (let i = 1; i < line.length; i++) {
      const [x, y] = line[i - 1],
        [a, b] = line[i]
      const h =
        Math.sin(((b - y) * r) / 2) ** 2 +
        Math.cos(y * r) * Math.cos(b * r) * Math.sin(((a - x) * r) / 2) ** 2
      m += 12742017.6 * Math.asin(Math.min(1, Math.sqrt(h)))
    }
  return Math.round(m * 100) / 100
}

// Chọn trung điểm đoạn cắt ngang dài nhất trong các lát thử, loại trừ các lỗ.
export function labelPoint(g) {
  const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
  let longest = 0,
    result = null
  for (const poly of polygons) {
    const ring = poly[0],
      [[x0, y0], [x1, y1]] = bounds({ coordinates: ring })
    if (x1 - x0 < longest) continue
    for (const frac of [0.5, 0.36, 0.64]) {
      const y = y0 + (y1 - y0) * frac,
        xx = []
      for (const r of poly)
        for (let i = 1; i < r.length; i++) {
          const [a, b] = r[i - 1],
            [c, d] = r[i]
          if (b > y !== d > y) xx.push(a + ((y - b) * (c - a)) / (d - b))
        }
      xx.sort((a, b) => a - b)
      for (let i = 1; i < xx.length; i += 2)
        if (xx[i] - xx[i - 1] > longest) {
          longest = xx[i] - xx[i - 1]
          result = [(xx[i] + xx[i - 1]) / 2, y]
        }
    }
  }
  return result
}
