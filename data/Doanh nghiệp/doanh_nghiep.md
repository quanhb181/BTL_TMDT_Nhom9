# Doanh nghiệp Hải Phòng – Mai

Lớp dữ liệu số 06, dùng địa giới 114 xã/phường của Quang Anh và tên đường trong lớp giao thông của Thảo.

## Các tệp

| Tệp | Nội dung |
|---|---|
| `06_doanh_nghiep.geojson` | Lớp cho website, hình học Point, WGS84, giá trị thiếu là `null`. |
| `06_doanh_nghiep.csv` | Bản CSV cùng nội dung, giá trị thiếu để trống. |
| `raw/` | Dữ liệu thu thập và các file rà soát tay (tên bắt đầu bằng `_`). |
| `interim/`, `processed/` | Kết quả geocode, kết quả gộp và danh sách dự phòng. |
| `thu_thap/` | Script Python từ thu thập đến xuất file. |
| `requirements.txt` | Thư viện Python cần thiết. |

Không sửa thẳng file 06 vì chạy lại script sẽ ghi đè. Hãy sửa trong `raw/`.

## Kết quả

| Chỉ số | Số lượng |
|---|---:|
| Doanh nghiệp, cơ sở có tọa độ hợp lệ | 224 |
| – công ty hoặc trụ sở | 53 |
| – cơ sở: nhà máy, cảng, trung tâm thương mại, khách sạn... | 85 |
| – chi nhánh ngân hàng, cây xăng, cửa hàng của chuỗi lớn | 86 |
| Xã/phường có ít nhất một điểm | 37/114 |
| Có mã số thuế, đã đối chiếu tên | 134 |
| – trong đó là mã của công ty chủ quản hoặc thương hiệu | 106 |
| Có địa chỉ | 224 |
| – trong đó địa chỉ suy gần đúng từ tọa độ | 154 |
| Đã kiểm tra vị trí trên bản đồ (`verified`) | 17 |
| Đối tượng OSM được sửa lần cuối từ năm 2022 | 207 |

Danh sách chỉ gồm doanh nghiệp lớn và thương hiệu dễ tra cứu, chọn theo ba điều kiện:

1. Là công ty lớn hoặc thương hiệu có thể tra cứu công khai.
2. Có đối tượng riêng trên OpenStreetMap, không dùng điểm giữa khu công nghiệp.
3. Mỗi chuỗi tối đa 3–5 chi nhánh, ưu tiên khác phường và được sửa trên OSM từ năm 2022.

Đây không phải toàn bộ doanh nghiệp của thành phố, nên không dùng để kết luận xã/phường nào không có doanh nghiệp.
Danh sách cũ có nhiều công ty nhỏ nằm ở `processed/danh_sach_du_phong.csv` và không đưa lên website.

## Nguồn

- [OpenStreetMap](https://www.openstreetmap.org/copyright), giấy phép ODbL 1.0, trích ngày 25/12/2026 từ file Việt Nam
  của [Geofabrik](https://download.geofabrik.de/asia/vietnam.html).
- Danh sách dự phòng còn dùng bảng tuyển dụng KCN, KKT trên haiphong.gov.vn (đợt 1 tháng 7/2025 và đợt 1 tháng 4/2026).
- Mã số thuế: tìm theo tên trên các trang danh bạ (link ở cột `mst_nguon`) hoặc mã đã biết của công ty lớn, sau đó đối chiếu tên, địa chỉ và
  tình trạng qua API công khai của VietQR ngày 24–25/12/2026. Chưa đối chiếu trực tiếp trên trang của cơ quan thuế.

## Các cột cần lưu ý

| Cột | Ý nghĩa |
|---|---|
| `id` | Mã cố định theo `id_nguon`, lưu ở `raw/_ma_dn.csv`. |
| `loai_diem` | Công ty, cơ sở (nhà máy, cảng, khách sạn...) hoặc chi nhánh, cửa hàng. |
| `ten` | Chi nhánh được đặt tên theo thương hiệu và phường, không phải tên chi nhánh chính thức. |
| `loai_diem` | Công ty, cơ sở (nhà máy, cảng, khách sạn...) hoặc chi nhánh, cửa hàng. |
| `ten` | Chi nhánh được đặt tên theo thương hiệu và phường, không phải tên chi nhánh chính thức. |
| `nganh_nghe`, `nhom_nganh` | Ngành nghề ghi tay trong `raw/_dn_lon.csv`; nhóm ngành dùng để lọc. |
| `mst`, `mst_ghi_chu`, `mst_nguon` | Mã số thuế, mã thuộc về ai và link nguồn. Cơ sở, chi nhánh thường mang mã của công ty mẹ. |
| `ten_dang_ky`, `dia_chi_dang_ky`, `tinh_trang`, `ngay_doi_chieu` | Kết quả đối chiếu theo mã số thuế. |
| `dia_chi`, `dia_chi_ghi_chu`, `dia_chi_nguon` | Địa chỉ của điểm trên bản đồ, cách có được và link nguồn. |
| `ma_xa`, `ten_xa` | Xã/phường chứa điểm, tính từ `02_cap_xa.geojson`. |
| `do_chinh_xac` | `verified`: đã kiểm tra trên bản đồ; `approximate`: gần đúng; `unknown`: có tọa độ OSM nhưng chưa kiểm tra. |
| `ngay_sua_osm` | Lần sửa cuối của đối tượng trên OSM. Ngày càng cũ thì càng nên kiểm tra lại. |

`dia_chi` và `dia_chi_dang_ky` có thể khác nhau vì điểm trên bản đồ có thể là nhà máy, còn địa chỉ đăng ký là trụ sở.

## Quy trình

Đứng ở thư mục `data/Doanh nghiệp`, dùng Python từ 3.10:

```powershell
py -m pip install -r requirements.txt
py thu_thap/01b_loc_osm_pbf.py <đường dẫn vietnam-latest.osm.pbf>   # lấy mọi đối tượng có tên trong 114 xã/phường
# chọn doanh nghiệp từ raw/osm_ung_vien.csv, ghi vào raw/_dn_lon.csv
py thu_thap/04_xuat_cho_web.py       # gán mã xã, địa chỉ, mã số thuế, xuất file 06
py thu_thap/05_doi_chieu_mst.py      # đối chiếu mã số thuế mới, sau đó chạy lại bước 04
```

Chỉ sửa file trong `raw/` thì chạy bước 04 là đủ. Kết quả kiểm tra vị trí ghi vào `raw/_kiem_tra.csv`: điểm "đúng"
thành `verified`, "gần đúng" thành `approximate`, còn điểm "sai" bị loại khi chạy bước 04.

Quy trình đổi địa chỉ thành tọa độ hàng loạt, dùng cho danh sách dự phòng hoặc khi có danh sách địa chỉ mới:

```powershell
py thu_thap/01_fetch_osm.py          # lấy doanh nghiệp từ Overpass
py thu_thap/02_geocode.py --limit 20 # đổi địa chỉ thành tọa độ, thử 20 dòng rồi bỏ --limit
py thu_thap/03_clean_export.py       # chuẩn hóa, loại trùng, kiểm tra ranh giới
py thu_thap/04_xuat_cho_web.py --du-phong
```

Bước 02 dùng WeMap nếu đặt biến môi trường `WEMAP_API_KEY`, không có thì dùng Nominatim. Không ghi key vào file.
Bước 00 chỉ dùng khi thiếu ranh giới của Quang Anh.

## Mở rộng dữ liệu

1. Tìm doanh nghiệp trong `raw/osm_ung_vien.csv`, thêm một dòng vào `raw/_dn_lon.csv`. Cột `loai` nhận `cong_ty`,
   `co_so` hoặc `chuoi`; `ten_osm` chép đúng tên trên OSM để script báo khi tên thay đổi.
2. Chạy bước 04, 05 rồi 04. Mã DN cũ được giữ nguyên.
3. Thêm mã số thuế hoặc địa chỉ tìm được vào `raw/_bo_sung.csv` kèm link nguồn. Bước 04 dừng nếu mã sai chữ số
   kiểm tra và cảnh báo nếu mã chưa đối chiếu.
4. Cập nhật website theo README gốc: trong `backend/` chạy `npm.cmd run inspect:data`, `npm.cmd run update:data`,
   `npm.cmd run validate`.

## Hạn chế

- Mới kiểm tra trên Google Maps 21 điểm trong danh sách này. Các điểm còn lại dựa vào OSM.
- 17 điểm có đối tượng OSM được sửa lần cuối trước năm 2022. Đây đều là công ty lớn nhưng vẫn nên kiểm tra trước.
- 90 điểm chưa có mã số thuế vì chưa tra hoặc chưa tìm được mã khớp tên từ nguồn công khai.
- 146 điểm (chủ yếu là ngân hàng, cây xăng, khách sạn, siêu thị) là cùng đối tượng OSM với lớp địa điểm (POI) của Thảo,
  nên có thể hiện hai lần trên bản đồ khi bật cả hai lớp.
- 2 công ty có địa chỉ đăng ký ở phường khác với điểm trên bản đồ: Đá mài Hải Dương (DN0180), Đỉnh Vàng (DN0104).
- OSM có thể còn cửa hàng đã đóng. Trong 20 điểm lấy mẫu có một rạp chiếu phim đã đóng cửa, đã loại.
- Chưa kiểm tra vị trí tại thực địa.
