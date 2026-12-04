# Hamm Parcel Lab

An interactive 3D map and delivery-route simulator for the Hammer Makeathon. Compare Amazon and Hermes running separate depot tours with a third-party van delivering their combined parcel list. The original school and Hamm Hbf pickup scenarios are also available.

## Run locally

```sh
python -m http.server 8000 --directory public
```

Open [localhost:8000](http://localhost:8000). The app runs in the browser with local data and does not require an API key.

On Windows with Edge and Python Playwright installed, run `python scripts/check_site.py` to check route calculations, carrier filters, map focus and mobile layout.

## Deploy from GitHub to Vercel

1. Push this folder to a GitHub repository.
2. In [Vercel](https://vercel.com/new), import the repository and keep the repository root as the project root.
3. Deploy. The checked-in configuration serves `public/` as a static site, with no build or environment variables.

[Vercel build configuration](https://vercel.com/docs/builds/configure-a-build)

## Use the map

- Select **PaketShops → microhubs → cargo e-bikes** to compare independent vans with a shared feeder van and bike rounds, using the same PaketShops and recipients. Choose Hamm Hbf, Heessen, or both. Bikes wait for the feeder and carry up to 12 modeled parcels per round. Destinations beyond the 3 km road-distance catchment stay on the van. See the [Hamm microhub research note](docs/microhub-research.md) for site evidence and authorization requirements.
- The microhub comparison includes modeled van and bike travel, grid electricity, handling, a per-hub fee, and the optional coordination fee. Routes use the existing two-way road graph as a bike-distance proxy. Returns collected by bike end at the hub. Upstream parcel transport and onward return transportation are outside this comparison.

- Choose Amazon or Hermes and add parcels by street name or map click. Street search uses a representative point on the mapped street. The school and station eligibility controls apply to the next parcel. Move the depot or school site using the map action menu.
- Select **Collect a return** when creating a parcel, or edit the return checkbox in the parcel list. The van collects one return at the same handoff and carries it back to the depot. A return adds 15 simulated seconds of handling and shares the original delivery stop and driving distance. In pickup scenarios, the return is handed over at the assigned school or station.
- Select **3D buildings** for a tilted view centered on Hamm Hbf at city zoom. Pan and zoom to inspect real OpenStreetMap building footprints. Heights come from mapped height or floor counts where available, with an 8 m fallback.
- Compare the separate and shared routes, including kilometers, modeled diesel use, operating cost and tailpipe CO₂. The initial comparison assumes 9 L/100 km, €0.65/km including fuel, and no coordination fee. The values are editable. A single modeled depot, a single shared van with sufficient capacity, and comparable vehicles are assumed. Carrier names are simulation labels and the app does not represent their actual operations.
- Select a route to see its stop order. All four scenarios are calculated for the same parcel set.
- Vans start moving automatically unless reduced motion is enabled. Use **Follow a vehicle** or click a van to track it. Pause, restart and speed controls affect playback. The animation uses 32 km/h driving and 20 simulated seconds at a delivery stop. It represents the calculated routes and does not use live GPS.
- Select a vehicle card to follow it, or drag the **Simulated time** slider to pause and inspect any point in the route.
- Use **Carrier facilities** to jump to the DHL delivery base in Hamm-Uentrop. The tilted aerial view has extruded buildings at closer zoom levels. The map, route network, and destination selection use Hamm’s official district boundaries.
- The carrier directory lets you filter by DHL, Hermes, and facility type. Select **Show on Hamm map** on a local listing to focus it. With the carrier layer enabled, choose **Inspect district** to click its yellow DHL or blue Hermes markers directly. Regional listings link to OpenStreetMap.

The simulator has no fixed parcel cap. On the simplified two-way street graph, it finds the shortest round trip for up to ten distinct stops. For larger routes, it uses nearest-neighbor ordering and local improvements to find a short route. It uses straight-line school eligibility. Station pickup requires opt-in. The model measures van distance and stops, excluding customer travel, live traffic, turn restrictions, and carrier operating constraints. The school and Hamm Hbf pickup points are proposals.

## Data and coverage

- Road, rail, waterway, landmarks and the public pickup-point snapshot use [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the ODbL. The local snapshot reflects mapped features in the area around Hamm and is incomplete. See the [DHL finder](https://www.dhl.de/de/privatkunden/dhl-standorte-finden.html) and [Hermes finder](https://www.myhermes.de/paketshop/) for current consumer locations.
- [Stadt Hamm district boundaries](https://hamm.opendata.ruhr/dataset/stadtbezirksgrenzen-der-stadt-hamm) use the [Data Licence Germany Attribution 2.0](https://www.govdata.de/dl-de/by-2-0). Coordinates are rounded for display.
- Facilities in `public/data/facilities.json` carry their own source and, where available, a mapped location. The Hamm-Uentrop DHL site is a delivery base. The Weetfeld site is a historically reported warehouse. The directory includes Hamm carrier locations.
- The pinned D3 library is redistributed with its license in `public/vendor/`.
- The interface uses locally served Inter and Manrope fonts. Their Open Font License texts are in `public/vendor/fonts/`.
- The bundled aerial backgrounds are digital orthophotos from [Geobasis NRW’s DOP service](https://www.wms.nrw.de/geobasis/wms_nw_dop), available under [DL-DE Zero 2.0](https://www.govdata.de/dl-de/zero-2-0).

### Neighborhood hubs and collection trips

In **Microhubs & e-bikes**, select Norden or Westen and choose **Add four sample parcels near this hub** to dispatch a local bike round. The sample deliveries use mapped streets within the 3 km road catchment.

Select **School drop-off** or **Office drop-off** under Route scenario to compare the same parcels against a coordinated doorstep van. Set extra recipient driving to explore a dedicated collection trip. Map editing lets you move either collection point and set eligibility for newly created parcels.

See the [Hamm density and collection research](docs/density-and-pickup.md) for site selection, evidence and pilot assumptions.
