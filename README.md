# Hamm Loop Logistics

An interactive map and delivery-route simulator for the Hammer Makeathon. Compare DHL, Hermes, GLS, and DPD running separate depot tours with a third-party van delivering their combined parcel list. The simulator opens on a real-life base case: 48 delivery addresses sampled from OpenStreetMap buildings in Hamm, delivered by a feeder van and cargo e-bikes. Office drop, Hamm Hbf Paketstation and today's separate vans are also available.

## Run locally

```sh
python -m http.server 8000 --directory public
```

Open [localhost:8000](http://localhost:8000) for the Benefits page and [localhost:8000/demo/](http://localhost:8000/demo/) for the live route simulator. Both run in the browser with local data and do not need an API key.

On Windows with Edge and Python Playwright installed, run `python scripts/check_site.py` to check the real-life scenarios, route calculations, carrier selection, map focus, mobile layout and the home page.

The sample round and the home page map are generated from the data in `public/data/`. After changing that data, rebuild them in this order:

```sh
python scripts/build_scenarios.py
python scripts/build_hero_map.py
```

## Benefits page

The home page, [localhost:8000](http://localhost:8000), explains the Challenge 3 idea ("One City, Many Carriers") as a normal scrolling page. The hero map shows the demo's 48 sample addresses on central Hamm's real streets, switching between today's four carrier vans and the Hamm Loop feeder van with cargo e-bikes. The page covers what we provide, four real-life scenarios that open the demo directly, how carriers save money (with a fair cost split worked through for the demo round), how the service cuts CO₂, a savings calculator, and who builds, uses and pays for it. The header links it with the live demo.

The calculator estimates tour length as 0.7124 × 1.3 × √(stops × area), using Beardwood–Halton–Hammersley with a factor for real roads. *K* equal-volume carriers covering the same area therefore drive √*K* times as far as one shared route. The default uses the rounded planning estimate of 5,000 shipments per day in Hamm-Mitte and converts it to 2,625 stops using the 2018 ICEM ratio. The headline, environment figures and daily cost split use the full-volume scenario for four carriers. The Hbf estimate uses separate assumptions for locker eligibility, uptake and failed first attempts. Depot-to-area driving, driver wages and locker rent are left out. The page lists the sources and assumptions.

## Deploy from GitHub to Vercel

1. Push this folder to a GitHub repository.
2. In [Vercel](https://vercel.com/new), import the repository and keep the repository root as the project root.
3. Deploy. The checked-in configuration serves `public/` as a static site, with no build or environment variables.

[Vercel build configuration](https://vercel.com/docs/builds/configure-a-build)

## Real-life scenarios

The cards above the map load one scenario each. A scenario can also be opened by link, for example `/demo/?scenario=office`.

| Card | Link value | What it shows |
| --- | --- | --- |
| Shared round + e-bikes (default) | `ebikes` | One feeder van supplies the four proposed microhubs; cargo e-bikes deliver within 3 km by road. Compared with each carrier driving its own van. |
| E-bikes + pickup | `ebikes-pickup` | The feeder van also drops opt-in parcels at the Technisches Rathaus and Hamm Hbf. Set each rate independently. If both apply, Hbf takes priority. The impact compares the same parcels against doorstep delivery using the same microhubs. Any extra recipient driving can be included. |
| Office drop | `office` | Recipients who work by the Technisches Rathaus collect at reception. Opt-in rate slider, default 20% (an assumption: there is no Hamm survey yet). |
| Hamm Hbf Paketstation | `hbf` | Station pickup (default 4%, the national Paketstation share in the BPEX KEP study 2026) and not home at the first attempt (default 7%, from the BVOH/parcelLab first-attempt rates of 92–93% for GLS, Hermes and DPD). |
| Today: separate vans | `today` | The baseline: DHL, Hermes, DPD and GLS each drive their own van. |
| Your own route | `custom` | An empty map with parcel picking switched on. |

All real-life cards use the same sample round in `public/data/scenarios.json`, built by `scripts/build_scenarios.py`:
- 48 OpenStreetMap buildings within 2.6 km of a proposed microhub, weighted by floor area (footprint × estimated storeys) and at least 80 m apart, drawn with a fixed seed.
- Illustrative carrier mix for the sample round: 19 DHL, 11 Hermes, 11 DPD and 7 GLS.
- Each parcel has three fixed random draws, so a rate slider always flags the same recipients.

The round is one sample, not a full day: ICEM counted 2,100 stops a day in Hamm-Mitte in 2018, about 2,600 with growth to 2025. The distances describe this sample only. Changing the route scenario under **Route simulator** keeps the parcels and clears the card selection.

## Use the map

- Select **Microhubs & cargo e-bikes** to compare independent vans with a shared feeder van and bike rounds, using the same PaketShops and recipients. Bikes wait for the feeder and deliver up to 12 modeled parcels per round to recipients' addresses. The van delivers parcels beyond the 3 km road-distance catchment. See the [Hamm microhub research note](docs/microhub-research.md) for site evidence and authorization requirements.
- The microhub comparison includes modeled van and bike travel, grid electricity, handling, a per-hub fee, and the optional coordination fee. Routes use the existing two-way road graph as a bike-distance proxy. Returns collected by bike end at the hub. Upstream parcel transport and onward return transportation are outside this comparison.

- Choose DHL, Hermes, GLS, or DPD and add parcels by street name or map click. The street is optional: select **Pick on map**, or **Add parcel** with an empty street, then click the map to drop a parcel at that point. Picking stays on so you can add several parcels; press Esc or **Stop picking** to finish. A map-picked parcel is labelled with the nearest mapped street. To remove a parcel from the route, click its numbered marker on the map (the cursor changes to a pointer) or select × next to it in the parcel list. **Undo removal** in the status message, or **Undo**, brings it back. Street search uses a representative point on the mapped street. Pickup eligibility controls apply to newly added parcels. Move the depot or a collection point using the map action menu.
- Select **Collect a return** when creating a parcel, or edit the return checkbox in the parcel list. The van collects one return at the same handoff and carries it back to the depot. A return adds 15 simulated seconds of handling and shares the original delivery stop and driving distance. In pickup scenarios, the return is handed over at the assigned office or station.
- Compare the separate and shared routes, including kilometers, modeled diesel use, operating cost and tailpipe CO₂. The initial comparison assumes 9 L/100 km, €0.65/km including fuel, and no coordination fee. The values are editable. A single modeled depot, a single shared van with sufficient capacity, and comparable vehicles are assumed. Carrier names are simulation labels and the app does not represent their actual operations.
- Select a route and open **Route breakdown and assumptions** to see its stop order. Scenarios use the same parcel set.
- Vans start moving automatically unless reduced motion is enabled. Select a vehicle in the route panel or on the map to track it. Pause, restart and speed controls affect playback. The animation uses 32 km/h driving and 20 simulated seconds at a delivery stop. It represents the calculated routes and does not use live GPS.
- Select a vehicle card to follow it, or drag the **Simulated time** slider to pause and inspect any point in the route.
- Use **Carrier facilities** to jump to the DHL delivery base in Hamm-Uentrop. The map, route network, and destination selection use Hamm’s official district boundaries.
- Turn on **Show parcel shops and lockers** under **Map editing and pickup options** to show the pickup points on the map.

The simulator has no fixed parcel cap. On the simplified two-way street graph, it finds the shortest round trip for up to ten distinct stops. For larger routes, it uses nearest-neighbor ordering and local improvements to find a short route. Station pickup requires opt-in. The model measures route distance and stops. Collection scenarios can include modeled recipient driving. Live traffic, turn restrictions, and carrier operating constraints are outside the model. The office and Hamm Hbf pickup points are proposals.

## Data and coverage

- Road, rail, waterway, landmarks and the public pickup-point snapshot use [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the ODbL. The local snapshot reflects mapped features in the area around Hamm and is incomplete. See the [DHL finder](https://www.dhl.de/de/privatkunden/dhl-standorte-finden.html) and [Hermes finder](https://www.myhermes.de/paketshop/) for current consumer locations.
- [Stadt Hamm district boundaries](https://hamm.opendata.ruhr/dataset/stadtbezirksgrenzen-der-stadt-hamm) use the [Data Licence Germany Attribution 2.0](https://www.govdata.de/dl-de/by-2-0). Coordinates are rounded for display.
- `public/data/scenarios.json` and `public/hero-basemap.svg` are generated from the OpenStreetMap, microhub and district data above by the two build scripts.
- Facilities in `public/data/facilities.json` carry their own source and, where available, a mapped location. The Hamm-Uentrop DHL site is a delivery base. The Weetfeld site is a historically reported warehouse.
- The pinned D3 library is redistributed with its license in `public/vendor/`.
- The interface uses locally served Inter (text) and Archivo (headings; variable weight and width, Latin subset from @fontsource-variable/archivo). Their Open Font License texts are in `public/vendor/fonts/`.

### Neighborhood hubs and collection trips

In **Microhubs & e-bikes**, click the Norden or Westen map pin and use the sample parcel button to dispatch a local bike round. The sample deliveries use mapped streets within the 3 km road catchment.

Select **Office collection** or **Hamm Hbf only** under Route scenario to compare the same parcels against a coordinated doorstep van. Playback shows the van handing over at the collection point and each recipient then taking the parcel home. Set extra recipient driving to explore a dedicated collection trip. Map editing lets you move the office and set pickup preferences for newly created parcels.

Select **Hbf Paketstation (missed deliveries)** to test a carrier-neutral parcel locker at Hamm Hbf. Mark parcels **Not home** in the parcel list, or tick *Recipient not home at the first attempt* before adding one. The van attempts those doorsteps, keeps the parcels and loads them into the locker later in the same round. The comparison is doorstep delivery plus a successful second attempt, either added to the next round (default, average km per stop) or as a dedicated run. An optional per-parcel Paketstation cost covers locker fees.

See the [Hamm density and collection research](docs/density-and-pickup.md) for site selection, evidence and pilot assumptions.
