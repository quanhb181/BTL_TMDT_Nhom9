# Hải Phòng Market Research WebGIS

Bài tập cuối kỳ môn Các hệ thống thương mại điện tử của nhóm 9. Ứng dụng hỗ trợ khảo sát địa điểm kinh doanh tại Hải Phòng, đối chiếu các khu vực và chọn nơi cần khảo sát thực địa.

## Chức năng và dữ liệu

- Bật, tắt sáu lớp bản đồ gồm địa giới thành phố, đơn vị cấp xã, giao thông, địa điểm (POI), dân số và doanh nghiệp.
- Tìm kiếm, lọc, xem chi tiết, thống kê và so sánh từ 2 đến 4 khu vực.
- Khảo sát theo bán kính, xem số cơ sở theo nhóm và khoảng cách đường chim bay.
- Chọn lĩnh vực và mức ưu tiên cho bốn tiêu chí để nhận tối đa 10 đề xuất. [Phương pháp đánh giá](MARKET_ANALYSIS.md) mô tả cách tính và giới hạn của kết quả.

Bộ dữ liệu tích hợp gồm 114 đơn vị cấp xã với 4.244.050 người, 101.637 đoạn giao thông, 4.168 POI và 224 doanh nghiệp thuộc 9 nhóm ngành. Một cơ sở có thể xuất hiện ở cả hai lớp điểm. Không cộng hai lớp để ước lượng tổng số cơ sở.

React và Vite hiển thị bản đồ qua WeMap SDK hoặc Canvas. Express cung cấp API từ GeoJSON đã chuẩn hóa. Python, Shapely và pyproj tính chiều dài đường bộ theo địa giới khi chuẩn bị dữ liệu.

## Cài đặt lần đầu

Dùng Node.js 22.16.0 theo `.nvmrc`, npm và Python 3.10 trở lên (khuyến nghị 3.12). Các lệnh dưới đây dùng PowerShell. Có thể tải ZIP và giải nén thay cho hai lệnh Git đầu tiên.

```powershell
git clone https://github.com/quanhb181/BTL_TMDT_Nhom9.git
cd BTL_TMDT_Nhom9
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
py -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/scripts/requirements-gis.txt
npm.cmd --prefix backend run prepare:data
```

Trên macOS hoặc Linux, dùng `npm`, `python3` và `backend/.venv/bin/python` tương ứng. Chạy lệnh từ thư mục gốc. Bước cuối tạo bộ dữ liệu phục vụ API trong `backend/data/approved/`. Nếu đã có bộ dữ liệu nhưng thiếu mật độ đường bộ, dừng backend, cài thư viện GIS như trên rồi chạy `npm.cmd --prefix backend run prepare:roads`.

## WeMap và khởi động

Sao chép `frontend/.env.example` thành `frontend/.env.local` nếu chưa có. Giữ nguyên tệp đã cấu hình. Các giá trị mặc định dùng cho máy cục bộ:

```dotenv
VITE_API_BASE_URL=http://localhost:3001/api/v1
VITE_WEMAP_KEY=
VITE_USE_MOCK=false
```

Để dùng [WeMap](https://wemap.asia/), điền khóa dành cho trình duyệt vào `VITE_WEMAP_KEY`, cấp quyền cho localhost và khởi động lại frontend. Biến `VITE_` hiển thị được trong trình duyệt. Không dùng khóa bí mật hoặc đưa tệp môi trường vào Git. Nếu để trống khóa, ứng dụng dùng bản đồ đơn giản với dữ liệu thực.

Mở hai terminal tại thư mục gốc và giữ cả hai chạy.

| Terminal | Lệnh trên Windows | Địa chỉ |
|---|---|---|
| 1 · Backend | `npm.cmd --prefix backend run dev` | [Kiểm tra API](http://localhost:3001/api/v1/health) |
| 2 · Frontend | `npm.cmd --prefix frontend run dev` | [Mở giao diện](http://localhost:5173/) |

Kiểm tra API trả về `{"status":"ok"}` và đối chiếu [thông tin dữ liệu](http://localhost:3001/api/v1/manifest). Khi đổi cổng backend, đặt `PORT` trong `backend/.env` theo mẫu và sửa `VITE_API_BASE_URL` tương ứng. Nếu đổi địa chỉ frontend, cập nhật `ALLOWED_ORIGINS`.

## Kiểm thử và cập nhật

```powershell
npm.cmd --prefix backend run validate
npm.cmd --prefix backend test
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
node --test frontend/scripts/market-map.test.mjs frontend/scripts/radius.test.mjs
```

- [Kiểm thử GIS và baseline](MARKET_ANALYSIS.md#kiểm-thử) kiểm tra thêm hình học và số liệu tích hợp với `HP_BASELINE=1`. Kiểm thử adapter mô phỏng SDK. Kiểm tra bản đồ nền thật bằng nhãn WeMap và tên đường trên trình duyệt.
- Khi thay dữ liệu hoặc [cấu hình nguồn](configs/sources.json), dừng backend, chạy `npm.cmd --prefix backend run inspect:data` rồi `npm.cmd --prefix backend run update:data`. Khởi động lại backend và tải lại trang.
- Dùng `npm.cmd --prefix frontend run preview` để xem bản build với API đang chạy. Dùng `npm.cmd --prefix frontend run offline` để tạo HTML ngoại tuyến từ dữ liệu đã chuẩn bị. Xuất lại khi cập nhật dữ liệu và không commit tệp HTML này.
- Để thử với dữ liệu mẫu, đặt `VITE_USE_MOCK=true` hoặc chạy `npm.cmd --prefix backend run demo` thay backend thật khi cấu hình frontend là `false`. Trả về cấu hình dữ liệu thực trước khi kiểm tra số liệu.

Để kiểm tra script thu thập mà không tải lại dữ liệu, cài các gói trong [requirements.txt](requirements.txt) ở môi trường Python riêng rồi chạy `python -m unittest discover -s "data/Giao thông và POI" -p "test_*.py"`.

## Cấu trúc và phân công

| Thư mục | Phần việc | Phụ trách |
|---|---|---|
| `data/Địa giới hành chính và dân số/` | 01 thành phố, 02 cấp xã, 03 dân số | Quang Anh |
| `data/Giao thông và POI/` | 04 đường chi tiết và tổng quan, 05 địa điểm, script Python | Thảo |
| `data/Doanh nghiệp/` | CSV và GeoJSON doanh nghiệp | Mai |
| `backend/` | Express, kiểm tra đầu vào, chuẩn hóa, REST API | Cường |
| `frontend/src/map/` | WeMap, lớp dữ liệu, sự kiện và xem trước cục bộ | Cường |
| `frontend/src/components/`, `frontend/src/services/`, `frontend/src/App.jsx`, `frontend/src/App.css` | Giao diện, tìm kiếm, bộ lọc và thống kê | Ánh |
| `shared/` và `frontend/src/constants/` | Hàm xử lý hình học, lọc, thống kê và quy ước lớp | Cường và Ánh |
| `configs/`, `tests/`, `fixtures/` | Cấu hình nguồn, kiểm thử, dữ liệu mẫu | Cả nhóm |

## Nguồn và phạm vi

Xem tài liệu [địa giới và dân số](data/Địa%20giới%20hành%20chính%20và%20dân%20số/dia_gioi_hanh_chinh_va_dan_so.md), [giao thông và POI](data/Giao%20thông%20và%20POI/giao_thong_va_poi.md) và [doanh nghiệp](data/Doanh%20nghiệp/doanh_nghiep.md) để kiểm tra cách thu thập, xử lý và tái tạo từng lớp.

Giao thông và POI © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), trích xuất qua [Geofabrik](https://download.geofabrik.de/asia/vietnam/) theo [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Địa giới dùng [bản đồ Bộ NN&MT](https://sapnhap.bando.com.vn/) và phần dữ liệu bổ sung từ [HDX, FAO và OCHA](https://data.humdata.org/dataset/cod-ab-vnm) theo [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/).

Thống kê dân số cộng số liệu từng đơn vị trong tệp 03 theo [phụ lục Quyết định 3663/QĐ-UBND](https://cdn.haiphong.gov.vn/gov-hpg/6776/tintuc/2026/10/ub_-qd-giao-chi-tieu-bao-phu-bhyt-den-nam-2030..signed639281720979767792.pdf#page=7). Chỉ tiêu trung bình toàn thành phố trong tệp 01 được giữ riêng. POI phản ánh điểm thu thập được. Tổng chiều dài giao thông bao gồm cả đường sắt, phà và đường đi bộ, xe đạp. Phân tích thị trường dùng riêng bảng chiều dài đường bộ đã cắt theo địa giới.
