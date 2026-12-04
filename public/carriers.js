import {cityBoundary} from './city-boundary.js';

async function data(file) {
  const response = await fetch('/data/' + file + '.json');
  if (!response.ok) throw new Error('Location data could not be loaded');
  return response.json();
}

const brand = document.getElementById('carrier-brand');
const kind = document.getElementById('carrier-kind');
const search = document.getElementById('carrier-search');
const count = document.getElementById('carrier-count');
const list = document.getElementById('carrier-list');
const root = document.getElementById('hamm-logistics-map');
const layer = document.getElementById('carrier-layer');
const hubSelect = root.querySelector('[data-hub]');

function link(label, url) {
  const element = document.createElement('a');
  element.textContent = label;
  element.href = url;
  return element;
}

function mapLink(place) {
  if (place.map) return place.map;
  if (place.position) {
    const [lon,lat] = place.position;
    return 'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=18/' + lat + '/' + lon;
  }
  return 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(place.address);
}

try {
  const [mapped,facilities,districts] = await Promise.all([data('carriers'),data('facilities'),data('districts')]);
  const city=cityBoundary(districts.features);
  // The old Radbod building is historical. The current Uentrop entry is sourced above.
  const places = [...facilities, ...mapped.filter(place => place.category !== 'Depot')]
    .filter(place=>!place.position || city.contains(place.position));
  const hubs=places.filter(place=>place.position && (place.category==='Depot' || place.category==='Sorting hub'));
  for (const [index,place] of hubs.entries()) hubSelect.add(new Option(place.name,String(index)));
  hubSelect.addEventListener('change',()=>{
    if (hubSelect.value!=='') root.dispatchEvent(new CustomEvent('carrier:focus',{detail:hubs[Number(hubSelect.value)]}));
  });
  function render() {
    const query = search.value.toLocaleLowerCase('de');
    const visible = places.filter(place =>
      (!brand.value || place.brand === brand.value) &&
      (!kind.value || place.category === kind.value) &&
      (place.name + ' ' + place.address).toLocaleLowerCase('de').includes(query)
    );
    count.textContent = visible.length + (visible.length === 1 ? ' location' : ' locations');
    list.replaceChildren(...visible.map(place => {
      const item = document.createElement('li');
      const heading = document.createElement('h3');
      heading.textContent = place.name;
      const address = document.createElement('p');
      address.textContent = [place.brand,place.category,place.address].filter(Boolean).join(' · ');
      const actions = document.createElement('div');
      actions.className = 'viz-row';
      if (place.position) {
        const focus = document.createElement('button');
        focus.type = 'button';
        focus.textContent = 'Show on Hamm map';
        focus.addEventListener('click', () => {
          layer.checked = true;
          showLayer();
          root.dispatchEvent(new CustomEvent('carrier:focus',{detail:place}));
          root.scrollIntoView();
        });
        actions.append(focus);
      }
      actions.append(link('OpenStreetMap',mapLink(place)), link('Source',place.source));
      item.append(heading,address);
      if (place.note) {
        const note = document.createElement('p');
        note.textContent = place.note;
        item.append(note);
      }
      item.append(actions);
      return item;
    }));
    showLayer();
    function showLayer() {
      root.dispatchEvent(new CustomEvent('carrier:layer',{detail:layer.checked ?
        [...new Set([...hubs,...visible.filter(place=>place.position)])] : hubs}));
    }
    layer.onchange = showLayer;
  }
  for (const control of [brand,kind,search]) control.addEventListener('input',render);
  root.addEventListener('carrier:ready',render);
  render();
} catch {
  count.textContent = 'The location directory could not load. The carrier finders are available above.';
}
