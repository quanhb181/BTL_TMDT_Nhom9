"""Bước 1: Lấy doanh nghiệp có sẵn tọa độ từ OpenStreetMap (Overpass API).

Chạy:  python thu_thap/01_fetch_osm.py
Kết quả: raw/osm_companies.csv
"""
import sys
import time

import requests

from common import (CACHE, OSM_RELATION_ID, RAW, USER_AGENT, classify,
                    load_json, norm_space, read_csv, save_json, today, write_csv)

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

# Lọc đúng trong ranh giới hành chính Hải Phòng (area id = 3600000000 + relation id).
# Tách thành nhiều truy vấn nhỏ vì truy vấn gộp lớn hay bị máy chủ trả lỗi 502.
FILTERS = [
    '["office"]["name"]',
    '["industrial"]["name"]',
    '["man_made"="works"]["name"]',
    '["craft"]["name"]',
    '["landuse"="industrial"]["name"]',
    '["company"]["name"]',
    # Bất kỳ đối tượng nào có tên bắt đầu bằng "Công ty / Nhà máy / Xí nghiệp..."
    '["name"~"^(Công ty|Công Ty|CÔNG TY|Cty|CTY|Nhà máy|Nhà Máy|NHÀ MÁY|Xí nghiệp|Xí Nghiệp|'
    'XÍ NGHIỆP|Tổng công ty|Tổng Công ty|TỔNG CÔNG TY|Chi nhánh Công ty|Văn phòng đại diện)"]',
    '["power"="plant"]["name"]',
    '["landuse"="port"]["name"]',
]


def make_query(flt):
    return (f"[out:json][timeout:120];area(id:{3600000000 + OSM_RELATION_ID})->.hp;"
            f"nwr{flt}(area.hp);out center tags;")

# Bỏ những đối tượng không phải doanh nghiệp
SKIP_OFFICE = {"government", "diplomatic", "political_party", "religion", "association", "ngo",
               "educational_institution"}
SKIP_NAME_PREFIX = ("trạm biến áp", "trạm bơm", "trạm điện", "sàn giao dịch việc làm")
ZONE_PREFIX = ("kcn", "khu công nghiệp", "cụm công nghiệp", "ccn", "khu kinh tế")

# Giá trị tag OSM -> mô tả ngành tiếng Việt (để hiển thị & phân nhóm)
TAG_LABEL = {
    "works": "Sản xuất (nhà máy/xưởng)", "factory": "Sản xuất (nhà máy)",
    "industrial": "Cơ sở công nghiệp", "port": "Cảng biển - hàng hải",
    "shipyard": "Đóng tàu", "warehouse": "Kho bãi - logistics",
    "logistics": "Kho bãi - logistics", "insurance": "Bảo hiểm",
    "financial": "Tài chính", "notary": "Công chứng", "lawyer": "Dịch vụ pháp lý",
    "telecommunication": "Viễn thông", "it": "Công nghệ thông tin",
    "estate_agent": "Bất động sản", "construction": "Xây dựng",
    "metal_construction": "Kết cấu kim loại", "carpenter": "Mộc - đồ gỗ",
    "educational_institution": "Giáo dục - đào tạo", "travel_agent": "Du lịch",
    "security": "Dịch vụ bảo vệ", "accountant": "Kế toán - kiểm toán",
    "consulting": "Tư vấn", "advertising_agency": "Quảng cáo",
    "employment_agency": "Giới thiệu việc làm", "energy_supplier": "Năng lượng",
    "water_utility": "Cấp nước", "tax_advisor": "Tư vấn thuế", "brewery": "Sản xuất đồ uống",
    "shipping_agent": "Đại lý hàng hải", "courier": "Chuyển phát", "bank": "Ngân hàng",
}
GENERIC = {"yes", "company", "office", "works", "industrial", ""}


def fetch_one(query):
    for attempt in range(3):
        for url in OVERPASS_URLS:
            try:
                r = requests.post(url, data={"data": query}, timeout=180,
                                  headers={"User-Agent": USER_AGENT})
                r.raise_for_status()
                return r.json()["elements"]
            except Exception as exc:  # thử server khác
                print(f"    {url.split('/')[2]} lỗi: {str(exc)[:80]}")
                time.sleep(5)
        if attempt < 2:
            print("    chờ 30 giây rồi thử lại...")
            time.sleep(30)
    return None


FAILED = []


def fetch():
    """Mỗi truy vấn thành công được lưu vào cache/osm_q<i>.json (giữ 7 ngày).
    Tắt máy giữa chừng thì chạy lại script: truy vấn nào xong rồi sẽ được bỏ qua."""
    seen = {}
    for i, flt in enumerate(FILTERS):
        cache_file = CACHE / f"osm_q{i}.json"
        print(f"Truy vấn {flt[:60]} ...")
        if cache_file.exists() and time.time() - cache_file.stat().st_mtime < 7 * 86400:
            els = load_json(cache_file, [])
            print(f"    {len(els)} đối tượng (đã có trong cache)")
        else:
            els = fetch_one(make_query(flt))
            if els is None:
                print("    BỎ QUA (máy chủ quá tải) - chạy lại script sau để lấy phần này")
                FAILED.append(flt)
                continue
            if els:                      # không cache kết quả rỗng (có thể do máy chủ lỗi)
                save_json(cache_file, els)
            print(f"    {len(els)} đối tượng")
        for el in els:
            seen[(el["type"], el["id"])] = el
        time.sleep(2)
    return list(seen.values())


def build_address(t):
    parts = [t.get("addr:housenumber"), t.get("addr:street"),
             t.get("addr:subdistrict") or t.get("addr:quarter"),
             t.get("addr:district"), t.get("addr:city") or t.get("addr:province")]
    return norm_space(", ".join(p for p in parts if p)) or t.get("addr:full", "")


def industry(t):
    """Lấy mô tả ngành có ý nghĩa nhất từ các tag OSM."""
    for key in ("industrial", "office", "craft", "product", "man_made"):
        v = t.get(key, "")
        if v and v not in GENERIC:
            return TAG_LABEL.get(v, v.replace("_", " "))
    if t.get("description"):
        return t["description"]
    if t.get("man_made") == "works":
        return TAG_LABEL["works"]
    return ""


def main():
    rows, zones = [], []
    for el in fetch():
        t = el.get("tags", {})
        if t.get("office") in SKIP_OFFICE:
            continue
        lat = el.get("lat") or el.get("center", {}).get("lat")
        lon = el.get("lon") or el.get("center", {}).get("lon")
        if lat is None or lon is None:
            continue
        ten = norm_space(t.get("name:vi") or t.get("name"))
        low = ten.lower()
        if low.startswith(SKIP_NAME_PREFIX):
            continue
        if low.startswith(ZONE_PREFIX):            # khu/cụm công nghiệp: tách riêng
            zones.append({"id": f"osm/{el['type']}/{el['id']}", "ten": ten,
                          "lat": round(float(lat), 6), "lon": round(float(lon), 6),
                          "nguon": "osm", "ngay_thu_thap": today()})
            continue
        nganh = industry(t)
        rows.append({
            "id": f"osm/{el['type']}/{el['id']}",
            "ten": ten,
            "mst": t.get("ref:vatin", "").replace("VN", ""),
            "dia_chi_goc": build_address(t),
            "nganh_nghe": nganh,
            "nhom_nganh": classify(ten, nganh),
            "lat": round(float(lat), 6),
            "lon": round(float(lon), 6),
            "nguon": "osm",
            "geocoder": "osm",
            "do_tin_cay": "cao",
            "ngay_thu_thap": today(),
        })
    out = RAW / "osm_companies.csv"
    if FAILED:          # có truy vấn lỗi -> giữ lại dữ liệu cũ để không bị mất
        ids = {r["id"] for r in rows}
        old = [r for r in read_csv(out) if r["id"] not in ids]
        rows += old
        print(f"! {len(FAILED)} truy vấn lỗi, giữ lại {len(old)} bản ghi từ lần chạy trước.")
    if not rows:
        sys.exit("Không lấy được dữ liệu nào, thử lại sau.")
    write_csv(out, rows)
    print(f"Đã lưu {len(rows)} doanh nghiệp -> {out}")
    zout = RAW / "_osm_khu_cong_nghiep.csv"      # dấu _ : bước geocode/clean bỏ qua
    zids = {z["id"] for z in zones}               # giữ lại khu đã có từ lần chạy trước
    zones += [z for z in read_csv(zout) if z["id"] not in zids]
    write_csv(zout, zones, ["id", "ten", "lat", "lon", "nguon", "ngay_thu_thap"])
    print(f"Đã lưu {len(zones)} khu/cụm công nghiệp (tham khảo) -> {zout}")


if __name__ == "__main__":
    main()
