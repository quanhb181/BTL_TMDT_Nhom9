# Market Research Hải Phòng

Ứng dụng WebGIS của nhóm 9 giúp xem ranh giới hành chính, mật độ dân số, giao thông, địa điểm và doanh nghiệp trên bản đồ Hải Phòng. Website đọc GeoJSON có sẵn trong repo. **Chạy backend và frontend trong hai terminal riêng** và giữ cả hai mở khi sử dụng.

**Phân tích thị trường** nằm cạnh Thống kê trên thanh công cụ. Xem [hướng dẫn cài GIS, tính đường bộ theo xã, API, thuật toán và kiểm thử](MARKET_ANALYSIS.md). Với snapshot hiện có, sau khi cài môi trường GIS hãy chạy `npm.cmd --prefix backend run prepare:roads` và khởi động lại API để dùng đủ bốn tiêu chí.

## 1. Tải dự án


- **Tải ZIP** từ GitHub. Giải nén toàn bộ, mở thư mục chứa `README.md`, `requirements.txt`, `backend/`, `frontend/` và `data/`. 
- **Dùng Git** nếu có quyền truy cập repo riêng của nhóm. Chạy trong thư mục muốn lưu dự án.


## 2. Kiểm tra môi trường

Cài [Node.js](https://nodejs.org/) kèm npm. Nhóm đã kiểm thử bằng Node 22.16.0 và npm 10.9.2. Mở PowerShell mới và chạy lần lượt.

```powershell
node -v
npm.cmd -v
```

- Windows dùng `npm.cmd` để tránh lỗi PowerShell chặn `npm.ps1`. Trên macOS hoặc Linux, thay `npm.cmd` bằng `npm`.
- [requirements.txt](requirements.txt) liệt kê toàn bộ thư viện trực tiếp của hai phần và các gói Python tùy chọn. Mỗi lệnh `npm.cmd ci` cài đúng phiên bản đã khóa trong `package-lock.json` của thư mục hiện tại. Không cần cài từng gói thủ công.

## 3. Terminal 1 — Backend

```powershell
cd backend
npm.cmd ci
npm.cmd run dev
```

Lần đầu, backend tự đọc `data/`, ghép dân số với địa giới theo mã xã, kiểm tra GeoJSON và tạo `backend/data/approved/`. Hãy chờ đến khi terminal in địa chỉ kiểm tra API. Nếu chưa có tệp 06, các lớp còn lại vẫn chạy được.

Mở [http://localhost:3001/api/v1/health](http://localhost:3001/api/v1/health). Kết quả cần thấy là `{"status":"ok"}`. Có thể xem số bản ghi và phiên bản ở [manifest](http://localhost:3001/api/v1/manifest). Giữ terminal này mở.

Cổng mặc định là 3001. Nếu cần thay cổng, sao chép `backend/.env.example` thành `backend/.env`, sửa `PORT` và đổi `VITE_API_BASE_URL` ở frontend cho khớp.

## 4. Terminal 2 — Frontend

```powershell
cd frontend
npm.cmd ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Trên macOS hoặc Linux, dùng `cp -n .env.example .env.local` cho bước sao chép. Nếu đã có `.env.local`, giữ nguyên key và cấu hình hiện tại.

Mở `frontend/.env.local`. Giữ đường dẫn API và chọn chế độ dùng dữ liệu của nhóm. Để dùng WeMap, điền key được phép nhúng trên trình duyệt ngay sau dấu `=` của dòng thứ hai.

```dotenv
VITE_API_BASE_URL=http://localhost:3001/api/v1
VITE_WEMAP_KEY=
VITE_USE_MOCK=false
```

Lưu tệp, sau đó chạy trong **terminal 2**.

```powershell
npm.cmd run dev
```

Mở **[http://localhost:5173](http://localhost:5173)**. Nếu key trống, ứng dụng cho xem GeoJSON cục bộ. Khi dùng WeMap, kiểm tra nhãn **WeMap** và tên đường trên nền bản đồ. Trình duyệt tải SDK từ [WeMap](https://wemap.asia/) khi có key.

Không đưa key vào Git, README, ảnh chụp hoặc tin nhắn nhóm. Biến `VITE_` có thể được đọc từ trình duyệt. Dùng key dành cho web và giới hạn tên miền theo tài khoản. Nếu đổi key, khởi động lại frontend.

## 5. Các lần chạy sau

Mở lại hai terminal ở thư mục gốc. Mỗi terminal chỉ cần chạy lệnh tương ứng.

| Terminal | Lệnh trên Windows | Địa chỉ |
|---|---|---|
| 1 · Backend | `npm.cmd --prefix backend run dev` | [Kiểm tra API](http://localhost:3001/api/v1/health) |
| 2 · Frontend | `npm.cmd --prefix frontend run dev` | [Mở giao diện](http://localhost:5173/) |

Dừng bằng `Ctrl+C` trong từng terminal. Chỉ cần chạy lại `npm.cmd ci` trong thư mục tương ứng khi đổi thư viện, đổi lockfile hoặc xóa `node_modules`.

## 6. Cập nhật dữ liệu và kiểm thử

**Sau khi thay GeoJSON, thêm tệp 06 hoặc đổi ánh xạ cột**, dừng backend rồi chạy trong `backend/`. Bản trước được sao lưu cục bộ trong `backend/data/`. Sau khi backend khởi động lại, tải lại trang.

```powershell
npm.cmd run inspect:data
npm.cmd run update:data
npm.cmd run validate
npm.cmd run dev
```

**Chỉ phát triển giao diện** có thể đặt `VITE_USE_MOCK=true` trong `frontend/.env.local` rồi khởi động frontend. Mẫu có 6 lớp và chạy độc lập với API. Đổi lại `false` trước khi dùng dữ liệu nhóm. Để thử API với mẫu, dừng backend thật và chạy `npm.cmd run demo` trong `backend/`, giữ frontend ở `false`.

**Thu thập lại dữ liệu bằng Python** là bước tùy chọn. Người phụ trách dữ liệu có thể cài Python 3.10 trở lên và chạy từ thư mục gốc trên Windows. Lệnh cuối chạy kiểm thử script thu thập, không tải lại dữ liệu bản đồ.

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s "data/Giao thông và POI" -p "test_*.py"
```

**Kiểm tra mã trước khi mở Pull Request** từ thư mục gốc.

```powershell
npm.cmd --prefix backend run validate
npm.cmd --prefix backend test
node --test frontend/scripts/market-map.test.mjs frontend/scripts/radius.test.mjs
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
```

Để kiểm tra đủ dữ liệu sau khi clone, làm theo [các bước cài GIS](MARKET_ANALYSIS.md#chạy-trên-windows) trước lần chạy backend đầu tiên. Nếu đã chạy backend trước khi cài GIS, dừng backend, chạy `npm.cmd --prefix backend run prepare:roads` từ thư mục gốc rồi khởi động lại. Xem [kiểm thử GIS và baseline](MARKET_ANALYSIS.md#kiểm-thử) để kiểm tra cả dữ liệu tích hợp.

Để chạy giao diện đã build, giữ API mở và dùng `npm.cmd --prefix frontend run preview` ở [cổng 4173](http://localhost:4173/). Lệnh `npm.cmd --prefix frontend run offline` tạo HTML ngoại tuyến chứa dữ liệu hiện tại sau khi backend đã chuẩn bị dữ liệu. Không commit tệp xuất này.

## 7. Tổ chức mã nguồn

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

## 9. Xử lý sự cố

| Dấu hiệu | Cách kiểm tra |
|---|---|
| `npm.ps1 cannot be loaded` | Dùng `npm.cmd` đúng như các lệnh trên. |
| Không tìm thấy `package.json` | Kiểm tra terminal đang ở `backend/` hoặc `frontend/`. Thư mục gốc không chạy `npm ci` trực tiếp. |
| Giao diện báo không kết nối API | Kiểm tra terminal 1, mở health và đối chiếu `VITE_API_BASE_URL`. Dùng thống nhất `localhost`. |
| Cổng 3001 hoặc 5173 đang được dùng | Dừng phiên cũ bằng Ctrl+C rồi chạy lại đúng phần cần dùng. |
| Chỉ thấy **Xem trước GeoJSON** | Kiểm tra key, mạng, WebGL và quyền cho localhost. Khởi động lại terminal 2 sau khi sửa cấu hình. |
| Dữ liệu chưa đổi | Kiểm tra `VITE_USE_MOCK=false`, chạy `npm.cmd run update:data` trong backend rồi khởi động lại API. |

## Nguồn và phạm vi

Giao thông và POI © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), trích xuất qua [Geofabrik](https://download.geofabrik.de/asia/vietnam/) theo [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Địa giới dùng [bản đồ Bộ NN&MT](https://sapnhap.bando.com.vn/) và phần dữ liệu bổ sung từ [HDX, FAO và OCHA](https://data.humdata.org/dataset/cod-ab-vnm) theo [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/).

Thống kê dân số cộng số liệu từng đơn vị trong tệp 03 theo [phụ lục Quyết định 3663/QĐ-UBND](https://cdn.haiphong.gov.vn/gov-hpg/6776/tintuc/2026/10/ub_-qd-giao-chi-tieu-bao-phu-bhyt-den-nam-2030..signed639281720979767792.pdf#page=7). Chỉ tiêu trung bình toàn thành phố trong tệp 01 được giữ riêng. POI phản ánh điểm thu thập được. Thống kê giao thông chung giữ nguyên phạm vi cũ. Phân tích thị trường dùng riêng bảng chiều dài đường bộ đã cắt theo địa giới.
