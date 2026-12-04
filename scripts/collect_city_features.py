"""Export OSM building footprints and named street placement points."""
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

source, target = map(Path, sys.argv[1:])
buildings, streets = {}, {}
boundary = json.loads((target / 'districts.json').read_text(encoding='utf-8'))
districts = []
for feature in boundary['features']:
    bands = {}
    for ring in feature['geometry']['coordinates']:
        for (ax, ay), (bx, by) in zip(ring, ring[1:]):
            if ay != by:
                for band in range(math.floor(min(ay, by)*400), math.floor(max(ay, by)*400)+1):
                    bands.setdefault(band, []).append((ax, ay, bx, by))
    districts.append(bands)


def inside_city(point):
    lon, lat = point
    for bands in districts:
        inside = False
        for ax, ay, bx, by in bands.get(math.floor(lat*400), ()):
            if (ay > lat) != (by > lat) and lon < ax+(lat-ay)*(bx-ax)/(by-ay):
                inside = not inside
        if inside:
            return True
    return False

for file in sorted(source.glob('*.osm')):
    root = ET.parse(file).getroot()
    nodes = {
        node.get('id'): (round(float(node.get('lon')), 6), round(float(node.get('lat')), 6))
        for node in root.iterfind('node')
    }
    for way in root.iterfind('way'):
        tags = {tag.get('k'): tag.get('v') for tag in way.iterfind('tag')}
        is_building = tags.get('building') not in (None, 'no')
        is_street = tags.get('name') and tags.get('highway') in (
            'primary', 'secondary', 'tertiary', 'residential', 'living_street', 'pedestrian',
            'unclassified', 'service'
        )
        if not (is_building or is_street):
            continue
        points = [nodes.get(ref.get('ref')) for ref in way.iterfind('nd')]
        if not points or None in points:
            continue
        if is_building and len(points) >= 4 and points[0] == points[-1] and inside_city(points[0]):
            height = re.fullmatch(r'(\d+(?:\.\d+)?)\s*m?', tags.get('height', ''))
            levels = re.fullmatch(r'(\d+(?:\.\d+)?)', tags.get('building:levels', ''))
            meters = float(height[1]) if height else float(levels[1]) * 3 if levels else 8
            buildings[way.get('id')] = [round(meters, 1), points[:-1]]
        if is_street and len(points) >= 2:
            name = tags['name']
            for a, b in zip(points, points[1:]):
                midpoint = [round((p+q)/2, 6) for p,q in zip(a,b)]
                length = (a[0]-b[0])**2 + (a[1]-b[1])**2
                if length > streets.get(name, (0,))[0] and inside_city(midpoint):
                    streets[name] = (length, midpoint)

for filename, data in (
    ('buildings.json', list(buildings.values())),
    ('streets.json', {name: info[1] for name, info in sorted(streets.items())})
):
    (target / filename).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f'{len(buildings)} footprints and {len(streets)} streets')
