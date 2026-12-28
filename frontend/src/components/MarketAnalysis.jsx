import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChartNoAxesCombined, X, RotateCcw, SlidersHorizontal, MapPinned } from 'lucide-react'
import MapView from '../map/MapView'
import { useResource } from '../services/useResource'
import { categoryNames } from '../constants/layers'
import MarketResults from './MarketResults'
import { MarketLegend, levels, criteria } from './marketLabels'
import './MarketAnalysis.css'

const home = { layerId: 'province', featureId: null }
const noop = () => {}
const defaults = options => Object.fromEntries(criteria.map(([k]) => [k, options.available[k] ? 2 : 0]))
const priorities = ['Không xét', 'Ít quan trọng', 'Quan trọng', 'Rất quan trọng']
const fieldName = (source, field) => source === 'poi' ? categoryNames[field] || field : field

function Settings({ options, run, reset, dirty, busy, changed }) {
  const [choice, choose] = useState('')
  const [weights, setWeights] = useState(() => defaults(options))
  const active = Object.values(weights).some(Boolean)
  const fields = Object.values(options.fields).some(group => group.length)
  function submit(e) {
    e.preventDefault()
    if (!choice || !active || busy) return
    const [source, field] = JSON.parse(choice)
    // Match URLSearchParams when the offline client bypasses HTTP.
    const params = Object.fromEntries(criteria.map(([key]) => [key, String(weights[key])]))
    run({ source, field, ...params })
  }
  return <form className="hp-ma-form" onSubmit={submit} onChange={dirty}>
    <h2><SlidersHorizontal size={18}/>Thiết lập phân tích</h2>
    <label>Lĩnh vực quan tâm
      <select value={choice} onChange={e => choose(e.target.value)}>
        <option value="">Chọn lĩnh vực</option>
        {Object.entries(options.fields).map(([source, fields]) =>
          <optgroup key={source} label={source === 'poi' ? 'Nhóm địa điểm' : 'Ngành doanh nghiệp'}>
            {fields.map(field => <option key={field} value={JSON.stringify([source, field])}>
              {fieldName(source, field)}
            </option>)}
          </optgroup>)}
      </select>
    </label>
    {!fields && <p role="status">Chưa ghi nhận lĩnh vực nào trong dữ liệu.</p>}
    {Object.entries(options.fields).map(([k,v]) => !v.length &&
      <p key={k}>Chưa có dữ liệu {k === 'poi' ? 'địa điểm' : 'doanh nghiệp'} theo lĩnh vực.</p>)}
    {criteria.map(([key, title, hint, Icon]) => <div className="hp-ma-criterion" key={key}>
      <strong><Icon size={17}/>{title}</strong>
      <small>{hint}</small>
      <div className="hp-ma-priorities" role="group" aria-label={title}>
        {priorities.map((name, i) => (
          <button key={name} type="button" disabled={!options.available[key]}
            aria-pressed={weights[key] === i}
            onClick={() => {
              if (weights[key] === i) return
              setWeights({ ...weights, [key]: i })
              dirty()
            }}>
            {name}
          </button>
        ))}
      </div>
      {!options.available[key] && <small>Chưa đủ dữ liệu để xét tiêu chí này.</small>}
    </div>)}
    {changed && <p role="status">Thiết lập đã đổi. Hãy chạy lại phân tích.</p>}
    {!active && <p role="status">Hãy chọn ít nhất một tiêu chí để phân tích.</p>}
    <button className="hp-ma-primary" disabled={!choice || !active || busy}>
      <ChartNoAxesCombined size={17}/>{busy ? 'Đang phân tích…' : 'Phân tích thị trường'}
    </button>
    <button type="button" className="hp-ma-link" onClick={() => {
      choose('')
      setWeights(defaults(options))
      reset()
    }}><RotateCcw size={15}/>Đặt lại</button>
    <details className="hp-ma-help">
      <summary>Cách đọc kết quả</summary>
      <p>Mức phù hợp được so sánh giữa các khu vực theo mức ưu tiên bạn chọn. Khu vực thiếu dữ liệu cần thiết sẽ không được xếp hạng.</p>
      <p>Chỉ tính các cơ sở đã ghi nhận. Một cơ sở có thể xuất hiện ở cả địa điểm và doanh nghiệp. Chưa ghi nhận không có nghĩa là không có.</p>
      <p>Mật độ đường bộ không phản ánh lưu lượng xe. Kết quả không dự báo doanh thu hay lợi nhuận.</p>
    </details>
  </form>
}

export default function MarketAnalysis({ close }) {
  const [reload, update] = useState(0)
  const [page, show] = useState('settings')
  const [job, submit] = useState(null)
  const [dirty, mark] = useState(false)
  const [focus, move] = useState({ ...home, requestId: 0 })
  const [code, select] = useState(null)
  const [explore, open] = useState(false)
  const [pointRetry, retryPoints] = useState(0)
  const [point, pick] = useState(null)
  const [warning, warn] = useState('')
  const [stale, expired] = useState(false)
  const onStale = useCallback(() => expired(true), [])
  const onError = useCallback(e => warn(e.message), [])
  const ready = useCallback(() => warn(''), [])
  const sequence = useRef(0)
  const exit = useRef()
  useEffect(() => { exit.current.focus() }, [])
  const manifest = useResource('/manifest', {}, null, reload, onStale)
  const version = manifest.value?.dataset_version
  const options = useResource(version ? '/market/options' : null, { version }, version, reload, onStale)
  const wards = useResource(version ? '/layers/wards' : null, {}, version, reload, onStale)
  const province = useResource(version ? '/layers/province' : null, {}, version, reload, onStale)
  const analysis = useResource(job ? '/market/analysis' : null,
    { ...job?.params, version }, version, job?.id, onStale)
  const result = analysis.value
  const source = job?.params.source
  const field = job?.params.field
  const points = useResource(explore && code ? '/layers/' + source : null,
    { ward_code: code, [source === 'poi' ? 'category' : 'industry']: field }, version, pointRetry, onStale)
  const data = useMemo(() => {
    const colors = new Map(result?.wards.map(r => [r.ward_code, levels[r.level].color]))
    const areas = wards.value
    return { province: province.value, [source]: points.value,
      wards: !areas || !result ? areas : { ...areas, features: areas.features.map(f => ({
        ...f, properties: { ...f.properties, marketColor: colors.get(f.properties.ward_code) },
      })) } }
  }, [province.value, wards.value, points.value, source, result])

  function focusOn(target) {
    move({ ...target, requestId: ++sequence.current })
  }
  function wardTarget(value) {
    return { layerId: 'wards', featureId: manifest.value.wards.find(w => w.ward_code === value)?.feature_id || value }
  }
  function chooseWard(value) {
    select(value)
    pick(null)
    open(false)
    focusOn(value ? wardTarget(value) : home)
    if (value) show('results')
  }
  function choosePoint(id) {
    pick(id)
    focusOn({ layerId: source, featureId: id })
    show('results')
  }
  function clear(changed = false) {
    mark(changed)
    submit(null)
    chooseWard(null)
    show('settings')
  }
  function run(params) {
    clear()
    submit({ params, id: ++sequence.current })
    show('results')
  }
  const error = stale ? 'Dữ liệu vừa được cập nhật. Vui lòng thử lại.' :
    manifest.error || options.error || wards.error || province.error
  const loaded = options.value && data.wards && data.province && !error
  const selected = point ? { layerId: source, featureId: point } :
    code ? wardTarget(code) : null
  return <div className="hp-ma" data-page={page} onKeyDown={e => {
    if (e.key === 'Escape' && !e.target.closest('dialog, select')) close()
  }}>
    <div className="hp-ma-title">
      <h1><ChartNoAxesCombined/>Phân tích thị trường{manifest.value?.is_demo && ' · Mẫu'}</h1>
      <button ref={exit} onClick={close}><X size={17}/>Đóng</button>
    </div>
    {!loaded ? <div className="hp-ma-loading" role="status">
      {error || 'Đang tải dữ liệu địa giới và lĩnh vực…'}
      {error && <button onClick={() => { clear(); expired(false); update(n => n + 1) }}>Thử lại</button>}
    </div> : <>
      <div className="hp-ma-tabs">
        <button aria-pressed={page === 'settings'} onClick={() => show('settings')}>Thiết lập</button>
        <button aria-pressed={page === 'map'} onClick={() => show('map')}>Bản đồ</button>
        <button aria-pressed={page === 'results'} onClick={() => show('results')}>Đề xuất</button>
      </div>
      <Settings options={options.value} run={run} reset={() => clear()} busy={analysis.loading} changed={dirty}
        dirty={() => { if (job) clear(true) }}/>
      <div className="hp-ma-map">
        <div className="mapStage">
          <MapView market visibleLayers={{ province: true, wards: true, [source]: explore }} dataByLayer={data}
            selectedFeature={selected} focusFeature={focus} isDemo={manifest.value.is_demo}
            onFeatureClick={item => {
              if (!result) return
              if (item.layerId === 'wards') chooseWard(data.wards.features.find(f => f.properties.id === item.featureId)?.properties.ward_code)
              else if (item.layerId === source) choosePoint(item.featureId)
            }}
            onMapError={onError} onMapReady={ready} onHome={() => chooseWard(null)}
            onHelp={() => warn('Bản đồ đơn giản vẫn hiển thị kết quả phân tích.')}
            onBounds={noop}/>
          {warning && <div className="notice">{warning}<button onClick={ready}>Đóng</button></div>}
        </div>
        {result && <MarketLegend/>}
        <div className="hp-ma-credit">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            © OpenStreetMap contributors
          </a> · Địa giới HDX và nhóm nghiên cứu
        </div>
      </div>
      <div className="hp-ma-right" key={job?.id || 'idle'}>
        {result ? <MarketResults result={result} code={code} choose={chooseWard}
          locate={() => { chooseWard(code); show('map') }}
          name={fieldName(source, field)} source={source}
          explore={explore} toggle={() => { pick(null); open(!explore); focusOn(wardTarget(code)) }}
          points={points} point={point} choosePoint={choosePoint}
          retry={() => retryPoints(n => n + 1)}/> :
          <div className="hp-ma-empty" role="status">
            <MapPinned size={32}/><h2>Khu vực đề xuất</h2>
            <p>{dirty ? 'Thiết lập đã thay đổi. Hãy chạy lại phân tích thị trường.' :
              analysis.error || (analysis.loading ? 'Đang phân tích…' :
              'Chọn lĩnh vực và mức ưu tiên để xem đề xuất.')}</p>
            {analysis.error && <button onClick={() => run(job.params)}>Thử lại</button>}
          </div>}
      </div>
    </>}
  </div>
}
