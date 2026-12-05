"""Build the starter microhub network for the demo's network section.

Writes public/data/network.json. Run from the project root:

    python scripts/build_network.py

Method (also described on the demo page):
- Demand follows floor area. Every OpenStreetMap building footprint in
  public/data/buildings.json of 50-2,500 m2 is weighted by footprint x
  estimated storeys (height / 3 m), the same proxy as build_scenarios.py.
  Larger footprints (industrial halls, warehouses, the power plant) are left
  out so that demand follows homes, shops and offices. About 13,200 delivery
  stops a day in all of Hamm are shared out by floor area.
- Buildings are binned into a 250 m grid.
- Start small: two hubs in Hamm-Mitte (the researched Hamm Hbf and Westen
  sites from microhubs.json) and up to five more around the city. Heessener
  Markt is kept as a researched site; the others come from floor-area-
  weighted k-means over the cells outside Mitte (12 seeded starts, most
  compact layout kept) and are moved to the nearest mapped street point.
- Every cell belongs to its nearest hub if that hub is within 5 km in a
  straight line; cells further away stay with the carriers. A hub with
  fewer than 900 delivery stops a day in its area is dropped and the layout
  is rebuilt with one hub fewer, so every hub has a full workload.
- For each hub the file stores its area in 250 m distance bands. The demo
  uses them to decide, for the current cost settings, how far out cargo
  e-bikes are cheaper than e-vans.
"""
import json
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'public' / 'data'
CELL_M = 250
BAND_M = 250
MIN_FOOTPRINT_M2 = 50
MAX_FOOTPRINT_M2 = 2500
STOREY_M = 3.0
SERVICE_RADIUS_M = 5000
MIN_STOPS_PER_HUB = 900
MITTE_SITES = ['mitte', 'westen']     # ids in microhubs.json
FIXED_OUTER_SITES = ['heessen']
OUTER_HUBS = 5
SEED = 2026
TRIALS = 12
# Delivery stops per day in all of Hamm, as on the Benefits page: ICEM 2018
# counted 2,100 stops for 4,000 shipments in Hamm-Mitte; national volume grew
# 4,370/3,520 to 2025 (rounded to 5,000 shipments); scaled by population.
CITY_STOPS = 2100 * 5000 / 4000 * 180849 / 35906

LAT0 = 51.68
MX = 111_320 * math.cos(math.radians(LAT0))
MY = 110_540


def load(name):
    return json.loads((DATA / name).read_text(encoding='utf-8'))


def xy(point):
    return point[0] * MX, point[1] * MY


def lonlat(x, y):
    return [round(x / MX, 5), round(y / MY, 5)]


def ring_area(ring):
    total = 0.0
    pts = [xy(p) for p in ring]
    for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        total += x1 * y2 - x2 * y1
    return abs(total) / 2


def centre(ring):
    return [sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)]


def inside(point, ring):
    x, y = point
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def hull(points):
    points = sorted(set(points))
    if len(points) < 3:
        return points
    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lower, upper = [], []
    for p in points:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(points):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]


def kmeans(cells, k, fixed, rng):
    """Weighted Lloyd iterations from a k-means++ start. Fixed hubs stay put."""
    centres = list(fixed)
    while len(centres) < k:
        weights = [w * min((math.dist(c, h) for h in centres), default=1) ** 2 for c, w in cells]
        pick = rng.random() * sum(weights)
        for (c, _), w in zip(cells, weights):
            pick -= w
            if pick <= 0:
                centres.append(c)
                break
        else:
            centres.append(cells[-1][0])
    for _ in range(80):
        groups = [[] for _ in centres]
        for cell in cells:
            groups[min(range(len(centres)), key=lambda i: math.dist(cell[0], centres[i]))].append(cell)
        moved = []
        for i, group in enumerate(groups):
            if i < len(fixed) or not group:
                moved.append(centres[i])
                continue
            w = sum(c[1] for c in group)
            moved.append((sum(c[0][0] * c[1] for c in group) / w, sum(c[0][1] * c[1] for c in group) / w))
        if moved == centres:
            break
        centres = moved
    cost = sum(w * min(math.dist(c, h) for h in centres) ** 2 for c, w in cells)
    return centres, cost


def main():
    districts = load('districts.json')['features']
    buildings = load('buildings.json')
    microhubs = {h['id']: h for h in load('microhubs.json')}
    streets = list(load('streets.json').items())
    street_xy = [(name, xy(point)) for name, point in streets]
    rings = {f['properties']['name']: f['geometry']['coordinates'][0] for f in districts}
    bboxes = {name: (min(p[0] for p in r), min(p[1] for p in r), max(p[0] for p in r), max(p[1] for p in r)) for name, r in rings.items()}

    # Floor area per grid cell, with the district each cell lies in.
    grid, district_of = {}, {}
    for height, ring in buildings:
        foot = ring_area(ring)
        if foot < MIN_FOOTPRINT_M2 or foot > MAX_FOOTPRINT_M2:
            continue
        floor = foot * max(1, round((height or STOREY_M) / STOREY_M))
        c = centre(ring)
        for name, (x0, y0, x1, y1) in bboxes.items():
            if x0 <= c[0] <= x1 and y0 <= c[1] <= y1 and inside(c, rings[name]):
                x, y = xy(c)
                key = (int(x // CELL_M), int(y // CELL_M))
                grid[key] = grid.get(key, 0) + floor
                district_of.setdefault(key, name)
                break
    city_floor = sum(grid.values())
    cells = [(((kx + .5) * CELL_M, (ky + .5) * CELL_M), w, district_of[(kx, ky)]) for (kx, ky), w in grid.items()]
    stops = lambda weight: CITY_STOPS * weight / city_floor

    mitte = [microhubs[i] for i in MITTE_SITES]
    fixed_outer = [microhubs[i] for i in FIXED_OUTER_SITES]
    outer_cells = [(c, w) for c, w, d in cells if d != 'Mitte']
    rng = random.Random(SEED)

    def layout(k):
        best = None
        for _ in range(TRIALS):
            centres, cost = kmeans(outer_cells, k, [xy(h['position']) for h in fixed_outer], rng)
            if best is None or cost < best[1]:
                best = (centres, cost)
        return best[0]

    k = OUTER_HUBS
    while True:
        outer = layout(k)
        sites = [(h['position'], h['name'], None, True) for h in mitte]
        for i, c in enumerate(outer):
            if i < len(fixed_outer):
                sites.append((fixed_outer[i]['position'], fixed_outer[i]['name'], None, True))
            else:
                street, sxy = min(street_xy, key=lambda s: math.dist(s[1], c))
                sites.append((lonlat(*sxy), None, street, False))
        site_xy = [xy(s[0]) for s in sites]
        groups = [[] for _ in sites]
        uncovered = 0.0
        for c, w, d in cells:
            i = min(range(len(sites)), key=lambda j: math.dist(c, site_xy[j]))
            if math.dist(c, site_xy[i]) <= SERVICE_RADIUS_M:
                groups[i].append((c, w, d))
            else:
                uncovered += w
        loads = [stops(sum(w for _, w, _ in g)) for g in groups]
        weak = [i for i in range(len(MITTE_SITES), len(sites)) if loads[i] < MIN_STOPS_PER_HUB]
        if not weak or k <= 1:
            break
        k -= 1

    hubs = []
    for i, ((position, label, street, existing), group) in enumerate(zip(sites, groups)):
        hub_xy = site_xy[i]
        bands = {}
        for c, w, _ in group:
            band = int(math.dist(c, hub_xy) // BAND_M)
            area, weight = bands.get(band, (0, 0))
            bands[band] = (area + CELL_M ** 2 / 1e6, weight + w)
        top = max(bands) if bands else 0
        outline = [lonlat(x, y) for x, y in hull([
            (cx + dx * CELL_M / 2, cy + dy * CELL_M / 2) for (cx, cy), _, _ in group for dx in (-1, 1) for dy in (-1, 1)
        ])]
        home = max({d for _, _, d in group}, key=lambda name: sum(w for _, w, d in group if d == name))
        by_district = {}
        for _, w, d in group:
            by_district[d] = by_district.get(d, 0) + w
        hubs.append({
            'id': 'hub-' + str(i + 1),
            'name': label,
            'street': street,
            'existing': existing,
            'district': home,
            'mitte': i < len(MITTE_SITES),
            'position': position,
            'settledKm2': round(len(group) * CELL_M ** 2 / 1e6, 3),
            'floorShare': round(sum(w for _, w, _ in group) / city_floor, 5),
            'districtShares': {d: round(w / city_floor, 5) for d, w in sorted(by_district.items(), key=lambda kv: -kv[1])},
            # [outer edge of band in m, settled km2 in band, share of city floor area in band]
            'bands': [[(b + 1) * BAND_M, round(bands.get(b, (0, 0))[0], 4), round(bands.get(b, (0, 0))[1] / city_floor, 6)] for b in range(top + 1)],
            'outline': outline,
        })
    out = {
        'cellM': CELL_M, 'bandM': BAND_M, 'serviceRadiusM': SERVICE_RADIUS_M, 'minStops': MIN_STOPS_PER_HUB,
        'cityStops': round(CITY_STOPS), 'uncoveredShare': round(uncovered / city_floor, 4),
        'hubs': hubs,
    }
    (DATA / 'network.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f"{len(hubs)} hubs, uncovered {out['uncoveredShare']:.1%} of floor area")
    for h in hubs:
        print(f"  {h['id']:6} {(h['name'] or h['street']):32} {h['district']:13} stops/day {CITY_STOPS * h['floorShare']:6.0f}  settled {h['settledKm2']:6} km2  bands {len(h['bands'])}")


if __name__ == '__main__':
    main()
