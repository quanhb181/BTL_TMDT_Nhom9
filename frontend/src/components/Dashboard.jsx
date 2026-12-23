import { X, ArrowUpDown, ExternalLink } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { layers, categoryNames, format } from '../constants/layers'
import WardCompare from './WardCompare'

export default function Dashboard({ stats: s, filters, manifest: m, show }) {
  const list = [
    [
      'population',
      'Dân số cấp xã',
      s?.population_total,
      s ? s.population_wards_count + '/' + s.by_ward.length + ' đơn vị có số liệu' : '',
    ],
    [
      'poi',
      'Điểm POI',
      s?.poi_count,
      filters.category ? categoryNames[filters.category] : 'Điểm đã thu thập',
    ],
    [
      'companies',
      'Doanh nghiệp',
      s?.company_count,
      s?.company_count == null ? 'Chưa có dữ liệu' : 'Cơ sở đã thu thập',
    ],
    [
      'roads',
      'Giao thông',
      s?.road_length_km,
      s?.road_length_km == null
        ? 'Chưa tách theo xã'
        : m?.layers.roads.overview_count
          ? 'Tất cả đoạn đã thu thập'
          : 'Trong tệp đã nạp',
    ],
  ]
  return (
    <div className="kpis">
      {list.map(([k, title, n, note]) => {
        const { Icon, color } = layers[k]
        return (
          <button key={k} onClick={show} style={{ '--ink': color }}>
            <span className="tile">
              <Icon size={20} />
            </span>
            <div>
              <span>{title}</span>
              <strong>
                {format(n)}
                {k === 'roads' && n != null && <em> km</em>}
              </strong>
              <small>{s ? note : 'Đang tải…'}</small>
            </div>
          </button>
        )
      })}
    </div>
  )
}
function Bars({ list, field, labels }) {
  const rows = [...(list || [])].sort((a, b) => b.count - a.count)

  const max = Math.max(0, ...rows.map((r) => r.count))
  const total = rows.reduce((sum, r) => sum + r.count, 0)

  if (!rows.length) {
    return <p>Chưa có bản ghi theo bộ lọc này.</p>
  }

  return (
    <div className="bars">
      {rows.map((r, i) => {
        const width = max > 0 ? (r.count * 100) / max : 0
        const percent = total > 0 ? (r.count * 100) / total : null

        return (
          <div key={i}>
            <span>
              {labels?.[r[field]] || r[field] || 'Chưa phân loại'}
            </span>

            <i aria-hidden="true">
              <b style={{ width: `${width}%` }} />
            </i>

            <strong className="barNumbers">
              {format(r.count)}
              <small>
                {percent == null
                  ? '—'
                  : percent.toLocaleString('vi-VN', {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    }) + '%'}
              </small>
            </strong>
          </div>
        )
      })}
    </div>
  )
}
function StatsSummary({ stats: s }) {
  const items = [
    {
      label: 'Dân số cấp xã',
      value: s?.population_total,
      unit: 'người',
      color: layers.population.color,
    },
    {
      label: 'Điểm POI',
      value: s?.poi_count,
      unit: 'điểm',
      color: layers.poi.color,
    },
    {
      label: 'Doanh nghiệp',
      value: s?.company_count,
      unit: 'cơ sở',
      color: layers.companies.color,
    },
    {
      label: 'Giao thông',
      value: s?.road_length_km,
      unit: 'km',
      color: layers.roads.color,
    },
  ]

  return (
    <div className="statsSummary">
      {items.map((item) => (
        <div
          key={item.label}
          className="statsCard"
          style={{ '--stat-color': item.color }}
        >
          <span>{item.label}</span>

          <strong>{format(item.value)}</strong>

          <small>
            {item.value == null ? 'Chưa có dữ liệu' : item.unit}
          </small>
        </div>
      ))}
    </div>
  )
}
export function Dialog({ mode, stats: s, manifest: m, city, close, chooseWard }) {
  const el = useRef(null),
    [by, sort] = useState('poi_count')
  useEffect(() => {
    const d = el.current
    d.showModal()
    return () => d.close()
  }, [])
  const rows = s ? [...s.by_ward].sort((a, b) => (b[by] ?? -1) - (a[by] ?? -1)) : []
  return (
    <dialog
      ref={el}
      className={mode === 'stats' ? 'statsDialog' : undefined}
      onCancel={close}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
    >
      <div className="dialogInner">
        <h2>
          {mode === 'stats' ? 'Thống kê theo bộ lọc' : 'Nguồn dữ liệu & kết nối'}
          <button onClick={close} aria-label="Đóng">
            <X size={20} />
          </button>
        </h2>
        {m?.is_demo && (
          <p className="sample">
            Đang dùng dữ liệu mô phỏng. Tên, ranh giới và số liệu chỉ để thử chức năng.
          </p>
        )}
        {mode === 'stats' ? (
          <>
            <p>
              Số liệu thay đổi theo bộ lọc. Bật, tắt lớp chỉ thay đổi những gì hiển thị trên bản đồ.
            </p>
            <StatsSummary stats={s} />

            <h3>Địa điểm đã thu thập</h3>
            <Bars list={s?.poi_by_category} field="category" labels={categoryNames} />
            {m?.layers.companies.available && (
              <>
                <h3>Doanh nghiệp theo ngành</h3>
                <Bars list={s?.company_by_industry} field="industry" />
              </>
            )}
            <WardCompare rows={s?.by_ward ?? []} />

            <h3>So sánh các đơn vị</h3>
            <p>Bấm vào tiêu đề cột để xếp giảm dần hoặc chọn tên để xem trên bản đồ.</p>
            <div className="table">
              <table>
                <thead>
                  <tr>
                    <th>Đơn vị</th>
                    {[
                      ['population', 'Dân số cấp xã'],
                      ['poi_count', 'POI'],
                      ['company_count', 'DN'],
                    ].map(([k, t]) => (
                      <th key={k}>
                        <button onClick={() => sort(k)} className={by === k ? 'sorted' : ''}>
                          {t}
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.ward_code}>
                      <td>
                        <button onClick={() => chooseWard(r.ward_code)}>{r.name || r.ward_code}</button>
                      </td>
                      <td>{format(r.population)}</td>
                      <td>{format(r.poi_count)}</td>
                      <td>{format(r.company_count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              0 POI nghĩa là chưa ghi nhận điểm phù hợp trong bộ dữ liệu. Dấu “—” cho biết chưa có số
              liệu.
            </p>
          </>
        ) : (
          <>
            <h3>Bản đồ WeMap</h3>
            <p>
              {import.meta.env.MODE === 'offline'
                ? 'Bạn đang xem bản HTML ngoại tuyến chứa dữ liệu của nhóm. Để mở nền WeMap, hãy dùng bộ mã nguồn. '
                : ''}
              Để dùng bản đồ nền, điền key được phép chạy trên trình duyệt vào VITE_WEMAP_KEY trong
              frontend/.env.local và khởi động lại Vite. Khi chưa có key, bạn có thể kéo, phóng to và
              chọn đối tượng trên sơ đồ GeoJSON.
            </p>
            {m && (
              <>
                <h3>Phiên bản {m.dataset_version}</h3>
                {Object.entries(layers).map(([k, l]) => (
                  <div className="meta" key={k}>
                    <b>{l.title}</b>
                    <span>{m.layers[k].available ? format(m.layers[k].count) : 'Chưa có dữ liệu'}</span>
                  </div>
                ))}
                {!m.is_demo && (
                  <>
                    <p>
                      Dân số trên bảng là tổng các đơn vị có số liệu từ tệp 03 năm 2025.{' '}
                      {city?.population_average_2025 != null
                        ? 'Tệp 01 ghi dân số trung bình toàn thành phố là ' +
                          format(city.population_average_2025) +
                          ' người. Hai chỉ tiêu có nguồn khác nhau.'
                        : ''}
                    </p>
                    <p>
                      {m.layers.roads.overview_count
                        ? 'Khi xem rộng, bản đồ chỉ vẽ ' +
                          format(m.layers.roads.overview_count) +
                          ' đoạn tổng quan. Phóng to để xem đường chi tiết. '
                        : ''}
                      Tổng chiều dài tính trên các đoạn đã nạp, gồm đường bộ, đường sắt và phà. Chưa
                      tính theo xã nếu chưa chia đoạn.
                    </p>
                    <p>
                      Địa giới theo dữ liệu nhóm tổng hợp từ Bộ NN&amp;MT và HDX (FAO/OCHA, CC BY 3.0
                      IGO). Dân số cấp xã theo phụ lục Quyết định 3663/QĐ-UBND. Giao thông và POI theo{' '}
                      <a
                        href="https://www.openstreetmap.org/copyright"
                        target="_blank"
                        rel="noreferrer"
                      >
                        © OpenStreetMap contributors <ExternalLink size={12} />
                      </a>{' '}
                      qua Geofabrik, ODbL 1.0. Độ phủ có thể khác nhau giữa các xã.
                    </p>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </dialog>
  )
}
