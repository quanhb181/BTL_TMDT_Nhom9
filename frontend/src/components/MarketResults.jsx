import { useEffect, useRef, useState } from 'react'
import { ChevronRight, ArrowLeft, LocateFixed, MapPin, Columns2, Info, X } from 'lucide-react'
import { format } from '../constants/layers'
import { getPoiDisplayName } from '../constants/poiTypes'
import WardCompare, { comparisonColors } from './WardCompare'
import { Level, criteria } from './marketLabels'

function Compare({ rows, selected, setSelected, close }) {
  const ref = useRef()
  useEffect(() => {
    const node = ref.current
    node.showModal()
    return () => node.close()
  }, [])
  return <dialog className="hp-ma-compare" ref={ref} onCancel={close} aria-label="So sánh khu vực">
    <button aria-label="Đóng so sánh" onClick={close}><X size={20}/></button>
    <WardCompare rows={rows} selection={selected} onSelection={setSelected}/>
  </dialog>
}

function Hint({ label, children }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="hp-ma-info" aria-label={'Giải thích ' + label}
      aria-expanded={open} onClick={() => setOpen(!open)}><Info size={16}/></button>
    {open && <small className="hp-ma-explain">{children}</small>}
  </>
}

function Metrics({ title, items, roads }) {
  return <section className="hp-ma-metrics">
    <h3>{title}{roads && <Hint label={title}>Chiều dài đường bộ trên mỗi km² diện tích hành chính, không phản ánh lưu lượng xe.</Hint>}</h3>
    {items.map(([label, value, unit]) => <div key={label}>
      <span>{label}{!roads && label.startsWith('Mật độ') &&
        <Hint label={label}>Tính trên mỗi km² diện tích hành chính của khu vực.</Hint>}</span><b>{value == null ? 'Chưa có dữ liệu' : format(value) + (unit ? ' ' + unit : '')}</b>
    </div>)}
  </section>
}

function Places({ points, source, point, choosePoint, retry }) {
  if (points.loading) return <p>Đang tải địa điểm…</p>
  if (points.error) return <p>{points.error} <button onClick={retry}>Thử lại</button></p>
  if (!points.value?.features.length) return <p>Chưa ghi nhận cơ sở cùng lĩnh vực tại đây.</p>
  return <div className="hp-ma-places">{points.value.features.map(({properties:p}) =>
    <button key={p.id} onClick={() => choosePoint(p.id)} aria-pressed={point === p.id}>
      <MapPin size={15}/><span>{source === 'poi' ? getPoiDisplayName(p) : p.name || 'Chưa có tên'}
      {p.address && <small>{p.address}</small>}</span>
    </button>)}</div>
}

function Details({ row: r, name, choose, locate, add, included, explore, toggle, ...props }) {
  const ref = useRef()
  useEffect(() => { ref.current.scrollTop = 0 }, [r.ward_code])
  return <div className="hp-ma-details" ref={ref}>
    <button className="hp-ma-link" onClick={() => choose(null)}><ArrowLeft size={16}/>Khu vực đề xuất</button>
    <h2>{r.name}</h2>
    <Level value={r.level}/>
    {!!r.missing.length && <p>Thiếu dữ liệu cho {criteria.filter(([k]) => r.missing.includes(k))
      .map(([,title]) => title.toLowerCase()).join(', ')}.</p>}
    <div className="hp-ma-actions">
      <button onClick={locate}><LocateFixed size={16}/>Xem trên bản đồ</button>
      <button onClick={add}><Columns2 size={16}/>{included ? 'Xem so sánh' : 'Thêm vào so sánh'}</button>
    </div>
    <Metrics title={(props.source === 'poi' ? 'Địa điểm · ' : 'Doanh nghiệp · ') + name} items={[
      ['Cơ sở cùng lĩnh vực', r.sector_count],
      ['Mật độ', r.sector_density, 'cơ sở/km²'],
      ['Trên 1.000 dân', r.sector_per_1000, 'cơ sở'],
    ]}/>
    <button className="hp-ma-primary" aria-expanded={explore} onClick={toggle}>
      <MapPin size={16}/>{explore ? 'Thu gọn địa điểm' : 'Khám phá địa điểm'}
    </button>
    {explore && <Places {...props}/>}
    <Metrics title="Dân cư" items={[
      ['Dân số', r.population, 'người'], ['Diện tích', r.area_km2, 'km²'],
      ['Mật độ dân số', r.population_density, 'người/km²'],
    ]}/>
    <Metrics roads title="Mạng lưới đường bộ" items={[
      ['Chiều dài', r.road_length_km, 'km'], ['Mật độ', r.road_density, 'km/km²'],
    ]}/>
    <Metrics title="Địa điểm và doanh nghiệp" items={[
      ['Địa điểm', r.poi_count], ['Mật độ địa điểm', r.poi_density, 'điểm/km²'],
      ['Doanh nghiệp', r.company_count], ['Mật độ doanh nghiệp', r.company_density, 'cơ sở/km²'],
    ]}/>
  </div>
}

export default function MarketResults({ result, code, ...props }) {
  const [selected, setSelected] = useState([])
  const [compare, open] = useState(false)
  const byCode = new Map(result.wards.map(r => [r.ward_code, r]))
  const row = byCode.get(code)
  const included = selected.some(item => item.code === code)
  function add() {
    const color = comparisonColors.find(c => !selected.some(s => s.color === c))
    if (color && !included) setSelected([...selected, { code, color }])
    open(true)
  }
  return <>
    {row ? <Details {...props} row={row} included={included || selected.length === 4} add={add}/> :
      <div className="hp-ma-ranking">
        <h2>Khu vực đề xuất</h2>
        <strong>{props.source === 'poi' ? 'Địa điểm' : 'Doanh nghiệp'} · {props.name}</strong>
        <small>{result.coverage} khu vực được đánh giá · {result.top.length} đề xuất</small>
        {result.coverage < result.wards.length && <p>
          {result.wards.length - result.coverage} khu vực chưa đủ dữ liệu để xếp hạng.
          {!result.coverage && ' Hãy điều chỉnh tiêu chí.'}
        </p>}
        <ol aria-label="Khu vực đề xuất">{result.top.map((id, i) => {
          const r = byCode.get(id)
          return <li key={id}><button onClick={() => props.choose(id)}>
            <b>{i + 1}</b><strong>{r.name}</strong><Level value={r.level}/><ChevronRight size={16}/>
          </button></li>
        })}</ol>
        {!!selected.length && <button className="hp-ma-link" onClick={() => open(true)}>
          <Columns2 size={16}/>So sánh khu vực ({selected.length})
        </button>}
        <p>Kết quả được đánh giá theo tiêu chí bạn lựa chọn và dữ liệu hiện có.</p>
      </div>}
    {compare && <Compare rows={result.wards} selected={selected} setSelected={setSelected} close={() => open(false)}/>}
  </>
}
