"""Bước 1b: Lấy mọi đối tượng có tên của OSM trong 114 xã/phường từ file .osm.pbf, không cần Overpass.

Tải file: https://download.geofabrik.de/asia/vietnam-latest.osm.pbf (khoảng 340 MB, không đưa vào repo)
Chạy    : python thu_thap/01b_loc_osm_pbf.py <đường dẫn file .pbf>
Đầu ra  : raw/osm_ung_vien.csv, danh sách để chọn doanh nghiệp đưa vào raw/_dn_lon.csv
"""
import importlib
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor

import osmium

from common import BBOX, BOUNDARY_WARDS, RAW, today, write_csv

S, W, N, E = BBOX
KEYS = ("office", "industrial", "man_made", "shop", "amenity", "tourism", "power", "craft", "healthcare",
        "brand", "operator", "company", "harbour", "leisure", "aeroway", "telecom", "building", "landuse")
CONG_TY = re.compile(r"^(công ty|cty|nhà máy|xí nghiệp|tổng công ty|chi nhánh)\b", re.I)
NODE_WAY = osmium.osm.NODE | osmium.osm.WAY
COLS = ["id_nguon", "ten", "lat", "lon", "ten_xa", "dia_chi_goc", "ngay_sua_osm", "ngay_thu_thap", "tags"]


def keep(tags):
    return any(k in tags for k in KEYS) or CONG_TY.match(tags["name"])


def way_box(way):
    pts = [(n.lat, n.lon) for n in way.nodes if n.location.valid()]
    if not pts:
        return None
    lats, lons = zip(*pts)
    return min(lats), min(lons), max(lats), max(lons)


def nodes_ways(path):
    out = []
    fp = osmium.FileProcessor(path, NODE_WAY).with_locations().with_filter(osmium.filter.KeyFilter("name"))
    for o in fp:
        tags = dict(o.tags)
        if not keep(tags):
            continue
        box = (o.location.lat, o.location.lon) * 2 if o.is_node() else way_box(o)
        if box:
            out.append(("node" if o.is_node() else "way", o.id, box, str(o.timestamp)[:10], tags))
    return in_bbox(out)


def relations(path):
    rels = {}
    for o in osmium.FileProcessor(path, osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter("name")):
        tags = dict(o.tags)
        if tags.get("type") in ("multipolygon", "site") and keep(tags):
            rels[o.id] = tags, [m.ref for m in o.members if m.type == "w"], str(o.timestamp)[:10]
    need = {w for r in rels.values() for w in r[1]}
    fp = osmium.FileProcessor(path, NODE_WAY).with_locations()
    fp = fp.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.IdFilter(need))
    boxes = {o.id: way_box(o) for o in fp}
    out = []
    for i, (tags, members, edited) in rels.items():
        b = [boxes[m] for m in members if boxes.get(m)]
        if b:
            lo_lat, lo_lon, hi_lat, hi_lon = zip(*b)
            out.append(("relation", i, (min(lo_lat), min(lo_lon), max(hi_lat), max(hi_lon)), edited, tags))
    return in_bbox(out)


def in_bbox(items):
    out = []
    for kind, i, (a, b, c, d), edited, tags in items:
        lat, lon = (a + c) / 2, (b + d) / 2
        if S < lat < N and W < lon < E:
            out.append((kind, i, lat, lon, edited, tags))
    return out


def address(tags):
    street = " ".join(x for x in (tags.get("addr:housenumber"), tags.get("addr:street")) if x)
    return street if tags.get("addr:street") else tags.get("addr:full") or street


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    geo = importlib.import_module("03_clean_export")
    wards = geo.load_features(BOUNDARY_WARDS)
    with ProcessPoolExecutor(2) as pool:
        jobs = [pool.submit(f, sys.argv[1]) for f in (nodes_ways, relations)]
        items = [x for j in jobs for x in j.result()]
    rows = []
    for kind, i, lat, lon, edited, tags in items:
        ward = geo.find_feature(wards, lon, lat)
        if ward:
            rows.append({"id_nguon": f"osm/{kind}/{i}", "ten": tags["name"], "lat": round(lat, 6),
                         "lon": round(lon, 6), "ten_xa": ward["properties"]["ten_don_vi"],
                         "dia_chi_goc": address(tags), "ngay_sua_osm": edited, "ngay_thu_thap": today(),
                         "tags": json.dumps({k: v for k, v in tags.items() if k in KEYS}, ensure_ascii=False)})
    rows.sort(key=lambda r: r["id_nguon"])
    write_csv(RAW / "osm_ung_vien.csv", rows, COLS)
    print(f"{len(items)} đối tượng trong khung bao, {len(rows)} nằm trong 114 xã/phường")


if __name__ == "__main__":
    main()
