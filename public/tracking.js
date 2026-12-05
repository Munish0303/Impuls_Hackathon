import {t, onLanguageChange} from './language.js';

const stages = {
  received: {
    title: ['Shipment received', 'Paket beim Versanddienst'],
    detail: ['The original carrier received the parcel. The tracking number follows it through delivery.',
      'Der ursprüngliche Paketdienst hat das Paket übernommen. Die Sendungsnummer bleibt bis zur Zustellung dieselbe.'],
  },
  out: {
    title: ['Out for delivery in Hamm', 'Unterwegs in Hamm'],
    detail: ['HAMM.Loop has the parcel on its shared local route. The delivery update remains visible under the original tracking number.',
      'HAMM.Loop hat das Paket auf der gemeinsamen Zustelltour dabei. Der Status bleibt unter der ursprünglichen Sendungsnummer abrufbar.'],
  },
  delivered: {
    title: ['Delivered to your doorstep', 'An der Haustür zugestellt'],
    detail: ['The delivery is complete. The handover confirmation appears in the original carrier’s shipment history.',
      'Die Zustellung ist abgeschlossen. Die Übergabebestätigung erscheint im Sendungsverlauf des ursprünglichen Paketdienstes.'],
  },
  missed: {
    title: ['Delivery attempt missed', 'Zustellversuch verpasst'],
    detail: ['Nobody was available to receive the parcel. The driver records the attempt and keeps the parcel for handoff.',
      'Niemand konnte das Paket annehmen. Der Fahrer erfasst den Versuch und behält das Paket für die Übergabe.'],
  },
  redirected: {
    title: ['On its way to a DHL Packstation', 'Unterwegs zur DHL Packstation'],
    detail: ['In this example, DHL accepts the eligible parcel for locker delivery. Pickup details appear once DHL confirms it is ready.',
      'In diesem Beispiel übernimmt DHL das geeignete Paket für die Packstation. Die Abholinformationen erscheinen, sobald DHL die Einlagerung bestätigt.'],
  },
  ready: {
    title: ['Ready to collect', 'Abholbereit'],
    detail: ['DHL has confirmed the parcel is in the locker and issued a pickup notification.',
      'DHL hat die Einlagerung in der Packstation bestätigt und eine Abholbenachrichtigung bereitgestellt.'],
  },
  stored: {
    title: ['In your parcel station', 'In Ihrer Paketstation'],
    detail: ['', ''],
  },
  collected: {
    title: ['Parcel collected', 'Paket abgeholt'],
    detail: ['The collection confirmation completes the shipment history.',
      'Die Abholbestätigung schließt den Sendungsverlauf ab.'],
  },
};

const shipments = new Map([
  ['LOOP-1048', {carrier: 'Hermes', journey: ['received', 'out', 'delivered']}],
  ['LOOP-1086', {carrier: 'DHL', journey: ['received', 'out', 'missed', 'redirected', 'ready', 'collected']}],
]);
// Neutral HAMM.Loop parcel stations near the sample delivery address.
const stations = {
  hbf: ['Hamm Hauptbahnhof', 'Hamm Hauptbahnhof'],
  supermarkt: ['city-centre supermarket', 'Supermarkt Innenstadt'],
  hshl: ['Hamm-Lippstadt University of Applied Sciences', 'Hochschule Hamm-Lippstadt'],
  fitness: ['Hamm-Westen gym', 'Fitnessstudio Hamm-Westen'],
};
// Delivery choice per shipment: doorstep (optionally in a time window) or a station.
const preferences = new Map();
const preferenceFor = number => preferences.get(number) ?? {mode: 'door', window: '', station: 'hbf'};
const editableStages = ['received', 'out'];
const windowText = window => {
  const [from, to] = window.split('-');
  return t(`${from}:00–${to}:00`, `${from}–${to} Uhr`);
};
const stationText = id => t(...stations[id]);

// A chosen window means someone is home; a station replaces the doorstep attempt.
function journeyFor(number) {
  const {journey} = shipments.get(number);
  const preference = preferenceFor(number);
  if (preference.mode === 'station') return ['received', 'out', 'stored', 'collected'];
  if (preference.window) return ['received', 'out', 'delivered'];
  return journey;
}

function stageDetail(stage) {
  const preference = preferenceFor(trackingNumber);
  const station = stationText(preference.station);
  if (stage === 'out' && preference.mode === 'station') {
    return t(`HAMM.Loop is taking the parcel to the neutral parcel station at ${station}, as you asked.`,
      `HAMM.Loop bringt das Paket wie gewünscht zur neutralen Paketstation ${station}.`);
  }
  if (stage === 'stored') {
    return t(`Your parcel is in the station at ${station}. Open the locker with pickup code 4821 within 7 days, at any time of day.`,
      `Ihr Paket liegt in der Station ${station}. Öffnen Sie das Fach innerhalb von 7 Tagen mit dem Abholcode 4821, zu jeder Tageszeit.`);
  }
  let detail = t(...stages[stage].detail);
  if (preference.mode === 'door' && preference.window) {
    if (stage === 'out') detail += ' ' + t(`Delivery is planned for your window, ${windowText(preference.window)}.`,
      `Die Zustellung ist in Ihrem Zeitfenster geplant: ${windowText(preference.window)}.`);
    if (stage === 'delivered') detail += ' ' + t(`It arrived in your chosen window, ${windowText(preference.window)}.`,
      `Es kam in Ihrem gewählten Zeitfenster an: ${windowText(preference.window)}.`);
  }
  return detail;
}

const prefs = document.querySelector('[data-prefs]');
const prefsDoor = prefs.querySelector('[data-prefs-door]');
const prefsStation = prefs.querySelector('[data-prefs-station]');
const prefsSave = prefs.querySelector('[data-prefs-save]');
const prefsConfirm = prefs.querySelector('[data-prefs-confirm]');
const prefsLock = prefs.querySelector('[data-prefs-lock]');
let prefsSaved = false;
const checked = name => prefs.querySelector(`input[name="${name}"]:checked`).value;

function syncPreferenceInputs() {
  const preference = preferenceFor(trackingNumber);
  prefs.querySelector(`input[name="prefs-mode"][value="${preference.mode}"]`).checked = true;
  prefs.querySelector(`input[name="prefs-window"][value="${preference.window}"]`).checked = true;
  prefs.querySelector(`input[name="prefs-station"][value="${preference.station}"]`).checked = true;
}

function renderPreferences(stage) {
  const editable = editableStages.includes(stage);
  const station = checked('prefs-mode') === 'station';
  prefsDoor.hidden = station;
  prefsStation.hidden = !station;
  for (const control of prefs.querySelectorAll('input, button')) control.disabled = !editable;
  prefsLock.textContent = editable
    ? t('You can change this until the parcel arrives.', 'Änderbar, bis das Paket ankommt.')
    : ['missed', 'redirected'].includes(stage)
      ? t('The delivery attempt has already been made, so this can no longer be changed.', 'Der Zustellversuch hat schon stattgefunden, eine Änderung ist nicht mehr möglich.')
      : t('The delivery is already done, so this can no longer be changed.', 'Die Zustellung ist erfolgt, eine Änderung ist nicht mehr möglich.');
  const preference = preferenceFor(trackingNumber);
  prefsConfirm.textContent = !prefsSaved ? ''
    : preference.mode === 'station'
      ? t(`Saved: delivery to the parcel station at ${stationText(preference.station)}.`,
        `Gespeichert: Zustellung an die Paketstation ${stationText(preference.station)}.`)
      : preference.window
        ? t(`Saved: doorstep delivery, ${windowText(preference.window)}.`, `Gespeichert: Zustellung an die Haustür, ${windowText(preference.window)}.`)
        : t('Saved: doorstep delivery at any time of day.', 'Gespeichert: Zustellung an die Haustür, ganztägig.');
}

const form = document.querySelector('[data-lookup]');
const input = document.querySelector('#tracking-number');
const error = document.querySelector('#tracking-error');
const result = document.querySelector('[data-tracking-result]');
const summary = document.querySelector('[data-tracking-summary]');
const status = document.querySelector('#tracking-status');
const description = document.querySelector('[data-tracking-description]');
const timeline = document.querySelector('[data-tracking-timeline]');
const pickup = document.querySelector('[data-tracking-pickup]');
const stepLabel = document.querySelector('[data-tracking-step]');
const back = document.querySelector('[data-tracking-back]');
const next = document.querySelector('[data-tracking-next]');
const examples = document.querySelectorAll('[data-tracking-example]');
const play = document.querySelector('[data-live-play]');
const marker = document.querySelector('[data-live-marker]');
const outbound = document.querySelector('[data-live-out]');
const redirect = document.querySelector('[data-live-redirect]');
const lockerLandmarks = document.querySelectorAll('[data-live-locker]');
const doorLandmarks = document.querySelectorAll('[data-live-door]');
const stationLandmarks = document.querySelectorAll('[data-live-station]');
const stationPath = document.querySelector('[data-live-station-path]');
const eta = document.querySelector('[data-live-eta]');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const travel = {
  received: {duration: 1250},
  out: {duration: 5200, minutes: 18},
  missed: {duration: 1350},
  redirected: {duration: 4100, minutes: 12},
};

let trackingNumber = 'LOOP-1086';
let step = 1;
let lookupFailed = false;
let elapsed = travel.out.duration * .25;
let playing = false;
let frame = 0;
let lastFrame;
let outboundLength;
let redirectLength;
let stationLength;

function renderMap(stage) {
  const phase = travel[stage];
  const fraction = phase ? Math.min(elapsed / phase.duration, 1) : 1;
  const shownFraction = reducedMotion.matches ? 0 : fraction;
  const toStation = preferenceFor(trackingNumber).mode === 'station';
  const toLocker = !toStation && ['redirected', 'ready', 'collected'].includes(stage);
  const outProgress = stage === 'received' ? 0 : stage === 'out' ? shownFraction : 1;
  const redirectProgress = stage === 'redirected' ? shownFraction : toLocker ? 1 : 0;
  outbound.style.strokeDashoffset = String(toStation ? 1 : 1 - outProgress);
  redirect.style.strokeDashoffset = String(1 - redirectProgress);
  stationPath.style.strokeDashoffset = String(toStation ? 1 - outProgress : 1);
  const point = toStation
    ? stationPath.getPointAtLength(outProgress * stationLength)
    : toLocker
    ? redirect.getPointAtLength(redirectProgress * redirectLength)
    : outbound.getPointAtLength(outProgress * outboundLength);
  marker.setAttribute('transform', `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)})`);

  const minutes = phase?.minutes ? Math.max(1, Math.ceil(phase.minutes * (1 - fraction))) : null;
  const message = minutes
    ? t(`Demo ETA · ~${minutes} min`, `Demo-Ankunft · ca. ${minutes} Min.`)
    : ['ready', 'stored'].includes(stage) ? t('Waiting for pickup', 'Wartet auf Abholung') : '';
  if (eta.textContent !== message) eta.textContent = message;
}

function stopPlayback() {
  playing = false;
  cancelAnimationFrame(frame);
  frame = 0;
  lastFrame = undefined;
}

function tick(now) {
  if (!playing) return;
  const stage = journeyFor(trackingNumber)[step];
  if (lastFrame !== undefined) elapsed += now - lastFrame;
  lastFrame = now;
  if (elapsed >= travel[stage].duration) {
    step += 1;
    elapsed = 0;
    const nextStage = journeyFor(trackingNumber)[step];
    if (!travel[nextStage]) stopPlayback();
    render();
  } else {
    renderMap(stage);
  }
  if (playing) frame = requestAnimationFrame(tick);
}

function renderError() {
  error.hidden = !lookupFailed;
  if (lookupFailed) {
    input.setAttribute('aria-invalid', 'true');
    error.textContent = t(
      'That demo number was not found. Try LOOP-1048 or LOOP-1086.',
      'Diese Demo-Sendungsnummer wurde nicht gefunden. Verwenden Sie LOOP-1048 oder LOOP-1086.'
    );
  } else {
    input.removeAttribute('aria-invalid');
    error.textContent = '';
  }
}

function render() {
  const {carrier} = shipments.get(trackingNumber);
  const journey = journeyFor(trackingNumber);
  const stage = journey[step];
  const current = stages[stage];
  renderError();
  for (const example of examples) {
    example.setAttribute('aria-pressed', String(example.dataset.trackingExample === trackingNumber));
  }
  document.querySelector('[data-tracking-carrier]').textContent = carrier;
  document.querySelector('[data-tracking-number]').textContent = trackingNumber;
  summary.dataset.stage = stage;
  status.textContent = t(...current.title);
  description.textContent = stageDetail(stage);
  pickup.hidden = stage !== 'ready';
  stepLabel.textContent = t(`Step ${step + 1} of ${journey.length}`, `Schritt ${step + 1} von ${journey.length}`);
  timeline.replaceChildren(...journey.map((id, index) => {
    const item = document.createElement('li');
    item.textContent = t(...stages[id].title);
    if (index === step) item.setAttribute('aria-current', 'step');
    else item.dataset.state = index < step ? 'complete' : 'pending';
    return item;
  }));
  back.disabled = step === 0;
  next.textContent = step === journey.length - 1
    ? t('Restart demo', 'Demo neu starten')
    : ['ready', 'stored'].includes(stage) ? t('Simulate pickup', 'Abholung simulieren') : t('Next step', 'Nächster Schritt');
  result.hidden = false;
  const toStation = journey.includes('stored');
  for (const landmark of lockerLandmarks) landmark.toggleAttribute('hidden', !journey.includes('redirected'));
  for (const landmark of doorLandmarks) landmark.toggleAttribute('hidden', toStation);
  for (const landmark of stationLandmarks) landmark.toggleAttribute('hidden', !toStation);
  outboundLength ??= outbound.getTotalLength();
  redirectLength ??= redirect.getTotalLength();
  stationLength ??= stationPath.getTotalLength();
  renderPreferences(stage);
  play.textContent = playing
    ? t('Pause route', 'Route pausieren')
    : !travel[stage] ? t('Replay route', 'Route erneut abspielen') : t('Play route', 'Route abspielen');
  renderMap(stage);
}

function loadShipment(number) {
  if (!shipments.has(number)) {
    lookupFailed = true;
    renderError();
    input.focus();
    return;
  }
  lookupFailed = false;
  stopPlayback();
  trackingNumber = number;
  input.value = number;
  prefsSaved = false;
  syncPreferenceInputs();
  step = 0;
  elapsed = 0;
  render();
  status.focus();
}

form.addEventListener('submit', event => {
  event.preventDefault();
  loadShipment(input.value.trim().toUpperCase());
});
input.addEventListener('input', () => {
  if (!lookupFailed) return;
  lookupFailed = false;
  renderError();
});
for (const example of examples) {
  example.addEventListener('click', () => loadShipment(example.dataset.trackingExample));
}
back.addEventListener('click', () => {
  stopPlayback();
  step -= 1;
  elapsed = 0;
  render();
  if (back.disabled) next.focus({preventScroll: true});
});
next.addEventListener('click', () => {
  stopPlayback();
  step = (step + 1) % journeyFor(trackingNumber).length;
  elapsed = 0;
  render();
});
play.addEventListener('click', () => {
  if (playing) {
    stopPlayback();
  } else {
    if (!travel[journeyFor(trackingNumber)[step]]) {
      step = 0;
      elapsed = 0;
    }
    playing = true;
    frame = requestAnimationFrame(tick);
  }
  render();
});
reducedMotion.addEventListener('change', render);
prefs.addEventListener('change', event => {
  if (event.target.name === 'prefs-mode') renderPreferences(journeyFor(trackingNumber)[step]);
});
prefsSave.addEventListener('click', () => {
  preferences.set(trackingNumber, {mode: checked('prefs-mode'), window: checked('prefs-window'), station: checked('prefs-station')});
  prefsSaved = true;
  render();
});

input.value = trackingNumber;
render();
onLanguageChange(render);
