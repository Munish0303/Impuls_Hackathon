# Hamm Loop Logistics

An interactive map and delivery-route simulator for the Hammer Makeathon. Compare DHL, Hermes, GLS, and DPD running separate depot tours with a third-party van delivering their combined parcel list. The simulator opens on a real-life base case: 48 delivery addresses sampled from OpenStreetMap buildings in Hamm, delivered by a feeder van and cargo e-bikes. Office drop, Hamm Hbf Paketstation and today's separate vans are also available.

## Run locally

```sh
python -m http.server 8000 --directory public
```

Open [localhost:8000](http://localhost:8000) for the home page (the innovation page), [localhost:8000/vorteile/](http://localhost:8000/vorteile/) for the Benefits page and [localhost:8000/demo/](http://localhost:8000/demo/) for the live route simulator. Both run in the browser with local data and do not need an API key.

On Windows with Edge and Python Playwright installed, run `python scripts/check_site.py` to check the real-life scenarios, route calculations, carrier selection, map focus, mobile layout and the home page.

The sample round and the home page route map are generated from the data in `public/data/`. After changing that data, rebuild them in this order:

```sh
python scripts/build_scenarios.py
python scripts/build_hero_map.py
```

The city-wide network section uses `public/data/network.json`, built separately by `python scripts/build_network.py`.

## Benefits page

The Benefits page, [localhost:8000/vorteile/](http://localhost:8000/vorteile/), explains the Challenge 3 idea ("One City, Many Carriers") as a normal scrolling page. Its hero card compares one delivery day in Hamm-Mitte: four separate carrier rounds against one consolidated round, with the kilometres, driving time and CO₂ saved per day. The card's figures come from the same savings model as the calculator below it. The page covers what we provide, four real-life scenarios that open the demo directly, how carriers save money (with a fair cost split worked through for the demo round), how the service cuts CO₂, a savings calculator, and who builds, uses and pays for it. The header links it with the live demo.

The calculator estimates tour length as 0.7124 × 1.3 × √(stops × area), using Beardwood–Halton–Hammersley with a factor for real roads. *K* equal-volume carriers covering the same area therefore drive √*K* times as far as one shared route. The default uses the rounded planning estimate of 5,000 shipments per day in Hamm-Mitte and converts it to 2,625 stops using the 2018 ICEM ratio. The headline, environment figures and daily cost split use the full-volume scenario for four carriers. The Hbf estimate uses separate assumptions for locker eligibility, uptake and failed first attempts. Depot-to-area driving, driver wages and locker rent are left out. The page lists the sources and assumptions.

## Innovation page

The home page, `/` ("Idee und Innovation", linked as *Innovation* in every header), sets out the concept behind Hamm Loop in six building blocks. Each has its arguments, the figures that back them and what it needs:

- **Why carriers cooperate:** carriers keep their profitable routes outside the centre. Hamm Loop takes over the high-cost city-centre stops, bundles several carriers on one route and bills a share of each carrier's saving.
- **Consolidation on the city edge:** parcels are sorted into trailers by bike route at a site near the motorway. E-vans shuttle the trailers to transfer points, where cargo e-bikes hitch up and deliver. No sorting space is needed in the centre.
- **Neutral parcel lockers:** unstaffed, carrier-neutral lockers and kiosks at third places (universities, gyms, the station, supermarkets) that recipients opt into as their delivery address. They cut failed trips and return trips.
- **Curb access as the incentive:** the city reserves loading zones and time windows for consolidated or zero-emission vehicles, in line with the Masterplan Mobilität target of 30% less traffic CO₂ by 2030.
- **The microhub as an energy node:** solar on the roof, daytime charging and the fleet as overnight storage, with the IfSK as a research partner.
- **Jobs for students:** flexible cargo bike, sorting and planning shifts. Pedal-assisted cargo bikes up to 25 km/h need no driving licence.

The page is static: German by default, with English from `site-copy.js`. Styles are in `public/ideas.css`, on top of `benefits.css`. The page opens with the animated route map: the demo's 48 sample addresses on central Hamm's real streets, switching between today's four carrier vans and the Hamm Loop feeder van with cargo e-bikes. `scripts/build_hero_map.py` writes it into the page and `public/hero-map.js` runs the toggle. The old `/ideen/` address redirects to `/`. Every section has an illustration in `public/img/ideen/` (WebP), taken from the team's pitch graphics. The overview graphic in the carrier section keeps its speech bubbles; in the others, headlines, logos and labels were removed by cropping and filling.

## Tracking page

[localhost:8000/tracking/](http://localhost:8000/tracking/) shows how a customer follows a parcel that HAMM.Loop delivers for the original carrier. Two sample shipments play through: a doorstep delivery (`LOOP-1048`) and a missed DHL attempt that goes on to a DHL Packstation (`LOOP-1086`).

Until the parcel arrives, the customer can choose how to receive it:

- **To the door in a time window.** Any time of day, or a two-hour window between 8:00 and 20:00. With a window chosen, the demo assumes someone is home, so the missed attempt drops out of the history.
- **To a neutral parcel station.** Four example stations near the delivery address, with walking times. The live route then goes to the station (P on the map), the history shows "In Ihrer Paketstation" with a pickup code, and the doorstep and DHL steps drop out.

The choice locks once the delivery or delivery attempt has happened. Choices are kept per shipment while the page is open; nothing is stored or sent.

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

## City-wide network

Below the simulator, **Ein Netz für die ganze Stadt** scales the idea to all of Hamm, starting small. Carriers (DHL, Hermes, DPD, GLS, UPS) drop parcels at microhubs. From each hub, Hamm Loop delivers by cargo e-bike as far out as that is cheaper, and by e-van beyond.

- **Starter network.** `scripts/build_network.py` builds 7 hubs. Two are the researched Mitte sites (Hamm Hbf, Westen). Up to five more sit elsewhere; Heessener Markt stays fixed and the rest come from floor-area-weighted k-means over OpenStreetMap buildings, ignoring footprints over 2,500 m² such as halls and warehouses. Each area belongs to its nearest hub within 5 km. A hub with fewer than 900 delivery stops a day is dropped and the layout is rebuilt without it, so every hub has a full workload (currently 1,300–2,500 stops a day each, 99.8% of floor area covered). New hubs are named after the nearest street. They are model proposals, not checked sites.
- **Demand.** About 13,200 delivery stops a day citywide, the same estimate as the Benefits page, spread by floor area. `network.json` stores each hub's area in 250 m distance bands.
- **Bike or van.** For each hub the page picks the bike radius that makes delivery cheapest under the current settings. Bikes stop at the door but ride slower (18 vs 32 km/h) and return to the hub every 12 parcels. Vans need extra time to park and walk, which grows with stop density (1.5 min per stop at 300 stops/km², editable). With the defaults, bikes cover up to 1.5 km around Hamm Hbf and Westen, 1.25 km at Oswaldstraße, 0.5–0.75 km at the outer hubs, and none at Zum Bergwerk.
- **Three building blocks.**
  1. *Expensive stops:* failed first attempts go to the nearest hub instead of back to the door, for carriers and for Hamm Loop.
  2. *Neutral delivery address:* recipients use their hub as their address. The last step is pickup or e-van delivery, paid by recipients or carriers.
  3. *Energy hub:* solar on each active hub against the fleet's charging demand, with surplus to the neighbourhood.
- **Areas.** Every hub area starts handed over whole. Click a hub, its area or its checkbox to give it back to the carriers; blocks 1 and 2 still apply there.
- **Pricing.** *Gain sharing* (the default) has each carrier pay a fixed share of what it saves, so every carrier comes out ahead and any shortfall shows as Hamm Loop's funding gap. *Cost price* charges Hamm Loop's cost in each area plus a markup.
- **Model.** Route length follows Beardwood–Halton–Hammersley, as on the Benefits page, but this section also counts driver time (€28/h, 2 minutes per stop) and parking time. Bundling and bikes make Hamm Loop's delivery cheaper than the carriers' own, but handling (€0.20 a parcel) and hub rent outweigh that, so the full network shows a funding gap. Outer hubs come close to break-even because carriers also save the long drive out from their depot. Market shares, costs and energy prices are editable assumptions under *Annahmen und Methode*.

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
