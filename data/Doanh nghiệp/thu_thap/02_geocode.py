"""Bước 2: Chuyển địa chỉ -> tọa độ hàng loạt (WeMap, dự phòng Nominatim).

Đọc mọi file CSV trong raw/ (trừ osm_companies.csv), dòng nào
chưa có lat/lon thì geocode. Kết quả được cache để chạy lại không tốn API.

Chạy (PowerShell):
    $env:WEMAP_API_KEY = "key-cua-nhom"
    python thu_thap/02_geocode.py            # geocode tất cả
    python thu_thap/02_geocode.py --limit 20 # chạy thử 20 dòng
    python thu_thap/02_geocode.py --no-wemap # chỉ dùng Nominatim
Kết quả: interim/geocoded.csv
"""
import argparse
import re
import time

import requests

from common import (BBOX, CACHE, INTERIM, RAW, USER_AGENT, WEMAP_GEOCODE_URL,
                    WEMAP_KEY, classify, load_json, norm_space, read_csv,
                    save_json, strip_accents, today, write_csv)

CACHE_FILE = CACHE / "geocode_cache.json"

ABBR = [
    (r"\bP\.\s*", "Phường "), (r"\bQ\.\s*", "Quận "), (r"\bTP\.\s*", "Thành phố "),
    (r"\bTx\.\s*", "Thị xã "), (r"\bTT\.\s*", "Thị trấn "), (r"\bH\.\s*", "Huyện "),
    (r"\bX\.\s*", "Xã "), (r"\bĐ\.\s*", "Đường "), (r"\bKCN\b", "Khu công nghiệp"),
    (r"\bKKT\b", "Khu kinh tế"), (r"\bKĐT\b", "Khu đô thị"), (r"\bHP\b", "Hải Phòng"),
]
# Bỏ phần tầng/phòng/lô... vì geocoder không hiểu
#  (chỉ bỏ cả đoạn khi đoạn đó BẮT ĐẦU bằng các từ này, để không xóa nhầm "Hải Phòng")
NOISE = re.compile(r"(?:^|(?<=,))\s*(?:tầng|lầu|phòng|tòa nhà|toà nhà)\s+[^,]*,?", re.I)


def normalize_address(addr):
    a = norm_space(addr)
    for pat, rep in ABBR:
        a = re.sub(pat, rep, a)
    a = NOISE.sub("", a)
    a = norm_space(a.strip(" ,"))
    plain = strip_accents(a)
    if "hai phong" not in plain and "hai duong" not in plain:
        a += ", Hải Phòng"
    if "viet nam" not in plain:
        a += ", Việt Nam"
    return a


ZONE_ONLY = re.compile(r"^\s*(khu công nghiệp|kcn|khu phi thuế quan|khu kinh tế|cụm công nghiệp)"
                       r"[^,]*,\s*(thành phố\s+)?hải phòng\s*$", re.I)
ADMIN_PREFIX = re.compile(r"^(phường|quận|huyện|xã|thị trấn|thị xã|thành phố|tp)\s+", re.I)


def candidates(addr, name=""):
    """Các cách viết truy vấn khác nhau; thử hết và chọn kết quả chính xác nhất."""
    parts = [p.strip() for p in addr.split(",") if p.strip()]
    out = [addr]
    if parts and re.match(r"^(số\s*)?\d", parts[0], re.I):   # bỏ số nhà
        parts = parts[1:]
        out.append(", ".join(parts))
    # bỏ chữ "Phường/Quận/Huyện..." (OSM thường lưu tên trần, vd "Máy Tơ, Ngô Quyền")
    bare = [ADMIN_PREFIX.sub("", p) for p in parts]
    out.append(", ".join(bare))
    if name:                                                  # tìm theo tên công ty
        out.append(f"{name}, Hải Phòng")
    return list(dict.fromkeys(q for q in out if q))


def in_bbox(lat, lon):
    s, w, n, e = BBOX
    return s <= lat <= n and w <= lon <= e


# ---------------------------------------------------------------- geocoders
def wemap(q):
    r = requests.get(WEMAP_GEOCODE_URL, params={"text": q, "key": WEMAP_KEY, "size": 1},
                     timeout=20, headers={"User-Agent": USER_AGENT})
    r.raise_for_status()
    feats = r.json().get("features") or []
    if not feats:
        return None
    lon, lat = feats[0]["geometry"]["coordinates"][:2]
    layer = feats[0].get("properties", {}).get("layer", "")
    level = ("cao" if layer in ("venue", "address") else
             "trung_binh" if layer == "street" else "thap")
    return {"lat": lat, "lon": lon, "geocoder": "wemap", "do_tin_cay": level}


_last_nominatim = [0.0]
# Kết quả chỉ khớp đến cấp hành chính -> điểm nằm giữa xã/phường, độ tin cậy thấp
ADMIN_TYPES = {"city", "town", "village", "hamlet", "suburb", "quarter", "neighbourhood",
               "municipality", "county", "district", "state", "province", "postcode",
               "administrative", "region", "island", "isolated_dwelling"}
RANK = {"cao": 3, "trung_binh": 2, "thap": 1}


def nominatim(q):
    wait = 1.1 - (time.time() - _last_nominatim[0])   # giới hạn 1 request/giây
    if wait > 0:
        time.sleep(wait)
    _last_nominatim[0] = time.time()
    r = requests.get("https://nominatim.openstreetmap.org/search",
                     params={"q": q, "format": "jsonv2", "limit": 1, "countrycodes": "vn"},
                     timeout=20, headers={"User-Agent": USER_AGENT})
    r.raise_for_status()
    js = r.json()
    if not js:
        return None
    h = js[0]
    kind = h.get("addresstype") or h.get("type", "")
    level = ("thap" if kind in ADMIN_TYPES
             else "trung_binh" if kind in ("road", "street", "residential", "construction")
             else "cao")
    return {"lat": float(h["lat"]), "lon": float(h["lon"]),
            "geocoder": "nominatim", "do_tin_cay": level}


def geocode(addr, cache, use_wemap, name="", name_first=False):
    services = ([wemap] if use_wemap and WEMAP_KEY else []) + [nominatim]
    best = None
    qs = candidates(addr, name)
    if name_first and name:          # địa chỉ chỉ có tên KCN: thử tìm đúng nhà máy trước
        qs = [qs[-1]] + qs[:-1]
    for q in qs:
        for svc in services:
            key = f"{svc.__name__}|{q}"
            if key not in cache:
                try:
                    cache[key] = svc(q)
                except Exception as exc:
                    print(f"    {svc.__name__} lỗi: {exc}")
                    continue          # không cache lỗi mạng, lần sau thử lại
            res = cache[key]
            if res and in_bbox(res["lat"], res["lon"]):
                if not best or RANK[res["do_tin_cay"]] > RANK[best["do_tin_cay"]]:
                    best = dict(res, truy_van=q)
                if best["do_tin_cay"] == "cao":
                    return best
    return best


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0, help="chỉ geocode N dòng (chạy thử)")
    ap.add_argument("--no-wemap", action="store_true")
    args = ap.parse_args()
    if not args.no_wemap and not WEMAP_KEY:
        print("! Chưa đặt WEMAP_API_KEY -> chỉ dùng Nominatim.")

    cache = load_json(CACHE_FILE, {})
    rows, done = [], 0
    for path in sorted(RAW.glob("*.csv")):
        if path.name in ("osm_companies.csv",) or path.name.startswith("_"):
            continue
        src = read_csv(path)
        print(f"{path.name}: {len(src)} dòng")
        for i, r in enumerate(src):
            r["nguon"] = r.get("nguon") or path.stem
            r["id"] = r.get("id") or f"{path.stem}/{i + 1}"
            r["ngay_thu_thap"] = r.get("ngay_thu_thap") or today()
            r["nhom_nganh"] = r.get("nhom_nganh") or classify(r.get("ten"), r.get("nganh_nghe"))
            if r.get("lat") and r.get("lon"):          # đã có tọa độ (nhập tay)
                r.setdefault("geocoder", "thu_cong")
                r["geocoder"] = r["geocoder"] or "thu_cong"
                r["do_tin_cay"] = r.get("do_tin_cay") or "cao"
            elif r.get("dia_chi_goc") and (not args.limit or done < args.limit):
                r["dia_chi_chuan"] = normalize_address(r["dia_chi_goc"])
                res = geocode(r["dia_chi_chuan"], cache, not args.no_wemap, r.get("ten", ""),
                              name_first=bool(ZONE_ONLY.match(r["dia_chi_goc"])))
                done += 1
                # Địa chỉ chỉ có tên KCN -> điểm nằm giữa KCN, không phải đúng nhà máy
                if (res and ZONE_ONLY.match(r["dia_chi_goc"])
                        and not res["truy_van"].startswith(r.get("ten", "\0"))
                        and res["do_tin_cay"] == "cao"):
                    res["do_tin_cay"] = "trung_binh"
                if res:
                    r.update(res)
                    r["lat"], r["lon"] = round(res["lat"], 6), round(res["lon"], 6)
                status = f"{r.get('lat')},{r.get('lon')} ({r.get('do_tin_cay')})" if res else "KHÔNG TÌM THẤY"
                print(f"  [{done}] {r['ten'][:45]:45} -> {status}")
                if done % 20 == 0:
                    save_json(CACHE_FILE, cache)
            rows.append(r)
    save_json(CACHE_FILE, cache)

    out = INTERIM / "geocoded.csv"
    write_csv(out, rows)
    ok = sum(1 for r in rows if r.get("lat"))
    print(f"\nCó tọa độ: {ok}/{len(rows)} -> {out}")


if __name__ == "__main__":
    main()
