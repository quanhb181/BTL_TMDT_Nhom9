#!/usr/bin/env python3
"""Thu thập giao thông và POI Hải Phòng từ OpenStreetMap/Geofabrik."""

import argparse
import hashlib
import json
import math
import os
import sys
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import osmium
from shapely import make_valid, prepare, wkb
from shapely.geometry import LineString, MultiLineString, Point, Polygon, mapping, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

HERE = Path(__file__).resolve().parent
BOUNDARY = HERE.parent / "Địa giới hành chính và dân số"
CITY_FILE = BOUNDARY / "01_thanh_pho.geojson"
COMMUNE_FILE = BOUNDARY / "02_cap_xa.geojson"
ROAD_FILE = HERE / "04_giao_thong.geojson"
POI_FILE = HERE / "05_poi.geojson"
REPORT_FILE = HERE / "bao_cao_thu_thap.json"
PBF_URL = "https://download.geofabrik.de/asia/vietnam/vietnam-latest.osm.pbf"
PBF_CACHE = HERE / ".cache" / "vietnam-latest.osm.pbf"
ATTRIBUTION = "© OpenStreetMap contributors"
LICENSE = "ODbL 1.0"

# Giữ tag gốc để Cường có thể tạo bộ lọc, đồng thời cung cấp nhóm tiếng Việt.
ROAD_CLASSES = {
    "cao_toc": {"motorway", "motorway_link"},
    "truc_chinh": {"trunk", "trunk_link", "primary", "primary_link"},
    "truc_phu": {"secondary", "secondary_link", "tertiary", "tertiary_link"},
    "dia_phuong": {"unclassified", "residential", "living_street", "service", "road"},
    "duong_nong_thon": {"track"},
    "di_bo_xe_dap": {"pedestrian", "footway", "cycleway", "path", "steps", "bridleway"},
}
ROAD_GROUP = {kind: group for group, kinds in ROAD_CLASSES.items() for kind in kinds}
RAIL_TYPES = {"rail", "narrow_gauge", "light_rail", "subway", "tram"}

AMENITY_GROUPS = {
    "giao_duc": {"school", "college", "university", "kindergarten", "library", "language_school",
                 "music_school", "driving_school", "training"},
    "y_te": {"hospital", "clinic", "doctors", "dentist", "pharmacy", "nursing_home"},
    "an_uong": {"restaurant", "cafe", "fast_food", "food_court", "bar", "pub", "ice_cream", "biergarten"},
    "mua_sam": {"marketplace"},
    "du_lich": {"theatre", "cinema", "arts_centre"},
    "giao_thong": {"bus_station", "ferry_terminal", "taxi", "fuel", "charging_station",
                    "parking", "bicycle_parking", "car_rental", "bicycle_rental"},
    "dich_vu": {"bank", "atm", "post_office", "police", "fire_station", "townhall", "toilets",
                 "social_facility", "courthouse", "community_centre", "place_of_worship", "veterinary"},
}
AMENITY_GROUP = {kind: group for group, kinds in AMENITY_GROUPS.items() for kind in kinds}
TOURISM_TYPES = {"hotel", "guest_house", "hostel", "motel", "apartment", "resort", "attraction",
                 "museum", "gallery", "viewpoint", "zoo", "theme_park", "camp_site", "caravan_site",
                 "aquarium", "information", "picnic_site", "chalet", "artwork"}
LEISURE_TYPES = {"park", "garden", "playground", "sports_centre", "stadium", "swimming_pool",
                 "fitness_centre", "nature_reserve", "water_park"}
PUBLIC_TRANSPORT = {"station", "platform", "stop_position"}
RAIL_POI = {"station", "halt", "tram_stop", "subway_entrance"}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write_json(path, obj):
    temp = path.with_name(path.name + ".tmp")
    try:
        with temp.open("w", encoding="utf-8", newline="\n") as out:
            json.dump(obj, out, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            out.write("\n")
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as fp:
        for chunk in iter(lambda: fp.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def osm_path(path):
    try:
        return os.path.relpath(path)
    except ValueError:
        return str(path)


def check_pbf_header(path):
    # Giải phóng Reader trước khi Windows đổi tên tệp tải về.
    with osmium.io.Reader(osmium.io.File(osm_path(path), "pbf")) as reader:
        reader.header()


def download_pbf(path, refresh=False):
    if path.is_file() and not refresh:
        print("Dùng tệp đã tải:", path.name, flush=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    print("Đang tải dữ liệu OSM Việt Nam (vài trăm MB)...", flush=True)
    try:
        request = urllib.request.Request(PBF_URL, headers={"User-Agent": "HaiPhong-MarketResearch/1.0"})
        with urllib.request.urlopen(request, timeout=120) as response, temp.open("wb") as out:
            expected = response.headers.get("Content-Length")
            count = 0
            last_notice = 0
            while chunk := response.read(1024 * 1024):
                out.write(chunk)
                count += len(chunk)
                if count - last_notice >= 50 * 1024 * 1024:
                    print(f"  Đã tải {count / 1024**2:.0f} MiB", flush=True)
                    last_notice = count
            if expected and count != int(expected):
                raise RuntimeError("Tệp tải về không đủ dung lượng.")
        # Chỉ ghi đè cache sau khi đọc được header PBF.
        check_pbf_header(temp)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def road_type(tags):
    kind = tags.get("highway")
    if kind in ROAD_GROUP and tags.get("area") != "yes":
        return "duong_bo", ROAD_GROUP[kind], kind
    kind = tags.get("railway")
    if kind in RAIL_TYPES:
        return "duong_sat", "duong_sat", kind
    if tags.get("route") == "ferry":
        return "duong_thuy", "pha", "ferry"
    return None


INACTIVE = {"no", "vacant", "disused", "abandoned", "closed", "proposed", "construction", "demolished", "removed"}


# Chỉ mở rộng ngoài danh mục chính cho ID đã đối soát, nếu tag vẫn khớp.
REVIEWED = {
    "node/4571357790": ("amenity", "shelter"),
    "way/1594989187": ("craft", "handicraft"),
}


def poi_type(tags, source_id=None):
    if any(normalize(tags.get(k)) == "yes" for k in ("closed", "disused", "abandoned", "demolished")):
        return None
    amenity = tags.get("amenity")
    if amenity in AMENITY_GROUP:
        return AMENITY_GROUP[amenity], amenity
    # healthcare và shop có tập tag mở; không chấp nhận giá trị chỉ việc đóng cửa.
    kind = tags.get("healthcare")
    if kind and normalize(kind) not in INACTIVE:
        return "y_te", kind
    kind = tags.get("shop")
    if kind and normalize(kind) not in INACTIVE:
        return "mua_sam", kind
    kind = tags.get("tourism")
    if kind in TOURISM_TYPES:
        return "du_lich", kind
    kind = tags.get("leisure")
    if kind in LEISURE_TYPES:
        return "du_lich", kind
    if tags.get("historic") and normalize(tags["historic"]) not in INACTIVE | {"yes"}:
        return "du_lich", tags["historic"]
    if tags.get("highway") == "bus_stop":
        return "giao_thong", "bus_stop"
    kind = tags.get("railway")
    if kind in RAIL_POI:
        return "giao_thong", kind
    kind = tags.get("public_transport")
    if kind in PUBLIC_TRANSPORT:
        return "giao_thong", kind
    kind = tags.get("aeroway")
    if kind in {"aerodrome", "terminal", "helipad"}:
        return "giao_thong", kind
    if source_id in REVIEWED:
        key, value = REVIEWED[source_id]
        if tags.get(key) == value:
            return "dich_vu", value
    return None


def valid_coord(lon, lat):
    return math.isfinite(lon) and math.isfinite(lat) and -180 <= lon <= 180 and -90 <= lat <= 90


def coords_from_way(way):
    coords = []
    for node in way.nodes:
        if not node.location.valid():
            return None
        xy = (node.location.lon, node.location.lat)
        if not valid_coord(*xy):
            return None
        if not coords or xy != coords[-1]:
            coords.append(xy)
    return coords if len(coords) >= 2 else None


def line_parts(geom):
    if geom.is_empty:
        return []
    if geom.geom_type == "LineString":
        return [geom] if geom.length > 0 else []
    if geom.geom_type in {"MultiLineString", "GeometryCollection"}:
        return [part for child in geom.geoms for part in line_parts(child)]
    return []


def length_m(geom):
    total = 0.0
    for line in line_parts(geom):
        coords = list(line.coords)
        for (x1, y1), (x2, y2) in zip(coords, coords[1:]):
            dlon, dlat = math.radians(x2 - x1), math.radians(y2 - y1)
            a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(y1)) * math.cos(math.radians(y2)) * math.sin(dlon / 2) ** 2
            total += 6371008.8 * 2 * math.asin(min(1.0, math.sqrt(a)))
    return round(total, 2)


def normalize(text):
    return " ".join((text or "").casefold().split())


def address(tags):
    parts = [
        " ".join(filter(None, [tags.get("addr:housenumber"), tags.get("addr:street")])) or None,
        tags.get("addr:suburb"),
        tags.get("addr:city"),
    ]
    return tags.get("addr:full") or ", ".join(dict.fromkeys(p for p in parts if p)) or None


def feature(osm_type, osm_id, geom, properties):
    return {
        "type": "Feature",
        "id": f"{osm_type}/{osm_id}",
        "bbox": list(geom.bounds),
        "geometry": mapping(geom),
        "properties": {
            "ma_tp": "31",
            "osm_type": osm_type,
            "osm_id": osm_id,
            "nguon": "OpenStreetMap / Geofabrik",
            **properties,
        },
    }


def feature_collection(features):
    bbox = None
    if features:
        bounds = [f["bbox"] for f in features]
        bbox = [min(b[0] for b in bounds), min(b[1] for b in bounds),
                max(b[2] for b in bounds), max(b[3] for b in bounds)]
    result = {"type": "FeatureCollection", "features": features}
    if bbox:
        result["bbox"] = bbox
    return result


def load_boundaries():
    city_features = read_json(CITY_FILE)["features"]
    city = unary_union([make_valid(shape(f["geometry"])) for f in city_features])
    if city.is_empty or city.geom_type not in {"Polygon", "MultiPolygon"}:
        raise RuntimeError("Địa giới thành phố không phải vùng hợp lệ.")
    prepare(city)
    communes = read_json(COMMUNE_FILE)["features"]
    properties = [f["properties"] for f in communes]
    tree = STRtree([make_valid(shape(f["geometry"])) for f in communes])
    return city, tree, properties


class Collector(osmium.SimpleHandler):
    def __init__(self, city, commune_tree, commune_props):
        super().__init__()
        self.city = city
        self.bounds = city.bounds
        self.tree = commune_tree
        self.commune_props = commune_props
        self.roads = {}
        self.pois = {}
        self.counts = Counter()
        self.factory = osmium.geom.WKBFactory()

    def commune(self, point):
        matches = [self.commune_props[int(i)] for i in self.tree.query(point, predicate="covered_by")]
        # Nếu điểm ở ranh giới chung, chọn mã nhỏ nhất để kết quả ổn định.
        return min(matches, key=lambda p: p["ma_xa"]) if matches else {}

    def add_poi(self, osm_type, osm_id, geom, tags, classification):
        if geom.is_empty or not self.city.intersects(geom):
            return
        if not geom.is_valid:
            geom = make_valid(geom)
        # Đại diện cho way/relation bằng một điểm nằm bên trong phần thuộc Hải Phòng.
        geom = geom if self.city.covers(geom) else self.city.intersection(geom)
        if geom.is_empty:
            return
        point = geom if geom.geom_type == "Point" else geom.representative_point()
        if point.is_empty or not valid_coord(point.x, point.y) or not self.city.covers(point):
            self.counts["poi_khong_hop_le"] += 1
            return
        nhom, loai = classification
        commune = self.commune(point)
        f = feature(osm_type, osm_id, point, {
            "ma_xa": commune.get("ma_xa"), "ten_xa": commune.get("ten_don_vi"),
            "ten": tags.get("name:vi") or tags.get("name"),
            "nhom": nhom, "loai": loai, "dia_chi": address(tags),
            "longitude": point.x, "latitude": point.y,
        })
        if loai in {"platform", "stop_position"}:
            for key in ("local_ref", "ref"):
                if tags.get(key):
                    f["properties"][key] = tags[key]
        self.pois[f["id"]] = f

    def add_road(self, way_id, geom, tags, classification):
        if not self.city.intersects(geom):
            return
        clipped = geom if self.city.covers(geom) else self.city.intersection(geom)
        parts = line_parts(clipped)
        if not parts:
            return
        result = parts[0] if len(parts) == 1 else MultiLineString(parts)
        if not result.is_valid:
            self.counts["duong_khong_hop_le"] += 1
            return
        nhom, nhom_duong, loai = classification
        f = feature("way", way_id, result, {
            "ten": tags.get("name:vi") or tags.get("name"), "nhom": nhom,
            "nhom_duong": nhom_duong, "loai_duong": loai, "ma_tuyen": tags.get("ref"),
            "chieu_dai_m": length_m(result), "be_mat": tags.get("surface"),
            "so_lan": tags.get("lanes"), "mot_chieu": tags.get("oneway"),
            "toc_do_toi_da": tags.get("maxspeed"),
        })
        self.roads[f["id"]] = f

    def node(self, node):
        if not node.location.valid():
            return
        lon, lat = node.location.lon, node.location.lat
        w, s, e, n = self.bounds
        if not (w <= lon <= e and s <= lat <= n and valid_coord(lon, lat)):
            return
        tags = dict(node.tags)
        classification = poi_type(tags, f"node/{node.id}")
        if classification:
            self.add_poi("node", node.id, Point(lon, lat), tags, classification)

    def way(self, way):
        tags = dict(way.tags)
        road, poi = road_type(tags), poi_type(tags, f"way/{way.id}")
        if not road and not poi:
            return
        coords = coords_from_way(way)
        if not coords:
            self.counts["way_thieu_toa_do"] += 1
            return
        w, s, e, n = self.bounds
        xs, ys = zip(*coords)
        if max(xs) < w or min(xs) > e or max(ys) < s or min(ys) > n:
            return
        line = LineString(coords)
        if road:
            self.add_road(way.id, line, tags, road)
        if poi:
            geom = line
            if len(coords) >= 4 and coords[0] == coords[-1] and tags.get("area") != "no":
                geom = Polygon(coords)
                if not geom.is_valid:
                    geom = make_valid(geom)
            self.add_poi("way", way.id, geom, tags, poi)

    def area(self, area):
        # Way đã xử lý ở callback phía trên; chỉ bổ sung relation đa giác.
        if area.from_way():
            return
        tags = dict(area.tags)
        classification = poi_type(tags)
        if not classification:
            return
        try:
            geom = wkb.loads(self.factory.create_multipolygon(area), hex=True)
        except (RuntimeError, ValueError):
            self.counts["relation_khong_hop_le"] += 1
            return
        self.add_poi("relation", area.orig_id(), geom, tags, classification)

    def cleaned_pois(self, decisions, evidence):
        kept, audit = apply_reviews(self.pois, decisions, evidence)
        # Thứ tự bàn giao ban đầu, sau đó là hai điểm bổ sung đã rà soát.
        order = {"node": 0, "way": 1, "relation": 2}
        def sort_key(f):
            p = f["properties"]
            return (f["id"] in REVIEWED, order[p["osm_type"]], p["osm_id"])
        return sorted(kept.values(), key=sort_key), audit

    def cleaned_roads(self):
        # ID OSM duy nhất. Loại bỏ bản ghi hình học trùng hoàn toàn và cùng
        # thuộc tính nghiệp vụ, không gộp hai đoạn đường/song hành khác nhau.
        seen = set()
        unique = []
        for f in sorted(self.roads.values(), key=lambda f: f["properties"]["osm_id"]):
            p = f["properties"]
            key = (shape(f["geometry"]).normalize().wkb, p["nhom"], p["loai_duong"],
                   normalize(p["ten"]), p["ma_tuyen"], p["mot_chieu"])
            if key in seen:
                self.counts["duong_trung_hinh_hoc"] += 1
                continue
            seen.add(key)
            unique.append(f)
        return unique


REVIEW_FILE = HERE / "quyet_dinh_ra_soat.json"


def source_evidence(pbf, ids):
    """Đọc lại thành viên, tag và tọa độ node của đúng các ID cần rà soát."""
    numbers = {int(key.split("/")[1]) for key in ids}
    result = {}
    for obj in osmium.FileProcessor(osm_path(pbf)).with_filter(osmium.filter.IdFilter(numbers)):
        kind = {"w": "way", "r": "relation", "n": "node"}[obj.type_str()]
        key = f"{kind}/{obj.id}"
        if key not in ids:
            continue
        item = {"version": obj.version, "tags": dict(obj.tags)}
        if obj.is_node():
            item["xy"] = [obj.location.lon, obj.location.lat]
        elif obj.is_way():
            item["nodes"] = [n.ref for n in obj.nodes]
        else:
            item["members"] = [[m.type, m.ref, m.role] for m in obj.members]
        result[key] = item
    return result


def apply_reviews(pois, decisions, evidence):
    kept = pois.copy()
    audit = {"da_ap_dung": [], "cho_xac_minh": [], "can_ra_soat_lai": []}
    for rule in decisions:
        first, second = rule["giu"], rule["tach"]
        expected = rule["nguon"]
        if rule["xu_ly"] not in ("cung_doi_tuong", "tam_tach") or first == second:
            raise ValueError("Quyết định POI không hợp lệ")
        matches = all(key in expected and key in pois for key in (first, second))
        matches = matches and all(evidence.get(k) == v for k, v in expected.items())
        if matches:
            for key in (first, second):
                f = pois[key]
                p = f["properties"]
                if (normalize(p["ten"]) != normalize(rule["ten"]) or
                        p["loai"] != rule["loai"] or p["nhom"] != "du_lich" or
                        p["ma_xa"] != rule["ma_xa"] or
                        list(f["geometry"]["coordinates"]) != rule["xy"]):
                    matches = False
                    break
        if not matches:
            audit["can_ra_soat_lai"].append(second)
            continue
        removed = kept.pop(second)
        audit["da_ap_dung"].append({"giu": first, "tach": second, "xu_ly": rule["xu_ly"],
                                    "can_cu": rule["can_cu"]})
        if rule["xu_ly"] == "tam_tach":
            audit["cho_xac_minh"].append(removed)
    return kept, audit


def verify(features, city, allowed_types, communes=None):
    if not features:
        raise RuntimeError("Lớp dữ liệu rỗng; không ghi đè kết quả.")
    ids = set()
    tolerant_city = city.buffer(1e-9)
    prepare(tolerant_city)
    for f in features:
        geom = shape(f["geometry"])
        if f["id"] in ids:
            raise RuntimeError(f"ID trùng: {f['id']}")
        ids.add(f["id"])
        if geom.geom_type not in allowed_types or not geom.is_valid or geom.is_empty:
            raise RuntimeError(f"Hình học lỗi: {f['id']}")
        # Sai số rất nhỏ tại giao điểm đường biên do tính toán dấu phẩy động.
        if not city.covers(geom) and not tolerant_city.covers(geom):
            raise RuntimeError(f"Ngoài phạm vi Hải Phòng: {f['id']}")
        if not all(math.isfinite(x) for x in geom.bounds) or list(geom.bounds) != f.get("bbox"):
            raise RuntimeError(f"Tọa độ lỗi: {f['id']}")
        if f["properties"].get("ma_tp") != "31":
            raise RuntimeError(f"Mã tỉnh sai: {f['id']}")
        if geom.geom_type == "Point":
            props = f["properties"]
            if not valid_coord(geom.x, geom.y) or (geom.x, geom.y) != (props["longitude"], props["latitude"]):
                raise RuntimeError(f"Giá trị kinh/vĩ độ sai: {f['id']}")
            code = props.get("ma_xa")
            if not code or not communes or code not in communes:
                raise RuntimeError(f"Invalid ma_xa: {f['id']}")
            name, polygon = communes[code]
            if not name or props.get("ten_xa") != name:
                raise RuntimeError(f"Invalid ten_xa: {f['id']}")
            if not polygon.covers(geom):
                raise RuntimeError(f"Point outside ma_xa: {f['id']}")
        elif not math.isfinite(f["properties"]["chieu_dai_m"]) or f["properties"]["chieu_dai_m"] <= 0:
            raise RuntimeError(f"Chiều dài sai: {f['id']}")


def commune_index(tree, props):
    index = {p["ma_xa"]: (p["ten_don_vi"], tree.geometries[i]) for i, p in enumerate(props)}
    if len(index) != 114 or len(index) != len(props):
        raise RuntimeError("Expected 114 unique communes")
    for _, polygon in index.values():
        prepare(polygon)
    return index


def missing(features, fields):
    result = {}
    for field in fields:
        count = sum(f["properties"].get(field) in (None, "") for f in features)
        result[field] = {"so_thieu": count, "ty_le_pct": round(100 * count / len(features), 2)}
    return result


def suspect_pairs(pois):
    points = [shape(f["geometry"]) for f in pois]
    tree = STRtree(points)
    pairs = []
    for i, point in enumerate(points):
        a = pois[i]["properties"]
        if not normalize(a["ten"]):
            continue
        # Giữ ngưỡng theo độ của lần rà soát đầu tiên, báo khoảng cách theo mét.
        for j in sorted(tree.query(point.buffer(0.00025).envelope)):
            b = pois[j]["properties"]
            if j <= i or point.distance(points[j]) > 0.00025:
                continue
            if normalize(a["ten"]) != normalize(b["ten"]) or a["loai"] != b["loai"]:
                continue
            reason = {
                "stop_position": "Cần đối chiếu đường ray, tuyến và hướng dừng",
                "platform": "Cần đối chiếu số sân ga và đường ray",
                "bus_stop": "Cần kiểm tra chiều tuyến và hai bên đường",
                "bus_station": "Cần phân biệt điểm đón với khuôn viên bến",
                "school": "Cần đối chiếu khuôn viên và các phân hiệu",
                "attraction": "Cần phân biệt lối vào với điểm tham quan",
            }.get(a["loai"], "Cần xác minh địa chỉ và cơ sở kinh doanh")
            ref = {"platform": "ref", "stop_position": "local_ref"}.get(a["loai"])
            distinct = ref and a.get(ref) and b.get(ref) and set(a[ref].split(";")).isdisjoint(b[ref].split(";"))
            pairs.append({
                "ten": a["ten"], "loai": a["loai"],
                "khoang_cach_m": length_m(LineString([point, points[j]])),
                "trang_thai": "khac_ma_osm" if distinct else "chua_xac_minh",
                "can_doi_chieu": f"Khác {ref} theo OSM" if distinct else reason,
                "doi_tuong": [{"id": pois[k]["id"], "url": "https://www.openstreetmap.org/" + pois[k]["id"],
                               "toa_do": list(points[k].coords[0]), "dia_chi": pois[k]["properties"]["dia_chi"],
                               "ma_xa": pois[k]["properties"]["ma_xa"],
                               "ma_diem": pois[k]["properties"].get(ref)} for k in (i, j)],
            })
    return pairs


def export_audit(roads, pois, codes, report):
    by_code = {code: [] for code in codes}
    for f in pois:
        by_code[f["properties"]["ma_xa"]].append(f)
    coverage = []
    for code, items in sorted(by_code.items()):
        coverage.append({"ma_xa": code, "ten_xa": codes[code][0], "so_poi": len(items),
                         "nhom": dict(Counter(f["properties"]["nhom"] for f in items)),
                         "thieu": missing(items, ("ten", "dia_chi")) if items else None})
    pairs = suspect_pairs(pois)
    overview = [f for f in roads if f["properties"]["nhom_duong"] in
                {"cao_toc", "truc_chinh", "truc_phu", "duong_sat", "pha"}]
    if not overview:
        raise RuntimeError("Lớp tổng quan rỗng")
    web = HERE / "04_giao_thong_web.geojson"
    write_json(web, feature_collection(overview))
    unresolved = [p for p in pairs if p["trang_thai"] == "chua_xac_minh"]
    write_json(HERE / "poi_nghi_trung.json", unresolved)
    report.update({
        "so_doan_giao_thong": len(roads),
        "nhom_giao_thong": dict(sorted(Counter(f["properties"]["nhom"] for f in roads).items())),
        "phan_loai_duong": dict(sorted(Counter(f["properties"]["nhom_duong"] for f in roads).items())),
        "tong_chieu_dai_m": round(sum(f["properties"]["chieu_dai_m"] for f in roads), 2),
        "so_poi": len(pois), "poi_co_ten": sum(bool(f["properties"]["ten"]) for f in pois),
        "poi_chua_co_ma_xa": 0, "nhom_poi": dict(sorted(Counter(f["properties"]["nhom"] for f in pois).items())),
        "kiem_tra": "Đạt hình học, ID, tọa độ, phạm vi và mã, tên, polygon cấp xã của POI",
        "do_phu_poi": {"tong_don_vi": len(codes), "co_poi": sum(bool(v) for v in by_code.values()),
                       "ty_le_pct": round(100 * sum(bool(v) for v in by_code.values()) / len(codes), 2),
                       "tu_1_den_5": sum(1 <= len(v) <= 5 for v in by_code.values()),
                       "chi_tiet": coverage},
        "thieu_poi": missing(pois, ("ten", "dia_chi", "ma_xa", "ten_xa")),
        "thieu_ca_ten_va_dia_chi": sum(not f["properties"]["ten"] and not f["properties"]["dia_chi"] for f in pois),
        "thieu_giao_thong": missing(roads, ("ten", "ma_tuyen", "be_mat", "so_lan", "mot_chieu", "toc_do_toi_da")),
        "cap_ra_soat": len(pairs), "cap_nghi_trung": len(unresolved),
        "cap_khac_ma": [p for p in pairs if p["trang_thai"] == "khac_ma_osm"],
        "phan_loai_nghi_trung": dict(Counter(p["loai"] for p in unresolved)),
        "web": {"tep": web.name, "so_doan": len(overview), "bytes": web.stat().st_size},
        "sha256_geojson": {p.name: sha256_file(p) for p in (ROAD_FILE, POI_FILE, web)},
    })
    write_json(REPORT_FILE, report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pbf", type=Path, help="Đọc tệp OSM PBF có sẵn, không tải qua mạng.")
    parser.add_argument("--cap-nhat", action="store_true", help="Tải lại bản PBF mới nhất.")
    parser.add_argument("--kiem-tra", action="store_true", help="Kiểm tra hai GeoJSON đã tạo, không thu thập lại.")
    parser.add_argument("--bao-cao", action="store_true", help="Audit local layers and export derived files")
    args = parser.parse_args()
    if (args.bao_cao or args.kiem_tra) and (args.pbf or args.cap_nhat or (args.bao_cao and args.kiem_tra)):
        parser.error("Conflicting modes")
    if args.pbf and args.cap_nhat:
        parser.error("--pbf và --cap-nhat không dùng chung.")
    city, tree, props = load_boundaries()
    codes = commune_index(tree, props)
    if args.kiem_tra or args.bao_cao:
        roads = read_json(ROAD_FILE)["features"]
        pois = read_json(POI_FILE)["features"]
        verify(roads, city, {"LineString", "MultiLineString"}, codes)
        verify(pois, city, {"Point"}, codes)
        if args.bao_cao:
            export_audit(roads, pois, codes, read_json(REPORT_FILE))
        print(f"Hợp lệ: {len(roads):,} đoạn giao thông; {len(pois):,} POI.", flush=True)
        return
    pbf = args.pbf.resolve() if args.pbf else PBF_CACHE
    if not args.pbf:
        download_pbf(pbf, args.cap_nhat)
    with osmium.io.Reader(osm_path(pbf)) as reader:
        header = reader.header()
        osm_timestamp = header.get("osmosis_replication_timestamp") or None
        generator = header.get("generator") or None
    print("Đang đọc dữ liệu OSM, phân loại và cắt theo địa giới Hải Phòng...", flush=True)
    collector = Collector(city, tree, props)
    keys = ("highway", "railway", "route", "amenity", "healthcare", "shop", "tourism",
            "leisure", "historic", "public_transport", "aeroway", "craft")
    fp = (osmium.FileProcessor(osm_path(pbf)).with_locations("flex_mem")
          .with_areas(osmium.filter.KeyFilter(*keys)).with_filter(osmium.filter.KeyFilter(*keys)))
    for i, obj in enumerate(fp, 1):
        if obj.is_node():
            collector.node(obj)
        elif obj.is_way():
            collector.way(obj)
        elif obj.is_area():
            collector.area(obj)
        if i % 200000 == 0:
            print(f"Đã xét {i:,} đối tượng theo tag...", flush=True)
    config = read_json(REVIEW_FILE)
    decisions = config["quyet_dinh"]
    ids = {key for rule in decisions for key in rule["nguon"]}
    pois, audit = collector.cleaned_pois(decisions, source_evidence(pbf, ids))
    if audit["can_ra_soat_lai"]:
        print("Không áp dụng quyết định đã thay đổi, cần rà soát:", audit["can_ra_soat_lai"])
    roads = collector.cleaned_roads()
    print(f"Kiểm tra {len(roads):,} đoạn giao thông và {len(pois):,} POI...", flush=True)
    verify(roads, city, {"LineString", "MultiLineString"}, codes)
    verify(pois, city, {"Point"}, codes)
    report = {
        "nguon": "OpenStreetMap / Geofabrik",
        "attribution": ATTRIBUTION,
        "license": LICENSE,
        "trang_giay_phep": "https://www.openstreetmap.org/copyright",
        "url_tai": PBF_URL if not args.pbf or pbf.name == PBF_CACHE.name else None,
        "tep_pbf": pbf.name,
        "sha256_pbf": sha256_file(pbf),
        "thoi_diem_du_lieu_osm": osm_timestamp,
        "pbf_generator": generator,
        "thoi_diem_xuat_utc": datetime.now(timezone.utc).isoformat(),
        "dia_gioi": CITY_FILE.name,
        "thong_ke_loai_bo": dict(sorted(collector.counts.items())),
    }
    report["quyet_dinh_poi"] = audit
    if report["sha256_pbf"] == config["sha256_pbf_goc"]:
        report["ra_soat"] = config["lich_su"]
    write_json(ROAD_FILE, feature_collection(roads))
    write_json(POI_FILE, feature_collection(pois))
    export_audit(roads, pois, codes, report)
    print("Đã xuất 04_giao_thong.geojson, 05_poi.geojson và bao_cao_thu_thap.json.", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"LỖI: {error}", file=sys.stderr)
        sys.exit(1)
