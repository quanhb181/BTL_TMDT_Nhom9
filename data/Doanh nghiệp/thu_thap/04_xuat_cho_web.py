"""Bước 4: Áp dụng phần rà soát tay, gán mã xã và xuất file 06 cho website nhóm.

Đầu vào : raw/_dn_lon.csv           danh sách doanh nghiệp lớn, thương hiệu được chọn
          raw/osm_ung_vien.csv      tọa độ của các đối tượng OSM (bước 01b)
          raw/_bo_sung.csv          mã số thuế, địa chỉ, tên sửa lại + nguồn
          raw/_doi_chieu_mst.csv    tên, địa chỉ, tình trạng theo mã số thuế (bước 05)
          raw/_kiem_tra.csv         kết quả kiểm tra vị trí trên bản đồ, điểm "sai" bị loại
Với --du-phong thì thay hai file đầu bằng danh sách cũ, có nhiều công ty nhỏ:
          processed/doanh_nghiep_haiphong.csv   (kết quả bước 03)
          raw/_loai_thu_cong.csv    dòng bỏ đi + lý do
          raw/_nhom_nganh.csv       nhóm ngành suy từ tên/ngành nghề
Đầu ra  : 06_doanh_nghiep.geojson và .csv (--du-phong: processed/danh_sach_du_phong.csv)
          raw/_ma_dn.csv   mã DN cố định theo id_nguon, dòng mới được cấp số tiếp theo
Các file sửa tay khớp theo id_nguon nên chạy lại bước 01-03 không bị lệch.
Chạy: python thu_thap/04_xuat_cho_web.py [--du-phong]
"""
import importlib
import json
import math
import re
import sys
from collections import Counter

from common import BOUNDARY_WARDS as WARDS, DATA as OUT, PROCESSED, RAW, REPO_DATA, read_csv, strip_accents, write_csv

geo = importlib.import_module("03_clean_export")
ROADS = REPO_DATA / "Giao thông và POI" / "04_giao_thong.geojson"
COLS = ["id", "ten", "loai_diem", "mst", "mst_ghi_chu", "mst_nguon", "ten_dang_ky", "dia_chi_dang_ky", "tinh_trang",
        "ngay_doi_chieu", "dia_chi", "dia_chi_ghi_chu", "dia_chi_nguon", "nganh_nghe", "nhom_nganh",
        "ma_xa", "ten_xa", "longitude", "latitude", "do_tin_cay", "do_chinh_xac", "nguon",
        "id_nguon", "ngay_sua_osm", "ngay_thu_thap"]
# loai trong _dn_lon.csv -> (loai_diem, ghi chú mã số thuế)
LOAI = {"cong_ty": ("công ty", "mã của công ty"),
        "co_so": ("cơ sở", "mã của công ty chủ quản hoặc thương hiệu"),
        "chuoi": ("chi nhánh, cửa hàng", "mã của công ty chủ quản hoặc thương hiệu")}
NGANH_VI = {"electronics": "Sản xuất điện tử", "painter": "Dịch vụ sơn", "handicraft": "Thủ công mỹ nghệ",
            "water works": "Cấp nước", "wastewater plant": "Xử lý nước thải", "guide": "Du lịch leo núi",
            "engineer": "Lắp máy", "tire manufacturer": "Sản xuất lốp xe", "oil": "Kho xăng dầu",
            "distributor": "Phân phối", "textile": "Dệt may"}


TINH_TRANG = {"NNT đang hoạt động": "đang hoạt động",
              "NNT ngừng HĐ nhưng chưa hoàn thành thủ tục chấm dứt hiệu lực MST": "ngừng hoạt động, chưa đóng mã số thuế"}
CHECKED = {"đúng": "verified", "gần đúng": "approximate"}      # _kiem_tra.csv -> do_chinh_xac


def mst_ok(mst):
    """Kiểm tra chữ số thứ 10 của mã số thuế."""
    if not re.fullmatch(r"\d{10}(-\d{3})?", mst):
        return False
    s = sum(int(c) * w for c, w in zip(mst, (31, 29, 23, 19, 17, 13, 7, 5, 3)))
    return 10 - s % 11 == int(mst[9])


def clean_name(name):
    """Thống nhất cách viết: 'CTY TNHH', 'Công Ty CP' -> 'Công ty TNHH', 'Công ty Cổ phần'."""
    name = re.sub(r"^(cty\b\.?|công ty\b)\s*", "Công ty ", name, flags=re.I)
    name = re.sub(r"^Công ty (cp|cổ phần)\b", "Công ty Cổ phần", name, flags=re.I)
    name = re.sub(r"^Công ty (tnhh|trách nhiệm hữu hạn)\b", "Công ty TNHH", name, flags=re.I)
    return name[0].upper() + name[1:]


# Cầu, hầm và các tên không giúp xác định vị trí
BAD_ROAD = re.compile(r"^(cầu|hầm|nút)\b|nội bộ|^(đường )?(vào|ra|đê)\b|^(ngõ|ngách|đường|phố)$", re.I)


def load_roads():
    """Các đường bộ có tên của lớp giao thông (Thảo), dạng (tên, bbox, danh sách tuyến)."""
    out = []
    for f in json.loads(ROADS.read_text(encoding="utf-8"))["features"]:
        p, g = f["properties"], f["geometry"]
        if not p.get("ten") or p.get("nhom") != "duong_bo" or BAD_ROAD.search(p["ten"]):
            continue
        lines = [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]
        xs = [c[0] for ln in lines for c in ln]
        ys = [c[1] for ln in lines for c in ln]
        out.append((p["ten"], (min(xs), min(ys), max(xs), max(ys)), lines))
    return out


def nearest_road(roads, lon, lat, limit=300):
    """Tên đường gần nhất trong phạm vi limit mét, không có thì trả về rỗng."""
    kx, ky = 111320 * math.cos(math.radians(lat)), 110574
    dx, dy = limit / kx, limit / ky
    best, name = limit, ""
    for ten, (x0, y0, x1, y1), lines in roads:
        if x0 - dx > lon or x1 + dx < lon or y0 - dy > lat or y1 + dy < lat:
            continue
        for ln in lines:
            pts = [((c[0] - lon) * kx, (c[1] - lat) * ky) for c in ln]
            for (ax, ay), (bx, by) in zip(pts, pts[1:]):
                vx, vy = bx - ax, by - ay
                n = vx * vx + vy * vy
                t = max(0, min(1, -(ax * vx + ay * vy) / n)) if n else 0
                d = math.hypot(ax + t * vx, ay + t * vy)
                if d < best:
                    best, name = d, ten
    return name


ROAD_WORD = re.compile(r"(đường|phố|ngõ|ngách|quốc lộ|tỉnh lộ|đại lộ|cao tốc|ql|đt|hẻm|kiệt)\b", re.I)


def make_address(goc, tra_cuu, dang_ky, ward, roads, lon, lat):
    """Trả về (địa chỉ, ghi chú) của ĐIỂM trên bản đồ.

    Thứ tự: số nhà OSM ghi > địa chỉ đăng ký thuế cùng xã/phường > tra cứu > nguồn gốc > suy từ tọa độ.
    Địa chỉ đăng ký khác xã/phường với điểm thì chỉ nằm ở cột dia_chi_dang_ky (có thể là trụ sở).
    tra_cuu = "-" nghĩa là điểm này không nằm ở địa chỉ đăng ký.
    """
    co_so_nha = bool(re.match(r"(số |lô )?\d+\S*\s*[, ]\s*\D", goc, re.I))
    if dang_ky and ward in dang_ky and tra_cuu != "-" and not co_so_nha:
        return dang_ky.replace("TP Hải Phòng", "Hải Phòng"), "địa chỉ đăng ký thuế"
    if tra_cuu and tra_cuu != "-":
        return tra_cuu, "tra cứu theo tên công ty"
    if goc and not re.fullmatch(r"[\d/\-]+", goc):
        plain = strip_accents(goc)
        if re.search(r"hai duong", plain):
            return f"{goc} (tọa độ thuộc {ward}, Hải Phòng)", "theo nguồn gốc, bổ sung xã/phường mới"
        if "hai phong" not in plain:
            if ward in goc:
                return f"{goc}, Hải Phòng", "theo nguồn gốc"
            return f"{goc}, {ward}, Hải Phòng", "theo nguồn gốc, bổ sung xã/phường mới"
        return goc, "theo nguồn gốc"
    road = nearest_road(roads, lon, lat)
    if road:
        road = "Gần " + (road[0].lower() + road[1:] if ROAD_WORD.match(road) else "đường " + road) + ", "
    if goc and road:                      # nguồn gốc chỉ có số nhà
        road = f"Số {goc}, {road[0].lower()}{road[1:]}"
    return f"{road}{ward}, Hải Phòng", "suy từ tọa độ, gần đúng"


def keyed(name):
    rows = read_csv(RAW / name)
    d = {r["id_nguon"]: r for r in rows}
    if len(d) != len(rows):
        sys.exit(f"{name}: có id_nguon bị lặp")
    return d


def stable_ids(rows):
    """Giữ nguyên mã DN đã cấp cho từng id_nguon, bản ghi mới nhận số kế tiếp."""
    ids = {r["id_nguon"]: r["id"] for r in read_csv(RAW / "_ma_dn.csv")}
    last = max((int(i[2:]) for i in ids.values()), default=0)
    for r in rows:
        if r["id_nguon"] not in ids:
            last += 1
            ids[r["id_nguon"]] = f"DN{last:04d}"
        r["id"] = ids[r["id_nguon"]]
    write_csv(RAW / "_ma_dn.csv", [{"id_nguon": k, "id": v} for k, v in ids.items()], ["id_nguon", "id"])


def load_selected():
    """Ghép danh sách đã chọn với tọa độ OSM."""
    osm = keyed("osm_ung_vien.csv")
    rows = []
    for r in keyed("_dn_lon.csv").values():
        o = osm.get(r["id_nguon"])
        if not o:
            print(f"! {r['id_nguon']} {r['ten']}: không còn trên OSM, bỏ qua")
            continue
        if o["ten"] != r["ten_osm"]:
            print(f"! {r['id_nguon']}: tên OSM đổi từ '{r['ten_osm']}' thành '{o['ten']}', cần xem lại")
        rows.append({**o, **r, "nguon": "osm", "do_tin_cay": "cao"})
    return rows


def name_branches(out):
    """Thêm phường vào tên chi nhánh, trùng nữa thì thêm tên đường, trùng nữa thì thêm số thứ tự."""
    branches = [r for r in out if r["loai_diem"] == LOAI["chuoi"][0]]
    brand = {r["id"]: r["ten"] for r in branches}
    for r in branches:
        r["ten"] = f"{brand[r['id']]} - {r['ten_xa']}"
    for step in ("đường", "số"):
        count = Counter(r["ten"] for r in out)
        order = Counter()
        for r in branches:
            old = r["ten"]
            if count[old] < 2:
                continue
            order[old] += 1
            if step == "số":
                r["ten"] = f"{old} ({order[old]})"
            elif r["duong"]:
                r["ten"] = f"{brand[r['id']]} - {r['duong']}, {r['ten_xa']}"


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    du_phong = "--du-phong" in sys.argv[1:]
    rows = read_csv(PROCESSED / "doanh_nghiep_haiphong.csv") if du_phong else load_selected()
    tax = {r["mst"]: r for r in read_csv(RAW / "_doi_chieu_mst.csv")}
    stable_ids(rows)
    drop, group = map(keyed, ("_loai_thu_cong.csv", "_nhom_nganh.csv")) if du_phong else ({}, {})
    extra = keyed("_bo_sung.csv")
    checked = {k: r["ket_qua"] for k, r in keyed("_kiem_tra.csv").items()}
    if not du_phong:
        drop = {k for k, v in checked.items() if v == "sai"}
    wards = geo.load_features(WARDS)
    if len(wards) != 114:
        sys.exit("Không đọc được đủ 114 xã/phường của Quang Anh")

    roads = load_roads()
    out = []
    for r in rows:
        key = r["id_nguon"]
        if key in drop:
            continue
        x = extra.get(key, {})
        lon, lat = float(r["lon"]), float(r["lat"])
        ward = geo.find_feature(wards, lon, lat)
        if not ward:
            sys.exit(f"{r['id']} {r['ten']}: nằm ngoài 114 xã/phường, thêm vào _loai_thu_cong.csv")
        mst = x.get("mst") or r["mst"]
        if mst and not mst_ok(mst):
            sys.exit(f"{r['id']} {r['ten']}: mã số thuế {mst} sai chữ số kiểm tra")
        t = tax.get(mst, {})
        loai = r.get("loai", "")
        if mst and not t.get("ten_dang_ky"):
            print(f"! {r['id']} {r['ten']}: mã {mst} chưa đối chiếu, chạy bước 05")
        nhom = group.get(key, {}).get("nhom_nganh") or r["nhom_nganh"]
        nganh = NGANH_VI.get(r["nganh_nghe"], r["nganh_nghe"])
        # Nhãn chung lấy từ tag OSM, bỏ khi nhóm ngành cho thấy không phải nhà máy
        if nganh.startswith("Sản xuất (nhà") and nhom != "Sản xuất - Công nghiệp":
            nganh = ""
        dia_chi = r["dia_chi_goc"]
        if dia_chi.startswith(r["ten"]):          # OSM lặp tên công ty trong địa chỉ
            dia_chi = dia_chi[len(r["ten"]):]
        dia_chi = re.sub(r"(\s*,)+", ",", re.sub(r"\b\w{4}\+\w{2,3}\b", "", dia_chi)).strip(" ,")
        # Chi nhánh, nhà máy không nằm ở địa chỉ đăng ký của công ty mẹ
        tra_cuu = x.get("dia_chi") or ("-" if loai in ("co_so", "chuoi") else "")
        dia_chi, dc_ghi_chu = make_address(dia_chi, tra_cuu, t.get("dia_chi_dang_ky", ""),
                                           ward["properties"]["ten_don_vi"], roads, lon, lat)
        out.append({
            "id": r["id"], "ten": r["ten"] if loai else x.get("ten_sua") or clean_name(r["ten"]),
            "loai_diem": LOAI[loai][0] if loai else "", "mst": mst,
            "mst_ghi_chu": (LOAI[loai][1] if loai else x.get("mst_ghi_chu") or "OpenStreetMap") if mst else "",
            "mst_nguon": x.get("mst_nguon") or (t.get("nguon", "") if loai else ""),
            "ten_dang_ky": t.get("ten_dang_ky", ""), "dia_chi_dang_ky": t.get("dia_chi_dang_ky", ""),
            "tinh_trang": TINH_TRANG.get(t.get("tinh_trang"), t.get("tinh_trang", "")),
            "ngay_doi_chieu": t.get("ngay_tra", ""), "dia_chi": dia_chi, "dia_chi_ghi_chu": dc_ghi_chu,
            "dia_chi_nguon": (t["nguon"] if dc_ghi_chu == "địa chỉ đăng ký thuế" else
                              x.get("dia_chi_nguon", "") if dc_ghi_chu == "tra cứu theo tên công ty" else ""),
            "nganh_nghe": nganh,
            "nhom_nganh": nhom, "ma_xa": ward["properties"]["ma_xa"],
            "ten_xa": ward["properties"]["ten_don_vi"], "longitude": lon, "latitude": lat,
            "do_tin_cay": r["do_tin_cay"],
            "do_chinh_xac": CHECKED.get(checked.get(key)) or ("unknown" if r["do_tin_cay"] == "cao" else "approximate"),
            "nguon": r["nguon"], "id_nguon": key, "ngay_sua_osm": r.get("ngay_sua_osm", ""), "ngay_thu_thap": r["ngay_thu_thap"],
            "duong": nearest_road(roads, lon, lat) if loai == "chuoi" else ""})

    name_branches(out)
    if du_phong:
        write_csv(PROCESSED / "danh_sach_du_phong.csv", out, COLS)
        print(f"Danh sách dự phòng: {len(out)} dòng, không đưa lên website")
        return
    write_csv(OUT / "06_doanh_nghiep.csv", out, COLS)
    gj = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "id": r["id"],
         "geometry": {"type": "Point", "coordinates": [r["longitude"], r["latitude"]]},
         "properties": {k: (r[k] if r[k] != "" else None) for k in COLS}} for r in out]}
    (OUT / "06_doanh_nghiep.geojson").write_text(json.dumps(gj, ensure_ascii=False), encoding="utf-8")

    print(f"Đầu vào {len(rows)} | bỏ {len(rows) - len(out)} | xuất {len(out)}")
    print("Loại điểm:", dict(Counter(r["loai_diem"] for r in out)))
    print("Nhóm ngành:", dict(Counter(r["nhom_nganh"] for r in out).most_common()))
    print("Địa chỉ:", dict(Counter(r["dia_chi_ghi_chu"] for r in out)))
    print("Tình trạng thuế:", dict(Counter(r["tinh_trang"] for r in out if r["mst"])))
    for r in out:
        if r["loai_diem"] == "công ty" and r["dia_chi_dang_ky"] and r["ten_xa"] not in r["dia_chi_dang_ky"]:
            print(f"  khác xã/phường: {r['id']} {r['ten']} | điểm: {r['ten_xa']} | đăng ký: {r['dia_chi_dang_ky']}")
    print("Có MST:", sum(bool(r["mst"]) for r in out), "| có địa chỉ:", sum(bool(r["dia_chi"]) for r in out),
          "| có ngành chi tiết:", sum(bool(r["nganh_nghe"]) for r in out),
          "| số xã/phường:", len({r["ma_xa"] for r in out}))


if __name__ == "__main__":
    main()
