"""Build the demo's real-life delivery sample from mapped Hamm data.

Writes public/data/scenarios.json. Run from the project root:

    python scripts/build_scenarios.py

Method (also described on the demo page):
- Delivery addresses are OpenStreetMap building footprints in
  public/data/buildings.json. Each building is weighted by its floor area
  (footprint x estimated storeys) as a proxy for the households and
  businesses that receive parcels. Footprints under 50 m2 (garages, sheds)
  are skipped.
- Only buildings within 2.6 km in a straight line of a proposed microhub in
  public/data/microhubs.json are used, so the sample is one shared round for
  the cargo-bike catchments. The simulator still sends parcels more than
  3 km away by road with the feeder van.
- 48 buildings are drawn without replacement, at least 80 m apart, with a
  fixed seed so every visitor sees the same round.
- Carrier mix for the four partner carriers: 19 Amazon, 11 Hermes, 11 DPD,
  7 GLS. This is one split consistent with the Bundesnetzagentur market
  ranges reported by Boersen-Zeitung (Amazon 15-25% of German parcels;
  Hermes, DPD, GLS and UPS 5-15% each): about 23%, 13.5%, 13.5% and 8.5% of
  the market if the four together carry 59%.
- Each parcel carries three fixed random numbers. The simulator compares them
  with the opt-in and not-home rates set on the page, so changing a rate
  flags the same parcels every time.
"""
import json
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'public' / 'data'
SEED = 2026
STOPS = 48
CARRIERS = ['Amazon'] * 19 + ['Hermes'] * 11 + ['DPD'] * 11 + ['GLS'] * 7
CATCHMENT_M = 2600
MIN_GAP_M = 80
MIN_FOOTPRINT_M2 = 50
STOREY_M = 3.0

LAT0 = 51.68
MX = 111_320 * math.cos(math.radians(LAT0))
MY = 110_540


def load(name):
    return json.loads((DATA / name).read_text(encoding='utf-8'))


def meters(a, b):
    return math.hypot((a[0] - b[0]) * MX, (a[1] - b[1]) * MY)


def footprint(ring):
    total = 0.0
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        total += (x1 * MX) * (y2 * MY) - (x2 * MX) * (y1 * MY)
    return abs(total) / 2


def centre(ring):
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return [round(sum(xs) / len(xs), 6), round(sum(ys) / len(ys), 6)]


def inside(point, ring):
    x, y = point
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def main():
    buildings = load('buildings.json')
    streets = load('streets.json')
    hubs = load('microhubs.json')
    districts = load('districts.json')['features']

    def district(point):
        for feature in districts:
            geometry = feature['geometry']
            polygons = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
            for polygon in polygons:
                if inside(point, polygon[0]) and not any(inside(point, hole) for hole in polygon[1:]):
                    return feature['properties']['name']
        return None

    candidates = []
    for height, ring in buildings:
        area = footprint(ring)
        if area < MIN_FOOTPRINT_M2:
            continue
        point = centre(ring)
        hub = min(hubs, key=lambda site: meters(point, site['position']))
        if meters(point, hub['position']) > CATCHMENT_M:
            continue
        storeys = max(1, round(height / STOREY_M))
        candidates.append({'point': point, 'weight': area * storeys, 'hub': hub['id']})

    rng = random.Random(SEED)
    chosen = []
    pool = candidates[:]
    while len(chosen) < STOPS and pool:
        total = sum(c['weight'] for c in pool)
        pick = rng.uniform(0, total)
        for index, candidate in enumerate(pool):
            pick -= candidate['weight']
            if pick <= 0:
                break
        candidate = pool.pop(index)
        if any(meters(candidate['point'], other['point']) < MIN_GAP_M for other in chosen):
            continue
        if district(candidate['point']) is None:
            continue
        chosen.append(candidate)

    carriers = CARRIERS[:]
    rng.shuffle(carriers)
    street_points = list(streets.items())
    hub_order = [site['id'] for site in hubs]
    hub_position = {site['id']: site['position'] for site in hubs}
    chosen.sort(key=lambda c: (hub_order.index(c['hub']), meters(c['point'], hub_position[c['hub']])))

    parcels = []
    for candidate, carrier in zip(chosen, carriers):
        name, location = min(street_points, key=lambda item: meters(candidate['point'], item[1]))
        parcels.append({
            'point': candidate['point'],
            'street': name if meters(candidate['point'], location) <= 300 else None,
            'district': district(candidate['point']),
            'carrier': carrier,
            # Fixed draws for office opt-in, station opt-in and not home.
            'draws': [round(rng.random(), 3) for _ in range(3)],
        })

    output = {
        'about': 'One sample delivery round in Hamm built by scripts/build_scenarios.py from OpenStreetMap '
                 'buildings and streets. See the script for the method.',
        'seed': SEED,
        'candidates': len(candidates),
        'parcels': parcels,
    }
    (DATA / 'scenarios.json').write_text(json.dumps(output, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    by_district = {}
    for parcel in parcels:
        by_district[parcel['district']] = by_district.get(parcel['district'], 0) + 1
    print(len(candidates), 'candidate buildings;', len(parcels), 'parcels', by_district)


if __name__ == '__main__':
    main()
