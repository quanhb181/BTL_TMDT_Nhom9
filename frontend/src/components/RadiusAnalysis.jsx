import { useMemo, useState } from 'react'
import { X, Radar, LocateFixed, ChevronRight } from 'lucide-react'
import { categoryNames, poiColors, layers, format } from '../constants/layers'
import { getPoiDisplayName, getPoiTypeName } from '../constants/poiTypes'
import { useResource } from '../services/useResource'
import { nearby } from '../radius'
import './RadiusAnalysis.css'

const title = (key, p) => key === 'poi' ? getPoiDisplayName(p) : p.name || 'Chưa có tên'

function useNearby(key, survey, manifest, stale) {
  const [retry, reload] = useState(0)
  const available = manifest.layers[key].available
  const { value, loading, error } = useResource(
    available ? '/layers/' + key : null, {}, manifest.dataset_version, retry, stale,
  )
  const { center, km } = survey
  const result = useMemo(() => nearby(value, center, km, key === 'poi' ? 'category' : 'industry'),
    [value, center, km, key])
  const message = !available ? 'Chưa có dữ liệu' : loading ? 'Đang tải dữ liệu…'
    : error ? 'Không thể tải dữ liệu.' : !result?.rows.length ? 'Chưa ghi nhận kết quả trong bán kính này' : ''
  return { ...result, message, retry: error ? () => reload(retry + 1) : null }
}

function Distribution({ data, names, descending }) {
  if (data.message) return <p role="status">{data.message} {data.retry &&
    <button onClick={data.retry}>Thử lại</button>}</p>
  const entries = names.map((name) => [name, data.counts.get(name) || 0])
  if (descending)
    entries.sort((a, b) => b[1] - a[1])
  const max = Math.max(1, ...entries.map(([, n]) => n))
  return entries.map(([name, n]) => (
    <div className="hp-ra-bar" key={name}>
      <span>{categoryNames[name] || name}</span><b>{n}</b>
      <div><div style={{ width: (100 * n / max) + '%', background: poiColors[name] || layers.companies.color }} /></div>
    </div>
  ))
}

export default function RadiusAnalysis({ survey, manifest, stale, start, end, inspect, hidden }) {
  const [tab, setTab] = useState(survey.layerId)
  const poi = useNearby('poi', survey, manifest, stale)
  const companies = useNearby('companies', survey, manifest, stale)
  const data = { poi, companies }
  const current = data[tab]
  const { feature, layerId, center, km } = survey
  const ward = manifest.wards.find(w => w.ward_code === feature.properties.ward_code)
  const groups = Object.keys(categoryNames).filter(k => !['finance', 'other'].includes(k) || poi.counts?.has(k))
  const industries = [...new Set([...manifest.industries, ...(companies.counts?.keys() || [])])]
  return (
    <section className="hp-ra" hidden={hidden} aria-label="Khảo sát khu vực xung quanh">
      <div className="hp-ra-scroll">
        <div className="hp-ra-head">
          <div><Radar size={18} />Khảo sát xung quanh
            <button onClick={end} aria-label="Đóng khảo sát" title="Đóng khảo sát"><X size={18} /></button>
          </div>
          <button className="hp-ra-center" title="Xem toàn vùng khảo sát" onClick={() => start(layerId, feature, km)}>
            <LocateFixed size={16} />{title(layerId, feature.properties)}
          </button>
          <small>{ward && ward.name + ' · '}{center.map(x => x.toFixed(5)).join(', ')}</small>
          <div className="hp-ra-options" role="group" aria-label="Bán kính khảo sát">
            {[0.5, 1, 2, 5].map(r => <button key={r} aria-pressed={km === r}
              onClick={() => start(layerId, feature, r)}>
              {r === 0.5 ? '500 m' : r + ' km'}
            </button>)}
          </div>
        </div>
        <div className="hp-ra-body">
          <div className="hp-ra-totals" aria-live="polite">
            <span>Địa điểm<b>{format(poi.rows?.length)}</b></span>
            <span>Doanh nghiệp<b>{format(companies.rows?.length)}</b></span>
            <span>Diện tích<b>{format(Math.PI * km ** 2)} km²</b></span>
          </div>
          <p>Khoảng cách tính theo đường chim bay, không theo đường bộ.</p>
          <details>
            <summary>Phạm vi thống kê</summary>
            <p>Tính tất cả cơ sở đã ghi nhận trong bán kính, kể cả khi đang lọc bản đồ. Một cơ sở có thể có trong cả hai danh sách.</p>
          </details>
          <details open>
            <summary>Địa điểm theo nhóm</summary>
            <Distribution data={poi} names={groups} />
          </details>
          <details>
            <summary>Doanh nghiệp theo ngành</summary>
            <Distribution data={companies} names={industries} descending />
          </details>
          <h4>Địa điểm từ gần đến xa</h4>
          <div className="hp-ra-options">
            {Object.keys(data).map(k => <button key={k} aria-pressed={tab === k}
              onClick={() => setTab(k)}>{k === 'poi' ? 'Địa điểm' : 'Doanh nghiệp'}</button>)}
          </div>
          {current.message && <p role="status">{current.message} {current.retry &&
            <button onClick={current.retry}>Thử lại</button>}</p>}
          <div className="hp-ra-list" key={tab + ':' + km}>
            {current.rows?.map(({ feature: f, distance }) => {
              const p = f.properties
              return <button className="hp-ra-row" key={p.id} onClick={() => inspect(tab, f)}>
                <span>{title(tab, p)}<small>{tab === 'poi' ? getPoiTypeName(p.poi_type) : p.industry || 'Chưa phân loại'}</small></span>
                <b>{distance < 1 ? Math.round(distance * 1000) + ' m' : format(distance) + ' km'}</b>
                <ChevronRight size={14} />
              </button>
            })}
          </div>
        </div>
      </div>
      <div className="hp-ra-footer">
        <button className="focus" onClick={end}>Đóng</button>
      </div>
    </section>
  )
}
