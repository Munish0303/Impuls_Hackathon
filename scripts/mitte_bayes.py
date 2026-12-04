"""Hamm-Mitte pilot planning model. Run directly; add --observations for field calibration."""
import argparse
import csv
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
BANK = ROOT / "docs/mitte-route-runs.csv"
SEED = 41022
SIZES = (15, 25, 35)
MODES = ("Separate vans", "Pooled van", "Hbf feeder and bike")
METRICS = ("van_km", "bike_km", "diesel_L", "electricity_kWh", "paid_hours", "cost_EUR", "CO2_kg")
# Parameter unit, population prior median, population / week / day log standard deviations.
PARAMS = {
    "van_pace": ("min/km", 60/32, .20, .09, .12),
    "bike_pace": ("min/km", 60/18, .18, .08, .12),
    "door": ("min/door stop", 1.5, .45, .15, .25),
    "shop": ("min/visit", 1., .40, .15, .20),
    "transfer": ("min/unload or reload", 1.5, .35, .15, .20),
    "diesel": ("L/van-km", .09, .16, .07, .10),
    "charge": ("metered kWh/bike-km", .02, .25, .10, .15),
}
WAGE, DIESEL_PRICE, POWER_PRICE = 23.1168, 2.170/1.19, .2366


def posterior(observations):
    """Integrate the week random intercept; repeated days within a week are correlated."""
    result = {}
    for key, (_, median, tau, week_sd, day_sd) in PARAMS.items():
        precision = 1/tau**2
        numerator = math.log(median)*precision
        groups = {}
        for obs in observations:
            if obs["parameter"] == key:
                groups.setdefault(obs["week"], []).append(math.log(float(obs["value"])))
        for values in groups.values():
            weight = 1/(week_sd**2 + day_sd**2/len(values))
            precision += weight
            numerator += np.mean(values)*weight
        result[key] = (numerator/precision, 1/math.sqrt(precision))
    return result


def read_observations(path):
    if path is None:
        return []
    with path.open(encoding="utf-8-sig", newline="") as src:
        rows = list(csv.DictReader(src))
    seen = set()
    for r in rows:
        key = (r["week"], r["day"], r["parameter"])
        if (key in seen or not all(key) or r["parameter"] not in PARAMS
                or not math.isfinite(float(r["value"])) or float(r["value"]) <= 0):
            raise ValueError(f"Invalid or duplicate daily measurement: {key}")
        seen.add(key)
    return rows


def read_bank():
    with BANK.open(encoding="utf-8", newline="") as src:
        rows = list(csv.DictReader(src))
    names = [k for k in rows[0] if k not in ("split", "run")]
    def array(selected):
        return np.array([[float(r[k]) for k in names] for r in selected])
    groups = {s: array([r for r in rows if r["split"] == "fit" and int(r["parcels"]) == s]) for s in SIZES}
    checks = array([r for r in rows if r["split"] == "check"])
    return names, groups, checks, array([r for r in rows if r["split"] == "reference"])


def route_draws(rng, n, names, groups):
    """Bayesian bootstrap conditional on the simulated route library in each size class."""
    mix = rng.dirichlet([2, 4, 2], size=n)
    week_mix = rng.gamma(16*mix)
    week_mix /= week_mix.sum(axis=1, keepdims=True)
    strata = (rng.random((n, 5, 1)) > week_mix.cumsum(axis=1)[:, None, :]).sum(axis=2).clip(0, 2)
    mean = np.zeros((n, len(names)))
    week = np.zeros((n, 5, len(names)))
    for i, size in enumerate(SIZES):
        g = groups[size]
        weights = rng.dirichlet(np.ones(len(g)), n)
        mean += mix[:, i, None]*(weights @ g)
        for d in range(5):
            mask = strata[:, d] == i
            cdf = weights[mask].cumsum(axis=1)
            index = (rng.random((mask.sum(), 1)) > cdf).sum(axis=1).clip(0, len(g)-1)
            week[mask, d] = g[index]
    return mean, week


def measure(data, names, rates, wait_share=.5, hub_fee=1.5, rider_min=0):
    x = dict(zip(names, np.moveaxis(data, -1, 0)))
    bike = x["bike_km"]
    active = x["active_hub"]
    wait = x["wait_van_km"]*rates["van_pace"] + active*(rates["shop"]+rates["transfer"]) + x["wait_doors"]*rates["door"]
    metrics = []
    for mode, km, shops, doors in [
        ("separate", x["separate_km"], x["carriers"], x["separate_doors"]),
        ("pooled", x["pooled_km"], 1, x["pooled_doors"]),
        ("hub", x["feeder_km"], 1, x["feeder_doors"]+x["bike_doors"]),
    ]:
        bike_km = bike if mode == "hub" else np.zeros_like(km)
        minutes = km*rates["van_pace"] + shops*rates["shop"] + doors*rates["door"] + bike_km*rates["bike_pace"]
        extra = 0
        if mode == "hub":
            minutes += (active+x["reloads"])*rates["transfer"] + wait_share*wait
            if rider_min:
                rider_minutes = (bike_km*rates["bike_pace"] + x["bike_doors"]*rates["door"]
                                 + x["reloads"]*rates["transfer"] + wait_share*wait)
                minutes += np.maximum(0, active*rider_min-rider_minutes)
            extra = .20*x["bike_parcels"] + hub_fee*active
        diesel = km*rates["diesel"]
        kwh = bike_km*rates["charge"]
        cost = (km*(.65-.09*DIESEL_PRICE) + diesel*DIESEL_PRICE +
                bike_km*(.25-.02*POWER_PRICE) + kwh*POWER_PRICE + WAGE*minutes/60 + extra)
        emissions = diesel*2.68 + kwh*.344
        metrics.append(np.stack([km, bike_km, diesel, kwh, minutes/60, cost, emissions], axis=-1))
    return np.stack(metrics, axis=-2)


def band(x):
    return " / ".join(f"{v:.2f}" for v in np.quantile(x, [.05, .5, .95]))


def run(n, observations, seed):
    rng = np.random.default_rng(seed)
    names, groups, checks, reference = read_bank()
    # Active-hub fee is binary per manifest; take its expectation BEFORE measuring the mean week.
    def add_active(x):
        return np.column_stack([x, x[:, names.index("bike_parcels")] > 0])
    groups = {s:add_active(g) for s, g in groups.items()}
    checks, reference = add_active(checks), add_active(reference)
    names.append("active_hub")
    mean, week = route_draws(rng, n, names, groups)
    fit = posterior(observations)
    mean_rates, week_rates = {}, {}
    for k, (_, _, _, week_sd, day_sd) in PARAMS.items():
        level = rng.normal(*fit[k], size=n)
        mean_rates[k] = np.exp(level+(week_sd**2+day_sd**2)/2)
        week_rates[k] = np.exp(level[:,None]+rng.normal(0,week_sd,(n,1))+rng.normal(0,day_sd,(n,5)))
    expected = 5*measure(mean,names,mean_rates)
    predicted = measure(week,names,week_rates).sum(axis=1)
    parcels = week[:,:,names.index("parcels")].sum(axis=1)
    print(f"# Hamm-Mitte model run\n\nOne Hbf microhub, one feeder and one cargo bike over five operating days. "
          f"Seed {seed}. {n:,} independent draws. {len(observations)} field rate measurements. "
          f"{sum(map(len,groups.values()))} synthetic route sets fitted, {len(checks)} held out and one reference replay. "
          "All bands show 5th percentile / median / 95th percentile. Positive differences favour the Hbf hub.")
    print("\n## Next five-day week\n\n| Measure | Four carrier labels, separate | Pooled van | Hbf feeder + bike |\n|---|---:|---:|---:|")
    for j,k in enumerate(METRICS):
        print("|", k, "|", " | ".join(band(predicted[:,m,j]) for m in range(3)), "|")
    print("| EUR per completed parcel |", " | ".join(band(predicted[:,m,5]/parcels) for m in range(3)), "|")
    print(f"\nWeekly parcels {band(parcels)}. Bike parcels {band(week[:,:,names.index('bike_parcels')].sum(axis=1))}.")
    print("\n## Savings from switching to the hub\n\n| Period and reference | EUR saved | kg CO₂ saved | P(cost lower) | P(CO₂ lower) | P(both) |\n|---|---:|---:|---:|---:|")
    for label, totals in [("Mean week", expected), ("Next week", predicted)]:
        for i in [0,1]:
            delta = totals[:,i,:] - totals[:,2,:]
            money, co2 = delta[:,5], delta[:,6]
            print(f"| {label}, {MODES[i]} | {band(money)} | {band(co2)} | {(money>0).mean():.2%} | "
                  f"{(co2>0).mean():.2%} | {((money>0)&(co2>0)).mean():.2%} |")
    print(f"\nTo cover the hub's modeled cost, the share of the separate carriers' original "
          f"cost that would have to disappear is {band(100*predicted[:,2,5]/predicted[:,0,5])}% "
          "(5th percentile / median / 95th percentile, before operator markup).")
    print("\n## Operating sensitivities\n\nAll rows use the same predicted days and random draws.\n\n"
          "| Alternative | EUR saved vs separate | EUR saved vs pooled |\n|---|---:|---:|")
    for label,wait,fee,minimum in [("No paid feeder wait",0,1.5,0),("All feeder wait paid",1,1.5,0),
                                   ("€15 per active hub-day",.5,15,0),("Four-hour rider booking",.5,1.5,240)]:
        values = measure(week,names,week_rates,wait,fee,minimum).sum(axis=1)
        print(f"| {label} | {band(values[:,0,5]-values[:,2,5])} | {band(values[:,1,5]-values[:,2,5])} |")
    fixed = {k:v[1] for k,v in PARAMS.items()}
    reference_result = measure(reference,names,{**fixed,"door":1/3},wait_share=0)[0]
    np.testing.assert_allclose(reference_result[:,5], [102.72,48.13,74.31], atol=.01)
    np.testing.assert_allclose(reference_result[:,6], [17.22,7.83,2.76], atol=.01)
    print("\n## Diagnostics\n\nThe original 25-parcel example reproduces all three modeled costs to €0.01 "
          "and all three emissions totals to 0.01 kg with the original 20-second doorstep time and zero paid wait.")
    for i, name in enumerate(MODES[:2]):
        covered = np.zeros(2,dtype=int)
        errors = []
        for size in SIZES:
            fit_y = measure(groups[size],names,fixed)
            test_y = measure(checks[checks[:,names.index("parcels")]==size],names,fixed)
            train = (fit_y[:,i]-fit_y[:,2])[:,5:]
            test = (test_y[:,i]-test_y[:,2])[:,5:]
            low,high = np.quantile(train,[.05,.95],axis=0)
            covered += ((test>=low)&(test<=high)).sum(axis=0)
            errors.extend(test-train.mean(axis=0))
        mae = np.abs(errors).mean(axis=0)
        print(f"\n{name}: size-stratified 90% empirical geometry bands covered {covered[0]}/{len(checks)} held-out "
              f"cost differences and {covered[1]}/{len(checks)} emissions differences. Mean absolute errors vs "
              f"stratum means were €{mae[0]:.2f} and {mae[1]:.2f} kg per day at fixed rates.")
    print(f"\nMaximum binomial Monte Carlo standard error for a probability: {50/math.sqrt(n):.2f} percentage points. "
          "Direct independent sampling, no Markov chains. Held-out checks exercise synthetic geometry only.")
    print("\n## Operational parameters\n\n| Parameter | Unit | Prior median | Log SD population / week / day | "
          "Population median rate, 90% band |\n|---|---|---:|---|---|")
    for k,(unit,median,tau,w,d) in PARAMS.items():
        mu,sd = fit[k]
        interval = np.exp(mu+np.array([-1.644854,0,1.644854])*sd)
        print(f"| {k} | {unit} | {median:.4g} | {tau} / {w} / {d} | "
              + " / ".join(f"{v:.4g}" for v in interval)+" |")
    print()
    print("""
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
""".strip())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--observations",type=Path,help="CSV with week,day,parameter,value, one daily positive rate per parameter")
    parser.add_argument("--draws",type=int,default=20000)
    parser.add_argument("--seed",type=int,default=SEED)
    args = parser.parse_args()
    if args.draws < 2:
        parser.error("--draws must be at least 2")
    run(args.draws, read_observations(args.observations), args.seed)
