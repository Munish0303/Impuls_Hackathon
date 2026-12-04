import {carriers, deliveryPartners} from './carrier-partners.js';
import {pace, stopSeconds} from './vehicles.js';
import {t, onLanguageChange, formatNumber as number, formatEuro} from './language.js';

const tonnes = kg => number(kg / 1000, kg < 100000 ? 1 : 0) + ' t';
const set = (selector, text) => document.querySelectorAll(selector).forEach(element => { element.textContent = text; });

// ---- Fair cost split for the modeled Hamm-Mitte delivery day ----------------
const margin = 0.20;
const euro = value => formatEuro(value, 2);
const cells = texts => texts.map(text => {
  const cell = document.createElement('td');
  cell.textContent = text;
  return cell;
});
function renderSplit() {
  const totalKm = base.separate;
  const carrierCount = deliveryPartners.length;
  const ownKm = totalKm / carrierCount;
  const standaloneTotal = totalKm * defaults.cost;
  const operatorPrice = base.shared * defaults.cost * (1 + margin);
  const dailySaving = standaloneTotal - operatorPrice;
  const payShare = operatorPrice / standaloneTotal;
  document.querySelector('[data-split-rows]').replaceChildren(...deliveryPartners.map(brand => {
    const row = document.createElement('tr');
    const name = document.createElement('td');
    const dot = document.createElement('span');
    dot.className = 'carrier-dot';
    dot.style.background = carriers[brand].color;
    name.append(dot, brand);
    row.append(name, ...cells([number(ownKm, 2) + ' km', euro(standaloneTotal / carrierCount),
      euro(operatorPrice / carrierCount), euro(dailySaving / carrierCount)]));
    return row;
  }));
  const total = document.createElement('tr');
  total.append(...cells([t('All four', 'Alle vier'), number(totalKm, 2) + ' km', euro(standaloneTotal), euro(operatorPrice), euro(dailySaving)]));
  document.querySelector('[data-split-total]').replaceChildren(total);
  set('[data-split-saving]', Math.round((1 - payShare) * 100) + '%');
}

// ---- Yearly savings model ---------------------------------------------------
// Tour length through n stops spread over area A ≈ 0.7124·√(n·A) (Beardwood,
// Halton & Hammersley), times 1.3 for real roads. K carriers that each cover
// the whole area with n/K stops drive K·c·√(A·n/K) = c·√(K·A·n); one shared
// route drives c·√(A·n). Depot-to-area driving is left out.
const routeConstant = 0.7124 * 1.3;
const growth = 4370 / 3520;                 // BPEX: national parcels 2025 vs. 2018
const cityScale = 180849 / 35906;            // Same population basis as the savings calculator
const mitte2018 = {shipments: 4000, stops: 2100};  // ICEM 2018, Table 8
const mitteShipments = Math.round(mitte2018.shipments * growth / 100) * 100;
const volumeScale = mitteShipments / mitte2018.shipments;
const mitteStops = mitte2018.stops * volumeScale;
const scopes = {
  mitte: {area: 10.9, stops: mitteStops},
  city: {area: 226, stops: mitteStops * cityScale},
};
const speed = pace * 3600 / 1000;
const dieselCO2 = 2.68;                     // kg per litre
const evKWhPerKm = 0.20;
const gridCO2 = 0.344;                      // kg per kWh, as in the simulator
const cityTarget = 12420;                   // t CO₂/year transport saving by 2030
const defaults = {scope: 'mitte', carriers: deliveryPartners.length, share: 1, days: 300, cost: 0.65, litres: 0.09, electric: true};

const routeKm = (area, stops) => routeConstant * Math.sqrt(area * stops);

function estimate({scope, carriers: k, share, days, cost, litres, electric}) {
  const area = scopes[scope];
  const shared = routeKm(area.area, share * area.stops);   // km/day
  const separate = shared * Math.sqrt(k);
  const savedKm = (separate - shared) * days;
  const co2Km = savedKm * litres * dieselCO2;                                  // kg
  const co2Ev = electric ? shared * days * (litres * dieselCO2 - evKWhPerKm * gridCO2) : 0;
  return {area, shared, separate, savedKm, euro: savedKm * cost, co2Km, co2Ev, co2: co2Km + co2Ev, hours: savedKm / speed};
}

// Headline and environment figures use the default assumptions.
const base = estimate(defaults);
const city = estimate({...defaults, scope: 'city'});
function renderHeadline() {
  set('[data-hero="cut"]', '−' + Math.round((1 - base.shared / base.separate) * 100) + '%');
  set('[data-hero="euro"]', formatEuro(Math.round(base.euro / 100) * 100));
  set('[data-hero="co2"]', tonnes(base.co2));
  set('[data-env="km"]', number(base.savedKm) + ' km');
  set('[data-env="co2-km"]', tonnes(base.co2Km));
  set('[data-env="co2-ev"]', '+' + tonnes(base.co2Ev));
  set('[data-env="total"]', tonnes(base.co2));
  set('[data-env="city"]', tonnes(city.co2));
  set('[data-env="share"]', number(city.co2 / 1000 / cityTarget * 100, 1) + '%');
  set('[data-volume="city"]', '≈ ' + number(Math.round(mitteShipments * cityScale / 1000) * 1000));
  set('[data-volume="mitte"]', '≈ ' + number(mitteShipments));
}

// Estimate daily Hbf arrivals. Preselected locker parcels skip the doorstep attempt.
const lockerForm = document.querySelector('[data-hbf-estimate]');
function estimateHbf() {
  const rates = Object.fromEntries(['coverage', 'optIn', 'missed'].map(name => {
    const percent = lockerForm.elements[name].valueAsNumber;
    lockerForm.elements[name + 'Out'].value = t(percent + '%', percent + '\u00a0%');
    return [name, percent / 100];
  }));
  const eligible = mitteShipments * rates.coverage;
  const planned = eligible * rates.optIn;
  const redirected = (eligible - planned) * rates.missed;
  const total = planned + redirected;
  for (const [name, value] of Object.entries({total, planned, redirected})) {
    set(`[data-hbf-out="${name}"]`, '≈ ' + number(value));
  }
  const earlier = number(total / volumeScale);
  set('[data-hbf-out="comparison"]', t(
    `With 2018 shipment volumes and the same assumptions, the estimate would be around ${earlier} shipments per delivery day.`,
    `Mit dem Volumen von 2018 und denselben Annahmen wären es rund ${earlier} Sendungen pro Zustelltag gewesen.`
  ));
  // Each redirected shipment represents one retry stop. The van already calls at Hbf.
  const nextKm = redirected * base.shared / mitteStops;
  const dedicatedKm = routeKm(scopes.mitte.area, redirected);
  const retryResult = km => {
    const minutes = km * 60 / speed + redirected * stopSeconds / 60;
    return `≈ ${number(km, 1)} km · ${number(minutes)} min`;
  };
  set('[data-hbf-retry="next"]', retryResult(nextKm));
  set('[data-hbf-retry="dedicated"]', retryResult(dedicatedKm));
  set('[data-env="hbf-km"]', '≈ ' + number(nextKm, 1) + ' km');
}
lockerForm.addEventListener('input', estimateHbf);

// ---- Calculator --------------------------------------------------------------
const form = document.querySelector('[data-calc]');
const out = name => form.parentElement.querySelector('[data-out="' + name + '"]');

function calculate() {
  const data = new FormData(form);
  const value = (name, fallback) => {
    const field = form.elements[name];
    return field.validity.valid && field.value !== '' ? Number(field.value) : fallback;
  };
  const inputs = {
    scope: data.get('scope'),
    carriers: Number(data.get('carriers')),
    share: Number(data.get('share')) / 100,
    days: value('days', 0),
    cost: value('cost', 0),
    litres: value('fuel', 0) / 100,
    electric: Boolean(data.get('electric')),
  };
  form.elements.carriersOut.value = inputs.carriers;
  form.elements.shareOut.value = Math.round(inputs.share * 100) + '%';
  const result = estimate(inputs);

  out('km').textContent = number(result.savedKm) + ' km';
  out('euro').textContent = formatEuro(result.euro);
  out('co2').textContent = tonnes(result.co2);
  out('hours').textContent = number(result.hours) + ' h';
  const {carriers, electric} = inputs;
  const share = Math.round(inputs.share * 100);
  const cut = Math.round((1 - result.shared / result.separate) * 100);
  const perCarrier = formatEuro(result.euro / carriers);
  const hours = number(result.hours / carriers);
  const targetShare = number(result.co2 / 1000 / cityTarget * 100, 2);
  const electricSaving = electric ? t(` and ${tonnes(result.co2Ev)} from electric vans`, ` und ${tonnes(result.co2Ev)} durch E-Transporter`) : '';
  out('note').textContent = t(
    `In ${inputs.scope === 'city' ? 'all of Hamm' : 'Hamm-Mitte'}, ${carriers} carriers with ${share}% of ${number(result.area.stops)} daily stops drive ${number(result.separate)} km a day today and ${number(result.shared)} km a day on shared routes (−${cut}%). Per carrier that is ${perCarrier} and ${hours} driver hours a year. CO₂: ${tonnes(result.co2Km)} from fewer kilometres${electricSaving}, ${targetShare}% of the transport saving Hamm targets for 2030.`,
    `In ${inputs.scope === 'city' ? 'ganz Hamm' : 'Hamm-Mitte'} fahren ${carriers} Paketdienste bei ${share} % von ${number(result.area.stops)} täglichen Stopps heute ${number(result.separate)} km pro Tag. Mit Bündelung sind es ${number(result.shared)} km (−${cut} %). Pro Paketdienst spart das jährlich ${perCarrier} und ${hours} Fahrerstunden. Die CO₂-Einsparung beträgt ${tonnes(result.co2Km)} durch kürzere Strecken${electricSaving}. Das entspricht ${targetShare} % des Hammer Einsparziels für den Verkehr bis 2030.`
  );
  const before = number(result.savedKm / Math.sqrt(volumeScale));
  const after = number(result.savedKm);
  out('volume-change').textContent = t(
    `With these same settings, the model estimates ${before} km saved per year at 2018 stop volumes and ${after} km at estimated 2025 volumes.`,
    `Bei gleichen Einstellungen ergibt das Modell ${before} km Ersparnis pro Jahr mit der Stoppzahl von 2018 und ${after} km mit der geschätzten Stoppzahl von 2025.`
  );
}
form.addEventListener('input', calculate);
form.addEventListener('change', calculate);
function renderValues() {
  renderSplit();
  renderHeadline();
  estimateHbf();
  calculate();
}
renderValues();
onLanguageChange(renderValues);

// ---- Page effects -------------------------------------------------------------
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const masthead = document.querySelector('[data-masthead]');
const onScroll = () => masthead.classList.toggle('is-scrolled', scrollY > 8);
addEventListener('scroll', onScroll, {passive: true});
onScroll();

if (reduceMotion) document.querySelector('[data-loop]')?.pauseAnimations();

// Hero map: the same 48 addresses with today's separate vans and with Hamm
// Loop. Starts on today's vans, then alternates until a view is chosen.
const heroMap = document.querySelector('[data-hero-map]');
if (heroMap) {
  const buttons = [...heroMap.querySelectorAll('[data-hero-view]')];
  const layers = {today: heroMap.querySelector('.layer-today'), loop: heroMap.querySelector('.layer-loop')};
  let timer;
  const show = view => {
    heroMap.dataset.view = view;
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.heroView === view)));
    for (const [name, layer] of Object.entries(layers)) {
      layer.classList.remove('is-drawn');
      if (name === view) {
        layer.getBoundingClientRect();   // restart the draw animation
        layer.classList.add('is-drawn');
      }
    }
  };
  buttons.forEach(button => button.addEventListener('click', () => {
    clearInterval(timer);
    show(button.dataset.heroView);
  }));
  show(reduceMotion ? 'loop' : 'today');
  if (!reduceMotion) timer = setInterval(() => show(heroMap.dataset.view === 'today' ? 'loop' : 'today'), 7000);
}

// Fade sections in as they scroll into view; siblings are staggered slightly.
if (!reduceMotion && 'IntersectionObserver' in window) {
  const targets = document.querySelectorAll([
    '.section-head', '.facts > *', '.services > li', '.steps > li', '.two-col > *', '.split-card',
    '.env-grid > *', '.env-total', '.extras > li', '.calc-inputs', '.calc-results', '.quad > div',
    '.keep > li', '.cta-inner', '.hero-stats > *', '.scenario-links > a',
  ].join(','));
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }
  }, {rootMargin: '0px 0px -8% 0px', threshold: 0.12});
  targets.forEach(element => {
    const index = [...element.parentElement.children].indexOf(element);
    element.style.setProperty('--delay', Math.min(index, 5) * 80 + 'ms');
    element.classList.add('reveal');
    observer.observe(element);
  });
}
