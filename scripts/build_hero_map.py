"""Draw the home page hero map from mapped Hamm data.

Run from the project root after scripts/build_scenarios.py:

    python scripts/build_hero_map.py

Writes public/hero-basemap.svg (roads, rail, water, district borders) and
replaces the routes between the hero-map markers in public/index.html and
public/ideen/index.html.

Both views use the 48 sample addresses in public/data/scenarios.json and the
OpenStreetMap road graph in public/data/geometry.json:
- Today: each partner carrier drives its own van from the modeled depot to
  its own addresses (nearest-neighbour tour improved with 2-opt).
- Hamm Loop: one feeder van visits the two feeder PaketShops and the four
  proposed microhubs; cargo e-bikes serve addresses within 3 km by road of
  their hub, and the feeder van delivers the rest.
The live demo uses the same data with its own router, so its distances are
the reference; the hero map shows no distances.
"""
import heapq
import itertools
import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / 'public'
DATA = PUBLIC / 'data'
WIDTH, HEIGHT = 600, 380
DEPOT = [7.7720, 51.6833]
STATION = [7.80954, 51.67847]
BIKE_RANGE_M = 3000
CARRIER_COLORS = {'DHL': '#F59E0B', 'Hermes': '#8B5CF6', 'DPD': '#E85D4A', 'GLS': '#0EA5E9'}
LAT0 = 51.68
MX = 111_320 * math.cos(math.radians(LAT0))
MY = 110_540


def load(name):
    return json.loads((DATA / name).read_text(encoding='utf-8'))


def meters(a, b):
    return math.hypot((a[0] - b[0]) * MX, (a[1] - b[1]) * MY)


# ---- Road graph ------------------------------------------------------------
geometry = load('geometry.json')
nodes, index, edges = [], {}, []


def node(point):
    key = (point[0], point[1])
    if key not in index:
        index[key] = len(nodes)
        nodes.append(key)
        edges.append({})
    return index[key]


for line in geometry['street'] + geometry['road']:
    for a, b in zip(line, line[1:]):
        i, j = node(a), node(b)
        if i != j:
            length = meters(a, b)
            edges[i][j] = edges[j][i] = length


def largest_component():
    left, best = set(range(len(nodes))), []
    while left:
        start = left.pop()
        component, queue = [start], [start]
        while queue:
            for there in edges[queue.pop()]:
                if there in left:
                    left.remove(there)
                    component.append(there)
                    queue.append(there)
        if len(component) > len(best):
            best = component
    return best


# Like the simulator, snap only to the largest connected part of the network.
network = largest_component()


def snap(point):
    return min(network, key=lambda i: meters(point, nodes[i]))


trees = {}


def tree(start):
    if start not in trees:
        cost = {start: 0.0}
        previous = {}
        heap = [(0.0, start)]
        while heap:
            distance, here = heapq.heappop(heap)
            if distance > cost[here]:
                continue
            for there, length in edges[here].items():
                candidate = distance + length
                if candidate < cost.get(there, math.inf):
                    cost[there] = candidate
                    previous[there] = here
                    heapq.heappush(heap, (candidate, there))
        trees[start] = (cost, previous)
    return trees[start]


def leg(a, b):
    return tree(a)[0].get(b, math.inf)


def path(a, b):
    previous = tree(a)[1]
    points = [b]
    while points[-1] != a:
        points.append(previous[points[-1]])
    return [nodes[i] for i in reversed(points)]


def tour(start, stops):
    """Closed tour from start: nearest neighbour, then 2-opt."""
    order, left = [start], set(stops) - {start}
    while left:
        nearest = min(left, key=lambda stop: leg(order[-1], stop))
        order.append(nearest)
        left.remove(nearest)
    order.append(start)
    improved = True
    while improved:
        improved = False
        for i in range(1, len(order) - 2):
            for j in range(i + 1, len(order) - 1):
                a, b, c, d = order[i - 1], order[i], order[j], order[j + 1]
                if leg(a, c) + leg(b, d) + 1e-6 < leg(a, b) + leg(c, d):
                    order[i:j + 1] = reversed(order[i:j + 1])
                    improved = True
    return order


def route(order):
    points = []
    for a, b in zip(order, order[1:]):
        segment = path(a, b)
        points.extend(segment if not points else segment[1:])
    return points


# ---- Scenario --------------------------------------------------------------
parcels = load('scenarios.json')['parcels']
hubs = load('microhubs.json')
depot = snap(DEPOT)
stops = [snap(parcel['point']) for parcel in parcels]

today = {}
for carrier in CARRIER_COLORS:
    mine = [stop for stop, parcel in zip(stops, parcels) if parcel['carrier'] == carrier]
    today[carrier] = route(tour(depot, mine))

hub_nodes = {hub['id']: snap(hub['position']) for hub in hubs}
shop_nodes = {hub['id']: snap(hub['shop']['position']) for hub in hubs}
bike_stops = {hub['id']: [] for hub in hubs}
overflow = []
for stop in stops:
    nearest = min(hubs, key=lambda hub: leg(hub_nodes[hub['id']], stop))
    if leg(hub_nodes[nearest['id']], stop) <= BIKE_RANGE_M:
        bike_stops[nearest['id']].append(stop)
    else:
        overflow.append(stop)

# Feeder: every shop before the hubs it supplies; try all valid orders.
visits = [('shop', node_id) for node_id in sorted(set(shop_nodes.values()))] + [('hub', hub['id']) for hub in hubs]
best, best_length = None, math.inf
for order in itertools.permutations(visits):
    seen_shops, valid = set(), True
    for kind, value in order:
        if kind == 'shop':
            seen_shops.add(value)
        elif shop_nodes[value] not in seen_shops:
            valid = False
            break
    if not valid:
        continue
    sequence = [depot] + [value if kind == 'shop' else hub_nodes[value] for kind, value in order] + [depot]
    length = sum(leg(a, b) for a, b in zip(sequence, sequence[1:]))
    if length < best_length:
        best, best_length = sequence, length
feeder = best
for stop in overflow:
    position = min(range(1, len(feeder)), key=lambda i: leg(feeder[i - 1], stop) + leg(stop, feeder[i]) - leg(feeder[i - 1], feeder[i]))
    feeder.insert(position, stop)
loop_routes = {'feeder': route(feeder)}
for hub in hubs:
    if bike_stops[hub['id']]:
        loop_routes[hub['id']] = route(tour(hub_nodes[hub['id']], bike_stops[hub['id']]))

# ---- Projection ------------------------------------------------------------
focus = [p['point'] for p in parcels] + [DEPOT] + [hub['position'] for hub in hubs]
west, east = min(p[0] for p in focus), max(p[0] for p in focus)
south, north = min(p[1] for p in focus), max(p[1] for p in focus)
span_x, span_y = (east - west) * MX, (north - south) * MY
scale = min((WIDTH - 40) / span_x, (HEIGHT - 50) / span_y)   # pixels per metre
mid_x, mid_y = (west + east) / 2, (south + north) / 2


def project(point):
    return ((point[0] - mid_x) * MX * scale + WIDTH / 2, (mid_y - point[1]) * MY * scale + HEIGHT / 2 + 4)


def simplify(points, tolerance):
    if len(points) < 3:
        return points
    (x1, y1), (x2, y2) = points[0], points[-1]
    dx, dy = x2 - x1, y2 - y1
    norm = math.hypot(dx, dy) or 1e-9
    far, worst = 0, -1.0
    for i, (x, y) in enumerate(points[1:-1], 1):
        gap = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / norm if norm > 1e-9 else math.hypot(x - x1, y - y1)
        if gap > worst:
            far, worst = i, gap
    if worst <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[:far + 1], tolerance)[:-1] + simplify(points[far:], tolerance)


def visible(points, margin=30):
    return any(-margin <= x <= WIDTH + margin and -margin <= y <= HEIGHT + margin for x, y in points)


def d(lines, tolerance=.6, closed=False):
    parts = []
    for line in lines:
        points = [project(p) for p in line]
        if not visible(points):
            continue
        points = simplify(points, tolerance)
        text = 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in points)
        parts.append(text + ('Z' if closed else ''))
    return ''.join(parts)


def fmt(value):
    return f'{value:.1f}'


# ---- Basemap file ------------------------------------------------------------
districts = load('districts.json')['features']
rings = []
for feature in districts:
    geometry_ = feature['geometry']
    polygons = geometry_['coordinates'] if geometry_['type'] == 'MultiPolygon' else [geometry_['coordinates']]
    rings += [polygon[0] for polygon in polygons]
basemap = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {HEIGHT}">
<!-- Central Hamm. Roads, rail and water: OpenStreetMap contributors (ODbL). Districts: Stadt Hamm open data. Built by scripts/build_hero_map.py. -->
<rect width="{WIDTH}" height="{HEIGHT}" fill="#EEF2F7"/>
<path d="{d(rings, .8, True)}" fill="#F8FAFC" stroke="#C3CCD8" stroke-width="1.2" stroke-dasharray="5 4" fill-rule="evenodd"/>
<path d="{d(geometry['street'], .7)}" fill="none" stroke="#DCE2EA" stroke-width=".8" stroke-linecap="round" stroke-linejoin="round"/>
<path d="{d(geometry['road'], .7)}" fill="none" stroke="#CBD3DE" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="{d(geometry['rail'], .7)}" fill="none" stroke="#94A3B8" stroke-width="1" stroke-dasharray="3 3"/>
<path d="{d(geometry['water'], .7)}" fill="none" stroke="#9CC9E0" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
'''
(PUBLIC / 'hero-basemap.svg').write_text(basemap, encoding='utf-8')

# ---- Inline routes -------------------------------------------------------------
lines = []
lines.append(f'<image href="/hero-basemap.svg" width="{WIDTH}" height="{HEIGHT}"/>')
labels = {'Mitte': [7.832, 51.672], 'Heessen': [7.852, 51.712], 'Bockum-Hövel': [7.752, 51.703], 'Herringen': [7.742, 51.662]}
lines.append('<g class="map-district">' + ''.join(
    f'<text x="{fmt(project(p)[0])}" y="{fmt(project(p)[1])}" text-anchor="middle">{name}</text>' for name, p in labels.items()) + '</g>')

lines.append('<g class="map-layer layer-today">')
for number, (carrier, points) in enumerate(today.items()):
    lines.append(f'<path id="today-{carrier.lower()}" class="map-route" pathLength="1" d="{d([points], .5)}" stroke="{CARRIER_COLORS[carrier]}" style="--d:{number * .15:.2f}s"/>')
for number, carrier in enumerate(today):
    lines.append(f'<circle class="mover" r="4.5" fill="{CARRIER_COLORS[carrier]}"><animateMotion dur="{18 + number * 2}s" begin="{number * .7:.1f}s" repeatCount="indefinite"><mpath href="#today-{carrier.lower()}"/></animateMotion></circle>')
lines.append('</g>')

lines.append('<g class="map-layer layer-loop">')
lines.append(f'<path id="loop-feeder" class="map-route feeder" pathLength="1" d="{d([loop_routes["feeder"]], .5)}"/>')
for number, hub in enumerate(hub for hub in hubs if hub['id'] in loop_routes):
    lines.append(f'<path id="loop-{hub["id"]}" class="map-route bike" pathLength="1" d="{d([loop_routes[hub["id"]]], .5)}" style="--d:{.35 + number * .12:.2f}s"/>')
lines.append('<circle class="mover van" r="5"><animateMotion dur="16s" repeatCount="indefinite"><mpath href="#loop-feeder"/></animateMotion></circle>')
for number, hub in enumerate(hub for hub in hubs if hub['id'] in loop_routes):
    lines.append(f'<circle class="mover bike" r="4"><animateMotion dur="{9 + number}s" begin="{number * .5:.1f}s" repeatCount="indefinite"><mpath href="#loop-{hub["id"]}"/></animateMotion></circle>')
lines.append('</g>')

lines.append('<g class="map-stops">' + ''.join(
    f'<circle cx="{fmt(project(p["point"])[0])}" cy="{fmt(project(p["point"])[1])}" r="2.6"/>' for p in parcels) + '</g>')
x, y = project(DEPOT)
sites = [f'<g class="map-site depot" transform="translate({fmt(x)} {fmt(y)})"><circle r="10"/><text y="4">D</text></g>']
for hub in hubs:
    x, y = project(hub['position'])
    sites.append(f'<g class="map-site hub" transform="translate({fmt(x)} {fmt(y)})"><circle r="6"/></g>')
x, y = project(STATION)
sites.append(f'<g class="map-site station" transform="translate({fmt(x)} {fmt(y)})"><rect x="-6" y="-6" width="12" height="12" rx="3"/></g>')
lines.append('<g class="map-sites">' + ''.join(sites) + '</g>')
hub_labels = {'mitte': ('Hamm Hbf', 10, 18), 'heessen': ('Mikrodepot Heessen', 10, -8), 'norden': ('Mikrodepot Norden', -10, -9), 'westen': ('Mikrodepot Westen', -10, 16)}
label_text = []
for hub in hubs:
    name, dx, dy = hub_labels[hub['id']]
    x, y = project(hub['position'])
    anchor = 'end' if dx < 0 else 'start'
    label_text.append(f'<text x="{fmt(x + dx)}" y="{fmt(y + dy)}" text-anchor="{anchor}">{name}</text>')
x, y = project(DEPOT)
label_text.append(f'<text x="{fmt(x)}" y="{fmt(y + 24)}" text-anchor="middle">Depot</text>')
lines.append('<g class="map-label">' + ''.join(label_text) + '</g>')

block = '<!-- hero-map:start (generated by scripts/build_hero_map.py) -->\n' + '\n'.join(lines) + '\n<!-- hero-map:end -->'
for page in (PUBLIC / 'index.html', PUBLIC / 'ideen' / 'index.html'):
    html = page.read_text(encoding='utf-8')
    html, count = re.subn(r'<!-- hero-map:start.*?<!-- hero-map:end -->', lambda _: block, html, flags=re.S)
    if count != 1:
        raise SystemExit(f'hero-map markers not found in {page}')
    page.write_text(html, encoding='utf-8')
print('today km', {c: round(sum(meters(a, b) for a, b in zip(p, p[1:])) / 1000, 1) for c, p in today.items()},
      'loop km', {k: round(sum(meters(a, b) for a, b in zip(p, p[1:])) / 1000, 1) for k, p in loop_routes.items()},
      'overflow', len(overflow), 'basemap bytes', len(basemap), 'inline bytes', len(block))
