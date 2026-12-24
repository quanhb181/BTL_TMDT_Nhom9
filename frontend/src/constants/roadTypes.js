const ROAD_TYPE_NAMES = {
  cycleway: 'Đường dành cho xe đạp',
  ferry: 'Tuyến phà',
  footway: 'Lối đi bộ',
  living_street: 'Đường dân cư ưu tiên người đi bộ',
  motorway: 'Đường cao tốc',
  motorway_link: 'Đường nhánh nối cao tốc',
  path: 'Lối đi nhỏ',
  pedestrian: 'Phố đi bộ',
  primary: 'Đường trục chính',
  primary_link: 'Đường nhánh nối trục chính',
  rail: 'Đường sắt',
  residential: 'Đường khu dân cư',
  secondary: 'Đường trục cấp hai',
  secondary_link: 'Đường nhánh nối trục cấp hai',
  service: 'Đường nội bộ, đường ra vào',
  steps: 'Lối đi bậc thang',
  tertiary: 'Đường trục cấp ba',
  tertiary_link: 'Đường nhánh nối trục cấp ba',
  track: 'Đường sản xuất nông, lâm nghiệp',
  trunk: 'Đường trục huyết mạch',
  trunk_link: 'Đường nhánh nối trục huyết mạch',
  unclassified: 'Đường kết nối địa phương',
}

// Chuyển mã loại đường thành tên tiếng Việt.
export function getRoadTypeName(type) {
  const key =
    typeof type === 'string'
      ? type.trim().toLowerCase()
      : ''

  return Object.hasOwn(ROAD_TYPE_NAMES, key)
    ? ROAD_TYPE_NAMES[key]
    : 'Chưa xác định loại đường'
}

// Xác định tên hiển thị của tuyến đường.
export function getRoadDisplayName(properties) {
  const name =
    typeof properties?.name === 'string'
      ? properties.name.trim()
      : ''

  const type =
    typeof properties?.road_class === 'string'
      ? properties.road_class.trim()
      : ''

  // Giữ nguyên tên riêng nếu tuyến đường có tên.
  if (name && name.toLowerCase() !== type.toLowerCase()) {
    return name
  }

  // Nếu không có tên riêng, sử dụng loại đường tiếng Việt.
  return getRoadTypeName(type)
}