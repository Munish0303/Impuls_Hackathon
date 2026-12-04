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

let trackingNumber = 'LOOP-1086';
let step = 1;
let lookupFailed = false;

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
  const {carrier, journey} = shipments.get(trackingNumber);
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
  description.textContent = t(...current.detail);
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
    : stage === 'ready' ? t('Simulate pickup', 'Abholung simulieren') : t('Next step', 'Nächster Schritt');
  result.hidden = false;
}

function loadShipment(number) {
  if (!shipments.has(number)) {
    lookupFailed = true;
    renderError();
    input.focus();
    return;
  }
  lookupFailed = false;
  trackingNumber = number;
  input.value = number;
  step = 0;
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
  step -= 1;
  render();
  if (back.disabled) next.focus({preventScroll: true});
});
next.addEventListener('click', () => {
  step = (step + 1) % shipments.get(trackingNumber).journey.length;
  render();
});

input.value = trackingNumber;
render();
onLanguageChange(render);
