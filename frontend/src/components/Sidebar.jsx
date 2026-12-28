import { RotateCcw, SlidersHorizontal, Layers3, X, ChevronDown } from 'lucide-react'
import { categoryNames, layers } from '../constants/layers'
function Select({ name, label, value, onChange, options, placeholder, disabled }) {
  return (
    <label className="filter">
      {label}
      <span>
        <select
          name={name}
          disabled={disabled}
          value={value || ''}
          onChange={(e) => onChange(name, e.target.value)}
        >
          <option value="">{placeholder}</option>
          {options.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <ChevronDown size={15} />
      </span>
    </label>
  )
}
export default function Sidebar({ manifest: m, visible, filters, change, toggle, reset, open, close }) {
  return (
    <aside className={open ? 'open' : ''}>
      <h2 className="layerTitle">
        <Layers3 size={18} />
        Hiển thị trên bản đồ <span className="pill">{Object.values(visible).filter(Boolean).length}/{Object.keys(layers).length}</span>
        <button className="mobile" onClick={close} aria-label="Đóng bộ lọc">
          <X size={18} />
        </button>
      </h2>
      <div className="sideBody">
        <div className="layerList">
          {Object.entries(layers).map(([id, { Icon, title, color }]) => {
            const info = m?.layers[id],
              missing = info && !info.available
            return (
              <button
                role="switch"
                aria-label={title}
                aria-checked={!!visible[id]}
                key={id}
                disabled={!info || missing}
                onClick={() => toggle(id)}
                style={{ '--ink': color }}
              >
                <span className="tile">
                  <Icon size={18} />
                </span>
                <span className="layerName">
                  {title}
                  {missing && <small>Chưa có dữ liệu</small>}
                </span>
                <i className="switch" />
              </button>
            )
          })}
        </div>
        <h2 className="filterTitle">
          <SlidersHorizontal size={17} />
          Bộ lọc
        </h2>
        <Select
          label="Khu vực"
          name="ward_code"
          value={filters.ward_code}
          onChange={change}
          options={m?.wards.map((w) => [w.ward_code, w.name || w.ward_code]) || []}
          placeholder="Toàn thành phố"
        />
        <Select
          label="Nhóm địa điểm"
          name="category"
          value={filters.category}
          onChange={change}
          options={
            m?.categories
              .filter((k) => !m.poi_categories || m.poi_categories.includes(k))
              .map((k) => [k, categoryNames[k]]) || []
          }
          placeholder="Tất cả nhóm"
          disabled={!m?.layers.poi.available}
        />
        <Select
          label="Ngành kinh doanh"
          name="industry"
          value={filters.industry}
          onChange={change}
          options={m?.industries.map((i) => [i, i]) || []}
          placeholder={m?.layers.companies.available ? 'Tất cả ngành' : 'Chưa có dữ liệu'}
          disabled={!m?.industries.length}
        />
      </div>
      <div className="resetWrap">
        <button className="reset" onClick={reset}>
          <RotateCcw size={16} />
          Đặt lại bản đồ
        </button>
      </div>
    </aside>
  )
}
