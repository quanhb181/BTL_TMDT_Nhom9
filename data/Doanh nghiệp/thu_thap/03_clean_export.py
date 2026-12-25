"""Bước 3: Gộp nguồn, làm sạch, loại trùng, kiểm tra tọa độ, gán xã/phường, xuất file.

Đầu vào : raw/osm_companies.csv + interim/geocoded.csv
Đầu ra  : processed/doanh_nghiep_haiphong.csv
          processed/doanh_nghiep_haiphong.geojson
          processed/bi_loai.csv        (bản ghi bị loại + lý do)
          processed/bao_cao.txt        (thống kê để đưa vào báo cáo)
Chạy: python thu_thap/03_clean_export.py
"""
import json
import math
import random
import re
from collections import Counter

from common import (BBOX, BOUNDARY_CITY, BOUNDARY_CITY_OSM, BOUNDARY_WARDS, FIELDS, INTERIM,
                    PROCESSED, RAW, WARD_NAME_FIELDS, norm_space, read_csv,
                    strip_accents, write_csv)

LEVEL_RANK = {"cao": 3, "trung_binh": 2, "thap": 1, "": 0}


# ---------------------------------------------------------------- hình học
def _ring_contains(ring, x, y):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][:2]
        xj, yj = ring[j][:2]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def _polys(geom):
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    return []


def contains(geom, lon, lat):
    for poly in _polys(geom):
        if _ring_contains(poly[0], lon, lat) and not any(
                _ring_contains(h, lon, lat) for h in poly[1:]):
            return True
    return False


def load_features(path):
    if not path.exists():
        return []
    with open(path, encoding="utf-8") as f:
        gj = json.load(f)
    feats = gj["features"] if gj.get("type") == "FeatureCollection" else [gj]
    for ft in feats:                       # tính bbox để lọc nhanh
        xs, ys = [], []
        for poly in _polys(ft["geometry"]):
            for x, y, *_ in poly[0]:
                xs.append(x); ys.append(y)
        ft["_bbox"] = (min(xs), min(ys), max(xs), max(ys)) if xs else None
    return [ft for ft in feats if ft["_bbox"]]


def find_feature(feats, lon, lat):
    for ft in feats:
        x0, y0, x1, y1 = ft["_bbox"]
        if x0 <= lon <= x1 and y0 <= lat <= y1 and contains(ft["geometry"], lon, lat):
            return ft
    return None


def dist_m(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = (math.sin((lat2 - lat1) / 2) ** 2 +
         math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2)
    return 6371000 * 2 * math.asin(math.sqrt(h))


# ---------------------------------------------------------------- làm sạch
LEGAL_WORDS = r"\b(cong ty|cty|tnhh|co phan|cp|mtv|mot thanh vien|hai thanh vien|tap doan|" \
              r"chi nhanh|van phong dai dien|doanh nghiep tu nhan|dntn|jsc|co\.?,? ?ltd|ltd|" \
              r"company|corporation|corp|viet nam|vietnam|hai phong)\b"


# Tên bắt đầu bằng các từ này -> không phải doanh nghiệp (thuộc lớp POI của Thảo)
NOT_BUSINESS = re.compile(
    r"^(chua|dinh|den|mieu|nha tho|giao xu|truong|tieu hoc|thcs|thpt|mam non|mau giao|"
    r"ubnd|uy ban|hoi dong|dang uy|cong an|benh vien|tram y te|gate|cong so|cong \d|"
    r"tram bien ap|tram bom|nghia trang|san giao dich viec lam)\b")


# Tên chung chung, không xác định được doanh nghiệp nào
GENERIC_NAMES = {"bai container", "xi nghiep", "khu vuc cang", "nha may", "kho", "cong ty",
                 "van phong", "xuong", "nha xuong", "bai xe", "cang", "kho hang", "bai hang",
                 "kho bai", "office", "factory", "warehouse", "company"}


def is_business(name):
    plain = strip_accents(name)
    if re.sub(r"[\s\d\-_.]+$", "", plain).strip() in GENERIC_NAMES:
        return False
    return not NOT_BUSINESS.match(plain)


def name_key(name):
    k = strip_accents(name)
    k = re.sub(LEGAL_WORDS, " ", k)
    return re.sub(r"[^a-z0-9]+", "", k)


def clean_mst(mst):
    d = re.sub(r"[^0-9]", "", mst or "")
    if len(d) == 10:
        return d
    if len(d) == 13:                       # mã chi nhánh 0201234567-001
        return f"{d[:10]}-{d[10:]}"
    return ""


def clean_row(r):
    r["ten"] = norm_space(r.get("ten")).strip(" ,.-")
    r["mst"] = clean_mst(r.get("mst"))
    r["dia_chi_goc"] = norm_space(r.get("dia_chi_goc"))
    r["nganh_nghe"] = norm_space(r.get("nganh_nghe"))
    try:
        r["lat"], r["lon"] = round(float(r["lat"]), 6), round(float(r["lon"]), 6)
    except (TypeError, ValueError, KeyError):
        r["lat"] = r["lon"] = None
    return r


def better(a, b):
    """Chọn bản ghi đầy đủ hơn khi trùng."""
    score = lambda r: (LEVEL_RANK.get(r.get("do_tin_cay", ""), 0),
                       bool(r.get("mst")), bool(r.get("dia_chi_goc")), bool(r.get("nganh_nghe")))
    return a if score(a) >= score(b) else b


def merge_fill(keep, other):
    for k in ("mst", "dia_chi_goc", "nganh_nghe"):
        if not keep.get(k) and other.get(k):
            keep[k] = other[k]
    srcs = set(keep["nguon"].split("+")) | set(other["nguon"].split("+"))
    keep["nguon"] = "+".join(sorted(srcs))
    return keep


def main():
    rows = read_csv(RAW / "osm_companies.csv") + read_csv(INTERIM / "geocoded.csv")
    print(f"Tổng số bản ghi đầu vào: {len(rows)}")
    city = load_features(BOUNDARY_CITY)
    wards = load_features(BOUNDARY_WARDS)
    if not city:
        city = load_features(BOUNDARY_CITY_OSM)
        if city:
            print(f"! Chưa có {BOUNDARY_CITY.name} của nhóm -> dùng ranh giới tạm từ OSM.")
        else:
            print("! Chưa có ranh giới nào -> kiểm tra bằng khung bao BBOX (kém chính xác)."
                  " Chạy 00_fetch_boundary.py để tải ranh giới tạm.")
    if not wards:
        print(f"! Chưa có {BOUNDARY_WARDS.name} -> chưa gán được cột phuong_xa.")

    kept, rejected = [], []
    for r in map(clean_row, rows):
        reason = ""
        if not r["ten"] or len(name_key(r["ten"])) < 2:
            reason = "thieu_ten"
        elif not is_business(r["ten"]):
            reason = "khong_phai_doanh_nghiep"
        elif r["lat"] is None:
            reason = "khong_co_toa_do"
        elif city and not any(contains(f["geometry"], r["lon"], r["lat"]) for f in city):
            reason = "ngoai_ranh_gioi"
        elif not city and not (BBOX[0] <= r["lat"] <= BBOX[2] and BBOX[1] <= r["lon"] <= BBOX[3]):
            reason = "ngoai_bbox"
        if reason:
            r["ly_do"] = reason
            rejected.append(r)
        else:
            kept.append(r)

    # --- loại trùng: 1) theo MST  2) cùng tên rút gọn & cách nhau < 300 m
    by_mst, out = {}, []
    for r in kept:
        if r["mst"]:
            if r["mst"] in by_mst:
                k = by_mst[r["mst"]]
                win = better(k, r)
                lose = r if win is k else k
                merged = merge_fill(win, lose)
                out[out.index(k)] = merged
                by_mst[r["mst"]] = merged
                lose["ly_do"] = "trung_mst"
                rejected.append(dict(lose))
                continue
            by_mst[r["mst"]] = r
        out.append(r)

    final, by_name = [], {}
    for r in out:
        key = name_key(r["ten"])
        dup = next((k for k in by_name.get(key, [])
                    if dist_m((k["lat"], k["lon"]), (r["lat"], r["lon"])) < 300), None)
        if dup:
            win = better(dup, r)
            lose = r if win is dup else dup
            merged = merge_fill(win, lose)
            final[final.index(dup)] = merged
            by_name[key][by_name[key].index(dup)] = merged
            lose["ly_do"] = "trung_ten_vi_tri"
            rejected.append(dict(lose))
            continue
        by_name.setdefault(key, []).append(r)
        final.append(r)

    # --- gán xã/phường, đánh id mới
    for i, r in enumerate(final, 1):
        r["id_nguon"] = r.get("id", "")
        r["id"] = f"DN{i:04d}"
        ft = find_feature(wards, r["lon"], r["lat"]) if wards else None
        if ft:
            props = ft.get("properties", {})
            r["phuong_xa"] = next((props[f] for f in WARD_NAME_FIELDS if props.get(f)), "")
        r.setdefault("dia_chi_chuan", "")
        if not r["dia_chi_chuan"]:
            r["dia_chi_chuan"] = r["dia_chi_goc"]

    # --- xuất file
    fields = FIELDS + ["id_nguon"]
    write_csv(PROCESSED / "doanh_nghiep_haiphong.csv", final, fields)
    write_csv(PROCESSED / "bi_loai.csv", rejected, fields + ["ly_do"])
    gj = {"type": "FeatureCollection", "features": [{
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [r["lon"], r["lat"]]},
        "properties": {k: r.get(k, "") for k in fields if k not in ("lat", "lon")},
    } for r in final]}
    with open(PROCESSED / "doanh_nghiep_haiphong.geojson", "w", encoding="utf-8") as f:
        json.dump(gj, f, ensure_ascii=False)

    # --- báo cáo
    lines = [f"Đầu vào: {len(rows)} | Hợp lệ: {len(final)} | Bị loại: {len(rejected)}",
             "", "Lý do bị loại:"]
    lines += [f"  {k}: {v}" for k, v in Counter(r["ly_do"] for r in rejected).most_common()]
    for col in ("nhom_nganh", "nguon", "geocoder", "do_tin_cay"):
        lines += ["", f"Theo {col}:"]
        lines += [f"  {k or '(trống)'}: {v}" for k, v in Counter(r.get(col, "") for r in final).most_common()]
    lines += ["", f"Có MST: {sum(1 for r in final if r['mst'])}",
              f"Đã gán xã/phường: {sum(1 for r in final if r.get('phuong_xa'))}",
              "", "Mẫu 20 điểm để kiểm tra thủ công (mở link, xem vị trí có đúng không):"]
    for r in random.Random(42).sample(final, min(20, len(final))):
        lines.append(f"  {r['id']} {r['ten'][:50]} -> https://www.openstreetmap.org/?mlat={r['lat']}&mlon={r['lon']}#map=18/{r['lat']}/{r['lon']}")
    report = "\n".join(lines)
    (PROCESSED / "bao_cao.txt").write_text(report, encoding="utf-8")
    print(report)


if __name__ == "__main__":
    main()
