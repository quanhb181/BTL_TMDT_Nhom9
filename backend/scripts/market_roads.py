"""Aggregate actual road linework from a validated snapshot (WGS84)."""
import hashlib
import json
import math
import os
import sys
import time
from collections import Counter
from pathlib import Path

import numpy as np
import shapely as sh
from pyproj import Geod
from shapely.geometry import shape

GROUPS = ('cao_toc', 'truc_chinh', 'truc_phu', 'dia_phuong', 'duong_nong_thon')
EXCLUDED = ('duong_sat', 'pha', 'di_bo_xe_dap')
GEOD = Geod(ellps='WGS84')


def km(line):
    if line.is_empty or line.geom_type == 'Point':
        return 0.
    if line.geom_type == 'LineString':
        return abs(GEOD.line_length(*line.xy)) / 1000
    return math.fsum(km(part) for part in line.geoms)


def geometry(f, types):
    try:
        g = sh.force_2d(shape(f['geometry']))
        if g.geom_type not in types or g.is_empty or not np.isfinite(sh.get_coordinates(g)).all():
            return None
        x, y, u, v = g.bounds
        if x >= -180 and u <= 180 and y >= -90 and v <= 90:
            return g
    except (ValueError, TypeError, AttributeError, KeyError, IndexError, sh.errors.GEOSException):
        return None


def unique_lines(lines, report):
    # Retain the first occurrence, including when only part of a line overlaps.
    tree = sh.STRtree(lines)
    for start in range(0, len(lines), 4096):
        i, j = tree.query(lines[start:start+4096])
        i += start
        mask = i > j
        i, j = i[mask], j[mask]
        overlaps = sh.relate_pattern(lines[i], lines[j], '1********')
        for a, b in sorted(zip(i[overlaps], j[overlaps])):
            if not lines[a].is_empty and not lines[b].is_empty:
                lines[a] = lines[a].difference(lines[b])
                report['overlapping_pairs'] += 1


def aggregate(wards, roads):
    report = Counter(invalid_roads=0, repaired_wards=0, invalid_wards=0,
                     overlapping_pairs=0, non_simple=0)
    excluded = Counter()
    lines, groups = [], []
    raw_km = []
    for f in roads:
        group = f['properties'].get('road_group')
        if group in EXCLUDED:
            excluded[group] += 1
            continue
        if group not in GROUPS:
            raise ValueError(f'Chưa phân loại nhóm đường {group!r}')
        g = geometry(f, ('LineString', 'MultiLineString'))
        if g is None or not g.is_valid:
            report['invalid_roads'] += 1
            continue
        raw_km.append(km(g))
        if not g.is_simple:
            report['non_simple'] += 1
            g = sh.union_all([g])
        lines.append(g)
        groups.append(group)
    if roads and not lines and report['invalid_roads']:
        raise ValueError('Không có đường bộ hợp lệ')
    lines = np.array(lines, dtype=object)
    report['eligible'] = len(lines)
    report['raw_km'] = math.fsum(raw_km)
    report['before_dedup_km'] = math.fsum(map(km, lines))
    unique_lines(lines, report)
    report['unique_km'] = math.fsum(map(km, lines))
    rows, polygons = {}, []
    for f in sorted(wards, key=lambda f: f['properties']['ward_code']):
        p = f['properties']
        code = p['ward_code']
        if code in rows:
            raise ValueError('Trùng mã xã ' + code)
        g = geometry(f, ('Polygon', 'MultiPolygon'))
        if g is not None and not g.is_valid:
            g = sh.make_valid(g, method='structure', keep_collapsed=False)
            report['repaired_wards'] += 1
        valid = g is not None and not g.is_empty and g.is_valid and g.area > 0
        if valid:
            polygons.append((code, g))
        else:
            report['invalid_wards'] += 1
        rows[code] = dict(ward_code=code, available=False, road_length_km=None,
                          road_density_km_km2=None, length_by_road_group=None)
    if not polygons:
        raise ValueError('Thiếu địa giới hợp lệ')
    # Independent control: clip the unique network to the dissolved city once.
    city = sh.union_all([g for _, g in polygons])
    sh.prepare(city)
    outside = np.flatnonzero(~sh.covers(city, lines))
    control = lines.copy()
    control[outside] = sh.intersection(lines[outside], city)
    report['in_city_km'] = math.fsum(map(km, control))
    areas = {f['properties']['ward_code']: f['properties'].get('area_km2') for f in wards}
    tree = sh.STRtree(lines)
    # Mutate only the residual array. The index retains original envelopes.
    remaining = lines.copy()
    for code, poly in polygons:
        ids = tree.query(poly, predicate='intersects')
        ids = ids[~sh.is_empty(remaining[ids])]
        sh.prepare(poly)
        inside = sh.covers(poly, remaining[ids])
        pieces = remaining[ids]
        crossing = ids[~inside]
        pieces[~inside] = sh.intersection(remaining[crossing], poly)
        remaining[ids[inside]] = sh.LineString()
        remaining[crossing] = sh.difference(remaining[crossing], poly)
        lengths = {key: [] for key in GROUPS}
        for idx, part in zip(ids, pieces):
            lengths[groups[idx]].append(km(part))
        totals = {key: math.fsum(vals) for key, vals in lengths.items()}
        length = math.fsum(totals.values())
        area = areas[code]
        valid = isinstance(area, (float, int)) and math.isfinite(area) and area > 0
        rows[code].update(available=valid, road_length_km=length,
                          road_density_km_km2=length / area if valid else None,
                          length_by_road_group=totals)
    report['allocated_km'] = math.fsum(r['road_length_km'] or 0 for r in rows.values())
    report['delta_km'] = report['allocated_km'] - report['in_city_km']
    if abs(report['delta_km']) > max(0.001, report['in_city_km'] * 1e-6):
        raise ValueError(dict(report))
    return rows, {**report, 'excluded': dict(excluded)}


def generate(folder):
    start = time.perf_counter()
    manifest = json.loads((folder / 'manifest.json').read_bytes())
    layers = manifest['layers']
    config = json.loads((Path(__file__).resolve().parents[2] / 'configs/sources.json').read_bytes())
    if not layers['roads']['available'] or layers['roads']['input'] != config['sources']['roads_full']:
        raise ValueError('Yêu cầu lớp giao thông đầy đủ')

    def load(key):
        raw = (folder / (key + '.geojson')).read_bytes()
        if hashlib.sha256(raw).hexdigest() != layers[key]['sha256']:
            raise ValueError('Sai fingerprint ' + key)
        return json.loads(raw)['features']

    wards, roads = load('wards'), load('roads')
    if not roads:
        raise ValueError('Thiếu dữ liệu đường')
    rows, report = aggregate(wards, roads)
    if set(rows) != {w['ward_code'] for w in manifest['wards']}:
        raise ValueError('Mã xã không khớp manifest')
    result = dict(version=1, dataset_version=manifest['dataset_version'],
                  hashes={k: layers[k]['sha256'] for k in ('roads', 'wards')},
                  rows=rows, report=report)
    path = folder / 'market-roads.json'
    tmp = folder / ('market-roads-%s.tmp' % os.getpid())
    tmp.write_text(json.dumps(result, allow_nan=False, sort_keys=True), encoding='utf8')
    tmp.replace(path)
    print(json.dumps(dict(**report, wards=len(rows), available=sum(r['available'] for r in rows.values()),
                          zero=sum(r['road_length_km'] == 0 for r in rows.values()),
                          seconds=round(time.perf_counter() - start, 2)), indent=2))


if __name__ == '__main__':
    generate(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / 'data/approved')
