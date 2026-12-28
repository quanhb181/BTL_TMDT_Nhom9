import { validPoint } from '../radius'
import { X, LocateFixed, Radar } from 'lucide-react'
import { categoryNames, format, layers } from '../constants/layers'
import { getPoiTypeName, getPoiDisplayName } from '../constants/poiTypes'
import { getRoadTypeName, getRoadDisplayName } from '../constants/roadTypes'

const roadNames = {
  cao_toc: 'Cao tốc',
  truc_chinh: 'Trục chính',
  truc_phu: 'Trục phụ',
  dia_phuong: 'Đường địa phương',
  duong_nong_thon: 'Đường nông thôn',
  di_bo_xe_dap: 'Đi bộ, xe đạp',
  duong_sat: 'Đường sắt',
  pha: 'Phà',
}

const quality = {
  verified: 'Đã kiểm tra',
  approximate: 'Gần đúng',
  unknown: 'Chưa xác minh',
}

export default function DetailPanel({
  item,
  feature,
  manifest: m,
  stats,
  statsLoading,
  filters = {},
  close,
  focus,
  startSurvey,
}) {
  const k = item.layerId
  const p = feature?.properties

  const type = layers[k]

  const ward = m?.wards.find(
    (w) => w.ward_code === p?.ward_code,
  )

  const wardStats = stats?.by_ward?.find(
    (w) => w.ward_code === p?.ward_code,
  )

  const unit = (v, u) =>
    v == null ? null : format(v) + ' ' + u

  let attrs = []

  if (p) {
    if (['wards', 'population'].includes(k))
      attrs = [
        ['Dân số', unit(p.population, 'người')],
        ['Diện tích', unit(p.area_km2, 'km²')],
        ['Mật độ', unit(p.population_density, 'người/km²')],
        [
          filters.category
            ? 'Địa điểm theo bộ lọc'
            : 'Địa điểm đã ghi nhận',
          statsLoading
            ? 'Đang tải…'
            : unit(wardStats?.poi_count, 'điểm'),
        ],
        [
          filters.industry
            ? 'Doanh nghiệp theo bộ lọc'
            : 'Doanh nghiệp',
          statsLoading
            ? 'Đang tải…'
            : unit(wardStats?.company_count, 'cơ sở'),
        ],
      ]

    if (k === 'province')
      attrs = [
        ['Khu vực cấp xã', m.wards.length],
        ['Diện tích', unit(p.area_km2, 'km²')],
        ['Dân số trung bình 2025', unit(p.population_average_2025, 'người')],
      ]

    if (k === 'roads')
      attrs = [
        ['Nhóm', roadNames[p.road_group]],
        ['Loại', p.name && p.road_class !== 'unknown' ? getRoadTypeName(p.road_class) : null],
        ['Mã tuyến', p.route_ref],
        ['Chiều dài đoạn', unit(p.length_m, 'm')],
      ]

    if (k === 'poi')
      attrs = [
        ['Nhóm', categoryNames[p.category]],
        ['Loại', p.name && p.poi_type ? getPoiTypeName(p.poi_type) : null],
        ['Khu vực', ward?.name],
        ['Địa chỉ', p.address],
      ]

    if (k === 'companies')
      attrs = [
        ['Ngành', p.industry],
        ['Mã số thuế', p.tax_code],
        ['Khu vực', ward?.name],
        ['Địa chỉ', p.address],
        ['Độ chính xác vị trí', quality[p.coord_quality]],
      ]

    if (feature.geometry.type === 'Point')
      attrs.push([
        'Kinh độ, vĩ độ',
        feature.geometry.coordinates
          .slice(0, 2)
          .map((n) => n.toFixed(5))
          .join(' · '),
      ])
  }

  return (
    <div className="details">
      <div
        className="eyebrow"
        style={{ color: type.color }}
      >
        <type.Icon size={17} />

        {type.title}

        <button
          aria-label="Đóng chi tiết"
          onClick={close}
        >
          <X size={18} />
        </button>
      </div>

      {p ? (
        <>
          <h3>
            {k === 'poi'
              ? getPoiDisplayName(p)
              : k === 'roads'
                ? getRoadDisplayName(p)
                : p.name || 'Chưa có tên'}
          </h3>

          <dl>
            {attrs
              .filter(([, value]) => value || ['wards', 'population', 'province'].includes(k))
              .map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value ?? 'Chưa có số liệu'}</dd>
                </div>
              ))}
          </dl>

          {k === 'companies' && p.tax_code && (
            <small>Mã số thuế có thể thuộc công ty chủ quản.</small>
          )}

          <button
            className="focus"
            onClick={focus}
          >
            <LocateFixed size={16} />
            Đưa vào giữa bản đồ
          </button>
          {['poi', 'companies'].includes(k) && validPoint(feature.geometry) && (
            <button className="focus hp-ra-start" onClick={() => startSurvey(k, feature)}>
              <Radar size={16} />
              Khảo sát khu vực xung quanh
            </button>
          )}
        </>
      ) : (
        <p>Đang tải thông tin…</p>
      )}
    </div>
  )
}