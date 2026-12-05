// City-wide starter network: seven microhubs, cargo e-bikes where they are
// cheaper than e-vans, and three building blocks that change what the
// carriers hand over. All figures come from the density model described on the page.
import {t, onLanguageChange, formatNumber as num, formatEuro} from './language.js';

const root = document.querySelector('[data-network]');
const routeConstant = 0.7124 * 1.3;                         // BHH constant × road factor
const cityStops = 2100 * 5000 / 4000 * 180849 / 35906;      // ≈ 13,200 stops a day, as on the Benefits page
const depot = [7.7720, 51.6833];                            // Modeled depot, as in the route simulator
const MX = 111320 * Math.cos(51.68 * Math.PI / 180), MY = 110540;
const speeds = {van: 32, bike: 18};                          // km/h
const kwhPerKm = {van: 0.20, bike: 0.02};
const gridCO2 = 0.344, dieselCO2 = 2.68, dieselPerKm = 0.09;
const dropMinutes = 10;
const pvYears = 20;
// Typical monthly share of annual PV yield in Westphalia (assumption).
const pvProfile = [3, 5, 8, 11, 13, 13, 13, 11, 9, 6, 3, 2].map((v, _, all) => v / all.reduce((a, b) => a + b, 0));
const monthNames = () => t('JFMAMJJASOND', 'JFMAMJJASOND').split('');
const carriers = [
  {brand: 'DHL', share: 46, color: '#F5B800'},
  {brand: 'Hermes', share: 18, color: '#A855F7'},
  {brand: 'DPD', share: 14, color: '#E85D4A'},
  {brand: 'GLS', share: 12, color: '#0EA5E9'},
  {brand: 'UPS', share: 10, color: '#8B5E34'},
];

const $ = selector => root.querySelector(selector);
const inputs = () => [...root.querySelectorAll('[data-n]')];
const euro = (value, digits = 0) => formatEuro(Math.round(value * 10 ** digits) / 10 ** digits, digits);
const signedEuro = value => (value < 0 ? '−' : '+') + euro(Math.abs(value));
const km = value => num(value) + ' km';
const tonnes = kg => num(kg / 1000, kg < 100000 ? 1 : 0) + ' t';
const stemKm = position => 2 * 1.3 * Math.hypot((position[0] - depot[0]) * MX, (position[1] - depot[1]) * MY) / 1000;

let hubs = [], handedOver = new Set(), focus = null;

function read() {
  const p = {};
  for (const input of inputs()) {
    p[input.dataset.n] = input.type === 'checkbox' ? input.checked
      : input.tagName === 'SELECT' ? input.value
      : Math.max(0, Number.isFinite(Number(input.value)) ? Number(input.value) : 0);
  }
  p.vanStops = Math.max(1, p.vanStops);
  p.bikeStops = Math.max(1, p.bikeStops);
  const shareInputs = [...root.querySelectorAll('[data-share]')];
  const total = shareInputs.reduce((sum, input) => sum + Math.max(0, Number(input.value) || 0), 0) || 1;
  p.shares = shareInputs.map(input => Math.max(0, Number(input.value) || 0) / total);
  return p;
}

// ---- Model ----------------------------------------------------------------
const parcelsPerBikeRound = 12;

function model(p) {
  const wage = p.wage, serviceH = p.service / 60;
  const leg = {
    carrier: d => d * (p.carrierKm + wage / speeds.van),
    van: d => d * (p.evanKm + wage / speeds.van),
    bike: d => d * (p.bikeKm + wage / speeds.bike),
  };
  const tourKm = (area, stops) => stops > 0 && area > 0 ? routeConstant * Math.sqrt(area * stops) : 0;
  const tourCost = (area, stops, legCost) => stops > 0 ? legCost(tourKm(area, stops)) + stops * serviceH * wage : 0;
  // Vans lose time parking and walking where stops are dense; bikes stop at the door.
  const parkH = density => p.park * density / 300 / 60;
  const markup = 1 + p.margin / 100;
  const retryRate = p.retryRate / 100;
  const retriesToHub = p.block1;
  const optIn = p.block2 ? p.optIn / 100 : 0;

  // Cheapest split of one hub's door deliveries: cargo bikes up to some
  // distance band, e-vans beyond. Deliveries are spread like the hub's stops.
  function round(hub, delivered) {
    const f = hub.stops ? delivered / hub.stops : 0;
    let best = null;
    for (let b = 0; b <= hub.bands.length; b++) {
      const zone = (from, to) => {
        let stops = 0, area = 0, dist = 0, park = 0;
        for (let i = from; i < to; i++) {
          const band = hub.bands[i];
          stops += band.stops * f; area += band.area; dist += band.stops * f * band.r; park += band.stops * f * parkH(band.density);
        }
        return {stops, area, r: stops ? dist / stops : 0, park};
      };
      const bike = zone(0, b), van = zone(b, hub.bands.length);
      const bikeKm = tourKm(bike.area, bike.stops) + bike.stops / parcelsPerBikeRound * 2 * 1.3 * bike.r;
      const vanKm = tourKm(van.area, van.stops) + van.stops / p.vanStops * 2 * 1.3 * van.r;
      const cost = leg.bike(bikeKm) + bike.stops * serviceH * wage
        + leg.van(vanKm) + van.stops * serviceH * wage + van.park * wage;
      if (!best || cost < best.cost - 1e-9) {
        best = {cost, bikeKm, vanKm, bikeStops: bike.stops, vanStops: van.stops, radius: b ? hub.bands[b - 1].edge : 0};
      }
    }
    return best;
  }

  const perCarrier = carriers.map(() => ({handed: 0, avoided: 0, avoidedNeutral: 0, paid: 0, km: 0}));
  const ledger = {carrierRevenue: 0, recipientRevenue: 0, vehicles: 0, handling: 0, hubs: 0};
  let loopVanKm = 0, loopBikeKm = 0, viaHubs = 0, vans = 0, bikes = 0, activeHubs = 0, neutralParcels = 0;
  const hubResults = new Map();

  for (const hub of hubs) {
    const n = hub.stops, area = hub.settledKm2;
    const full = handedOver.has(hub.id);
    const stem = stemKm(hub.position);
    const carrierPark = hub.parkWeight;              // Σ stops × density, per stop
    const carrierTour = stops => tourCost(area, stops, leg.carrier) + stops * parkH(carrierPark);
    let delivered = 0, pickups = 0;
    const shareOfCost = carriers.map(() => 0), neutralBy = carriers.map(() => 0);
    carriers.forEach((carrier, k) => {
      const m = n * p.shares[k];
      if (m <= 0) return;
      const c = perCarrier[k];
      const neutral = m * optIn;                         // addressed to the hub, so never missed
      const home = m - neutral;
      if (full) {
        // The whole area goes to Hamm Loop: the carrier's tour (with its own
        // retries) and the extra vans driving out from the depot disappear.
        const attempts = m * (1 + retryRate);
        c.avoided += carrierTour(attempts) + (Math.ceil(attempts / p.vanStops) - 1) * leg.carrier(stem) - dropMinutes / 60 * wage;
        c.km += tourKm(area, attempts) + (Math.ceil(attempts / p.vanStops) - 1) * stem;
        c.handed += m;
        const retries = home * retryRate;
        const door = home + (retriesToHub ? 0 : retries) + (p.neutralMode === 'delivery' ? neutral : 0);
        const hubPickups = (retriesToHub ? retries : 0) + (p.neutralMode === 'delivery' ? 0 : neutral);
        delivered += door; pickups += hubPickups;
        shareOfCost[k] = door + hubPickups;
        return;
      }
      const retries = retriesToHub ? home * retryRate : 0;
      if (neutral + retries <= 0) return;
      // Marginal cost: neutral parcels leave today's tour; retries no longer
      // join tomorrow's tour.
      const neutralSaving = carrierTour(m) - carrierTour(home);
      c.avoided += neutralSaving + carrierTour(home + retries) - carrierTour(home) - dropMinutes / 60 * wage;
      c.avoidedNeutral += neutralSaving;
      c.km += tourKm(area, m) - tourKm(area, home) + tourKm(area, home + retries) - tourKm(area, home);
      c.handed += neutral + retries;
      neutralBy[k] = neutral;
      shareOfCost[k] = retries;                          // billed per pickup
      pickups += retries;
      if (p.neutralMode === 'delivery') delivered += neutral; else pickups += neutral;
      neutralParcels += neutral;
    });
    const split = round(hub, delivered);
    const roundCost = split.cost;
    const active = delivered + pickups > 0;
    if (active) activeHubs++;
    loopBikeKm += split.bikeKm; loopVanKm += split.vanKm;
    const hubBikes = split.bikeStops ? Math.ceil(split.bikeStops / p.bikeStops) : 0;
    const hubVans = split.vanStops ? Math.ceil(split.vanStops / p.vanStops) : 0;
    bikes += hubBikes; vans += hubVans;
    viaHubs += delivered + pickups;
    ledger.vehicles += roundCost;
    ledger.handling += (delivered + pickups) * p.handling;
    const perDelivery = delivered ? roundCost / delivered + p.handling : 0;
    const perPickup = p.handling;
    const hubCost = roundCost + (delivered + pickups) * p.handling;
    const units = shareOfCost.reduce((a, b) => a + b, 0) + neutralBy.reduce((a, b) => a + b, 0);
    carriers.forEach((_, k) => {
      let bill;
      if (full) {
        // Hamm Loop's cost in this area, split by parcels, plus the markup.
        bill = units ? hubCost * shareOfCost[k] / units * markup : 0;
      } else {
        bill = shareOfCost[k] * perPickup * markup;
        const neutralCost = neutralBy[k] * (p.neutralMode === 'delivery' ? perDelivery : perPickup) * markup;
        if (p.payer === 'carriers') bill += neutralCost; else ledger.recipientRevenue += neutralCost;
      }
      if (p.pricing === 'cost') {
        perCarrier[k].paid += bill;
        ledger.carrierRevenue += bill;
      }
    });
    hubResults.set(hub.id, {n, delivered, pickups, full, active, bikes: hubBikes, vans: hubVans, radius: split.bikeStops ? split.radius : 0, bikeStops: split.bikeStops, vanStops: split.vanStops});
  }
  const carrierKmAvoided = perCarrier.reduce((sum, c) => sum + c.km, 0);
  if (p.pricing === 'gain') {
    // Gain sharing: each carrier pays a fixed share of what it saves, so every
    // carrier comes out ahead. Recipients still pay for their neutral address.
    for (const c of perCarrier) {
      const billable = c.avoided - (p.payer === 'recipients' ? c.avoidedNeutral : 0);
      c.paid = Math.max(0, billable) * p.gainShare / 100;
      ledger.carrierRevenue += c.paid;
    }
  }
  ledger.hubs = activeHubs * p.hubDay;

  // Energy: the fleet's charging demand against PV on every active hub.
  const demandYear = (loopVanKm * kwhPerKm.van + loopBikeKm * kwhPerKm.bike) * p.days;
  const pvYear = p.block3 ? activeHubs * p.kwp * p.yield : 0;
  const months = pvProfile.map(share => ({pv: pvYear * share, demand: demandYear / 12}));
  const selfUse = months.reduce((sum, m) => sum + Math.min(m.pv, m.demand), 0);
  const surplus = pvYear - selfUse;
  const energyValue = selfUse * p.buy + surplus * p.feedIn;
  const investment = p.block3 ? activeHubs * p.kwp * p.pvCost : 0;

  const days = p.days;
  const year = value => value * days;
  const revenue = year(ledger.carrierRevenue + ledger.recipientRevenue);
  const costs = year(ledger.vehicles + ledger.handling + ledger.hubs) - energyValue + investment / pvYears;
  const loopCO2 = demandYear * gridCO2 * (demandYear ? 1 - selfUse / demandYear : 1);
  return {
    p, perCarrier, ledger, hubResults, months, demandYear, pvYear, selfUse, surplus, energyValue, investment,
    viaHubs, vans, bikes, activeHubs, neutralParcels, loopVanKm, loopBikeKm, carrierKmAvoided,
    revenue, costs, result: revenue - costs,
    kmSaved: year(carrierKmAvoided - loopVanKm),
    co2Saved: year(carrierKmAvoided) * dieselPerKm * dieselCO2 - loopCO2,
    pvCO2: pvYear * gridCO2,
  };
}

// ---- Map ------------------------------------------------------------------
const svgNS = 'http://www.w3.org/2000/svg';
const el = (name, attrs = {}, parent) => {
  const node = document.createElementNS(svgNS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (parent) parent.append(node);
  return node;
};
let project, pxPerM = 1, mapLayers = {};

function buildMap(districtShapes, geometry) {
  const svg = $('[data-network-map]');
  const rings = districtShapes.features.flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map(poly => poly[0]));
  const all = rings.flat();
  const minX = Math.min(...all.map(p => p[0] * MX)), maxX = Math.max(...all.map(p => p[0] * MX));
  const minY = Math.min(...all.map(p => p[1] * MY)), maxY = Math.max(...all.map(p => p[1] * MY));
  const pad = 14, width = 640, height = 560;
  const scale = Math.min((width - 2 * pad) / (maxX - minX), (height - 2 * pad) / (maxY - minY));
  pxPerM = scale;
  const offX = (width - (maxX - minX) * scale) / 2, offY = (height - (maxY - minY) * scale) / 2;
  project = ([lon, lat]) => [offX + (lon * MX - minX) * scale, offY + (maxY - lat * MY) * scale];
  const path = (ring, close = true) => ring.map((p, i) => (i ? 'L' : 'M') + project(p).map(v => v.toFixed(1)).join(',')).join('') + (close ? 'Z' : '');

  const defs = el('defs', {}, svg);
  const base = el('g', {class: 'net-base'}, svg);
  el('rect', {x: 0, y: 0, width, height, class: 'net-bg'}, base);
  mapLayers.districts = el('g', {class: 'net-districts'}, svg);
  mapLayers.catchments = el('g', {class: 'net-catchments'}, svg);
  mapLayers.bikeZones = el('g', {class: 'net-bike-zones'}, svg);
  const context = el('g', {class: 'net-context'}, svg);
  for (const line of geometry.water ?? []) el('path', {d: path(line, false), class: 'net-water'}, context);
  for (const line of geometry.rail ?? []) el('path', {d: path(line, false), class: 'net-rail'}, context);
  for (const line of geometry.road ?? []) el('path', {d: path(line, false), class: 'net-road'}, context);
  mapLayers.labels = el('g', {class: 'net-labels'}, svg);
  mapLayers.hubs = el('g', {class: 'net-hubs'}, svg);

  for (const feature of districtShapes.features) {
    const name = feature.properties.name;
    const polys = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates[0]] : feature.geometry.coordinates.map(poly => poly[0]);
    el('path', {d: polys.map(r => path(r)).join(''), class: 'net-district'}, mapLayers.districts);
    const ring = polys[0];
    const [cx, cy] = project([ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length]);
    el('text', {x: cx.toFixed(1), y: (cy + 14).toFixed(1), class: 'net-district-label'}, mapLayers.labels).textContent = name;
  }
  for (const hub of hubs) {
    const outline = path(hub.outline);
    const clip = el('clipPath', {id: 'clip-' + hub.id}, defs);
    el('path', {d: outline}, clip);
    const area = el('path', {d: outline, class: 'net-catchment', 'data-net-hub': hub.id}, mapLayers.catchments);
    area.addEventListener('click', () => toggleHub(hub));
    const [x, y] = project(hub.position);
    el('circle', {cx: x.toFixed(1), cy: y.toFixed(1), r: 0, class: 'net-bike-zone', 'clip-path': `url(#clip-${hub.id})`, 'data-zone': hub.id}, mapLayers.bikeZones);
    const group = el('g', {class: 'net-hub', 'data-net-hub': hub.id, tabindex: '0', role: 'button', transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`}, mapLayers.hubs);
    el('rect', {x: -7, y: -7, width: 14, height: 14, rx: 3}, group);
    group.addEventListener('click', () => toggleHub(hub));
    group.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleHub(hub); }
    });
    group.addEventListener('focus', () => { focus = hub; render(); });
    group.addEventListener('mouseenter', () => { focus = hub; render(); });
  }
}

function toggleHub(hub) {
  if (handedOver.has(hub.id)) handedOver.delete(hub.id); else handedOver.add(hub.id);
  const box = root.querySelector(`[data-pick="${hub.id}"]`);
  if (box) box.checked = handedOver.has(hub.id);
  focus = hub;
  render();
}

// ---- Rendering ------------------------------------------------------------
function cells(row, values, header = false) {
  values.forEach((value, i) => {
    const cell = document.createElement(i === 0 && header ? 'th' : 'td');
    if (i === 0 && header) cell.scope = 'row';
    if (value instanceof Node) cell.append(value); else cell.textContent = value;
    row.append(cell);
  });
  return row;
}

const fleetText = result => [
  result.bikes ? num(result.bikes) + ' ' + (result.bikes === 1 ? t('cargo e-bike', 'E-Lastenrad') : t('cargo e-bikes', 'E-Lastenräder')) : null,
  result.vans ? num(result.vans) + ' ' + (result.vans === 1 ? t('e-van', 'E-Transporter') : t('e-vans', 'E-Transporter')) : null,
].filter(Boolean).join('\n') || '–';

const radiusText = result => !result.delivered ? '–'
  : result.bikeStops && result.vanStops ? t(`up to ${num(result.radius / 1000, 2)} km`, `bis ${num(result.radius / 1000, 2)} km`)
  : result.bikeStops ? t('whole area', 'ganzes Gebiet') : t('none', 'keine');

function render() {
  if (!hubs.length) return;
  const p = read();
  for (const name of ['retryRate', 'optIn']) root.querySelector(`[data-out="${name}"]`).textContent = num(p[name]) + ' %';
  root.querySelector('[data-out="kwp"]').textContent = num(p.kwp) + ' kWp';
  root.querySelector('[data-pricing-gain]').hidden = p.pricing !== 'gain';
  root.querySelector('[data-pricing-cost]').hidden = p.pricing !== 'cost';
  root.querySelector('[data-out="gainShare"]').textContent = num(p.gainShare) + ' %';
  for (const block of ['block1', 'block2', 'block3']) {
    root.querySelector(`[data-n="${block}"]`).closest('.block').classList.toggle('is-off', !p[block]);
  }
  const r = model(p);

  // KPIs
  $('[data-kpi="parcels"]').textContent = num(r.viaHubs);
  $('[data-kpi="km"]').textContent = km(r.kmSaved);
  $('[data-kpi="co2"]').textContent = tonnes(r.co2Saved);
  $('[data-kpi="result"]').textContent = euro(Math.abs(r.result));
  $('[data-kpi="result"]').closest('div').classList.toggle('is-negative', r.result < 0);
  $('[data-kpi-label="result"]').textContent = r.result < 0 ? t('Funding gap for Hamm Loop', 'Förderbedarf für Hamm Loop') : t('Surplus for Hamm Loop', 'Überschuss für Hamm Loop');

  // Carriers
  const rows = r.perCarrier.map((c, k) => {
    const row = document.createElement('tr');
    const name = document.createElement('span');
    const dot = document.createElement('i');
    dot.className = 'carrier-dot';
    dot.style.background = carriers[k].color;
    name.append(dot, carriers[k].brand);
    const saving = (c.avoided - c.paid) * p.days;
    const savingCell = document.createElement('strong');
    savingCell.textContent = signedEuro(saving);
    savingCell.className = saving < 0 ? 'is-loss' : 'is-gain';
    return cells(row, [name, num(c.handed), euro(c.avoided * p.days), euro(c.paid * p.days), savingCell], true);
  });
  $('[data-carrier-rows]').replaceChildren(...rows);
  const losers = r.perCarrier.map((c, k) => (c.avoided - c.paid) < 0 ? carriers[k].brand : null).filter(Boolean);
  $('[data-carrier-note]').textContent = losers.length
    ? t(`${losers.join(', ')} would pay more than they save. In areas handed over whole, Hamm Loop's cost per parcel is higher than what the carriers save. Lower the markup, or switch to gain sharing and cover the gap from the city or the energy hub.`,
      `${losers.join(', ')} würde${losers.length > 1 ? 'n' : ''} mehr zahlen als sparen. In komplett übergebenen Gebieten kostet Hamm Loop je Paket mehr, als die Paketdienste sparen. Senken Sie den Aufschlag oder teilen Sie die Ersparnis und decken Sie die Lücke über die Stadt oder den Energie-Hub.`)
    : p.pricing === 'gain'
      ? t(`Every carrier keeps ${num(100 - p.gainShare)} % of what it saves, whatever it hands over. DHL saves the least per parcel because its own routes are densest, and it still comes out ahead.`,
        `Jeder Paketdienst behält ${num(100 - p.gainShare)} % seiner Ersparnis, egal was er abgibt. DHL spart pro Paket am wenigsten, weil die eigenen Touren am dichtesten sind, und gewinnt trotzdem.`)
      : t('Every carrier saves at this price.', 'Bei diesem Preis spart jeder Paketdienst.');

  // Ledger
  const year = v => v * p.days;
  const ledgerRows = [
    [t('Payments from carriers', 'Zahlungen der Paketdienste'), year(r.ledger.carrierRevenue)],
    [t('Recipient subscriptions', 'Abos der Empfänger'), year(r.ledger.recipientRevenue)],
    [t('Vehicles and drivers', 'Fahrzeuge und Personal'), -year(r.ledger.vehicles)],
    [t('Handling and storage', 'Umschlag und Lagerung'), -year(r.ledger.handling)],
    [t(`${r.activeHubs} active microhubs`, `${r.activeHubs} aktive Mikrodepots`), -year(r.ledger.hubs)],
  ];
  if (p.block3) ledgerRows.push([t('Solar power (net of depreciation)', 'Solarstrom (abzüglich Abschreibung)'), r.energyValue - r.investment / pvYears]);
  const ledgerEls = ledgerRows.map(([label, value]) => cells(document.createElement('tr'), [label, signedEuro(value)], true));
  const total = cells(document.createElement('tr'), [r.result < 0 ? t('Funding gap per year', 'Förderbedarf pro Jahr') : t('Surplus per year', 'Überschuss pro Jahr'), signedEuro(r.result)], true);
  total.className = 'ledger-total' + (r.result < 0 ? ' is-negative' : '');
  $('[data-ledger-rows]').replaceChildren(...ledgerEls, total);
  const subscription = r.neutralParcels && p.payer === 'recipients'
    ? (r.ledger.recipientRevenue / r.neutralParcels) * p.perMonth : 0;
  $('[data-fleet-note]').textContent = t(
    `${num(r.bikes)} cargo e-bikes and ${num(r.vans)} e-vans. ${subscription ? `The neutral address costs recipients about ${euro(subscription, 2)} a month at ${num(p.perMonth, 1)} parcels.` : ''}`,
    `${num(r.bikes)} E-Lastenräder und ${num(r.vans)} E-Transporter. ${subscription ? `Die neutrale Adresse kostet Empfänger rund ${euro(subscription, 2)} im Monat bei ${num(p.perMonth, 1)} Paketen.` : ''}`
  ).trim();

  renderEnergy(r);
  renderHubs(r);
  renderMap(r);
}

function renderEnergy(r) {
  const card = $('[data-energy-card]');
  card.classList.toggle('is-off', !r.p.block3);
  const chart = $('[data-energy-chart]');
  chart.replaceChildren();
  const max = Math.max(1, ...r.months.map(m => Math.max(m.pv, m.demand)));
  const w = 360, h = 150, top = 8, bottom = 18, bw = w / 12;
  r.months.forEach((m, i) => {
    const pvH = (m.pv / max) * (h - top - bottom);
    el('rect', {x: (i * bw + bw * .18).toFixed(1), y: (h - bottom - pvH).toFixed(1), width: (bw * .64).toFixed(1), height: pvH.toFixed(1), rx: 2, class: 'bar-pv'}, chart);
    el('text', {x: (i * bw + bw / 2).toFixed(1), y: h - 5, class: 'bar-label'}, chart).textContent = monthNames()[i];
  });
  const demandY = h - bottom - (r.demandYear / 12 / max) * (h - top - bottom);
  el('line', {x1: 0, x2: w, y1: demandY.toFixed(1), y2: demandY.toFixed(1), class: 'line-demand'}, chart);
  const mwh = kwh => num(kwh / 1000, kwh < 100000 ? 1 : 0) + ' MWh';
  const items = [
    [t('Solar power per year', 'Solarstrom pro Jahr'), mwh(r.pvYear)],
    [t('Fleet charging demand', 'Ladebedarf der Flotte'), mwh(r.demandYear)],
    [t('Covered by solar (monthly balance)', 'Durch Solar gedeckt (Monatsbilanz)'), r.demandYear ? num(100 * r.selfUse / r.demandYear) + ' %' : '–'],
    [t('Surplus for the neighbourhood', 'Überschuss fürs Quartier'), mwh(r.surplus)],
    [t('Value per year', 'Wert pro Jahr'), euro(r.energyValue)],
    [t('Payback', 'Amortisation'), r.energyValue > 0 ? num(r.investment / r.energyValue, 1) + t(' years', ' Jahre') : '–'],
    [t('CO₂ avoided by solar', 'CO₂ durch Solarstrom vermieden'), tonnes(r.pvCO2)],
  ];
  $('[data-energy-figures]').replaceChildren(...items.flatMap(([label, value]) => {
    const dt = document.createElement('dt'); dt.textContent = label;
    const dd = document.createElement('dd'); dd.textContent = value;
    const wrap = document.createElement('div'); wrap.append(dt, dd);
    return [wrap];
  }));
}

function renderHubs(r) {
  const rows = hubs.map(hub => {
    const result = r.hubResults.get(hub.id);
    const role = result.full ? t('Handed over whole', 'Komplett übergeben')
      : result.active ? [r.p.block1 ? t('retries', 'Zweitzustellung') : null, r.p.block2 && r.p.optIn ? t('neutral address', 'neutrale Adresse') : null].filter(Boolean).join(' + ')
      : t('Carriers deliver', 'Paketdienste liefern selbst');
    const name = document.createElement('span');
    name.className = 'hub-name';
    const where = document.createElement('small');
    where.textContent = hub.district;
    name.append(hubTitle(hub), where);
    const row = cells(document.createElement('tr'), [name, role, num(result.n), radiusText(result), fleetText(result)], true);
    row.children[1].className = 'text-cell';
    row.children[4].className = 'text-cell';
    row.classList.toggle('is-full', result.full);
    return row;
  });
  $('[data-hub-rows]').replaceChildren(...rows);
}

function renderMap(r) {
  for (const hub of hubs) {
    const result = r.hubResults.get(hub.id);
    const area = mapLayers.catchments.querySelector(`[data-net-hub="${hub.id}"]`);
    area.classList.toggle('is-full', result.full);
    area.classList.toggle('is-focus', focus?.id === hub.id);
    const zone = mapLayers.bikeZones.querySelector(`[data-zone="${hub.id}"]`);
    zone.setAttribute('r', result.bikeStops ? (result.radius * pxPerM).toFixed(1) : 0);
    const node = mapLayers.hubs.querySelector(`[data-net-hub="${hub.id}"]`);
    node.classList.toggle('is-active', result.active);
    node.classList.toggle('is-full', result.full);
    node.classList.toggle('is-focus', focus?.id === hub.id);
    node.setAttribute('aria-pressed', String(result.full));
    node.setAttribute('aria-label', t(`${hubTitle(hub)}: hand over the whole area`, `${hubTitle(hub)}: ganzes Gebiet übergeben`));
  }
  const info = $('[data-network-info]');
  if (focus?.id) {
    const hub = focus, result = r.hubResults.get(hub.id);
    const mode = !result.delivered ? ''
      : result.bikeStops && result.vanStops ? t(` · cargo e-bikes up to ${num(result.radius / 1000, 2)} km, e-vans beyond`, ` · E-Lastenrad bis ${num(result.radius / 1000, 2)} km, darüber E-Transporter`)
      : result.bikeStops ? t(' · all by cargo e-bike', ' · alles per E-Lastenrad') : t(' · all by e-van', ' · alles per E-Transporter');
    info.textContent = t(
      `${hubTitle(hub)} · ${hub.district} · ${num(result.n)} delivery stops a day in its area · ${num(result.delivered + result.pickups)} through the hub${mode} · ${fleetText(result)}`,
      `${hubTitle(hub)} · ${hub.district} · ${num(result.n)} Zustellstopps pro Tag im Gebiet · ${num(result.delivered + result.pickups)} über das Depot${mode} · ${fleetText(result)}`);
  } else {
    info.textContent = t('Click a microhub or its area to hand it over whole or give it back.', 'Klicken Sie auf ein Mikrodepot oder sein Gebiet, um es komplett zu übergeben oder zurückzugeben.');
  }
}

function hubTitle(hub) {
  return hub.name ?? hub.street;
}

function buildControls() {
  const picks = $('[data-hub-picks]');
  picks.replaceChildren(...hubs.map(hub => {
    const label = document.createElement('label');
    label.className = 'form-check';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.dataset.pick = hub.id;
    box.checked = handedOver.has(hub.id);
    box.addEventListener('change', () => {
      if (box.checked) handedOver.add(hub.id); else handedOver.delete(hub.id);
      focus = hub;
      render();
    });
    const name = document.createElement('span');
    name.textContent = hubTitle(hub);
    const where = document.createElement('small');
    where.textContent = hub.district;
    label.append(box, ' ', name, ' ', where);
    return label;
  }));
  $('[data-share-inputs]').replaceChildren(...carriers.map(carrier => {
    const label = document.createElement('label');
    label.textContent = carrier.brand;
    const input = document.createElement('input');
    input.type = 'number'; input.min = '0'; input.max = '100'; input.step = '1';
    input.value = String(carrier.share);
    input.dataset.share = carrier.brand;
    label.append(input);
    return label;
  }));
}

async function load(name) {
  const response = await fetch('/data/' + name + '.json');
  if (!response.ok) throw new Error(name + ' could not be loaded');
  return response.json();
}

try {
  const [network, districtShapes, geometry] = await Promise.all([load('network'), load('districts'), load('geometry')]);
  hubs = network.hubs.map(hub => {
    const bands = hub.bands.map(([edge, area, share]) => {
      const stops = network.cityStops * share;
      return {edge, area, stops, r: (edge - network.bandM / 2) / 1000, density: area ? stops / area : 0};
    });
    const stops = bands.reduce((s, b) => s + b.stops, 0);
    const parkWeight = stops ? bands.reduce((s, b) => s + b.stops * b.density, 0) / stops : 0;
    return {...hub, bands, stops, parkWeight};
  });
  handedOver = new Set(hubs.map(hub => hub.id));
  buildControls();
  buildMap(districtShapes, geometry);
  root.addEventListener('input', render);
  root.addEventListener('change', render);
  render();
  onLanguageChange(render);
} catch (error) {
  console.error(error);
  const info = $('[data-network-info]');
  const renderError = () => { info.textContent = t('The network data could not load. Reload this page to retry.', 'Die Netzdaten konnten nicht geladen werden. Laden Sie die Seite erneut.'); };
  renderError();
  onLanguageChange(renderError);
}
