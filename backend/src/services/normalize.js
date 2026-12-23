import { createHash } from 'node:crypto'
import { fc, lengthMeters, labelPoint, locator, validateGeometry } from '../../../shared/geo.js'
import { fold, categories } from '../../../shared/query.js'

const aliases = {
  id: 'id fid gid objectid ma_doi_tuong',
  name: 'name ten ten_don_vi ten_dvhc ten_xa ten_xa_phuong ten_phuong_xa ten_phuong ten_hien_thi ten_day_du ten_tinh ten_tp ten_thanh_pho ten_duong ten_poi ten_dia_diem ten_doanh_nghiep ten_cong_ty ten_dn full_name ten_don_vi_hanh_chinh name_vi name:vi',
  ward_code:
    'ward_code ma_xa ma_xa_phuong ma_phuong_xa ma_phuong ma_dvhc ma_hanh_chinh ma_don_vi ma_cap_xa commune_code code_xa maxa ma_xa_moi',
  area_km2: 'area_km2 dien_tich_km2 dien_tich dien_tich_tu_nhien_km2 area_sqkm area_km_2',
  population:
    'population dan_so danso dan_so_nguoi so_dan quy_mo_dan_so quy_mo_dan_so_nguoi population_total tong_dan_so',
  admin_type: 'admin_type loai loai_don_vi loai_hinh loai_dvhc cap_hanh_chinh type',
  category:
    'category nhom nhom_poi loai_poi phan_loai danh_muc nhom_dia_diem group category_vi type loai amenity',
  road_class: 'road_class highway loai_duong cap_duong phan_loai loai type fclass',
  length_m: 'length_m chieu_dai_m do_dai_m dai_m',
  length_km: 'length_km chieu_dai_km do_dai_km',
  industry: 'industry nganh_nghe linh_vuc nganh nganh_nghe_chinh nganh_chinh nganh_kinh_doanh',
  address: 'address dia_chi dia_chi_tru_so addr dia_chi_day_du',
  tax_code: 'tax_code mst ma_so_thue tax_id',
  coord_quality: 'coord_quality do_chinh_xac chat_luong_toa_do',
  source: 'source nguon nguon_du_lieu',
  updated_at: 'updated_at ngay_cap_nhat',
}
const key = (x) => fold(x).replace(/[^a-z0-9]/g, '')
const names = Object.fromEntries(Object.entries(aliases).map(([k, v]) => [k, v.split(' ').map(key)]))
const text = (x) => (x == null || String(x).trim() === '' ? null : String(x).trim())
function reader(p, mapping, layer) {
  const index = new Map(Object.keys(p).map((k) => [key(k), k]))
  return (k) => {
    if (mapping?.[k]) return text(p[mapping[k]])
    if (layer === 'companies' && k === 'name') {
      for (const key of ['name', 'ten_doanh_nghiep', 'ten_cong_ty', 'ten_dn', 'ten'])
        if (text(p[key])) return text(p[key])
      return null
    }
    for (let alias of names[k]) {
      const v = text(p[index.get(alias)])
      if (v != null) return v
    }
    if (k === 'ward_code' && ['wards', 'population'].includes(layer))
      return text(p.ma ?? p.code ?? p.Ma ?? p.MA ?? p.CODE)
    return null
  }
}
export function numberValue(v, integer = false) {
  if (v == null || ['-', 'null', 'n/a', 'chua co'].includes(fold(v))) return null
  let s = String(v).replace(/[\s\u00a0]/g, '')
  if (integer && /^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '')
  else if (s.includes('.') && s.includes(',')) {
    s =
      s.lastIndexOf('.') > s.lastIndexOf(',')
        ? s.replaceAll(',', '')
        : s.replaceAll('.', '').replace(',', '.')
  } else s = s.replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(s) || !Number.isFinite(+s) || (integer && !Number.isSafeInteger(+s)))
    throw Error('Số không hợp lệ: ' + v)
  return +s
}
const catMap = [
  ['education', 'giao duc|truong hoc|school|college|university|kindergarten'],
  ['healthcare', 'y te|suc khoe|hospital|clinic|pharmacy|doctors|nha thuoc'],
  ['food', 'an uong|am thuc|nha hang|restaurant|fast_food|cafe|food|ca phe'],
  ['retail', 'mua sam|ban le|shopping|marketplace|shop|sieu thi|thuong mai'],
  ['tourism', 'du lich|luu tru|khach san|hotel|attraction|giai tri'],
  ['transport', 'giao thong|van tai|bus|parking|fuel|ben xe'],
  ['finance', 'tai chinh|ngan hang|atm|bank'],
]
function category(raw) {
  const value = fold(raw).replaceAll('_', ' ')
  if (value === 'dich vu') return 'services'
  if (categories.includes(value)) return value
  return catMap.find(([, pat]) => new RegExp(pat.replaceAll('_', ' ')).test(value))?.[0] ?? 'other'
}
function admin(v) {
  let a = fold(v).replaceAll('_', ' ')
  if (/^(phuong|ward)\b/.test(a)) return 'ward'
  if (/^(xa|commune)\b/.test(a)) return 'commune'
  if (/^(dac khu|special zone)\b/.test(a)) return 'special_zone'
  return null
}
export function normalize(raw, config, report) {
  const counts = report.counts,
    issues = report.examples
  function warn(k, id) {
    counts[k] = (counts[k] ?? 0) + 1
    const e = (issues[k] ??= [])
    if (e.length < 8) e.push(id)
  }
  function read(k, f) {
    return reader(f.properties, config.fields?.[k], k)
  }
  const census = new Map()
  for (let f of raw.population?.features ?? []) {
    const get = read('population', f),
      code = get('ward_code')
    if (!code || census.has(code))
      throw Error(
        '03_dan_so: thiếu hoặc trùng ward_code ' + (code ?? '') + '. Xem configs/sources.json',
      )
    census.set(code, numberValue(get('population'), true))
  }
  if (census.size && ![...census.values()].some((x) => x != null))
    throw Error('Không đọc được trường population trong 03_dan_so, kiểm tra ánh xạ')
  const data = {},
    codes = new Set()
  let locate
  for (const layer of ['province', 'wards', 'roads', 'poi', 'companies']) {
    const byId = new Map(),
      possible = new Set()
    for (const [i, f] of (raw[layer]?.features ?? []).entries()) {
      const get = read(layer, f),
        g = f.geometry,
        name = get('name'),
        code = get('ward_code')
      let id = layer === 'wards' ? code : (text(f.id) ?? get('id'))
      if (!id && f.properties.osm_id != null)
        id = (f.properties.osm_type ?? layer) + '-' + f.properties.osm_id
      if (!id) {
        id =
          layer +
          '-' +
          createHash('sha256')
            .update(JSON.stringify([name, g, get('tax_code')]))
            .digest('hex')
            .slice(0, 20)
        warn(layer + '_id_from_content', id)
      }
      try {
        validateGeometry(layer, g)
      } catch (e) {
        throw Error(layer + ' dòng ' + (i + 1) + ' (' + id + '): ' + e.message)
      }
      let p = { id, name, source: get('source'), updated_at: get('updated_at') }
      if (layer === 'province') {
        p = {
          ...p,
          area_km2: numberValue(get('area_km2')),
          population_average_2025: f.properties.dan_so_tb_2025 ?? null,
        }
      } else if (layer === 'wards') {
        if (!code || codes.has(code))
          throw Error(
            '02_cap_xa: thiếu hoặc trùng ward_code tại ' +
              (name ?? i) +
              '. Kiểm tra fields.wards.ward_code',
          )
        codes.add(code)
        const from02 = numberValue(get('population'), true)
        const population = census.get(code) ?? from02
        if (census.size && !census.has(code)) warn('ward_unmatched', code)
        if (from02 != null && census.get(code) != null && from02 !== census.get(code))
          warn('population_conflict_using_03', code)
        const area = numberValue(get('area_km2'))
        if (area === 0) throw Error('Diện tích bằng 0 tại ' + code)
        if (population == null) warn('missing_population', code)
        if (area == null) warn('missing_area', code)
        p = {
          ...p,
          label_point: labelPoint(g),
          ward_code: code,
          admin_type: admin(get('admin_type')) ?? admin(name),
          area_km2: area,
          population,
          population_density:
            population != null && area ? Math.round((population / area) * 100) / 100 : null,
        }
      } else if (layer === 'roads') {
        const m = numberValue(get('length_m')),
          km = numberValue(get('length_km'))
        if (m == null && km == null) warn('road_length_estimated', id)
        if (config.roads_segmented_by_ward && !codes.has(code))
          throw Error('Đường chưa có mã xã hợp lệ: ' + id)
        p = {
          ...p,
          road_group: f.properties.nhom_duong ?? null,
          route_ref: f.properties.ma_tuyen ?? null,
          road_class: get('road_class') ?? 'unknown',
          ward_code: config.roads_segmented_by_ward ? code : null,
          length_m: m ?? (km != null ? km * 1000 : lengthMeters(g)),
        }
      } else if (layer === 'poi' || layer === 'companies') {
        const where = locate(g.coordinates)
        if (where.location_flag) warn(layer + '_' + where.location_flag, id)
        if (where.location_flag === 'outside') continue
        if (code && code !== where.ward_code) warn(layer + '_ward_mismatch', id)
        p = { ...p, ...where, address: get('address') }
        if (layer === 'poi') {
          p.poi_type = f.properties.loai ?? null
          p.category = category(get('category'))
          p.category_raw = get('category')
          if (p.category === 'other') warn('poi_other', id)
        } else {
          const quality = fold(get('coord_quality'))
          p.industry = get('industry')
          p.tax_code = get('tax_code')
          p.coord_quality = ['verified', 'approximate'].includes(quality) ? quality : 'unknown'
        }
        const sig = JSON.stringify([
          fold(name),
          fold(p.address),
          g.coordinates.slice(0, 2).map((v) => v.toFixed(5)),
        ])
        if (possible.has(sig)) warn(layer + '_possible_duplicate', id)
        possible.add(sig)
      }
      if (!name) warn(layer + '_unnamed', id)
      const out = { type: 'Feature', id, geometry: g, properties: p }
      if (byId.has(id)) {
        if (JSON.stringify(byId.get(id)) === JSON.stringify(out)) {
          warn(layer + '_exact_duplicate', id)
          continue
        }
        throw Error(
          'Trùng ID với dữ liệu khác nhau ở ' + layer + ': ' + id + '. Hãy cấp ID từng đoạn/chi nhánh.',
        )
      }
      byId.set(id, out)
    }
    data[layer] = fc([...byId.values()])
    if (layer === 'wards') {
      for (let code of census.keys()) if (!codes.has(code)) warn('orphan_population', code)
      if (census.size && counts.orphan_population === census.size)
        throw Error('Không có mã nào khớp giữa 02 và 03. Kiểm tra kiểu chuỗi và số 0 ở đầu.')
      if (codes.size !== config.expected_wards) warn('unexpected_ward_count', codes.size)
      locate = locator(data.wards.features)
    }
  }
  return data
}
