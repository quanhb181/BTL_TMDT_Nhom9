import { ChartNoAxesCombined, Search, X, Layers, ChartNoAxesColumn, SlidersHorizontal, Info } from 'lucide-react'
import { useRef, useState } from 'react'
import { layers } from '../constants/layers'
export default function Header({ query, onQuery, results, choose, manifest, help, stats, controls, market }) {
  const [open, show] = useState(false)
  const inp = useRef(null)
  return (
    <header>
      <div className="brand">
        <div>
          <Layers size={25} />
        </div>
        <span>
          Hải Phòng<small>MARKET RESEARCH</small>
        </span>
      </div>
      <button className="mobile" onClick={controls} aria-label="Mở bộ lọc">
        <SlidersHorizontal size={20} />
      </button>
      <div
        className="lookup"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) show(false)
        }}
      >
        <Search size={19} />
        <input
          aria-label="Tìm kiếm"
          ref={inp}
          maxLength="100"
          value={query}
          placeholder="Tìm khu vực, địa điểm, doanh nghiệp, đường…"
          onFocus={() => show(true)}
          onChange={(e) => {
            onQuery(e.target.value)
            show(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') show(false)
            if (e.key === 'Enter' && open && results.value?.[0]) {
              choose(results.value[0])
              show(false)
            }
          }}
        />
        {query && (
          <button
            aria-label="Xóa từ khóa"
            onClick={() => {
              onQuery('')
              inp.current.focus()
            }}
          >
            <X size={16} />
          </button>
        )}
        {open && query.trim() && (
          <div className="hp-search-results" aria-live="polite">
            {results.loading || results.error || !results.value?.length ? (
              <p>
                {results.error || (results.loading ? 'Đang tìm…' : 'Không tìm thấy kết quả. Thử từ khóa khác hoặc đổi bộ lọc.')}
              </p>
            ) : (
              results.value.map((r) => {
                const layer = layers[r.layer_id]
                const ward = manifest?.wards.find((w) => w.ward_code === r.ward_code)
                return (
                  <button
                    key={r.layer_id + r.feature_id}
                    onClick={() => {
                      choose(r)
                      show(false)
                    }}
                  >
                    <layer.Icon color={layer.color} size={19} />
                    <span>
                      {r.name}
                      <small>
                        {layer.title}
                        {r.layer_id !== 'wards' && ward ? ' · ' + ward.name : ''}
                      </small>
                    </span>
                  </button>
                )
              })
            )}
          </div>
        )}
      </div>
      <div className="tools">
        {manifest && (
          <button className={'badge ' + (manifest.is_demo ? 'sample' : '')} onClick={help}>
            <i />
            {manifest.is_demo ? 'Dữ liệu mẫu' : manifest.wards.length + ' khu vực'}
          </button>
        )}
        <button className="hp-ma-launch" aria-label="Phân tích thị trường"
          title="Phân tích thị trường" onClick={market}>
          <ChartNoAxesCombined size={18}/><span>Phân tích thị trường</span>
        </button>
        <button className="statButton" aria-label="Thống kê" title="Thống kê" onClick={stats}>
          <ChartNoAxesColumn size={18} />
          <span>Thống kê</span>
        </button>
        <button className="icon" onClick={help} aria-label="Thông tin dữ liệu">
          <Info size={21} />
        </button>
      </div>
    </header>
  )
}
