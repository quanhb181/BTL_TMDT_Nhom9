"""Bước 0: Tải ranh giới TẠM của Hải Phòng từ OSM (Nominatim) để kiểm tra tọa độ.

Đã có ranh giới chính thức của Quang Anh nên bước này chỉ là dự phòng (xem common.py),
bước 3 sẽ tự ưu tiên file đó.
Chạy: python thu_thap/00_fetch_boundary.py
"""
import json

import requests

from common import BOUNDARY_CITY_OSM, OSM_RELATION_ID, USER_AGENT

r = requests.get("https://nominatim.openstreetmap.org/lookup",
                 params={"osm_ids": f"R{OSM_RELATION_ID}", "format": "json",
                         "polygon_geojson": 1},
                 headers={"User-Agent": USER_AGENT}, timeout=60)
r.raise_for_status()
item = r.json()[0]
gj = {"type": "FeatureCollection", "features": [{
    "type": "Feature", "geometry": item["geojson"],
    "properties": {"ten": item["display_name"], "nguon": f"OSM relation {OSM_RELATION_ID}"},
}]}
BOUNDARY_CITY_OSM.write_text(json.dumps(gj, ensure_ascii=False), encoding="utf-8")
print(f"Đã lưu ranh giới ({item['geojson']['type']}) -> {BOUNDARY_CITY_OSM}")
