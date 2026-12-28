import { useCallback, useMemo, useState, useRef, useEffect } from 'react'
import { Info } from 'lucide-react'
import MarketAnalysis from './components/MarketAnalysis'
import Header from './components/Header'
import Sidebar from './components/Sidebar'
import Dashboard, { Dialog } from './components/Dashboard'
import DetailPanel from './components/DetailPanel'
import RadiusAnalysis from './components/RadiusAnalysis'
import { surveyCircle } from './radius'
import MapView from './map/MapView'
import { getFeature } from './map/mapAdapter'
import { useResource } from './services/useResource'
import { defaults, sourceOf } from './constants/layers'

const home = { layerId: 'province', featureId: null }
export default function App() {
  const [reload, setReload] = useState(0),
    [modal, dialog] = useState(''),
    [panel, openPanel] = useState(false)
  const [filters, filter] = useState({}),
    [visible, setVisible] = useState(defaults),
    [query, type] = useState('')
  const [market, setMarket] = useState(false)
  const [survey, setSurvey] = useState(null)
  const [selection, select] = useState(null),
    [focus, setFocus] = useState({ ...home, requestId: 0 })
  const [box, bbox] = useState(''),
    [message, notify] = useState(''),
    [mapMessage, warn] = useState('')
  const counter = useRef(0),
    lastStale = useRef(0)
  const move = useCallback((item) => setFocus({ ...item, requestId: ++counter.current }), [])
  const refresh = useCallback(() => {
    setSurvey(null)
    filter({})
    select(null)
    type('')
    setVisible(defaults)
    move(home)
    notify('')
    setReload((v) => v + 1)
  }, [move])
  const stale = useCallback(() => {
    if (Date.now() - lastStale.current < 1200) return
    lastStale.current = Date.now()
    refresh()
    notify('Đang cập nhật dữ liệu…')
  }, [refresh])
  const manifest = useResource('/manifest', {}, null, reload, stale)
  const m = manifest.value,
    v = m?.dataset_version
  const stats = useResource(v ? '/stats' : null, filters, v, reload, stale)
  const results = useResource(
    v && query.trim() ? '/search' : null,
    { ...filters, q: query.trim() },
    v,
    reload,
    stale,
    230,
  )
  const { ward_code, category, industry } = filters
  const province = useResource(v ? '/layers/province' : null, {}, v, reload, stale)
  const wards = useResource(v ? '/layers/wards' : null, { ward_code }, v, reload, stale)
  const poi = useResource(
    v && visible.poi ? '/layers/poi' : null,
    { ward_code, category },
    v,
    reload,
    stale,
  )
  const companies = useResource(
    v && visible.companies ? '/layers/companies' : null,
    { ward_code, industry },
    v,
    reload,
    stale,
  )
  const roads = useResource(
    v && visible.roads ? '/layers/roads' : null,
    {
      ward_code: m?.roads_segmented_by_ward ? ward_code : null,
      ...(box ? { bbox: box } : { overview: '1' }),
      feature_id: selection?.layerId === 'roads' ? selection.featureId : null,
    },
    v,
    reload,
    stale,
    130,
  )
  const data = useMemo(
    () => ({
      province: province.value,
      wards: wards.value,
      population: wards.value,
      poi: poi.value,
      companies: companies.value,
      roads: roads.value,
    }),
    [province.value, wards.value, poi.value, companies.value, roads.value],
  )
  const chosen = useMemo(() => getFeature(data, selection), [data, selection])
  const reqs = [manifest, province, wards, stats, poi, companies, roads]
  const loading = reqs.some((r) => r.loading)
  const error = reqs.find((r) => r.error)?.error
  useEffect(() => {
    if (v) notify('')
  }, [v])
  useEffect(() => {
    if (selection && data[sourceOf(selection.layerId)] && !chosen) {
      notify('Thông tin đã thay đổi. Vui lòng chọn lại.')
      select(null)
    }
  }, [selection, data, chosen])
  const click = useCallback((item) => {
    select(item)
    notify('')
    openPanel(false)
  }, [])
  function choose(r) {
    const item = { layerId: r.layer_id, featureId: r.feature_id }
    setVisible((prev) => ({ ...prev, [item.layerId]: true }))
    click(item)
    move(item)
    type(r.name)
  }
  function toggle(k) {
    if (visible[k] && selection?.layerId === k) select(null)
    setVisible((prev) => ({ ...prev, [k]: !prev[k] }))
  }
  function change(k, val) {
    filter((old) => ({ ...old, [k]: val }))
    select(null)
    type('')
    notify('')
    if (val)
      setVisible((prev) => ({
        ...prev,
        [{ ward_code: 'wards', category: 'poi', industry: 'companies' }[k]]: true,
      }))
    if (k === 'ward_code') {
      const w = m.wards.find((w) => w.ward_code === val)
      move(val ? { layerId: 'wards', featureId: w?.feature_id || val, fromFilter: true } : home)
    }
  }
  function startSurvey(layerId, feature, km = 1) {
    const center = feature.geometry.coordinates.slice(0, 2)
    const circle = surveyCircle(center, km)
    setSurvey({ layerId, feature, km, center, circle })
    select(null)
    move({ circle })
  }
  function inspect(layerId, feature) {
    const item = { layerId, featureId: feature.properties.id, surveyFeature: feature }
    click(item)
    move(item)
  }
  function reset() {
    setSurvey(null)
    filter({})
    type('')
    select(null)
    setVisible(defaults)
    move(home)
    notify('')
    openPanel(false)
  }
  const mapError = useCallback((e) => warn(e.message), [])
  const ready = useCallback(() => warn(''), [])
  const help = () => dialog('help'),
    showStats = () => dialog('stats')
  return (
    <>
    <main inert={market}>
      <Header
        query={query}
        onQuery={type}
        results={results}
        choose={choose}
        manifest={m}
        stats={showStats}
        help={help}
        market={() => setMarket(true)}
        controls={() => openPanel(true)}
      />
      {panel && (
        <button className="overlay" aria-label="Quay lại bản đồ" onClick={() => openPanel(false)} />
      )}
      <Sidebar
        manifest={m}
        visible={visible}
        filters={filters}
        change={change}
        toggle={toggle}
        reset={reset}
        open={panel}
        close={() => openPanel(false)}
      />
      <div className="workspace">
        <Dashboard error={stats.error || manifest.error} stats={stats.value} filters={filters} manifest={m} show={showStats} />
        <div className="surface">
          <div className={survey ? "mapStage hp-ra-active" : "mapStage"}>
            <MapView
              survey={survey}
              visibleLayers={visible}
              dataByLayer={data}
              selectedFeature={selection || (ward_code && visible.wards && focus.fromFilter
                ? focus : null)}
              focusFeature={focus}
              onFeatureClick={item => {
                click(item)
                if (['wards', 'population'].includes(item.layerId)) move(item)
              }}
              onMapError={mapError}
              onMapReady={ready}
              onHome={() => {
                setSurvey(null)
                select(null)
                move(home)
              }}
              onHelp={help}
              onBounds={bbox}
              isDemo={m?.is_demo}
            />
            {survey && m && (
              <RadiusAnalysis
                key={survey.layerId + ':' + survey.feature.properties.id}
                survey={survey}
                manifest={m}
                stale={stale}
                start={startSurvey}
                inspect={inspect}
                hidden={!!selection}
                end={() => setSurvey(null)}
              />
            )}
            {selection && (
              <DetailPanel
                startSurvey={startSurvey}
                item={selection}
                feature={chosen}
                manifest={m}
                stats={stats.loading || stats.error ? null : stats.value}
                statsLoading={stats.loading}
                filters={filters}
                close={() => {
                  select(null)
                  if (survey) move({ circle: survey.circle })
                }}
                focus={() => move(selection)}
              />
            )}
            {(error || mapMessage || message || loading) && (
              <div className="notice" role="status">
                {error || message || mapMessage || 'Đang tải dữ liệu…'}
                {error ? (
                  <button onClick={refresh}>Thử lại</button>
                ) : (
                  (mapMessage || message) && (
                    <button
                      onClick={() => {
                        warn('')
                        notify('')
                      }}
                    >
                      Đóng
                    </button>
                  )
                )}
              </div>
            )}
          </div>
          {m && !m.is_demo && (
            <footer className="credit" aria-label="Nguồn dữ liệu">
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                © OpenStreetMap contributors
              </a>
              <button type="button" onClick={help}>
                <Info size={14} />
                Nguồn dữ liệu
              </button>
            </footer>
          )}
        </div>
      </div>
      {modal && (
        <Dialog
          mode={modal}
          stats={stats.value}
          manifest={m}
          error={stats.error || manifest.error}
          city={data.province?.features[0]?.properties}
          close={() => dialog('')}
          chooseWard={(code) => {
            dialog('')
            change('ward_code', code)
          }}
        />
      )}
    </main>
    {market && <MarketAnalysis close={() => {
      setMarket(false)
      requestAnimationFrame(() => document.querySelector('.hp-ma-launch')?.focus())
    }}/>}
    </>
  )
}
