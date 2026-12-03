"""Download OSM geometry and build reproducible scooter zones. Requires requirements-geo.txt."""
import argparse
import hashlib
import json
import math
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx
from shapely.geometry import LineString, MultiPolygon, Point, mapping, shape
from shapely.ops import polygonize, unary_union
from shapely.affinity import affine_transform
from shapely import make_valid

ROOT = Path(__file__).resolve().parent
ENDPOINT = 'https://overpass-api.de/api/interpreter'
LAT0 = 51.15
SCALE_X = 111320 * math.cos(math.radians(LAT0))
SCALE_Y = 111320


def project(geom):
    return affine_transform(geom, [SCALE_X, 0, 0, SCALE_Y, 0, 0])


def unproject(geom):
    return affine_transform(geom, [1 / SCALE_X, 0, 0, 1 / SCALE_Y, 0, 0])


def polygonal(geom):
    geom = make_valid(geom)
    if geom.geom_type == 'Polygon':
        return MultiPolygon([geom])
    if geom.geom_type == 'MultiPolygon':
        return geom
    parts = [p for p in getattr(geom, 'geoms', []) if p.geom_type in ('Polygon', 'MultiPolygon')]
    return polygonal(unary_union(parts)) if parts else MultiPolygon([])


def coordinates(item):
    return [(p['lon'], p['lat']) for p in item.get('geometry', [])]


def area_geometry(item):
    if item['type'] == 'way':
        points = coordinates(item)
        if len(points) > 3 and points[0] == points[-1]:
            return polygonal(unary_union(list(polygonize([LineString(points)]))))
        return MultiPolygon([])
    outer, inner = [], []
    for member in item.get('members', []):
        points = coordinates(member)
        if member['type'] == 'way' and len(points) > 1:
            (inner if member.get('role') == 'inner' else outer).append(LineString(points))
    outside = unary_union(list(polygonize(unary_union(outer))))
    inside = unary_union(list(polygonize(unary_union(inner)))) if inner else MultiPolygon([])
    return polygonal(outside.difference(inside))


def fetch(query, cache):
    if cache.exists():
        return json.loads(cache.read_text(encoding='utf-8'))
    print(f'Downloading {cache.name}', flush=True)
    with httpx.Client(timeout=240, headers={'User-Agent': 'YaGo geozone importer https://github.com/Akira-vs96/YaGO'}) as client:
        result = client.post(ENDPOINT, data={'data': query})
        if result.status_code in (429, 502, 503, 504):
            time.sleep(3)
            result = client.post(ENDPOINT, data={'data': query})
        result.raise_for_status()
        data = result.json()
    if data.get('remark'):
        raise RuntimeError(data['remark'])
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    return data


def add_speed_policy(data, raw):
    """YaGo policy, not the private geofences or legal speed map of another operator."""
    features = [f for f in data['features'] if f['properties']['kind'] != 'slow']
    city = project(shape(next(f['geometry'] for f in features if f['properties']['category'] == 'city')))
    forbidden = unary_union([project(shape(f['geometry'])) for f in features if f['properties']['kind'] == 'no_ride'])
    parks = unary_union([project(shape(f['geometry'])) for f in features if f['properties']['category'] == 'park'])
    approaches = parks.buffer(35).difference(parks)
    corridors = []
    for item in raw['elements']:
        tags = item.get('tags', {})
        points = coordinates(item)
        if (tags.get('highway') in ('pedestrian', 'living_street') and len(points) > 1
                and tags.get('access') not in ('private', 'no') and tags.get('indoor') != 'yes'):
            plaza = area_geometry(item) if tags.get('area') == 'yes' else MultiPolygon([])
            corridors.append(project(plaza if not plaza.is_empty else LineString(points)).buffer(8))
    slow = polygonal(unary_union([approaches, *corridors]).intersection(city).difference(forbidden))
    if slow.is_empty:
        raise RuntimeError('No OSM-based slow zones; refusing to invent areas')
    features.append({'type': 'Feature', 'geometry': mapping(polygonal(unproject(slow))), 'properties': {
        'key': 'astana-slow-pedestrian', 'name': 'До 10 км/ч — пешеходные улицы, жилые проезды и подходы к паркам',
        'kind': 'slow', 'category': 'pedestrian', 'maxSpeedKmh': 10, 'policy': 'yago_application'}})
    for f in features:
        f['properties']['maxSpeedKmh'] = 0 if f['properties']['kind'] == 'no_ride' else 10 if f['properties']['kind'] == 'slow' else 25
    data['features'] = features
    data['metadata']['speedPolicy'] = {
        'defaultMaxKmh': 25, 'slowMaxKmh': 10, 'forbiddenMaxKmh': 0,
        'parkApproachMeters': 35, 'pedestrianCorridorHalfWidthMeters': 8,
        'osmHighways': ['pedestrian', 'living_street'], 'authority': 'YaGo application policy',
        'updatedAt': datetime.now(timezone.utc).isoformat()}
    return data


def build(cache_dir, output):
    source = fetch('[out:json][timeout:120];rel[boundary=administrative]["name:en"="Astana"][admin_level=4];out geom;', cache_dir / 'astana-boundary.json')
    boundaries = [area_geometry(x) for x in source['elements'] if x['type'] == 'relation']
    if not boundaries or any(g.is_empty for g in boundaries):
        raise RuntimeError('Complete Astana administrative boundary was not returned')
    city = polygonal(unary_union(boundaries))
    west, south, east, north = city.bounds
    bbox = f'({south},{west},{north},{east})'
    combined = cache_dir / 'astana-objects.json'
    if combined.exists():
        raw = json.loads(combined.read_text(encoding='utf-8'))
    else:
        groups = {
            'parks': f'nwr[leisure~"^(park|garden|nature_reserve)$"]{bbox};',
            'water': f'nwr[natural=water]{bbox};nwr[landuse~"^(reservoir|basin)$"]{bbox};way[waterway~"^(river|canal|stream|riverbank)$"]{bbox};',
            'bridges': f'way[bridge][bridge!=no]{bbox};nwr[man_made=bridge]{bbox};',
        }
        mid_lat, mid_lng = (south + north) / 2, (west + east) / 2
        for i, box in enumerate(((south,west,mid_lat,mid_lng),(south,mid_lng,mid_lat,east),
                                 (mid_lat,west,north,mid_lng),(mid_lat,mid_lng,north,east))):
            part_bbox = '(' + ','.join(map(str, box)) + ')'
            groups[f'paths-{i}'] = (f'way[highway~"^(footway|cycleway|pedestrian|path|living_street)$"]{part_bbox};'
                                   f'node[amenity=bicycle_parking]{part_bbox};')
        chunks = [fetch(f'[out:json][timeout:120];({part});out geom;', cache_dir / f'astana-{key}.json')
                  for key, part in groups.items()]
        elements = {(e['type'], e['id']): e for chunk in chunks for e in chunk['elements']}
        raw = {'elements': list(elements.values()), 'osm3s': chunks[0].get('osm3s', {})}
        combined.write_text(json.dumps(raw, ensure_ascii=False), encoding='utf-8')
    features, paths, candidates, restrictions = [], [], [], []
    counts = {'park': 0, 'water': 0, 'bridge': 0}

    def feature(key, name, kind, category, geom, **props):
        return {'type': 'Feature', 'geometry': mapping(polygonal(geom)), 'properties': {
            'key': key, 'name': name[:120], 'kind': kind, 'category': category, **props}}

    features.append(feature('astana-city', 'Астана — граница катания', 'service', 'city', city))
    for item in raw['elements']:
        tags = item.get('tags', {})
        category = ('park' if tags.get('leisure') in ('park', 'garden', 'nature_reserve') else
                    'water' if tags.get('natural') == 'water' or tags.get('landuse') in ('reservoir', 'basin') or 'waterway' in tags else
                    'bridge' if tags.get('bridge', 'no') != 'no' or tags.get('man_made') == 'bridge' else None)
        geom = area_geometry(item) if item['type'] != 'node' else MultiPolygon([])
        points = coordinates(item)
        if category and geom.is_empty and len(points) > 1:
            try:
                width = float(tags.get('width', '').replace(' m', ''))
            except ValueError:
                width = {'river': 50, 'canal': 20, 'stream': 8}.get(tags.get('waterway'), 16)
            geom = unproject(project(LineString(points)).buffer(max(2, min(width / 2, 100))))
        if category and not geom.is_empty:
            geom = polygonal(geom.intersection(city))
            if not geom.is_empty:
                key = f'osm-{item["type"]}-{item["id"]}'
                label = {'park': 'Парк', 'water': 'Водоём', 'bridge': 'Мост'}[category]
                title = (tags.get('name:ru') or tags.get('name') or label)[:80]
                features.append(feature(key, f'{label}: {title} · {item["type"][0]}{item["id"]}', 'no_ride', category, geom,
                                        osmType=item['type'], osmId=item['id']))
                restrictions.append(project(geom))
                counts[category] += 1
        if category is None and tags.get('highway') and len(points) > 1 and tags.get('access') not in ('private', 'no') and tags.get('indoor') != 'yes':
            paths.append(project(LineString(points)))
        if item['type'] == 'node' and tags.get('amenity') == 'bicycle_parking' and tags.get('access') not in ('private', 'no'):
            candidates.append(project(Point(item['lon'], item['lat'])))
    blocked = unary_union(restrictions)
    city_m = project(city)
    for line in paths:
        for offset in range(0, int(line.length) + 1, 80):
            candidates.append(line.interpolate(offset))
    # Whole 10 m parking disks must be inside the city and outside every forbidden polygon.
    valid = [p for p in candidates if city_m.covers(p.buffer(12)) and not blocked.intersects(p.buffer(12))]
    valid.sort(key=lambda p: (round(p.x, 1), round(p.y, 1)))
    if len(valid) < 100:
        raise RuntimeError(f'Only {len(valid)} suitable parking candidates; refusing to fabricate locations')
    # Farthest-point selection distributes parking across all mapped urban walking/cycling areas.
    first = min(range(len(valid)), key=lambda i: valid[i].distance(project(Point(71.43, 51.13))))
    chosen, distances = [], [float('inf')] * len(valid)
    index = first
    for number in range(1, 101):
        point = valid[index]
        chosen.append(point)
        center = unproject(point)
        features.append(feature(f'astana-parking-{number:03}', f'Парковка самокатов P{number:03}', 'parking', 'parking',
                                unproject(point.buffer(10, quad_segs=24)), center=[center.x, center.y], radiusMeters=10,
                                proposed=True))
        distances = [min(d, p.distance(point)) for p, d in zip(valid, distances)]
        index = max(range(len(valid)), key=lambda i: distances[i])
    if not all(counts.values()):
        raise RuntimeError(f'Incomplete restriction categories: {counts}')
    manifest = {'generatedAt': datetime.now(timezone.utc).isoformat(), 'source': 'OpenStreetMap',
                'sourceUrl': 'https://www.openstreetmap.org/copyright', 'overpassEndpoint': ENDPOINT,
                'osmTimestamp': raw.get('osm3s', {}).get('timestamp_osm_base'), 'restrictionCounts': counts,
                'parkingCount': 100, 'parkingRadiusMeters': 10, 'parkingStatus': 'proposed_application_locations',
                'sourceSha256': hashlib.sha256((cache_dir / 'astana-objects.json').read_bytes()).hexdigest()}
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(add_speed_policy({'type': 'FeatureCollection', 'metadata': manifest, 'features': features}, raw),
                                 ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(json.dumps(manifest, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, default=ROOT.parents[1] / '.backups/geodata')
    parser.add_argument('--output', type=Path, default=ROOT / 'data/astana-scooter-zones.geojson')
    parser.add_argument('--speed-only', action='store_true', help='Update speed policy using existing snapshot and cached OSM')
    args = parser.parse_args()
    if args.speed_only:
        snapshot = json.loads(args.output.read_text(encoding='utf-8'))
        raw = json.loads((args.cache / 'astana-objects.json').read_text(encoding='utf-8'))
        args.output.write_text(json.dumps(add_speed_policy(snapshot, raw), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        print('Updated speed policy; original parking locations preserved', flush=True)
    else:
        build(args.cache, args.output)
