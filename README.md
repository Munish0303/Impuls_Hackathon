# Hamm Parcel Lab

An interactive map and delivery-route simulator for the Hammer Makeathon. Compare a van returning to its depot after doorstep delivery, school pickup, Hamm Hbf pickup, or a combination of both.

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

- Click the map to add sample parcels. The school and station eligibility controls apply to the next parcel. Move the depot or school site using the map action menu.
- Select a route to see its stop order. All four scenarios are calculated for the same parcel set.
- The carrier directory lets you filter by DHL, Hermes, and facility type. Select **Show on Hamm map** on a local listing to focus it. With the carrier layer enabled, choose **Inspect district** to click its yellow DHL or blue Hermes markers directly. Regional listings link to OpenStreetMap.

The route model finds the shortest round trip for up to ten parcels on a simplified two-way street graph. It uses straight-line school eligibility. Station pickup requires opt-in. The model measures van distance and stops, excluding customer travel, live traffic, turn restrictions, and carrier operating constraints. The school and Hamm Hbf pickup points are proposals.

## Data and coverage

- Road, rail, waterway, landmarks and the public pickup-point snapshot use [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the ODbL. The local snapshot reflects mapped features in the area around Hamm and is incomplete. See the [DHL finder](https://www.dhl.de/de/privatkunden/dhl-standorte-finden.html) and [Hermes finder](https://www.myhermes.de/paketshop/) for current consumer locations.
- [Stadt Hamm district boundaries](https://hamm.opendata.ruhr/dataset/stadtbezirksgrenzen-der-stadt-hamm) use the [Data Licence Germany Attribution 2.0](https://www.govdata.de/dl-de/by-2-0). Coordinates are rounded for display.
- Facilities in `public/data/facilities.json` carry their own source and, where available, a mapped location. The Hamm-Uentrop DHL site is a delivery base. The Weetfeld site is a historically reported warehouse. The documented Hermes sorting hub is in Greven. The older documentation for Dortmund does not establish current operation or which site handles Hamm parcels.
- The pinned D3 library is redistributed with its license in `public/vendor/`.
