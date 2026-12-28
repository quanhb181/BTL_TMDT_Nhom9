import { X, ArrowUpDown, ExternalLink } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { layers, categoryNames, format } from '../constants/layers'
import WardCompare from './WardCompare'

export default function Dashboard({ stats: s, filters, manifest: m, show, error }) {
  const list = [
    [
      'population',
      'Dân số',
      s?.population_total,
      s && s.population_wards_count < s.by_ward.length
        ? `Có số liệu ở ${s.population_wards_count}/${s.by_ward.length} khu vực`
        : 'Người',
    ],
    ['poi', 'Địa điểm', s?.poi_count, filters.category ? categoryNames[filters.category] : 'Đã ghi nhận'],
    ['companies', 'Doanh nghiệp', s?.company_count, 'Cơ sở đã ghi nhận'],
    [
      'roads',
      'Giao thông',
      s?.road_length_km,
      m?.layers.roads.overview_count ? 'Chiều dài mạng lưới' : 'Chiều dài đã ghi nhận',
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
              <small>{error ? 'Không tải được' : !s ? 'Đang tải…' : n == null ? 'Chưa có số liệu' : note}</small>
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
    return <p>Chưa ghi nhận kết quả phù hợp.</p>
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
      label: 'Dân số',
      value: s?.population_total,
      unit: 'người',
      color: layers.population.color,
    },
    {
      label: 'Địa điểm',
      value: s?.poi_count,
      unit: 'địa điểm',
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
            {item.value == null ? 'Chưa có số liệu' : item.unit}
          </small>
        </div>
      ))}
    </div>
  )
}
export function Dialog({ mode, stats: s, manifest: m, city, close, chooseWard, error }) {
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
          {mode === 'stats' ? 'Thống kê theo bộ lọc' : 'Nguồn và phạm vi dữ liệu'}
          <button onClick={close} aria-label="Đóng">
            <X size={20} />
          </button>
        </h2>
        {m?.is_demo && (
          <p className="sample">
            Dữ liệu mẫu chỉ dùng để trải nghiệm tính năng.
          </p>
        )}
        {mode === 'stats' ? !s ? (
          <p role="status">{error || 'Đang tải thống kê…'}</p>
        ) : (
          <>
            <StatsSummary stats={s} />
            <p>Địa điểm và cơ sở kinh doanh được tính theo dữ liệu đã ghi nhận.</p>
            {m?.layers.poi.available && <>
              <h3>Địa điểm theo nhóm</h3>
              <Bars list={s.poi_by_category} field="category" labels={categoryNames} />
            </>}
            {m?.layers.companies.available && (
              <>
                <h3>Doanh nghiệp theo ngành</h3>
                <Bars list={s?.company_by_industry} field="industry" />
              </>
            )}
            <WardCompare rows={s?.by_ward ?? []} />

            <h3>Thống kê theo khu vực</h3>
            <p>Chọn tên khu vực để xem trên bản đồ.</p>
            <div className="table">
              <table>
                <thead>
                  <tr>
                    <th>Khu vực</th>
                    {[
                      ['population', 'Dân số'],
                      ['poi_count', 'Địa điểm'],
                      ['company_count', 'Doanh nghiệp'],
                    ].map(([k, t]) => (
                      <th key={k} aria-sort={by === k ? "descending" : "none"}>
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
            <p>0 nghĩa là chưa ghi nhận cơ sở phù hợp. Dấu “—” là chưa có số liệu.</p>
          </>
        ) : (
          <>
            <p>Bản đồ nền do WeMap cung cấp khi có kết nối. Bản đồ đơn giản vẫn cho phép tra cứu khu vực.</p>
            {!m && <p role="status">{error || 'Đang tải thông tin nguồn…'}</p>}
            {m && !m.is_demo && <>
              <h3>Địa giới và dân số</h3>
              <p>Địa giới theo Bộ NN&amp;MT và HDX (FAO/OCHA, CC BY 3.0 IGO).
                Dân số năm 2025 được cộng từ các khu vực có số liệu theo phụ lục Quyết định 3663/QĐ-UBND.</p>
              {city?.population_average_2025 != null && (
                <p>Niên giám thống kê 2025 ghi nhận dân số trung bình toàn thành phố là {format(city.population_average_2025)} người.
                  Chỉ tiêu này có thể khác tổng dân số cấp xã.</p>
              )}
              <h3>Địa điểm và doanh nghiệp</h3>
              <p>Dữ liệu chỉ bao gồm các địa điểm, doanh nghiệp và chi nhánh đã ghi nhận.
                Một cơ sở có thể xuất hiện ở cả hai nhóm. Chưa ghi nhận không có nghĩa là không có cơ sở.</p>
              <p>Một số địa chỉ chỉ mang tính tham khảo. Mã số thuế có thể thuộc công ty chủ quản.</p>
              <h3>Giao thông</h3>
              <p>Chiều dài mạng lưới gồm đường bộ, đường sắt, phà và đường đi bộ, xe đạp.
                Phân tích thị trường chỉ xét đường bộ.</p>
              <p>Giao thông, địa điểm và doanh nghiệp theo{' '}
                <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                  © OpenStreetMap contributors <ExternalLink size={12} />
                </a>{' '}qua Geofabrik, ODbL 1.0. Độ phủ khác nhau theo khu vực.</p>
            </>}
          </>
        )}
      </div>
    </dialog>
  )
}
