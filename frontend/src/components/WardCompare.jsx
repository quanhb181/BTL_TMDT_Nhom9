import { useState } from 'react'
import { format } from '../constants/layers'

export const comparisonColors = ['#0d9488', '#6366f1', '#ea580c', '#db2777']

const METRICS = [
  {
    key: 'population',
    label: 'Dân số',
    unit: 'người',
  },
  {
    key: 'poi_count',
    label: 'Địa điểm',
    unit: 'địa điểm',
  },
  {
    key: 'company_count',
    label: 'Doanh nghiệp',
    unit: 'cơ sở',
  },
]

function hasValue(value) {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0
  )
}

export default function WardCompare({ rows = [], selection, onSelection }) {
  const [local, setLocal] = useState([])
  const selected = selection ?? local
  const setSelected = onSelection ?? setLocal

  const wards = [...rows].sort((a, b) =>
    (a.name || a.ward_code).localeCompare(
      b.name || b.ward_code,
      'vi',
    ),
  )

  const active = selected
    .map((item) => ({
      ...item,
      ward: wards.find((w) => w.ward_code === item.code),
    }))
    .filter((item) => item.ward)

  function addWard(code) {
    if (
      !code ||
      active.length >= 4 ||
      active.some((item) => item.code === code)
    ) {
      return
    }

    const color = comparisonColors.find(
      (c) => !active.some((item) => item.color === c),
    )

    setSelected([
      ...active.map(({ code, color }) => ({ code, color })),
      { code, color },
    ])
  }

  function removeWard(code) {
    setSelected((previous) =>
      previous.filter((item) => item.code !== code),
    )
  }

  return (
    <section className="wardCompare">
      <div className="compareHeader">
        <h3>So sánh khu vực</h3>

        <span className="compareCount">
          {active.length}/4 khu vực
        </span>
      </div>

      <label htmlFor="ward-compare-select">
        Thêm khu vực
      </label>

      <select
        id="ward-compare-select"
        value=""
        disabled={active.length >= 4 || wards.length < 2}
        onChange={(e) => addWard(e.target.value)}
      >
        <option value="">
          {active.length >= 4
            ? 'Đã chọn tối đa 4 khu vực'
            : 'Chọn xã, phường hoặc đặc khu...'}
        </option>

        {wards
          .filter(
            (w) =>
              !active.some(
                (item) => item.code === w.ward_code,
              ),
          )
          .map((w) => (
            <option
              key={w.ward_code}
              value={w.ward_code}
            >
              {w.name || w.ward_code}
            </option>
          ))}
      </select>

      <div className="compareTags">
        {active.map(({ code, color, ward }) => (
          <div
            key={code}
            className="compareTag"
            style={{ '--ward-color': color }}
          >
            <i aria-hidden="true" />

            <span>{ward.name || code}</span>

            <button
              type="button"
              onClick={() => removeWard(code)}
              aria-label={`Bỏ chọn ${ward.name || code}`}
            >
              ×
            </button>
          </div>
        ))}

        {active.length > 0 && (
          <button
            type="button"
            className="clearCompare"
            onClick={() => setSelected([])}
          >
            Bỏ chọn tất cả
          </button>
        )}
      </div>

      {active.length < 2 ? (
        <div className="compareEmpty">
          {wards.length < 2
            ? 'Mở rộng bộ lọc để so sánh các khu vực.'
            : 'Chọn từ 2 đến 4 khu vực để so sánh.'}
        </div>
      ) : (
        <>
          <p className="compareNote">
            Màu xanh đánh dấu giá trị cao nhất mỗi hàng. Dấu “—” là chưa có số liệu.
          </p>

          <div className="compareTable">
            <table aria-label="Bảng so sánh khu vực">
              <thead>
                <tr>
                  <th scope="col">Tiêu chí</th>

                  {active.map(({ code, color, ward }) => (
                    <th
                      key={code}
                      scope="col"
                      style={{ borderTop: `3px solid ${color}` }}
                    >
                      {ward.name || code}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {METRICS.map((metric) => {
                  const values = active
                    .map(({ ward }) => ward[metric.key])
                    .filter(hasValue)

                  const max = values.length
                    ? Math.max(...values)
                    : null

                  const min = values.length
                    ? Math.min(...values)
                    : null

                  return (
                    <tr key={metric.key}>
                      <th scope="row">
                        {metric.label}
                        <small> ({metric.unit})</small>
                      </th>

                      {active.map(({ code, ward }) => {
                        const value = ward[metric.key]

                        const isHighest =
                          hasValue(value) &&
                          values.length >= 2 &&
                          max > min &&
                          value === max

                        return (
                          <td
                            key={code}
                            className={
                              isHighest ? 'compareBest' : ''
                            }
                          >
                            {hasValue(value)
                              ? format(value)
                              : '—'}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}