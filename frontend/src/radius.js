const earthKm = 6371.0088
const rad = Math.PI / 180

export function validPoint(g) {
  if (g?.type !== 'Point' || !Array.isArray(g.coordinates)) return false
  const [x, y] = g.coordinates
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90
}

// Haversine tính khoảng cách đường chim bay. Tọa độ GeoJSON theo thứ tự kinh độ, vĩ độ.
export function distanceKm([x, y], [lng, lat]) {
  const h = Math.sin((lat - y) * rad / 2) ** 2 +
    Math.cos(y * rad) * Math.cos(lat * rad) * Math.sin((lng - x) * rad / 2) ** 2
  return 2 * earthKm * Math.asin(Math.sqrt(Math.min(1, h)))
}

// Điểm đích trên mặt cầu ở từng góc phương vị. Đa giác chỉ dùng để vẽ.
export function surveyCircle([lng, lat], km) {
  const d = km / earthKm
  const phi = lat * rad
  const ring = Array.from({ length: 128 }, (_, i) => {
    const bearing = i * Math.PI / 64
    const y = Math.asin(Math.sin(phi) * Math.cos(d) +
      Math.cos(phi) * Math.sin(d) * Math.cos(bearing))
    const dx = Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(phi),
      Math.cos(d) - Math.sin(phi) * Math.sin(y))
    return [lng + dx / rad, y / rad]
  })
  ring.push(ring[0])
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }
}

export function nearby(collection, center, km, field) {
  if (!collection) return null
  const rows = []
  const counts = new Map()
  for (const feature of collection.features) {
    if (!validPoint(feature.geometry)) continue
    const distance = distanceKm(center, feature.geometry.coordinates)
    if (distance > km) continue
    const group = feature.properties[field] || (field === 'category' ? 'other' : 'Chưa phân loại')
    counts.set(group, (counts.get(group) || 0) + 1)
    rows.push({ feature, distance })
  }
  rows.sort((a, b) => a.distance - b.distance)
  return { rows, counts }
}
