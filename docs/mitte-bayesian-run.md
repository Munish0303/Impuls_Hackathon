# Hamm-Mitte model run

One Hbf microhub, one feeder and one cargo bike over five operating days. Seed 41022. 20,000 independent draws. 0 field rate measurements. 144 synthetic route sets fitted, 36 held out and one reference replay. All bands show 5th percentile / median / 95th percentile. Positive differences favour the Hbf hub.

## Next five-day week

| Measure | Four carrier labels, separate | Pooled van | Hbf feeder + bike |
|---|---:|---:|---:|
| van_km | 320.32 / 364.58 / 404.35 | 135.15 / 152.44 / 169.05 | 58.76 / 71.41 / 83.52 |
| bike_km | 0.00 / 0.00 / 0.00 | 0.00 / 0.00 / 0.00 | 114.70 / 141.22 / 174.78 |
| diesel_L | 23.79 / 32.83 / 44.91 | 10.02 / 13.76 / 18.76 | 4.54 / 6.45 / 9.01 |
| electricity_kWh | 0.00 / 0.00 / 0.00 | 0.00 / 0.00 / 0.00 | 1.73 / 2.85 / 4.72 |
| paid_hours | 10.64 / 15.22 / 21.99 | 5.46 / 8.13 / 12.70 | 10.63 / 14.52 / 20.41 |
| cost_EUR | 468.06 / 590.37 / 756.86 | 220.00 / 287.47 / 396.70 | 349.65 / 449.57 / 595.24 |
| CO2_kg | 63.77 / 87.99 / 120.37 | 26.85 / 36.86 / 50.26 | 13.17 / 18.29 / 25.23 |
| EUR per completed parcel | 3.73 / 4.76 / 6.33 | 1.78 / 2.33 / 3.21 | 2.91 / 3.64 / 4.71 |

Weekly parcels 95.00 / 125.00 / 155.00. Bike parcels 89.00 / 121.00 / 153.00.

## Savings from switching to the hub

| Period and reference | EUR saved | kg CO₂ saved | P(cost lower) | P(CO₂ lower) | P(both) |
|---|---:|---:|---:|---:|
| Mean week, Separate vans | 52.11 / 139.14 / 232.88 | 53.02 / 69.99 / 91.71 | 99.47% | 100.00% | 99.47% |
| Mean week, Pooled van | -230.56 / -159.59 / -106.33 | 13.80 / 18.60 / 24.71 | 0.00% | 100.00% | 0.00% |
| Next week, Separate vans | 34.34 / 139.52 / 250.36 | 49.77 / 69.62 / 96.01 | 98.37% | 100.00% | 98.37% |
| Next week, Pooled van | -248.71 / -157.70 / -94.53 | 12.48 / 18.46 / 26.55 | 0.00% | 100.00% | 0.00% |

To cover the hub's modeled cost, the share of the separate carriers' original cost that would have to disappear is 62.76 / 76.14 / 93.66% (5th percentile / median / 95th percentile, before operator markup).

## Operating sensitivities

All rows use the same predicted days and random draws.

| Alternative | EUR saved vs separate | EUR saved vs pooled |
|---|---:|---:|
| No paid feeder wait | 45.14 / 152.15 / 266.83 | -236.84 / -145.01 / -80.46 |
| All feeder wait paid | 23.69 / 126.95 / 233.94 | -261.10 / -170.49 / -108.49 |
| €15 per active hub-day | -33.16 / 72.02 / 182.86 | -316.21 / -225.20 / -162.03 |
| Four-hour rider booking | -147.23 / -48.21 / 85.30 | -400.43 / -351.52 / -266.62 |

## Diagnostics

The original 25-parcel example reproduces all three modeled costs to €0.01 and all three emissions totals to 0.01 kg with the original 20-second doorstep time and zero paid wait.

Separate vans: size-stratified 90% empirical geometry bands covered 33/36 held-out cost differences and 32/36 emissions differences. Mean absolute errors vs stratum means were €6.22 and 1.14 kg per day at fixed rates.

Pooled van: size-stratified 90% empirical geometry bands covered 30/36 held-out cost differences and 35/36 emissions differences. Mean absolute errors vs stratum means were €4.44 and 0.59 kg per day at fixed rates.

Maximum binomial Monte Carlo standard error for a probability: 0.35 percentage points. Direct independent sampling, no Markov chains. Held-out checks exercise synthetic geometry only.

## Operational parameters

| Parameter | Unit | Prior median | Log SD population / week / day | Population median rate, 90% band |
|---|---|---:|---|---|
| van_pace | min/km | 1.875 | 0.2 / 0.09 / 0.12 | 1.349 / 1.875 / 2.605 |
| bike_pace | min/km | 3.333 | 0.18 / 0.08 / 0.12 | 2.479 / 3.333 / 4.482 |
| door | min/door stop | 1.5 | 0.45 / 0.15 / 0.25 | 0.7155 / 1.5 / 3.144 |
| shop | min/visit | 1 | 0.4 / 0.15 / 0.2 | 0.5179 / 1 / 1.931 |
| transfer | min/unload or reload | 1.5 | 0.35 / 0.15 / 0.2 | 0.8435 / 1.5 / 2.668 |
| diesel | L/van-km | 0.09 | 0.16 / 0.07 / 0.1 | 0.06917 / 0.09 / 0.1171 |
| charge | metered kWh/bike-km | 0.02 | 0.25 / 0.1 / 0.15 | 0.01326 / 0.02 / 0.03017 |

The field likelihood uses one positive daily value per parameter. On the log scale each daily rate equals
a population level plus a zero-mean week effect and a zero-mean day residual, both normal. The same
rates apply to the three methods on a given day. Effects are independent across the seven parameters.
The three log standard deviations in each row are fixed planning assumptions. For supplied daily
measurements, the model updates the population level analytically using the within-week covariance.
With zero field rows, the operational posterior equals its prior. The routing layer is fitted to
computer-generated manifests. No estimated probability here is field-calibrated.

## Demand, routing and commercial inputs

| Input | Value used |
|---|---|
| Geography and routing | Administrative Hamm-Mitte, one Hbf hub, Bahnhofstraße shop, demo depot. Mapped buildings at least 50 m², within 500 m of the connected road network. Same endpoints and street graph for each matched comparison. |
| Address and carrier draws | Sample buildings with replacement, weighted by footprint × estimated storeys. Carrier labels independently drawn with weights 14/25 Amazon, 3/25 Hermes, 4/25 GLS and 4/25 DPD from the synthetic reference. Repeated addresses can share stops. Absent carrier labels incur no tour. |
| Volume | 15, 25 or 35 parcels/day. Long-run share vector has Dirichlet(2, 4, 2) prior. Each week has its own share vector with Dirichlet concentration 16 around the long-run mix. Five days draw from that week's mix. Volume assumptions represent one proposed pilot round per day. |
| Route uncertainty | 60 independent synthetic manifests per size; 48 fitted and 12 held out per size. Within each size, Dirichlet(1,…,1) Bayesian-bootstrap weights over the fitted route profiles reflect finite simulation-library uncertainty. The samples come from the same spatial demand model for both fit and holdout. |
| Bike eligibility and loading | 3 km road-distance cutoff, up to 12 parcels per load, one rider, reload at Hbf, return to hub. The feeder makes out-of-catchment doorstep deliveries and returns to the depot. Parcel dimensions and weight constraints beyond the count limit are unobserved. |
| Workforce | €23.1168 per paid person-hour across modes. Base charges half of the modeled wait before batch release. Base assumes flexible scheduling with zero minimum booking, full avoidability of separate-route costs and no overtime premium. Sensitivities vary wait, minimum rider booking and hub fee separately. |
| Handling and infrastructure | €0.20 per bike parcel as extra host handling, €1.50 per active hub-day; no markup, extra installation or lease cancellation credited. Substitute a real site quote. |
| Energy and vehicle rates | Diesel €2.170/1.19 per litre net, electricity €0.2366/kWh, diesel emissions 2.68 kg CO₂/L and grid electricity 0.344 kg CO₂/kWh. Strip benchmark energy from €0.65/van-km and €0.25/bike-km before adding each draw's energy. Diesel price includes carbon pricing; credit revenue €0. |
| Scope of the outcome | Operating cost including paid labour; operating CO₂ including charging. One successful doorstep completion per assigned parcel assumed. Office collection, station locker pickup, dedicated customer trips, facility energy, embodied emissions, retries, deadlines, service-level probability, and real residual carrier tours have no observations in this run. Diesel comparators only. |

The mean-week interval integrates daily variation conditional on each draw's long-run route weights
and operating rates. The next-week interval additionally includes a fresh week, five days and their
manifests. Lower-cost and lower-emissions probabilities count paired draws. A finite bank of synthetic
addresses and assumed shift conditions can make either probability overconfident. In particular,
public geography cannot identify which carrier van, subcontract, or paid shift actually disappears.

## Reproduce and update

From the project root run `python scripts/mitte_bayes.py` using Python and NumPy. To rebuild the
route bank, run `python scripts/mitte_routes.py` first using SciPy, Playwright and Edge or installed
Playwright Chromium. The generator seed is 41021. The shipped site is untouched.
For a field update pass `--observations path/to/daily-rates.csv` with columns
`week,day,parameter,value`. Use a consistent calendar-week ID including year and unique dates.
Compute each rate from that day's measured total divided by its exposure, using the units above;
exclude unobserved or zero-exposure rates. Draws then predict a new week. Actual manifest frequencies,
tariffs, route cancellation, fulfilment and service levels need separate local evidence before
interpreting these intervals as business forecasts.

[Input price and emission sources and pilot design](hamm-delivery-savings-research.md) ·
[Model code](../scripts/mitte_bayes.py) · [Routing replay](../scripts/mitte_routes.py) ·
[Matched synthetic route data](mitte-route-runs.csv)
