# Địa giới hành chính và dân số Hải Phòng

Địa giới Hải Phòng từ ngày 01/07/2025 gồm **114 đơn vị cấp xã** (67 xã, 45 phường và 2 đặc khu).

## Ba lớp GeoJSON

Mỗi vùng là một `Feature`. Trường `geometry` lưu ranh giới, `properties` lưu thuộc tính và `bbox` lưu khung tọa độ bao quanh vùng.

| Tệp | Số vùng | Nội dung |
|---|---:|---|
| [01_thanh_pho.geojson](./01_thanh_pho.geojson) | 1 | Đường bao toàn thành phố, diện tích 3.184,49 km², dân số trung bình năm 2025 (`dan_so_tb_2025`) và mật độ (`mat_do_tb_2025`). |
| [02_cap_xa.geojson](./02_cap_xa.geojson) | 114 | Mỗi xã, phường hoặc đặc khu có một mã `ma_xa` duy nhất, ranh giới riêng, tên tiếng Việt, tên tiếng Anh và diện tích. |
| [03_dan_so.geojson](./03_dan_so.geojson) | 114 | Giữ nguyên ranh giới và thuộc tính của tệp 02, bổ sung dân số năm 2025 (`dan_so_2025`) và mật độ tham khảo (`mat_do_dan_so_2025`). |

**Các trường chung** gồm mã thành phố (`ma_tp`), tên tiếng Việt (`ten_don_vi`), tên tiếng Anh (`ten_en`), loại đơn vị (`loai`) và diện tích (`dien_tich_km2`).

## Khóa liên kết

| Trường | Kiểu | Phạm vi |
|---|---|---|
| `ma_tp` | Chuỗi 2 chữ số | Cả ba tệp đều dùng `"31"` cho Hải Phòng. |
| `ma_xa` | Chuỗi 5 chữ số | Khóa chung của tệp 02 và 03, trùng với `Feature.id`. Mỗi mã xuất hiện một lần trong mỗi tệp. |

Ví dụ, mã `"10507"` ở cả hai tệp cùng chỉ phường Thành Đông. Tệp 03 ghi nhận 48.487 người trên 12,22 km², tương ứng 3.967,84 người/km².

## Quy ước định dạng chung

| Nội dung | Quy ước |
|---|---|
| Định dạng | GeoJSON `FeatureCollection`, mã hóa UTF-8. Dữ liệu doanh nghiệp có thêm bản CSV UTF-8. |
| Hình học | Địa giới và dân số dùng `MultiPolygon`, POI và doanh nghiệp dùng `Point`, đường dùng `LineString` hoặc `MultiLineString`. |
| Tọa độ | WGS 84 (EPSG:4326). GeoJSON dùng `[kinh độ, vĩ độ]`. CSV dùng `longitude`, `latitude`. |
| Tên trường | `snake_case` không dấu. Tên địa danh tiếng Việt giữ nguyên dấu. |
| Số liệu | Dân số (người), diện tích (km²), mật độ (người/km²), chiều dài (m). Dữ liệu dùng dấu chấm thập phân. |
| Giá trị thiếu | GeoJSON dùng `null`, CSV để trống. |

## Nguồn

- [Mã hành chính](https://congbao.chinhphu.vn/van-ban/quyet-dinh-so-19-2025-qd-ttg-45430/57438.htm), [bản đồ tra cứu của Bộ NN&MT](https://sapnhap.bando.com.vn/) và hình học bổ sung từ [HDX, FAO và OCHA](https://data.humdata.org/dataset/cod-ab-vnm) ([CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/) áp dụng cho phần HDX).
- Cấp thành phố dùng [Niên giám thống kê 2025](https://www.nso.gov.vn/wp-content/uploads/2026/07/NG-TOAN-QUOC-2025.pdf#page=1158) và [thống kê đất đai 2025](https://sonnmt.haiphong.gov.vn/thong-tin-thong-ke/cong-khai-ket-qua-thong-ke-dien-tich-dat-dai-thanh-pho-hai-phong-nam-2025-950175). Mật độ cấp xã dùng cột *Dân số* 2025 trong [phụ lục Quyết định 3663/QĐ-UBND](https://cdn.haiphong.gov.vn/gov-hpg/6776/tintuc/2026/10/ub_-qd-giao-chi-tieu-bao-phu-bhyt-den-nam-2030..signed639281720979767792.pdf#page=7) chia cho diện tích kỳ sắp xếp.
