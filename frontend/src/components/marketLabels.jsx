import { UsersRound, Route, Store, LocateFixed } from 'lucide-react'

export const criteria = [
  ['residents', 'Quy mô dân cư', 'Ưu tiên khu vực có dân số đông và dân cư tập trung.', UsersRound],
  ['roads', 'Mật độ mạng lưới đường bộ', 'Ưu tiên khu vực có mạng lưới đường bộ dày đặc.', Route],
  ['activity', 'Tập trung địa điểm và doanh nghiệp',
    'Ưu tiên khu vực tập trung nhiều địa điểm, dịch vụ và cơ sở kinh doanh.', Store],
  ['sector', 'Cơ sở cùng lĩnh vực',
    'Ưu tiên khu vực có nhiều cơ sở hoạt động trong lĩnh vực bạn quan tâm.', LocateFixed],
]
export const levels = {
  veryHigh: { label: 'Rất cao', color: '#00665c' },
  high: { label: 'Cao', color: '#76d6bc' },
  medium: { label: 'Trung bình', color: '#ffcc76' },
  low: { label: 'Thấp', color: '#ced9df' },
  missing: { label: 'Chưa đủ dữ liệu', color: '#b699d2' },
}

export function Level({ value }) {
  const { label, color } = levels[value]
  return <span className="hp-ma-level"><i style={{ backgroundColor: color }}/>{label}</span>
}

export function MarketLegend() {
  return <div className="hp-ma-legend" aria-label="Mức độ phù hợp">
    {Object.keys(levels).map(k => <Level key={k} value={k}/>)}
  </div>
}
