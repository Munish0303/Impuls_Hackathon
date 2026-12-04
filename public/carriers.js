import {t, onLanguageChange} from './language.js';
import {cityBoundary} from './city-boundary.js';

async function data(file) {
  const response = await fetch('/data/' + file + '.json');
  if (!response.ok) throw new Error('Location data could not be loaded');
  return response.json();
}

const root = document.getElementById('hamm-logistics-map');
const layer = document.getElementById('carrier-layer');
const hubSelect = root.querySelector('[data-hub]');

try {
  const [mapped,facilities,districts] = await Promise.all([data('carriers'),data('facilities'),data('districts')]);
  const city = cityBoundary(districts.features);
  // Use the documented depots in facilities.json in place of historical depot markers.
  const places = [...facilities, ...mapped.filter(place => place.category !== 'Depot')]
    .filter(place => place.position && city.contains(place.position))
    .map(place => ({...place, brands:place.brands ?? [place.brand]}));
  const hubs = places.filter(place => place.category === 'Depot' || place.category === 'Sorting hub');
  for (const [index,place] of hubs.entries()) hubSelect.add(new Option(place.name,String(index)));
  hubSelect.addEventListener('change', () => {
    if (hubSelect.value !== '') {
      root.dispatchEvent(new CustomEvent('carrier:focus',{detail:hubs[Number(hubSelect.value)]}));
    }
  });

  function showLayer() {
    root.dispatchEvent(new CustomEvent('carrier:layer',{detail:layer.checked ? places : hubs}));
  }
  layer.addEventListener('change',showLayer);
  root.addEventListener('carrier:ready',showLayer);
  showLayer();
} catch {
  const renderError = () => {
    hubSelect.options[0].textContent = t('Carrier facilities unavailable', 'Standorte der Paketdienste nicht verfügbar');
  };
  renderError();
  onLanguageChange(renderError);
  hubSelect.disabled = true;
  layer.disabled = true;
}
