import { useState, useEffect, useRef, useMemo } from 'react'
import { MapPin, Plus, Minus, Scan, Compass, Info } from 'lucide-react'
import { loadSdk, mountMap } from './mapAdapter'
import GeoPreview from './GeoPreview'
import {
  layers,
  order,
  categoryNames,
  poiColors,
  thresholds,
  ramp,
  noDensity,
} from '../constants/layers'

function Legend({ visible, poi }) {
  const groups = useMemo(() => new Set(poi?.features.map((f) => f.properties.category)), [poi])
  return (
    <div className="legend">
      {visible.population && (
        <div className="ramp">
          <b>Mật độ · người/km²</b>
          <div>
            {ramp.map((c, i) => (
              <span key={c}>
                <i style={{ background: c }} />
                {i ? thresholds[i - 1] + '+' : '<750'}
              </span>
            ))}
            <span>
              <i style={{ background: noDensity }} />
              Thiếu
            </span>
          </div>
        </div>
      )}
      {visible.poi && groups.size > 0 && (
        <div className="poiLegend">
          {Object.entries(poiColors)
            .filter(([key]) => groups.has(key))
            .map(([key, c]) => (
              <span key={key}>
                <i style={{ background: c }} />
                {categoryNames[key]}
              </span>
            ))}
        </div>
      )}
      <div className="keys">
        {order
          .filter((k) => visible[k] && k !== 'population' && k !== 'poi')
          .map((k) => (
            <span key={k}>
              <i className={k} style={{ '--ink': layers[k].color }} />
              {
                {
                  province: 'Địa giới',
                  wards: 'Cấp xã',
                  roads: 'Đường',
                  poi: 'Địa điểm',
                  companies: 'Doanh nghiệp',
                }[k]
              }
            </span>
          ))}
        {!Object.values(visible).some(Boolean) && 'Chưa bật lớp nào'}
      </div>
    </div>
  )
}
export default function MapView(props) {
  const key = import.meta.env.MODE === 'offline' ? '' : import.meta.env.VITE_WEMAP_KEY?.trim()
  const pin = useRef(null)
  const host = useRef(null),
    controller = useRef(null),
    preview = useRef(null),
    latest = useRef(props)
  const [status, setStatus] = useState(key ? 'loading' : 'preview')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    latest.current = props
    controller.current?.sync(props)
  }, [props])
  useEffect(() => {
    if (!key) return
    let cancelled = false
    function error(message) {
      if (cancelled) return
      setStatus('failed')
      latest.current.onMapError({ code: 'SDK', message })
      controller.current?.destroy()
      controller.current = null
    }
    setStatus('loading')
    loadSdk()
      .then((gl) => {
        if (cancelled) return
        controller.current = mountMap(gl, host.current, key, {
          ready: () => {
            setStatus('ready')
            latest.current.onMapReady()
          },
          error,
          pin: (x, y) => {
            if (pin.current) pin.current.style.transform = `translate(${x}px, ${y}px)`
          },
          bounds: (b) => latest.current.onBounds(b),
          click: (item) => latest.current.onFeatureClick(item),
          warn: (message) => latest.current.onMapError({ code: 'TILE', message }),
        })
        controller.current.sync(latest.current)
      })
      .catch(() => error('Không thể mở WeMap. Hãy thử tải lại trang.'))
    return () => {
      cancelled = true
      controller.current?.destroy()
      controller.current = null
    }
  }, [key, retry])
  // WeMap gắn phần ghi công sau khi tải style. Đo đúng chiều cao khi nó xuống dòng.
  useEffect(() => {
    const stage = host.current?.closest('.mapStage')
    if (!stage || status !== 'ready') return
    const controls = host.current.querySelectorAll(
      '.mapboxgl-ctrl-bottom-right, .mapboxgl-ctrl-bottom-left',
    )
    const adjust = () => {
      const height = Math.max(0, ...Array.from(controls, (node) => node.offsetHeight))
      stage.style.setProperty('--sdk-bottom', height + 'px')
    }
    const observer = new ResizeObserver(adjust)
    controls.forEach((node) => observer.observe(node))
    adjust()
    return () => {
      observer.disconnect()
      stage.style.removeProperty('--sdk-bottom')
    }
  }, [status])
  const local = ['preview', 'failed'].includes(status)
  const zoom = (dir) => (local ? preview : controller).current?.zoom(dir)
  return (
    <section className="map" aria-label="Bản đồ">
      <div className="host" ref={host} style={{ visibility: local ? 'hidden' : 'visible' }} />
      {!local && <canvas className="hp-map-labels" aria-hidden="true" />}
      {local && <GeoPreview {...props} pin={pin} ref={preview} />}
      {props.survey && (
        <div className="hp-ra-pin" ref={pin} aria-label="Tâm khảo sát" role="img">
          <MapPin size={34} fill="#00796b" color="white" />
        </div>
      )}
      <div className="provider">
        <Compass size={16} />
        {status === 'loading' ? 'Đang tải WeMap…' : local ? 'Bản đồ đơn giản' : 'WeMap'}
        {status === 'failed' ? (
          <button onClick={() => setRetry((v) => v + 1)}>Thử lại</button>
        ) : local ? (
          <button aria-label="Thông tin bản đồ" onClick={props.onHelp}>
            <Info size={15} />
          </button>
        ) : null}
      </div>
      <div className="mapTools">
        <button aria-label="Về toàn thành phố" title="Về toàn thành phố" onClick={props.onHome}>
          <Scan size={20} />
        </button>
        <div>
          <button aria-label="Phóng to" onClick={() => zoom(1)}>
            <Plus size={20} />
          </button>
          <button aria-label="Thu nhỏ" onClick={() => zoom(-1)}>
            <Minus size={20} />
          </button>
        </div>
      </div>
      {!props.market && <Legend visible={props.visibleLayers} poi={props.dataByLayer.poi} />}
    </section>
  )
}
