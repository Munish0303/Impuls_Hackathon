"""Replay paired manifests with the website's routing code, without editing the site."""
import csv
import functools
import http.server
import os
import threading
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright
from scipy.spatial import cKDTree

from build_scenarios import ROOT, STOREY_M, centre, footprint, inside, load

OUT = ROOT / "docs" / "mitte-route-runs.csv"
SIZES = (15, 25, 35)
REPEATS = 60
SEED = 41021

# Expose a read-only replay on the in-memory browser copy. The shipping site
# still owns snapping geometry, shortest paths, route ordering and hub policy.
HOOK = """
window.pilotNetwork = network.map(id => [id, ...nodes[id].point]);
window.pilotReplay = batches => batches.map(batch => {
  const depot = state.depot, hub = hubs.find(h => h.id === 'mitte');
  const ids = new Set([depot, hub.node, hub.shopNode, ...batch.map(p => p.id)]);
  const trees = new Map([...ids].map(id => [id, shortest(id)]));
  const options = {hubs:[hub], depot, trees, roundTrip:buildTour, routeFromOrder};
  const plan = planMicrohubs({...options, parcels:batch, brands:[...new Set(batch.map(p => p.carrier))]});
  const pool = planMicrohubs({...options, parcels:batch.map(p => ({...p, carrier:'one'})), brands:['one']});
  const sum = (list, fn) => list.reduce((s, x, i) => s + fn(x, i), 0);
  const r = plan.bikes[0];
  const feed = plan.feeder;
  const unloadIndex = feed.stops.findIndex(s => s.hub);
  const before = unloadIndex < 0 ? [] : feed.stops.slice(0, unloadIndex + 1);
  const terminals = routes => sum(routes, x => x.order.length - 3);
  return {
    parcels:batch.length, carriers:plan.direct.length, bike_parcels:plan.bikeParcels,
    separate_km:sum(plan.direct,x=>x.meters)/1000, separate_doors:terminals(plan.direct),
    pooled_km:pool.direct[0].meters/1000, pooled_doors:terminals(pool.direct),
    feeder_km:feed.route.meters/1000, bike_km:r ? r.route.meters/1000 : 0,
    feeder_doors:feed.stops.filter(s=>s.label==='Delivering by van').length,
    bike_doors:r ? r.stops.filter(s=>!s.label.startsWith('Reloading')).length : 0,
    reloads:r ? r.stops.filter(s=>s.label.startsWith('Reloading')).length : 0,
    wait_van_km:sum(before,(s,i)=>trees.get(feed.route.order[i]).cost[s.node])/1000,
    wait_doors:before.filter(s=>s.label==='Delivering by van').length
  };
});
"""


class QuietServer(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def candidate_buildings():
    district = next(f for f in load("districts.json")["features"] if f["properties"]["name"] == "Mitte")
    geometry = district["geometry"]
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    points, weights = [], []
    for height, ring in load("buildings.json"):
        point = centre(ring)
        if not any(inside(point, p[0]) and not any(inside(point, hole) for hole in p[1:]) for p in polygons):
            continue
        area = footprint(ring)
        if area >= 50:
            points.append(point)
            weights.append(area * max(1, round(height / STOREY_M)))
    return np.array(points), np.array(weights)


def generate(page):
    network = np.array(page.evaluate("window.pilotNetwork"))
    scale = np.array([69000, 111200])
    tree = cKDTree(network[:, 1:] * scale)
    points, weights = candidate_buildings()
    distance, index = tree.query(points * scale)
    eligible = distance < 500
    nodes = network[index[eligible], 0].astype(int)
    weights = weights[eligible] / weights[eligible].sum()
    sample = [p for p in load("scenarios.json")["parcels"] if p["district"] == "Mitte"]
    seed_batch = [{"id": int(network[tree.query(np.array(p["point"]) * scale)[1], 0]),
                   "carrier": p["carrier"]} for p in sample]
    rng = np.random.default_rng(SEED)
    manifests = [("reference", seed_batch)]
    for repeat in range(REPEATS):
        for size in SIZES:
            # Sampling parcels with replacement permits shared buildings/stops.
            chosen = rng.choice(nodes, size=size, replace=True, p=weights)
            labels = rng.choice([p["carrier"] for p in sample], size=size)
            manifests.append(("check" if repeat % 5 == 0 else "fit",
                              [{"id": int(node), "carrier": label} for node, label in zip(chosen, labels)]))
    rows = []
    for i in range(0, len(manifests), 6):
        part = manifests[i:i + 6]
        results = page.evaluate("batch => window.pilotReplay(batch)", [batch for _, batch in part])
        rows.extend({"split": split, "run": i+j, **row}
                    for j, ((split, _), row) in enumerate(zip(part, results)))
    reference = rows[0]
    assert abs(reference["pooled_km"] - 32.45029) < .001 and reference["bike_parcels"] == 25
    assert abs(reference["separate_km"] - 71.38123) < .001 and abs(reference["bike_km"] - 31.28818) < .001
    with OUT.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, rows[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(rows)} route sets; {len(nodes)}/{len(points)} eligible mapped buildings; {OUT}")


def main():
    handler = functools.partial(QuietServer, directory=ROOT / "public")
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        thread = threading.Thread(target=server.serve_forever)
        thread.start()
        try:
            edge = Path(os.environ.get("ProgramFiles(x86)", ".")) / "Microsoft/Edge/Application/msedge.exe"
            with pw.chromium.launch(executable_path=edge if edge.exists() else None) as browser:
                page = browser.new_page()
                script = (ROOT / "public/simulator.js").read_text(encoding="utf-8")
                anchor = "    function recalculate() {"
                if script.count(anchor) != 1:
                    raise ValueError("The route engine changed; review the replay entry point.")
                page.route("**/simulator.js*", lambda route: route.fulfill(
                    body=script.replace(anchor, HOOK + anchor), content_type="application/javascript"))
                page.goto(f"http://127.0.0.1:{server.server_port}/demo/?scenario=ebikes")
                page.wait_for_function("Boolean(window.pilotNetwork && window.pilotReplay)")
                generate(page)
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
