import { MapPinned, LandPlot, UsersRound, Route, MapPin, Building2 } from 'lucide-react'
export const layers = {
  province: { title: 'Địa giới thành phố', color: '#12605c', Icon: MapPinned },
  wards: { title: 'Xã, phường, đặc khu', color: '#248d85', Icon: LandPlot },
  population: { title: 'Mật độ dân số', color: '#7654c5', Icon: UsersRound },
  roads: { title: 'Giao thông', color: '#dc8126', Icon: Route },
  poi: { title: 'Địa điểm (POI)', color: '#db4c65', Icon: MapPin },
  companies: { title: 'Doanh nghiệp', color: '#3869d7', Icon: Building2 },
}
export const order = ['population', 'province', 'wards', 'roads', 'poi', 'companies']
export const defaults = {
  province: true,
  wards: true,
  population: false,
  roads: false,
  poi: false,
  companies: false,
}
export const categoryNames = {
  education: 'Giáo dục',
  healthcare: 'Y tế',
  food: 'Ăn uống',
  retail: 'Mua sắm',
  tourism: 'Du lịch',
  transport: 'Giao thông',
  finance: 'Tài chính',
  services: 'Dịch vụ',
  other: 'Khác',
}
export const poiColors = {
  education: '#5260ce',
  healthcare: '#df365b',
  food: '#df751d',
  retail: '#ab43bc',
  tourism: '#078851',
  transport: '#0a7eae',
  services: '#77583e',
  finance: '#5557ab',
  other: '#637488',
}
export const roadColors = {
  cao_toc: '#ce4630',
  truc_chinh: '#ed8721',
  truc_phu: '#d6a520',
  duong_sat: '#615a72',
  pha: '#226fc2',
}
export const ramp = ['#e9e6ff', '#c4b8f6', '#967ddd', '#6843b1', '#482482'],
  thresholds = [750, 1000, 1500, 3000],
  noDensity = '#c1cbd0'
export const fillFor = (v) => (v == null ? noDensity : ramp[thresholds.filter((t) => v >= t).length])
export const sourceOf = (id) => (id === 'population' ? 'wards' : id)
export const format = (n) => (n == null ? '—' : n.toLocaleString('vi-VN', { maximumFractionDigits: 2 }))
export const empty = { type: 'FeatureCollection', features: [] }
export const highlight = '#fcac18'
