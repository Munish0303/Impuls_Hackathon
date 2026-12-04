# Hamm Loop website and delivery interaction notes

Reviewed 4 December 2026 using the local Benefits page and route simulator in Edge. The map uses real Hamm geography. The 48 parcel destinations, carrier assignments, participation and journeys form a repeatable demonstration. No company manifest, driver shift, invoice or recipient survey accompanies them.

## What happens to a parcel

| Interaction | What the website represents | What the commercial pilot would need to record |
|---|---|---|
| Carrier → coordinator | Amazon, Hermes, DPD and GLS supply volume. Four own-brand tours can be replaced by one neutral doorstep tour from a common modeled depot. Carriers pay the operator. | Which carrier leg actually disappears, residual stops, inter-depot transport, induction scans, custody, cut-off, damage and exception ownership. |
| Coordinator → doorstep | Driver delivers the combined manifest. A return can be collected at the same stop and taken back. | Van and driver actually dispatched, paid start/end times, loading time, parking, service time, returned items and subsequent transport. |
| Employee → office reception → employee | In the office preset an opt-in diverts the parcel before the van visits the home. A single batch goes to the Technisches Rathaus area. The employee collects at reception and carries the parcel home. Other recipients receive doorstep delivery. | Who is in the office, permission to accept parcels, host time at receipt and release, secure storage, closing times, leftovers and any change to the commute. |
| Recipient → Hbf locker by choice | A preselected station collection skips the home attempt. The van loads the proposed open-access locker at Willy-Brandt-Platz. The recipient collects after loading. | Opt-in, notification, available compartment size, dwell time, actual collection and any extra travel. |
| Driver → absent recipient → Hbf locker | The driver still visits the home, keeps the missed parcel, then deposits it at Hbf during the same round. Baseline assumes a successful second attempt, usually added to the next round. | Whether the carrier would really retry, leave with a neighbour, use an existing shop or safe place, marginal retry minutes/km, overflow, expiry and recovery. |
| Carrier/shop → feeder → hub → cargo bike → household | The default scenario includes shop handovers, one feeder, up to four proposed hubs, bike rounds and van fallback outside the catchment. Its baseline includes the corresponding shop visits. | Site permissions, feeder and rider hours, transshipment, bikes and battery charging, capacity, insurance, replacement and onward returns. |
| School or station pickup → household | School requires opt-in and road-radius eligibility. Hbf-only represents planned pickup. Combined mode prioritises station opt-in. Recipient journeys play after handover. | Trip purpose, added round-trip distance, mode shift, collection failures and accessibility. |
| Operator → carrier invoice | The Benefits page allocates the six-parcel example price in proportion to each carrier's standalone vehicle cost, including a 20% markup on operator vehicle cost. | Actual service price, scope of costs, minimum volume and retained carrier costs. Public support, host labour and recipient travel each have a separate payer. |

## What a visitor can change or inspect

- **Benefits page.** Switch the map between separate carriers and Hamm Loop, open a scenario card, inspect the six-parcel fee split and change the annual calculator's geography, carrier count, participating share, days, vehicle cost, fuel consumption and electric-van assumption.
- **Scenario and demand.** Open the 48-address e-bike, office, Hbf or separate-vans preset, or start empty. Office participation defaults to 20%. Hbf defaults to 4% choosing the station and 7% absent. Changing sliders reflags fixed draws. The same addresses can be compared under another route mode.
- **Map and manifest.** Select district, facility or hub, pan and zoom, show shops/lockers, move the depot or an editable collection point, choose a carrier, add by street or map, set eligibility and absence, add returns, remove or undo parcels, clear or reset, and dispatch sample parcels at supported neighbourhood hubs.
- **Operations.** Select or follow a driver, bike or recipient, pause/restart, change playback speed, scrub through the timeline and inspect the stop order. Modeled van travel uses 32 km/h and 20 seconds per stop. These animation assumptions also enter the driver's estimated time saving.
- **Comparison.** Change fuel use, vehicle €/km including fuel, coordination fee, bike rate, handling and hub overhead as applicable. Collection scenarios expose extra recipient round-trip car km per parcel. Hbf adds a locker fee per deposited parcel and a choice between integrated retries and a dedicated run. The pickup comparison applies the coordination fee on both sides.

## What the default screens actually show

| Screen | Reference → alternative | Result read from the site |
|---|---|---|
| Separate vans → coordinated doorstep, 48 parcels | 129.92 → 61.12 van-km | 68.79 km, €44.72 in modeled vehicle cost and 16.59 kg tailpipe CO₂ saved |
| Office drop | Coordinated doorstep 61.12 → 54.12 van-km | 11 of 48 go to reception. 7.01 km and 16.8 driver minutes saved |
| Hbf Paketstation | Coordinated doorstep including retries 66.21 → 60.16 van-km | 7 of 48 go to Hbf, 3 by choice and 4 after a miss. 6.06 km and 13.4 driver minutes saved |
| Feeder and cargo bikes | 171.17 van-km → 35.72 van-km plus 58.38 bike-km | 44 parcels by bike, 4 by van. Displayed operating cost €111.26 → €52.61 and operating CO₂ 41.29 → 9.02 kg |
| Homepage annual calculator | Hamm-Mitte, four carriers, 50% participating stops, 300 days, electric shared vans | 33,118 fewer km, €21,527 of modeled vehicle cost, 1,035 driving hours and 13.7 t annual operating CO₂ reduction. About 8.0 t comes from distance and 5.7 t from electrification. |

In the e-bike preset the feeder visits two distinct shops, unloads at four hubs, serves four outlying homes and returns to the depot. Riders take 21 parcels from Hbf, 6 from Heessen, 7 from Norden and 10 from Westen. Hbf needs two loads. All bikes return to their hubs. Each rider's departure depends on the feeder reaching that hub. The [microhub cost analysis](hamm-delivery-savings-research.md#four-microhubs-one-feeder-van-and-cargo-e-bikes) counts this waiting time under two staffing arrangements.

The simulator calculates differences before rounding rows. The homepage fee table uses six parcels. Its 6.5 km Hbf example also uses six and includes planned pickups. The calculator models annual in-area distance with a density formula. Adding those results to the 48-parcel round would count different populations and some benefits twice.

Project references: [Benefits page](../public/index.html), [annual calculator and allocation](../public/benefits.js), [simulator controls](../public/demo/index.html), [routing and accounting](../public/simulator.js), [sample inputs](../public/data/scenarios.json).
