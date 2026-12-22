# Giao thông và POI Hải Phòng – Thảo

Phần này bổ sung hai lớp dữ liệu số 04 và 05, dùng cùng địa giới và chuẩn GeoJSON của phần **Địa giới hành chính và dân số** do Quang Anh cung cấp. Không cần thay đổi bất kỳ tệp nào của phần đó.

## Các tệp

| Tệp | Nội dung |
|---|---|
| `04_giao_thong.geojson` | Mạng đường bộ, đường sắt và các đoạn phà được gắn tag trên OSM; hình học LineString hoặc MultiLineString. |
| `05_poi.geojson` | Các điểm tiện ích; hình học Point. |
| `04_giao_thong_web.geojson` | Lớp tổng quan gồm cao tốc, trục chính, trục phụ, đường sắt và phà. Giữ nguyên từng Feature của lớp chi tiết. |
| `poi_nghi_trung.json` | Các cặp cần đối chiếu, có ID, liên kết OSM, tọa độ, khoảng cách và lý do giữ lại. |
| `test_thu_thap.py` | Kiểm thử trong bộ nhớ bằng unittest. |
| `thu_thap_du_lieu.py` | Tải dữ liệu, trích xuất, phân loại, làm sạch, kiểm tra và xuất hai lớp GeoJSON. |
| `requirements.txt` | Thư viện Python cần thiết. |
| `quyet_dinh_ra_soat.json` | Hai quyết định theo ID, bằng chứng từ PBF và lịch sử của bản bàn giao. Giữ cùng thư mục với script khi tái tạo. |
| `bao_cao_thu_thap.json` | Thống kê số lượng, nguồn, thời điểm dữ liệu, checksum SHA-256 và kết quả kiểm tra. |
| `.gitignore` | Không đưa cache bản đồ gốc, môi trường Python hoặc tệp tạm lên Git. |

## Kết quả lần bàn giao

Bản PBF có timestamp **2026-12-21 21:22:51 UTC** (04:22:51 ngày 22/12/2026 theo giờ Việt Nam). Tệp tải khớp MD5 do Geofabrik cung cấp. Sau khi lọc và kiểm tra:

| Lớp | Số đối tượng |
|---|---:|
| Giao thông – đường bộ | 101.477 |
| Giao thông – đường sắt | 136 |
| Giao thông – đoạn phà | 24 |
| **Tổng lớp giao thông** | **101.637** |
| POI – Giáo dục | 385 |
| POI – Y tế | 139 |
| POI – Ăn uống | 567 |
| POI – Mua sắm | 711 |
| POI – Du lịch | 817 |
| POI – Giao thông | 1.033 |
| POI – Dịch vụ | 516 |
| **Tổng lớp POI** | **4.168** |

Tất cả 4.168 POI có mã xã hợp lệ, phân bố tại 104/114 đơn vị (91,23%). Còn 10 đơn vị trống và 39 đơn vị có 1–5 POI. Có 998 điểm thiếu tên (23,94%), 3.594 điểm thiếu địa chỉ (86,23%) và 941 điểm thiếu cả hai. Xem `bao_cao_thu_thap.json` sau mỗi lần cập nhật.

Đã khớp SHA-256 của PBF và đối chiếu ID cùng phân loại của 4.166 điểm gốc. Bổ sung [điểm trú tại Bình Giang](https://www.openstreetmap.org/node/4571357790) và [nhà xưởng thủ công tại Hải Hưng](https://www.openstreetmap.org/way/1594989187) từ cùng bản PBF. Chỉ giữ hai ID bổ sung khi tag nguồn tương ứng vẫn khớp quy tắc `REVIEWED`. Không đưa [nhà xưởng 1594989188](https://www.openstreetmap.org/way/1594989188) vào vì địa chỉ Hải Hưng khác xã Bắc Thanh Miện theo polygon. Chưa xác minh tại thực địa.

## Quyết định cho hai POI

Trong 4.170 điểm trích xuất từ bản PBF đã lưu, script giữ 4.168 điểm trong lớp bàn giao. Hai quyết định dưới đây chỉ áp dụng cho các ID đã nêu.

| Đối tượng | ID giữ trong lớp | Xử lý và căn cứ |
|---|---|---|
| Vườn hoa chéo | `way/240539265` | Không đếm thêm `relation/19474639`. Thành viên duy nhất của relation chính là way này, vai trò `outer`. Tên chuẩn hóa, loại và điểm đại diện khớp. |
| Hospital Cave | `way/1461311678` | Tạm tách `way/1461311679`. Hai đường có cấu trúc khác nhau, chung node 13401697973 và trùng điểm đại diện. Chưa xác nhận trùng. Bản ghi đầy đủ nằm trong `quyet_dinh_poi.cho_xac_minh` của báo cáo. |

Mỗi lần trích xuất, script kiểm tra lại phiên bản, tag, thành viên relation, danh sách node, tọa độ node, tên chuẩn hóa, nhóm, loại, mã xã và điểm đại diện. Nếu thiếu một bên hoặc bằng chứng đổi, script bỏ qua quyết định đó, giữ các điểm còn được trích xuất và ghi ID cần kiểm tra vào `quyet_dinh_poi.can_ra_soat_lai`. Không ép số lượng POI về 4.168 khi nguồn thay đổi.

Trường `ra_soat` lưu lịch sử bổ sung và phân loại của bản gốc, chỉ được phục hồi khi SHA-256 PBF khớp. Xem `quyet_dinh_poi.da_ap_dung` để biết các quyết định của lần chạy hiện tại. Danh sách `poi_nghi_trung.json` chỉ so sánh các điểm còn trong lớp. Cặp Hospital Cave trong danh sách đó gồm hai ID khác với bản ghi tạm tách.

## Kiểm thử tái tạo bản bàn giao ngày 22/12/2026

Đã chạy đầy đủ từ bản sao PBF có SHA-256 `b7647a98439bd9a76865d2edaa31385858abfd510b54a167b7bdbeb3c8cfffe3` trong thư mục tạm trống đầu ra. Trích xuất mất 138,89 giây. Chế độ `--kiem-tra` và 15 kiểm thử tự động đều đạt. Ba lớp dưới đây có số lượng, ID, hình học, thuộc tính và SHA-256 khớp bản bàn giao. Danh sách 21 cặp nghi trùng cũng khớp từng byte.

| Tệp | Số Feature | SHA-256 trước và sau |
|---|---:|---|
| `04_giao_thong.geojson` | 101.637 | `b5fba8f60623fba64aafeea4f26ad0b71610333b4f5200ff8f3a28a6520f6ee8` |
| `05_poi.geojson` | 4.168 | `a349f630029ea8dfd0b5c814d4eb7426e28bf56a973362b881f347299ef41431` |
| `04_giao_thong_web.geojson` | 6.107 | `3495e1f87228b5c4a27db313be6cb0c12acbc8a14e8482452dbab4582a711baa` |

Thời điểm nguồn OSM vẫn là 21/12/2026 21:22:51 UTC. Trường `thoi_diem_xuat_utc` ghi thời điểm tạo báo cáo mới, đổi từ 08:19:09 sang 09:01:30 UTC ngày 22/12/2026. So với báo cáo cũ, `thong_ke_loai_bo` chỉ còn hai đường trùng hình học. Hai quyết định POI được ghi riêng trong `quyet_dinh_poi` thay cho việc đếm cả hai là trùng nội dung.

## Rà soát dữ liệu

Lớp tổng quan có 6.107 đối tượng, 4.348.946 byte, giảm 93,04% so với bản chi tiết. Dùng riêng lớp này ở tỷ lệ nhỏ. Khi cần đường địa phương, thay bằng lớp chi tiết để tránh đếm hai lần.

Giữ bảy nhóm cũ. Chuyển 188 cơ sở tín ngưỡng, 14 trung tâm cộng đồng và 2 cơ sở thú y sang `dich_vu`. Lọc theo `loai` để tách các dịch vụ này. Giá trị `yes` chỉ cho biết có cơ sở, chưa xác định loại cụ thể. Khi đọc PBF, bỏ tag loại đã đóng hoặc ngừng hoạt động và bỏ đối tượng có cờ đóng cửa rõ ràng. GeoJSON cũ không lưu toàn bộ tag trạng thái.

Trong 28 cặp, 6 cặp vị trí dừng có `local_ref` khác nhau và 1 cặp sân ga có `ref` khác nhau. Bảy cặp này nằm trong `cap_khac_ma` của báo cáo. Tệp `poi_nghi_trung.json` giữ 21 cặp chưa xác minh gồm 16 cặp điểm dừng xe buýt, một cặp bến xe, Bánh rán bà Ninh, Nuoc Mia, Trường tiểu học đằng Giang và Hospital Cave. Chưa xóa ID nào. Kiểm tra thêm chiều tuyến, địa chỉ, cơ sở hoặc lối vào trước khi gộp.

Trong báo cáo JSON, `do_phu_poi.chi_tiet` liệt kê từng đơn vị kể cả khi không có điểm. Tỷ lệ thiếu tính trên tổng số bản ghi trong phạm vi tương ứng. Nếu mẫu số bằng 0, trường `thieu` là null. Không suy luận địa bàn không có hoạt động kinh doanh từ số POI bằng 0.

## Nguồn và phạm vi

- Nguồn: [OpenStreetMap Việt Nam – Geofabrik](https://download.geofabrik.de/asia/vietnam/). Tải bản `vietnam-latest.osm.pbf` từ máy chủ công khai, không cần API key.
- Địa giới: đọc nguyên trạng `../Địa giới hành chính và dân số/01_thanh_pho.geojson` và `02_cap_xa.geojson` của Quang Anh. Cả phần Hải Dương cũ và Hải Phòng cũ được lọc theo địa giới thành phố trong tệp đã cung cấp, không dùng bounding box của Hải Phòng cũ.
- Dữ liệu phản ánh những đối tượng được gắn tag trong OSM ở kỳ trích xuất; không phải danh mục hành chính hoặc giao thông đầy đủ do cơ quan nhà nước công bố. Xem thời điểm snapshot và số lượng thực tế tại báo cáo JSON.

## Cách chạy trên Windows (Python 3.10 trở lên)

Mở terminal từ thư mục gốc `BTL_TMDT_Nhom9`:

```powershell
cd "data/Giao thông và POI"
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe thu_thap_du_lieu.py
```

Lần đầu tải bản OSM toàn Việt Nam (vài trăm MB), sau đó lọc riêng Hải Phòng. Cần Internet, dung lượng trống ít nhất vài GB và nên có RAM từ 8 GB. Quá trình chạy có thể mất vài phút hoặc lâu hơn tùy máy và đường truyền. Tệp gốc lưu ở `.cache/` để lần sau không phải tải lại.

**Kiểm thử và tạo lại báo cáo từ dữ liệu hiện có**

Chạy tại thư mục của Thảo sau khi cài thư viện. Có thể bỏ qua lệnh thu thập PBF ở trên khi chỉ cần kiểm tra dữ liệu sẵn có.

```powershell
.\.venv\Scripts\python.exe -B -m unittest -v
.\.venv\Scripts\python.exe -B thu_thap_du_lieu.py --bao-cao
```

Chế độ `--bao-cao` kiểm tra hai lớp, tạo lại bản web, danh sách nghi trùng và báo cáo. Không ghi hai lớp chính. Chạy không tham số, với `--pbf` hoặc với `--cap-nhat` sẽ tái tạo cả hai lớp chính từ PBF.

**Cập nhật bản mới nhất:**

```powershell
.\.venv\Scripts\python.exe thu_thap_du_lieu.py --cap-nhat
```

**Nếu đã tải PBF từ Geofabrik:**

```powershell
.\.venv\Scripts\python.exe thu_thap_du_lieu.py --pbf "D:\Downloads\vietnam-latest.osm.pbf"
```

**Kiểm tra hai tệp đã xuất mà không tải lại dữ liệu:**

```powershell
.\.venv\Scripts\python.exe thu_thap_du_lieu.py --kiem-tra
```

Trên macOS/Linux, tạo môi trường bằng `python3 -m venv .venv` và thay lệnh `.\.venv\Scripts\python.exe` bằng `.venv/bin/python`. Khi xử lý thành công, hai GeoJSON và báo cáo được ghi lại trong chính thư mục này. Nếu lớp dữ liệu rỗng hoặc kiểm tra lỗi, script dừng thay vì ghi đè kết quả.

## Quy trình thu thập, làm sạch

1. Đọc bản OSM PBF (node, way và relation đa giác) và địa giới Hải Phòng.
2. Chọn nhóm tag giao thông và POI. Một đối tượng POI chỉ được xếp vào một nhóm theo thứ tự ưu tiên của script.
3. Cắt các đường giao thông theo ranh giới thành phố; chỉ giữ đoạn có chiều dài dương. POI dạng vùng hoặc đường được chuyển thành điểm đại diện nằm trong phần hình học thuộc thành phố; điểm đó không nhất thiết là cổng vào thực tế.
4. Loại ID trùng và đường trùng hình học có cùng thuộc tính chính. Giữ POI khác ID trừ hai quyết định có điều kiện ở trên. Đánh dấu cặp cùng tên chuẩn hóa khác rỗng, cùng loại và khoảng cách phẳng không quá 0,00025 độ. Tính lại khoảng cách Haversine theo mét để đối chiếu.
5. Gắn mã xã/phường/đặc khu từ tệp 02. Kiểm tra mã tồn tại, tên khớp và polygon tương ứng bao phủ điểm, kể cả điểm trên biên. Dừng khi có lỗi. Một đường có thể đi qua nhiều xã nên không gán mã xã duy nhất.
6. Kiểm tra tính hợp lệ của hình học, phạm vi thành phố, ID, tọa độ và mã hành chính; tính chiều dài theo khoảng cách Haversine trên các đoạn nhỏ. Xuất UTF-8 GeoJSON FeatureCollection; tọa độ WGS 84 (EPSG:4326) theo thứ tự kinh độ trước, vĩ độ sau; giá trị thiếu là null.

## 04 – Lớp giao thông

| Trường | Ý nghĩa |
|---|---|
| `ma_tp` | Mã thành phố, luôn là chuỗi `"31"`. |
| `osm_type`, `osm_id`, `Feature.id` | Loại và ID OSM; Feature.id dạng `way/123` duy nhất trong lớp. |
| `ten` | Tên đường hoặc tên tuyến, nếu OSM có ghi. |
| `nhom` | `duong_bo`, `duong_sat`, `duong_thuy`. |
| `nhom_duong` | `cao_toc`, `truc_chinh`, `truc_phu`, `dia_phuong`, `duong_nong_thon`, `di_bo_xe_dap`, `duong_sat`, `pha`. |
| `loai_duong` | Giá trị phân loại OSM, ví dụ `primary`, `residential`, `service`, `rail`, `ferry`. |
| `ma_tuyen` | Mã/số hiệu tuyến từ tag ref. |
| `chieu_dai_m` | Chiều dài sau khi cắt theo địa giới, đơn vị mét. |
| `be_mat`, `so_lan`, `mot_chieu`, `toc_do_toi_da` | Giá trị tag OSM gốc, là chuỗi hoặc null. |
| `nguon` | OpenStreetMap / Geofabrik. |

Một đối tượng là một đoạn hình học theo way OSM, không phải một đường phố hoàn chỉnh. Các tuyến phà chỉ gồm way có tag route=ferry, không phải lớp định tuyến giao thông.

## 05 – Lớp POI

| Trường | Ý nghĩa |
|---|---|
| `ma_tp` | Mã thành phố, luôn là chuỗi `"31"`. |
| `ma_xa`, `ten_xa` | Mã/tên xã, phường, đặc khu theo địa giới cấp xã. |
| `osm_type`, `osm_id`, `Feature.id` | ID gốc; ví dụ `node/123`, `way/456`, `relation/789`. |
| `ten` | Tên từ tag name:vi hoặc name; null nếu chưa có. |
| `nhom` | Nhóm POI tiếng Việt không dấu, dùng để lọc. |
| `loai` | Loại chi tiết theo tag OSM. |
| `dia_chi` | Địa chỉ đã có trên OSM; không tự suy đoán hoặc geocode ngược. |
| `longitude`, `latitude` | Kinh độ, vĩ độ, tương ứng chính xác với geometry.coordinates. |
| `nguon` | OpenStreetMap / Geofabrik. |

Nhóm POI: `giao_duc` (trường học, thư viện...), `y_te` (bệnh viện, phòng khám, hiệu thuốc...), `an_uong` (nhà hàng, quán cà phê...), `mua_sam` (cửa hàng, chợ...), `du_lich` (khách sạn, điểm tham quan, công viên...), `giao_thong` (điểm dừng xe, bến xe/phà, ga, bãi đỗ, trạm xăng...), `dich_vu` (ngân hàng, bưu điện, cơ quan công cộng...). Một số đối tượng đa mục đích chỉ nằm ở nhóm ưu tiên; danh sách tag chi tiết có trong script.

## Bàn giao cho Cường và Ánh

- Load hai tệp GeoJSON dưới dạng lớp độc lập; layer đường sử dụng hình học LineString/MultiLineString, lớp POI dùng Point.
- Dựa vào properties.nhom_duong để tô màu/độ rộng đường; properties.nhom để phân màu POI và lọc trên frontend.
- Popup đường có tên, loại, chiều dài; popup POI có tên, nhóm, loại, địa chỉ và mã xã. Nếu tên null, hiển thị nhãn loại thay thế.
- Dữ liệu đường chi tiết có kích thước lớn; cân nhắc bật lớp theo zoom hoặc đơn giản hóa ở lớp hiển thị (không làm mất dữ liệu gốc).
- Chỉ cần thêm thư mục `data/Giao thông và POI` vào repo hiện có. Không chép đè thư mục của Quang Anh. Không commit bản PBF hoặc cache.

## Giấy phép

Dữ liệu 04 và 05: **© OpenStreetMap contributors**, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Nguồn trích xuất Geofabrik. Khi nhúng vào WeMap, hiển thị ghi công OpenStreetMap và liên kết [giấy phép/bản quyền](https://www.openstreetmap.org/copyright). Giữ nguyên nguồn và giấy phép của phần địa giới đã được Quang Anh ghi trong tài liệu gốc.
