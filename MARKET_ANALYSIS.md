# Phân tích thị trường theo đơn vị hành chính

Mục đích là chọn nơi khảo sát tiếp theo trong Hải Phòng. Kết quả so sánh tương đối trong cùng một phiên bản dữ liệu, không dự báo doanh thu, lợi nhuận hay khả năng thành công.

## Chạy trên Windows

Dùng Node và các bước cài đặt npm của README. Từ thư mục gốc, cài riêng công cụ GIS (Python 3.10 trở lên, khuyến nghị 3.12). Không cần chạy lại bước cài nếu đã có môi trường này.

```powershell
py -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/scripts/requirements-gis.txt
```

- Chưa có snapshot, chạy `npm.cmd --prefix backend run prepare:data`.
- Có snapshot đầy đủ nhưng chưa có chỉ số đường, hoặc muốn tính lại riêng phần GIS, chạy `npm.cmd --prefix backend run prepare:roads`.
- Khi thay GeoJSON hoặc ánh xạ nguồn, dừng backend rồi chạy `npm.cmd --prefix backend run update:data`. Khi có backend/.venv hoặc GIS_PYTHON trỏ tới Python đã cài thư viện, prepare:data và update:data tính luôn GIS trên thư mục tạm trước khi đổi snapshot. Trên Linux có thể dùng backend/.venv/bin/python. Chế độ chỉ dùng bản đồ tổng quan không tính chỉ số này.
- Chạy `npm.cmd --prefix backend run validate` rồi khởi động lại backend. Backend đọc một snapshot vào bộ nhớ khi khởi động. Nếu thiếu tệp GIS, chức năng khác vẫn chạy và tiêu chí đường không khả dụng. Dữ liệu demo cũng có thể thiếu chỉ số này.
- Mở hai terminal chạy `npm.cmd --prefix backend run dev` và `npm.cmd --prefix frontend run dev`. Truy cập http://localhost:5173. Lệnh `npm.cmd --prefix frontend run offline` nhúng cùng bảng tổng hợp và thuật toán vào HTML. Cần xuất lại sau khi đổi dữ liệu.

## Đường bộ

Nguồn là lớp 02 và 04 chi tiết trong configs/sources.json. Snapshot đã chuẩn hóa giữ hình học đầy đủ của 04, kể cả các đường có cờ overview. Pipeline đọc toàn bộ roads.geojson và wards.geojson sau khi xác minh SHA-256, đối chiếu tên tệp đầu vào với roads_full và từ chối bản web rút gọn.

1. Nhận cao_toc, truc_chinh, truc_phu, dia_phuong và duong_nong_thon. Loại duong_sat, pha, di_bo_xe_dap. Nhóm lạ làm dừng tính và báo tên. Dùng đường tâm theo dữ liệu OSM, bao gồm đường dịch vụ và đường nông thôn. Hai phần đường ngăn cách có hình học khác nhau vẫn tính riêng.
2. Kiểm tra hình học, tọa độ và kiểu. Dùng Shapely make_valid cho đa giác hỏng khi có thể. Địa giới không sửa được nhận giá trị thiếu. Báo số hình học đường bị loại và đường không đơn, hợp nhất đường tự chồng. STRtree tìm cặp có thể trùng, kiểm tra giao phần trong có chiều một theo DE-9IM rồi trừ phần trùng khỏi bản ghi sau theo thứ tự nguồn. Giao tại điểm không làm mất chiều dài. Không gom đường theo khoảng cách gần. Đoạn thực sự trùng trong hình chiếu 2D được tính một lần, kể cả khi thiếu thông tin phân tầng cầu, hầm.
3. Dùng STRtree tìm đường giao từng Polygon/MultiPolygon, xử lý cả lỗ và đảo. Duyệt mã xã tăng dần. Nếu đường còn lại nằm trọn trong vùng (covers), lấy toàn phần. Nếu cắt biên, dùng intersection lấy đúng phần trong và difference giữ phần chưa phân bổ. Đường trùng ranh giới hoặc thuộc vùng chồng lấn được cấp cho mã nhỏ hơn trước. Không gán bằng tâm hay hộp bao.
4. Đo từng cạnh bằng bài toán trắc địa nghịch trên ellipsoid WGS84 với pyproj.Geod.line_length. Chia mét cho 1.000. Mật độ bằng km chia diện tích hành chính dien_tich_km2, đơn vị km/km². Thiếu diện tích hoặc diện tích không dương dẫn tới mật độ null. Với địa giới và lớp đường hợp lệ, không có đoạn được ghi nhận cho độ dài 0. Mật độ không đo lưu lượng, chất lượng đường hay diện tích xây dựng.
5. Đối chứng độc lập bằng hợp nhất địa giới rồi cắt mạng đường đã khử trùng một lần. Chấp nhận chênh lệch tối đa max(0,001 km, một phần triệu chiều dài đối chứng) do sai số dấu phẩy động và điểm cắt nội suy trên đường WGS84. Tổng giao thông cũ chứa cả các nhóm bị loại nên không dùng để đối chứng.

Tệp cục bộ backend/data/approved/market-roads.json lưu version thuật toán, dataset_version, hashes, report và rows theo ward_code với available, road_length_km, road_density_km_km2 và length_by_road_group (km). Ghi tệp tạm rồi thay thế nguyên tử. Không lưu GeoJSON đã chia. loadSnapshot không sử dụng bảng sai phiên bản hoặc fingerprint. Nếu tệp có sai mã, độ dài hoặc mật độ, chạy lại prepare:roads và validate. Khi đổi quy tắc GIS, tăng version ở cả bộ sinh và bộ đọc.

## Phương pháp và giới hạn

Dùng shared/market.js trên máy chủ và bản ngoại tuyến. Lập chỉ mục một lần cho mỗi snapshot, nhóm theo ward_code và đúng category của POI hoặc industry của doanh nghiệp. Lĩnh vực lấy từ bản ghi có mã vùng. Không ánh xạ giữa hai hệ phân loại. Không cộng hai lớp thành tổng số cơ sở duy nhất.

Chuẩn hóa riêng từng biến trên toàn bộ giá trị hợp lệ của thành phố theo Min-Max, N(x) = 100 × (x − min)/(max − min). Nếu min = max, N = 50. Bản ghi thiếu không tham gia xác định cực trị. Các tiêu chí của MCDA gồm

- Dân cư = [N(dân số) + N(dân số / diện tích)] / 2.
- Đường bộ = N(km đường bộ / diện tích).
- Tập trung dịch vụ = [N(POI / diện tích) + N(điểm doanh nghiệp / diện tích)] / 2. Giữ đầy đủ mỗi lớp để có cùng mốc môi trường cho mọi lĩnh vực. Có thể có tương quan với tiêu chí lĩnh vực và có điểm chung giữa các nguồn.
- Cùng lĩnh vực = N(số cơ sở khớp chính xác nguồn và lĩnh vực / diện tích). Hiển thị thêm số lượng và số trên 1.000 dân nếu dân số dương. Chỉ số đo sự tập trung, không phải mức cạnh tranh tuyệt đối.

Không xét, Ít quan trọng, Quan trọng và Rất quan trọng lần lượt ứng với 0, 1, 2, 3. Weighted Sum Model dùng S = Σ(wᵢ × sᵢ) / Σwᵢ. Bỏ tiêu chí bằng 0. Không nhận trường hợp mọi trọng số bằng 0. Nếu thiếu một thành phần đang xét, gán Chưa đủ dữ liệu và không xếp hạng. Không thay đổi trọng số theo xã. Nếu lớp khả dụng nhưng không ghi nhận cơ sở, số đếm là 0. Dữ liệu doanh nghiệp là mẫu tuyển chọn, không bao phủ toàn bộ thị trường. Không suy ra sự vắng mặt thực tế từ 0. Min-Max nhạy với cực trị và thay đổi theo bộ dữ liệu.

S ≥ 75 là Rất cao, 50 ≤ S < 75 là Cao, 25 ≤ S < 50 là Trung bình, còn lại là Thấp. Sắp giảm theo S chưa làm tròn, sau đó tên tiếng Việt và mã đơn vị tăng dần. Chỉ lấy tối đa 10 mã nhưng trả số liệu và nhãn của mọi đơn vị. Không trả điểm nội bộ.

### Vì sao chọn Min-Max

Nhóm đã so sánh Min-Max với Robust Min-Max giới hạn trên tại phân vị 95 (P95) trên 114 đơn vị của snapshot `hp-dff48881eafd`. Chín kịch bản kết hợp ba lĩnh vực (Ăn uống, Giáo dục, Logistics - Vận tải) với ba cấu hình ưu tiên (đồng đều, ưu tiên dân cư, ưu tiên cùng lĩnh vực). Trong thử nghiệm P95, chỉ số có dưới 10% đơn vị vượt giá trị nhỏ nhất hoặc P95 không vượt giá trị nhỏ nhất được chuẩn hóa bằng Min-Max thông thường. Quy tắc này áp dụng cho mật độ Logistics vì chỉ 9 đơn vị ghi nhận cơ sở.

P95 giúp phân biệt nhóm giữa tốt hơn, nhưng trong cả sáu kịch bản Ăn uống và Giáo dục, bốn phường dẫn đầu cùng đạt điểm tối đa nên thứ tự phụ thuộc vào tên. Với Logistics, P95 giữ nguyên thứ tự cả 10 đề xuất qua ba cấu hình. Nhóm chọn **Min-Max** để giữ khác biệt giữa các khu vực dẫn đầu và phản ánh thay đổi ưu tiên của khách hàng, dù nhiều khu vực có thể cùng mang nhãn Thấp. P95 chỉ dùng trong phép so sánh này.

## API GET dưới /api/v1

1. Lấy data.dataset_version từ /manifest. Gửi dưới dạng version trong hai API sau.
2. /market/options?version=… trả fields.poi, fields.companies và available của bốn tiêu chí.
3. /market/analysis?version=…&source=poi&field=food&residents=2&roads=2&activity=2&sector=2 trả wards, coverage và top. Với source=companies dùng nguyên tên industry, mã hóa bằng URLSearchParams. Mọi mức ưu tiên là chuỗi một chữ số 0–3. Sai trường hoặc mức, tham số thừa, lặp, tiêu chí không khả dụng hay bỏ hết tiêu chí trả 400. Sai phiên bản trả 409, cần tải lại manifest. Phản hồi thành công có dataset_version và data như API cũ.
4. Bản đồ dùng /layers/wards, /layers/province và chỉ lấy /layers/poi hoặc /layers/companies theo ward_code cùng category hoặc industry khi khám phá. Không tải đường chi tiết để chấm điểm. Đóng chế độ này sẽ hủy bản đồ riêng, giữ nguyên bản đồ chính.

## Kiểm thử

```powershell
backend/.venv/Scripts/python.exe -B backend/scripts/test_market_roads.py
npm.cmd --prefix backend run validate
npm.cmd --prefix backend test
$env:HP_BASELINE='1'
npm.cmd --prefix backend test
Remove-Item Env:HP_BASELINE
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
node --test frontend/scripts/market-map.test.mjs frontend/scripts/radius.test.mjs
git diff --check
```

Bài kiểm tra adapter dùng mô phỏng SDK. Để kiểm tra trực tiếp, mở trang có nhãn WeMap, chọn Ăn uống và chạy phân tích. So màu toàn thành phố với chú giải, chọn vùng ngoài danh sách, thử so sánh và khám phá, đổi ưu tiên, đặt lại và đóng. Kiểm tra lại bộ lọc, vị trí và lớp bản đồ chính.
