import {t, onLanguageChange, formatNumber, formatEuro} from './language.js';
import {createTracking,roadDistance,pace,stopSeconds} from './vehicles.js';
import {planMicrohubs,microhubImpact} from './microhubs.js';
import {cityBoundary} from './city-boundary.js';
import {carriers,deliveryPartners} from './carrier-partners.js';

const {geoMercator} = window.d3;
  async function loadJSON(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error('Could not load ' + path);
    return response.json();
  }
  const root = document.getElementById('hamm-logistics-map');
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const select = root.querySelector('[data-map-search]');
  const pins = root.querySelector('.hamm-pins');
  const detail = root.querySelector('[data-map-status]');
  const parcelStatus = root.querySelector('[data-parcel-status]');
  const mapPlace = root.querySelector('[data-map-place]');
  const decimal = (value, digits = 2) => formatNumber(value, digits, false);
  const eurosLabel = value => formatEuro(value, 2, false);
  const messages = new Map();
  function showMessage(node, render) {
    messages.set(node, render);
    render();
  }
  function setStatus(node, message) {
    showMessage(node, () => { node.textContent = message(); });
  }
  let carrierPlaces = [];
  let activeCarrier;
  function showCarrier(place) {
    activeCarrier = place;
    mapPlace.textContent = place.mapTitle || 'Hamm';
    showMessage(detail, () => {
      detail.textContent = [t(place.name, place.nameDe || place.name), place.brands.join(' + '),
        place.address, t(place.note, place.noteDe || place.note)].filter(Boolean).join(' · ');
    });
    draw();
  }
  const geometry = await loadJSON('/data/geometry.json');
  const districtGeometry = await loadJSON('/data/districts.json');
  const city = cityBoundary(districtGeometry.features);
  const microhubSites = await loadJSON('/data/microhubs.json');
  // One sample round of 48 addresses drawn from OpenStreetMap buildings by
  // scripts/build_scenarios.py.
  const realRound = await loadJSON('/data/scenarios.json');
  const streetInput = root.querySelector('[data-street]');
  const addressForm = root.querySelector('[data-address-form]');
  const pickButton = root.querySelector('[data-pick-map]');
  const modeSelect = root.querySelector('[data-mode]');
  let mappedStreets=[], lookup=new Map();
  // Map picking reuses the "Add parcel" map click action, so the button and
  // the select under Map editing always agree.
  function syncPicking() {
    const picking=modeSelect.value==='parcel';
    pickButton.setAttribute('aria-pressed',String(picking));
    pickButton.textContent=picking?t('Stop picking', "Kartenauswahl beenden"):t('Pick on map', "Auf Karte auswählen");
    canvas.classList.toggle('picking',modeSelect.value!=='inspect');
  }
  function setPicking(on) {
    if (on) tracking.stopFollowing();
    modeSelect.value=on?'parcel':'inspect';
    syncPicking();
    showMessage(detail, () => {
      detail.textContent=on?t('Click the map where the parcel should go. Press Esc to stop.', 'Wählen Sie den Zustellort auf der Karte. Mit Esc beenden Sie die Auswahl.'):'';
    });
    if (!on) messages.get(parcelStatus)?.();
    draw();
  }
  pickButton.addEventListener('click',()=>setPicking(modeSelect.value!=='parcel'));
  modeSelect.addEventListener('change',syncPicking);
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape' && modeSelect.value==='parcel') setPicking(false);
  });
  addressForm.addEventListener('submit', event => {
    event.preventDefault();
    const typed=streetInput.value.trim();
    if (!typed) {
      setPicking(true);
      setStatus(parcelStatus, () => t('No street entered. Click the map where the parcel should go.', 'Keine Straße eingegeben. Wählen Sie den Zustellort auf der Karte.'));
      return;
    }
    const street = lookup.get(typed.toLocaleLowerCase('de'));
    if (!street) {
      const loaded = mappedStreets.length;
      setStatus(parcelStatus, () => loaded
        ? t('Choose a mapped street from the suggestions, or leave the street empty and pick on the map.', 'Wählen Sie eine Straße aus den Vorschlägen oder lassen Sie das Feld leer und nutzen Sie die Karte.')
        : t('Street search is still loading. You can pick the point on the map.', 'Die Straßensuche lädt noch. Sie können den Punkt auf der Karte auswählen.'));
      return;
    }
    if (simulator.place(street.point,'parcel',street.name)) streetInput.value = '';
  });
  loadJSON('/data/streets.json').then(streets => {
    const local=Object.entries(streets).filter(([,point])=>city.contains(point));
    mappedStreets=local;
    root.querySelector('[data-local-batch]').disabled=false;
    lookup = new Map(local.map(([name,point])=>[name.toLocaleLowerCase('de'),{name,point}]));
    root.querySelector('#hamm-streets').append(...local.map(([name])=>new Option(name,name)));
  }).catch(()=>setStatus(parcelStatus, () => t('Street search could not load. You can still add parcels on the map.', 'Die Straßensuche konnte nicht geladen werden. Pakete lassen sich weiterhin auf der Karte hinzufügen.')));
  const places = [
    ['Radbodstraße', [7.77747,51.67793], 'Canal crossing west of the center. Compare van crossings with and without a shared parcel handoff.', 'Kanalquerung westlich der Innenstadt. Vergleichen Sie die Überfahrten bei Einzelzustellung und gemeinsamer Paketübergabe.'],
    ['Münsterstraße', [7.8133,51.68471], 'Try this alternate crossing when Radbodstraße is unavailable. Compare the detour and total delivery time.', 'Alternative Querung bei gesperrter Radbodstraße. Vergleichen Sie Umweg und gesamte Zustellzeit.'],
    ['Hamm Hauptbahnhof', [7.80771,51.67857], 'Test commuter pickup near Willy-Brandt-Platz and shared unloading for nearby shops.', 'Testen Sie die Abholung auf dem Pendelweg am Willy-Brandt-Platz und eine gemeinsame Entladung für Geschäfte in der Nähe.'],
    ['Heessener Markt', [7.83472,51.70474], 'Test parcel pickup or returns on a local shopping trip.', 'Testen Sie Paketabholung oder Retouren beim Einkauf vor Ort.'],
    ['Herringer Markt', [7.74359,51.66062], 'Try a staffed parcel and returns counter during the Wednesday market.', 'Testen Sie einen besetzten Paket- und Retourenschalter auf dem Mittwochsmarkt.'],
    ['Wiescherhöfen', [7.76118,51.64614], 'Try moving the same parcel counter to Wiescherhöfen for the Thursday market.', 'Testen Sie den Paketschalter beim Donnerstagsmarkt in Wiescherhöfen.'],
    ['Allee-Center', [7.81366,51.68204], 'Compare separate shop deliveries with a shared unloading stop.', 'Vergleichen Sie einzelne Lieferungen an Geschäfte mit einem gemeinsamen Entladestopp.'],
    ['Pauluskirche', [7.81969,51.68136], 'Landmark by the city-center market and pedestrian shopping streets.', 'Sehenswürdigkeit am Markt und an der Fußgängerzone in der Innenstadt.'],
    ['Maximilianpark', [7.88375,51.68397], 'Landmark in Werries in the east of Hamm.', 'Sehenswürdigkeit in Werries im Osten von Hamm.'],
    ['Kurpark', [7.84202,51.68950], 'Landmark east of the city center.', 'Sehenswürdigkeit östlich der Innenstadt.'],
    ['Gustav-Lübcke-Museum', [7.81057,51.67693], 'Museum southeast of Hauptbahnhof.', 'Museum südöstlich des Hauptbahnhofs.'],
    ['Willy-Brandt-Platz', [7.80954,51.67847], 'Station forecourt and candidate area for pickup on the way home.', 'Bahnhofsvorplatz und möglicher Abholpunkt auf dem Heimweg.']
  ];
  const districtNotes = {
    'Mitte': [[7.833,51.675], 'Compare station pickup with shared deliveries to shops in the center.', 'Vergleichen Sie die Abholung am Bahnhof mit gebündelten Lieferungen an Geschäfte im Zentrum.'],
    'Uentrop': [[7.925,51.678], 'Test a pickup point in the east against a trip into Hamm-Mitte.', 'Vergleichen Sie einen Abholpunkt im Osten mit einer Fahrt nach Hamm-Mitte.'],
    'Rhynern': [[7.845,51.629], 'Compare one local pickup point with door-to-door rounds in the south.', 'Vergleichen Sie einen örtlichen Abholpunkt mit Haustürzustellungen im Süden.'],
    'Pelkum': [[7.745,51.638], 'Test a shared market-day parcel counter in Wiescherhöfen.', 'Testen Sie einen gemeinsamen Paketschalter am Markttag in Wiescherhöfen.'],
    'Herringen': [[7.730,51.671], 'Test parcel pickup or returns during the Herringer Markt.', 'Testen Sie Paketabholung oder Retouren auf dem Herringer Markt.'],
    'Bockum-Hövel': [[7.755,51.707], 'Compare a consolidated van crossing with separate routes to northern addresses.', 'Vergleichen Sie eine gebündelte Lieferwagenquerung mit Einzeltouren zu Adressen im Norden.'],
    'Heessen': [[7.838,51.717], 'Test a pickup point near Heessener Markt for errands close to home.', 'Testen Sie einen Abholpunkt am Heessener Markt für Erledigungen in Wohnortnähe.']
  };
  let center = [7.824,51.691], zoom = 1.5, activeDistrict = '', projection, width, height, drag;
  const tracking=createTracking(root,(point,first)=>{
    center=point;
    if(first) mapPlace.textContent='Hamm';
    if(first) zoom=Math.max(zoom,10);
    draw();
  },roadDistance);
  let districtPaths = [];
  const area = 0.345 * Math.PI / 180;
  const explore = new Option('', '');
  select.add(explore);
  const landmarkOptions = document.createElement('optgroup');
  select.append(landmarkOptions);
  const buttons = places.map(([name], index) => {
    landmarkOptions.append(new Option(name, String(index)));
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn hamm-pin';
    button.setAttribute('aria-label', name);
    button.title = name;
    button.addEventListener('click', () => choose(index, false));
    pins.append(button);
    return button;
  });
  const districtOptions = document.createElement('optgroup');
  for (const name of Object.keys(districtNotes)) districtOptions.append(new Option(name, 'district:' + name));
  select.append(districtOptions);
  function renderMapControls() {
    explore.textContent = t('Explore Hamm', 'Hamm erkunden');
    landmarkOptions.label = t('Landmarks', 'Sehenswerte Orte');
    districtOptions.label = t('Districts', 'Stadtbezirke');
    syncPicking();
  }
  renderMapControls();
  onLanguageChange(renderMapControls);
  function choose(index, focus) {
    tracking.stopFollowing();
    mapPlace.textContent='Hamm';
    activeDistrict = '';
    select.value = String(index);
    if (focus) {
      center = [...places[index][1]];
      zoom = Math.max(zoom, 2);
    }
    const [name, , english, german] = places[index];
    showMessage(detail, () => { detail.textContent = name + ' — ' + t(english, german); });
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    draw();
  }
  function chooseDistrict(name, focus) {
    tracking.stopFollowing();
    mapPlace.textContent='Hamm';
    activeDistrict = name;
    select.value = 'district:' + name;
    const [point, english, german] = districtNotes[name];
    if (focus) {
      center = [...point];
      zoom = 1.65;
    }
    showMessage(detail, () => { detail.textContent = 'Hamm-' + name + ' — ' + t(english, german); });
    buttons.forEach(button => button.setAttribute('aria-pressed', 'false'));
    draw();
  }
  const simulator = (() => {
    const form = Object.fromEntries(['mode','office','detour','pickup-model','pickup-summary','station','scenario','undo','demo','results','stops',
      'parcel-carrier','efficiency','cost','fee','comparison','savings','manifest','manifest-count','return-pickup','away','locker-fee','locker-options','retry',
      'hub-options','hub-summary','hub-sites','hub-costs','bike-rate','handling','hub-fee']
      .map(name => [name, root.querySelector('[data-' + name + ']')]));
    for (const brand of deliveryPartners) form['parcel-carrier'].add(new Option(brand));
    const key = point => point.join(',');
    const distance = roadDistance;
    const nodes = [];
    const byCoordinate = new Map();
    function graphNode(point) {
      const id = key(point);
      if (!byCoordinate.has(id)) {
        if (!city.contains(point)) {
          byCoordinate.set(id,-1);
          return -1;
        }
        byCoordinate.set(id, nodes.length);
        nodes.push({point, edges:new Map()});
      }
      return byCoordinate.get(id);
    }
    for (const line of [...geometry.street,...geometry.road]) {
      for (let i=1;i<line.length;i++) {
        const from = graphNode(line[i-1]), to = graphNode(line[i]);
        const meters = distance(line[i-1],line[i]);
        if (from<0 || to<0 || from===to) continue;
        nodes[from].edges.set(to,meters);
        nodes[to].edges.set(from,meters);
      }
    }
    const remaining = new Set(nodes.keys());
    let network = [];
    for (const start of remaining) {
      const component = [start];
      remaining.delete(start);
      for (let i=0;i<component.length;i++) {
        for (const next of nodes[component[i]].edges.keys()) {
          if (remaining.delete(next)) component.push(next);
        }
      }
      if (component.length > network.length) network = component;
    }
    function snap(point) {
      let closest = -1, meters = 500;
      for (const id of network) {
        const gap = distance(point,nodes[id].point);
        if (gap < meters) {meters=gap;closest=id;}
      }
      return closest;
    }
    function shortest(start) {
      const cost = new Float64Array(nodes.length).fill(Infinity);
      const previous = new Int32Array(nodes.length).fill(-1);
      const heap = [[0,start]];
      cost[start] = 0;
      while (heap.length) {
        const [meters,id] = heap[0];
        const last = heap.pop();
        if (heap.length) {
          let i=0;
          while (2*i+1 < heap.length) {
            let child=2*i+1;
            if (child+1 < heap.length && heap[child+1][0] < heap[child][0]) child++;
            if (last[0] <= heap[child][0]) break;
            heap[i]=heap[child]; i=child;
          }
          heap[i]=last;
        }
        if (meters !== cost[id]) continue;
        for (const [next,edge] of nodes[id].edges) {
          const candidate = meters + edge;
          if (candidate >= cost[next]) continue;
          cost[next]=candidate; previous[next]=id;
          let i=heap.length;
          heap.push([candidate,next]);
          while (i>0) {
            const parent=(i-1)>>1;
            if (heap[parent][0] <= candidate) break;
            heap[i]=heap[parent]; i=parent;
          }
          heap[i]=[candidate,next];
        }
      }
      return {cost,previous};
    }
    function exactOrder(ids, trees) {
      const count = ids.length-1;
      const full = (1<<count)-1;
      const cost = new Float64Array((full+1)*count).fill(Infinity);
      const last = new Int8Array(cost.length).fill(-1);
      const leg = (a,b) => trees.get(ids[a]).cost[ids[b]];
      for (let end=0;end<count;end++) cost[(1<<end)*count+end]=leg(0,end+1);
      for (let mask=1;mask<=full;mask++) {
        for (let end=0;end<count;end++) {
          if (!(mask & (1<<end))) continue;
          const before=mask^(1<<end);
          for (let prev=0;prev<count;prev++) {
            if (!(before & (1<<prev))) continue;
            const candidate=cost[before*count+prev]+leg(prev+1,end+1);
            if (candidate < cost[mask*count+end]) {
              cost[mask*count+end]=candidate;
              last[mask*count+end]=prev;
            }
          }
        }
      }
      let end=-1, meters=Infinity;
      for (let i=0;i<count;i++) {
        const candidate=cost[full*count+i]+leg(i+1,0);
        if (candidate < meters) {meters=candidate;end=i;}
      }
      const order=[ids[0]];
      for (let mask=full;end>=0;) {
        order.push(ids[end+1]);
        const prev=last[mask*count+end];
        mask^=1<<end;end=prev;
      }
      order.push(ids[0]);order.reverse();
      return order;
    }
    function approximateOrder(ids, leg, seed) {
      const depot=ids[0];
      const remaining=new Set(ids.slice(1));
      const nearest=[depot];
      while (remaining.size) {
        const from=nearest.at(-1);
        let next, shortest=Infinity;
        for (const id of remaining) {
          const meters=leg(from,id);
          if (meters<shortest) {
            next=id;
            shortest=meters;
          }
        }
        nearest.push(next);
        remaining.delete(next);
      }
      nearest.push(depot);
      const length=order=>order.slice(1).reduce((sum,id,i)=>sum+leg(order[i],id),0);
      const order=seed && length(seed)<length(nearest)?seed:nearest;
      // Reversing a section preserves its internal cost on this two-way network.
      for (let pass=0;pass<3;pass++) {
        let improved=false;
        for (let start=1;start<order.length-2;start++) {
          for (let end=start+1;end<order.length-1;end++) {
            const a=order[start-1], b=order[start], c=order[end], d=order[end+1];
            if (leg(a,c)+leg(b,d)+1e-6>=leg(a,b)+leg(c,d)) continue;
            for(let left=start,right=end;left<right;left++,right--) {
              [order[left],order[right]]=[order[right],order[left]];
            }
            improved=true;
          }
        }
        if (!improved) break;
      }
      return order;
    }
    function buildTour(ids, trees, seed) {
      if (ids.length===1) return {meters:0,order:[ids[0]],lines:[]};
      const leg=(from,to)=>trees.get(from).cost[to];
      const order=ids.length<=11 ? exactOrder(ids,trees) : approximateOrder(ids,leg,seed);
      return routeFromOrder(order,trees);
    }
    function routeFromOrder(order,trees) {
      const lines=[];
      let meters=0;
      for (let i=1;i<order.length;i++) {
        const from=order[i-1], to=order[i], line=[];
        meters+=trees.get(from).cost[to];
        const previous=trees.get(from).previous;
        for (let node=to;node!==-1;node=previous[node]) {
          line.push(nodes[node].point);
          if (node===from) break;
        }
        lines.push(line.reverse());
      }
      return {meters,order,lines};
    }
    const station=snap([7.80954,51.67847]);
    const hubs=microhubSites.map(site=>({...site,node:snap(site.position),shopNode:snap(site.shop.position)}));
    const bikeColors={mitte:'#65efce',heessen:'#93afff',norden:'#f5a4ce',westen:'#c6ec7d'};
    let focusedHub;
    const batchButton=root.querySelector('[data-local-batch]');
    function selectHub(site) {
      tracking.stopFollowing();
      focusedHub=site;
      if (!form.scenario.value.startsWith('microhubs')) form.scenario.value='microhubs';
      center=[...site.position];
      zoom=4;
      activeDistrict='';
      mapPlace.textContent=site.shortName;
      showMessage(detail, () => {
        detail.textContent=site.name+t(' · Proposed cargo-bike microhub', ' · Vorgeschlagenes Mikrodepot für E-Lastenräder');
      });
      recalculate();
    }
    const hubPins=hubs.map(site=>{
      const pin=document.createElement('button');
      pin.type='button';
      pin.className='microhub-pin';
      pin.dataset.site=site.id;
      pin.textContent=site.shortName;
      const renderPin = () => {
        pin.setAttribute('aria-label',t(site.shortName+' microhub', 'Mikrodepot '+site.shortName));
        pin.title=site.name+t(' · Proposed cargo-bike microhub', ' · Vorgeschlagenes Mikrodepot für E-Lastenräder');
      };
      renderPin();
      onLanguageChange(renderPin);
      pin.addEventListener('click',()=>selectHub(site));
      pins.append(pin);
      return {site,pin};
    });
    for (const site of hubs) {
      const card=document.createElement('article');
      const title=document.createElement('button');
      title.type='button';
      title.textContent=site.name;
      title.addEventListener('click',()=>selectHub(site));
      const note=document.createElement('p');
      const shop=document.createElement('a');
      shop.href=site.shop.source;
      shop.textContent=site.shop.name+' · '+site.shop.address;
      const evidence=document.createElement('a');
      evidence.href=site.source;
      const renderCard = () => {
        note.textContent=t(site.rationale, site.rationaleDe);
        evidence.textContent=t('Site evidence', 'Quelle zum Standort');
      };
      renderCard();
      onLanguageChange(renderCard);
      card.append(title,note,shop,evidence);
      form['hub-sites'].append(card);
    }
    // Opt-in and not-home rates for the real-life sample. Each sampled parcel
    // has three fixed draws, so a rate always flags the same recipients.
    // Office: assumption (no Hamm survey yet). Station: 4% of German parcels
    // already go to Paketstations (BPEX 2026). Not home: 92–93% first-attempt
    // delivery for GLS, Hermes and DPD (BVOH/parcelLab).
    const rates={office:.2,station:.04,away:.07};
    const flags=parcel=>parcel.draws?{
      office:parcel.draws[0]<rates.office,station:parcel.draws[1]<rates.station,away:parcel.draws[2]<rates.away
    }:{};
    const example = () => ({
      depot:snap([7.7720,51.6833]),office:snap([7.811049,51.679997]),
      parcels:realRound.parcels
        .map(({point,street,carrier,draws}) => ({id:snap(point),street:street || undefined,near:Boolean(street),carrier,draws,
          returnPickup:false}))
        .filter(parcel=>parcel.id>=0)
        .map(parcel=>({...parcel,...flags(parcel)}))
    });
    let state=example(), history=[], scenario, comparison, pilotPlan, doorstepHubPlan, pilotVehicles=[];
    let pilotPickupKinds=new Map();
    // Real-life scenarios: each loads the 48-address sample with one view.
    const presets={
      ebikes:{view:'microhubs',center:[7.8045,51.6868],zoom:1.95},
      'ebikes-pickup':{view:'microhubs-pickup',center:[7.8045,51.6868],zoom:1.95},
      office:{view:'microhubs-office',center:[7.8045,51.6868],zoom:1.95},
      hbf:{view:'microhubs-hbf',center:[7.8045,51.6868],zoom:1.95},
      today:{view:'independent',center:[7.8045,51.6868],zoom:1.95},
      custom:{view:'shared',center:[7.8113,51.6830],zoom:3.1,empty:true},
    };
    let activePreset='ebikes';
    const presetCards=[...document.querySelectorAll('[data-preset]')];
    const stories=[...document.querySelectorAll('[data-story]')];
    const ratePanel=root.querySelector('[data-scenario-rates]');
    const rateInputs=[...ratePanel.querySelectorAll('[data-rate]')];
    function syncPreset() {
      const view=form.scenario.value;
      if (presets[activePreset]?.view!==view) activePreset=Object.keys(presets).find(name=>!presets[name].empty && presets[name].view===view) || '';
      for (const card of presetCards) card.setAttribute('aria-pressed',String(card.dataset.preset===activePreset));
      const story=stories.find(item=>item.dataset.story===activePreset) || stories.find(item=>item.dataset.story==='other');
      for (const item of stories) item.hidden=item!==story;
      const visibleRates={
        'microhubs-office':['office'],'microhubs-hbf':['station'],office:['office'],station:['station'],paketstation:['station','away'],'microhubs-pickup':['office','station'],
      }[view] ?? [];
      ratePanel.hidden=!visibleRates.length;
      for (const input of rateInputs) input.closest('label').hidden=!visibleRates.includes(input.dataset.rate);
    }
    function applyPreset(name,{initial=false}={}) {
      const preset=presets[name] || presets.ebikes;
      activePreset=presets[name]?name:'ebikes';
      tracking.stopFollowing();
      if (!initial) history.push(state);
      state=preset.empty?{...example(),parcels:[]}:example();
      form.scenario.value=preset.view;
      focusedHub=undefined;
      center=[...preset.center];
      zoom=preset.zoom;
      activeDistrict='';
      mapPlace.textContent='Hamm';
      messages.delete(detail);
      detail.textContent='';
      const count = state.parcels.length;
      showMessage(parcelStatus, () => {
        parcelStatus.textContent = initial ? '' : preset.empty
          ? t('Parcels cleared. Add your own by street or on the map.', 'Pakete gelöscht. Fügen Sie eigene Pakete per Straßenname oder auf der Karte hinzu.')
          : t(`Scenario loaded with ${count} sample addresses.`, `Szenario mit ${count} Beispieladressen geladen.`);
      });
      if (!initial) window.history.replaceState(null,'','?scenario='+activePreset);
      recalculate();
      if (preset.empty && !initial) setPicking(true);
    }
    for (const card of presetCards) card.addEventListener('click',()=>applyPreset(card.dataset.preset));
    for (const input of rateInputs) {
      const output=document.querySelector('[data-rate-out="'+input.dataset.rate+'"]');
      const show=()=>{output.textContent=input.value+'%';};
      show();
      rates[input.dataset.rate]=Number(input.value)/100;
      input.addEventListener('input',()=>{
        rates[input.dataset.rate]=Number(input.value)/100;
        show();
        state={...state,parcels:state.parcels.map(parcel=>parcel.draws?{...parcel,...flags(parcel)}:parcel)};
        recalculate();
      });
    }
    const cache=new Map();
    function recalculate(preservePlayback = false) {
      const {depot,office,parcels}=state;
      const view=form.scenario.value;
      const officeOpt=view==='microhubs-office'||view==='microhubs-pickup';
      const stationOpt=view==='microhubs-hbf'||view==='microhubs-pickup';
      const useHubPickup=officeOpt||stationOpt;
      const useHubs=view==='microhubs'||useHubPickup;
      root.querySelector('[data-show-microhubs]').setAttribute('aria-pressed',String(useHubs));
      const all=new Set([depot,office,station,...parcels.map(parcel=>parcel.id)]);
      if (useHubs) for (const hub of hubs) {all.add(hub.node);all.add(hub.shopNode);}
      for (const id of cache.keys()) if (!all.has(id)) cache.delete(id);
      for (const id of all) if (!cache.has(id)) cache.set(id,shortest(id));
      const stopsByCarrier=new Map();
      for (const {carrier,id} of parcels) {
        if (!stopsByCarrier.has(carrier)) stopsByCarrier.set(carrier,new Set());
        if (id!==depot) stopsByCarrier.get(carrier).add(id);
      }
      const activeBrands=deliveryPartners.filter(brand=>stopsByCarrier.has(brand));
      const ownRoutes=activeBrands.map(brand=>({
        brand,route:buildTour([depot,...stopsByCarrier.get(brand)],cache)
      }));
      const separateOrder=[...new Set(ownRoutes.flatMap(({route})=>route.order.slice(1,-1)))];
      const sharedSeed=[depot,...separateOrder,depot];
      const alternatives=[
        ['door',t('Doorstep', "Haustür")],
        ['office',t('Office', "Büro"),office],
        ['station','Hamm Hbf',station]
      ].map(([value,label,pickupPoint])=>{
        const assignments=parcels.map(parcel=>parcel[value]?value:'door');
        const destinations=parcels.map((parcel,i)=>assignments[i]==='door'?parcel.id:pickupPoint);
        const ids=[...new Set(destinations)].filter(id=>id!==depot);
        return {value,label,assignments,destinations,route:buildTour([depot,...ids],cache,value==='door'?sharedSeed:undefined),count:ids.length};
      });
      const doorstep=alternatives[0];
      // Hbf Paketstation: opt-in parcels go straight into the locker. When a
      // recipient is not home, the van keeps the parcel and loads it into the
      // locker later in the same round. Without the locker, those parcels
      // need a second doorstep attempt on another run.
      const unique=ids=>[...new Set(ids)].filter(id=>id!==depot);
      const lockerAssignments=parcels.map(parcel=>parcel.station?'station':parcel.away?'missed':'door');
      const attempts=unique(parcels.filter((parcel,i)=>lockerAssignments[i]==='missed').map(parcel=>parcel.id));
      const lockerRoute=(()=>{
        const doors=unique(parcels.filter((parcel,i)=>lockerAssignments[i]!=='station').map(parcel=>parcel.id));
        if (lockerAssignments.every(stop=>stop==='door')) return buildTour([depot,...doors],cache);
        const before=order=>attempts.every(id=>order.indexOf(id)<order.indexOf(station));
        const tour=buildTour([depot,...unique([...doors,station])],cache);
        if (before(tour.order)) return tour;
        const reversed=[...tour.order].reverse();
        if (before(reversed)) return routeFromOrder(reversed,cache);
        // Otherwise insert the locker where it adds the fewest metres after
        // the last address where the recipient was out.
        const base=buildTour([depot,...doors],cache).order;
        const leg=(from,to)=>cache.get(from).cost[to];
        let position=base.length-1, extra=Infinity;
        for (let i=Math.max(...attempts.map(id=>base.indexOf(id)))+1;i<base.length;i++) {
          const detour=leg(base[i-1],station)+leg(station,base[i])-leg(base[i-1],base[i]);
          if (detour<extra) {extra=detour;position=i;}
        }
        return routeFromOrder([...base.slice(0,position),station,...base.slice(position)],cache);
      })();
      alternatives.push({value:'paketstation',label:t('Hbf Paketstation', "Paketstation am Hbf"),assignments:lockerAssignments,
        destinations:parcels.map((parcel,i)=>lockerAssignments[i]==='door'?parcel.id:station),attempts:new Set(attempts),
        route:lockerRoute,count:Math.max(0,lockerRoute.order.length-2)});
      const secondAttempt=buildTour([depot,...unique(parcels.filter(parcel=>parcel.away).map(parcel=>parcel.id))],cache);
      comparison={ownRoutes,shared:doorstep.route,doorStops:doorstep.count,secondAttempt,
        secondStops:Math.max(0,secondAttempt.order.length-2),hasParcels:parcels.length>0};
      scenario=alternatives.find(option=>option.value===view) || doorstep;
      // Station pickup takes precedence. The feeder makes one handoff per
      // opted-in destination, and the other parcels keep their home address.
      const pickups=useHubPickup?[
        {kind:'office',node:office,label:t('Office pickup at the Technisches Rathaus', 'Büroabholung am Technischen Rathaus'),
          parcels:parcels.filter(parcel=>officeOpt&&parcel.office&&!(stationOpt&&parcel.station))},
        {kind:'station',node:station,label:t('Hamm Hbf pickup handoff', 'Übergabe für die Abholung am Hbf'),
          parcels:parcels.filter(parcel=>stationOpt&&parcel.station)},
      ].filter(pickup=>pickup.parcels.length):[];
      pilotPickupKinds=new Map(pickups.flatMap(({kind,parcels})=>parcels.map(parcel=>[parcel,kind])));
      const hubInputs={parcels,hubs,depot,brands:activeBrands,trees:cache,roundTrip:buildTour,routeFromOrder};
      pilotPlan=useHubs?planMicrohubs({...hubInputs,pickups}):null;
      doorstepHubPlan=useHubPickup?(pickups.length?planMicrohubs(hubInputs):pilotPlan):null;
      pilotVehicles=pilotPlan?[
        {id:'feeder',name:t('PaketShop feeder van', "Paketshop-Zubringer"),color:'#f9c578',route:pilotPlan.feeder.route,stops:pilotPlan.feeder.stops},
        ...pilotPlan.bikes.map(({hub,route,stops,delay})=>({
          id:hub.id,name:hub.shortName+' cargo e-bike',color:bikeColors[hub.id],route,stops,delay,bike:true
        }))
      ]:[];
      form['hub-options'].hidden=!useHubs;
      form['hub-costs'].hidden=!useHubs;
      batchButton.hidden=!useHubs||!focusedHub;
      if (focusedHub) batchButton.textContent=t(`Add four sample parcels near ${focusedHub.shortName}`, `Vier Beispielpakete nahe ${focusedHub.shortName} hinzufügen`);
      if (pilotPlan) {
        const {bikeParcels, overflow} = pilotPlan;
        form['hub-summary'].textContent=t(
          `${bikeParcels} by e-bike · ${overflow} by van outside the 3 km catchment. Shop handovers assume carrier and customer consent.`,
          `${bikeParcels} per E-Lastenrad · ${overflow} per Lieferwagen außerhalb des 3-km-Einzugsgebiets. Übergaben im Paketshop setzen die Zustimmung der Paketdienste und Kunden voraus.`
        );
      }
      const returnCounts=(destinations,carrier)=>{
        const counts=new Map();
        parcels.forEach((parcel,i)=>{
          if (!parcel.returnPickup || (carrier && parcel.carrier!==carrier)) return;
          const stop=destinations?destinations[i]:parcel.id;
          counts.set(stop,(counts.get(stop) || 0)+1);
        });
        return counts;
      };
      const sharedReturns=returnCounts(scenario.destinations);
      const carrierReturns=new Map(activeBrands.map(brand=>[brand,returnCounts(null,brand)]));
      const km=value=>decimal(value/1000,1)+' km';
      const totalReturns=parcels.filter(parcel=>parcel.returnPickup).length;
      const returnLabel=count=>count?' + '+count+(count===1?t(' return', " Retoure"):t(' returns', " Retouren")):'';
      const locker=scenario.value==='paketstation';
      const handoffName={office:t('Office', "Büro"),station:locker?t('Hbf Paketstation', "Paketstation am Hbf"):'Hamm Hbf',missed:t('Hbf Paketstation', "Paketstation am Hbf")};
      const stopParts=id=>{
        const numbers=scenario.destinations.flatMap((stop,i)=>stop===id?[i+1]:[]);
        const labels=[...new Set(numbers.map(number=>scenario.assignments[number-1]).filter(kind=>kind!=='door')
          .map(kind=>handoffName[kind]))];
        const missed=scenario.attempts?.has(id)?parcels.flatMap((parcel,i)=>
          parcel.id===id && scenario.assignments[i]==='missed'?[i+1]:[]):[];
        return {numbers,labels,missed};
      };
      const parcelList=numbers=>(numbers.length===1?t('parcel ', "Paket "):t('parcels ', "Pakete "))+numbers.join(', ');
      const stopName=id=>{
        const {numbers,labels,missed}=stopParts(id);
        if(id===depot) return numbers.length?t('Depot (parcels ', "Depot (Pakete ")+numbers.join(', ')+returnLabel(sharedReturns.get(id))+')':'Depot';
        const parts=[];
        if (numbers.length) parts.push((labels.length?labels.join(' / ')+' · '+parcelList(numbers):
          (numbers.length===1?t('Parcel ', "Paket "):t('Parcels ', "Pakete "))+numbers.join(', '))+returnLabel(sharedReturns.get(id)));
        if (missed.length) parts.push((missed.length===1?t('Parcel ', "Paket "):t('Parcels ', "Pakete "))+missed.join(', ')+t(' · not home', " · nicht zu Hause"));
        return parts.join(' / ');
      };
      // Status shown while the van stands at a stop during playback.
      const vanStop=id=>{
        const {numbers,labels,missed}=stopParts(id);
        if (labels.length) return {label:(locker?t('Loading the ', "Einlagerung an der "):t('Handing over at ', "Übergabe am Standort "))+labels.join(' / ')+' · '+parcelList(numbers)};
        if (missed.length) return {label:t('Recipient not home · ', "Empfänger nicht zu Hause · ")+parcelList(missed)+t(' kept for the Paketstation', " für die Paketstation zurückbehalten")};
        return {};
      };
      const vehicle=(id,name,color,route,returns,labelled)=>({
        id,name,color,route,returns:route.order.slice(1,-1).map(stop=>returns.get(stop) || 0),
        ...(labelled?{stops:route.order.slice(1,-1).map(stop=>({...vanStop(stop),seconds:stopSeconds,returns:returns.get(stop) || 0}))}:{})
      });
      // Recipient trips begin after the recorded handoff at their pickup point.
      const pickupNode={office,station,missed:station};
      const placeName={office:t('at the office', 'am Büro'),
        station:locker?t('at the Paketstation', 'an der Paketstation'):t('at Hamm Hbf', 'am Hammer Hauptbahnhof'),
        missed:t('at the Paketstation', 'an der Paketstation')};
      const collectors=new Map();
      parcels.forEach((parcel,i)=>{
        const kind=useHubs?pilotPickupKinds.get(parcel):scenario.assignments[i];
        const point=pickupNode[kind];
        if (point===undefined || point===parcel.id) return;
        const keyId=(useHubs?kind:point)+':'+parcel.id;
        if (!collectors.has(keyId)) collectors.set(keyId,{kind,point,home:parcel.id,numbers:[]});
        collectors.get(keyId).numbers.push(i+1);
      });
      const recipientTrips=[...collectors.values()].map(({kind,point,home,numbers},i)=>({
        id:'recipient-'+i,kind:'person',color:'#ffe28a',
        name:t('Recipient · ', "Empfänger · ")+parcelList(numbers),
        route:routeFromOrder([point,home],cache),
        after:useHubs?{id:'feeder',stop:pilotPlan.feeder.stops.findIndex(stop=>stop.kind===kind)}
          :{id:view,stop:scenario.route.order.slice(1,-1).indexOf(point)},
        waitLabel:t('Waiting for the van ', 'Warten auf den Lieferwagen ')+placeName[kind],
      }));
      tracking.setRoutes(useHubs?[...pilotVehicles,...recipientTrips]:view==='independent'
        ? ownRoutes.map(({brand,route})=>vehicle(brand,brand+t(' van', " Lieferwagen"),carriers[brand].color,route,carrierReturns.get(brand)))
        : [vehicle(view,view==='shared'?t('Coordinator van', "Fahrzeug des Zustelldienstes"):t('Delivery van', "Lieferwagen"),'#46ead5',scenario.route,sharedReturns,view!=='shared'),...recipientTrips], preservePlayback);
      const parcelCount=parcels.length+(parcels.length===1?t(' parcel', " Paket"):t(' parcels', " Pakete"));
      form.results.textContent=pilotPlan?parcelCount+returnLabel(totalReturns)+' · '+
        km(pilotPlan.feeder.route.meters)+t(' feeder van · ', " Zubringer · ")+km(pilotPlan.bikes.reduce((sum,bike)=>sum+bike.route.meters,0))+t(' cargo e-bikes', " E-Lastenräder"):
        parcelCount+returnLabel(totalReturns)+' · '+alternatives.map(option=>
        option.label+' '+km(option.route.meters)+' / '+option.count+t(' stops', " Stopps")).join(' · ')+
        (comparison.secondStops?t(' · Second attempt ', " · Zweiter Zustellversuch ")+km(comparison.secondAttempt.meters)+' / '+comparison.secondStops+t(' stops', " Stopps"):'');
      form.stops.textContent=pilotPlan?(
        pilotPlan.feeder.stops.length?'Depot → '+pilotPlan.feeder.stops.map(stop=>stop.label).join(' → ')+' → Depot':t('No collection route.', "Keine Abholtour.")
      ):view==='independent'
        ? ownRoutes.map(({brand,route})=>brand+' '+route.order.map(id=>{
          const numbers=parcels.flatMap((parcel,i)=>parcel.carrier===brand && parcel.id===id?[i+1]:[]);
          const returns=returnLabel(carrierReturns.get(brand).get(id));
          if(id===depot) return numbers.length?t('Depot (parcels ', "Depot (Pakete ")+numbers.join(', ')+returns+')':'Depot';
          return t('Parcels ', "Pakete ")+numbers.join(', ')+returns;
        }).join(' → ')).join(' · ')
        : scenario.route.order.map(stopName).join(' → ');
      form['manifest-count'].textContent=parcels.length+(parcels.length===1?t(' delivery', " Zustellung"):t(' deliveries', " Zustellungen"))+returnLabel(totalReturns);
      form.manifest.replaceChildren(...parcels.map((parcel,i)=>{
        const item=document.createElement('li');
        const name=document.createElement('span');
        const pickupKind=pilotPickupKinds.get(parcel);
        name.textContent=(i+1)+' '+parcelName(parcel)+(pickupKind?' · '+handoffName[pickupKind]:'');
        const flag=(field,text,description)=>{
          const label=document.createElement('label');
          label.className='form-check';
          const input=document.createElement('input');
          input.type='checkbox';
          input.checked=Boolean(parcel[field]);
          input.dataset.index=i;
          input.dataset.field=field;
          input.setAttribute('aria-label',description+' '+(i+1));
          label.append(input,text);
          return label;
        };
        const remove=document.createElement('button');
        remove.type='button';
        remove.className='remove-parcel';
        remove.dataset.remove=i;
        remove.textContent='×';
        remove.setAttribute('aria-label',t(`Remove parcel ${i+1} from the route`, `Paket ${i+1} aus der Tour entfernen`));
        item.append(name,flag('away',t('Not home', "Nicht zu Hause"),t('Recipient not home for parcel', "Empfänger nicht zu Hause bei Paket")),flag('returnPickup',t('Return', "Retoure"),t('Collect a return for parcel', "Retoure mitnehmen für Paket")),remove);
        return item;
      }));
      updateComparison();
      form.undo.disabled=!history.length;
      syncPreset();
      draw();
    }
    function parcelName(parcel) {
      return parcel.carrier+(parcel.street?(parcel.near?t(' near ', " nahe "):t(' at ', " an "))+parcel.street:'');
    }
    // Parcel markers shrink when the map shows many of them at once.
    const markerRadius=()=>state.parcels.length>16 && zoom<5?7:9;
    // Index of the parcel marker under a screen point, or -1. The extra slack
    // helps on touch screens. Later parcels are drawn on top, so they win
    // when markers overlap.
    function parcelAt([x,y],project) {
      if (!['inspect','parcel'].includes(form.mode.value)) return -1;
      const reach=markerRadius()+3;
      for (let i=state.parcels.length-1;i>=0;i--) {
        const [px,py]=project(nodes[state.parcels[i].id].point);
        if (Math.hypot(px-x,py-y)<=reach) return i;
      }
      return -1;
    }
    function removeParcel(index) {
      const parcel=state.parcels[index];
      if (!parcel) return;
      history.push(state);
      state={...state,parcels:state.parcels.filter((_,i)=>i!==index)};
      const message=()=>t(`Removed parcel ${index+1} (${parcelName(parcel)}) from the route.`, `Paket ${index+1} (${parcelName(parcel)}) aus der Tour entfernt.`);
      setStatus(detail, message);
      recalculate();
      // The main Undo button sits in a collapsed section, so offer one here.
      const undo=document.createElement('button');
      undo.type='button';
      undo.className='inline-undo';
      undo.addEventListener('click',()=>{
        form.undo.click();
        messages.delete(detail);
        detail.textContent='';
        // The button is gone now; keep keyboard focus near the restored parcel.
        const restored=form.manifest.querySelector('[data-remove="'+index+'"]');
        (restored?.offsetParent ? restored : form['parcel-carrier']).focus();
      });
      showMessage(parcelStatus, () => {
        undo.textContent=t('Undo removal', 'Entfernen rückgängig machen');
        parcelStatus.replaceChildren(message()+' ',undo);
      });
    }
    function click(point,screen,project) {
      const mode=form.mode.value;
      const index=screen?parcelAt(screen,project):-1;
      if (index>=0) {removeParcel(index);return true;}
      if (mode==='inspect') return false;
      place(point,mode);
      return true;
    }
    function place(point,mode,street) {
      const status=street?parcelStatus:detail;
      if (!city.contains(point)) {setStatus(status, () => t('Choose a location inside Hamm’s city boundary.', 'Wählen Sie einen Ort innerhalb der Stadtgrenze von Hamm.'));return false;}
      const id=snap(point);
      if (id<0) {setStatus(status, () => t('Choose a spot within 500 m of a connected mapped road.', 'Wählen Sie einen Punkt höchstens 500 m von einer angebundenen Straße entfernt.'));return false;}
      // Name a map-picked parcel after the closest mapped street point.
      let near=false;
      if (mode==='parcel' && !street) {
        let meters=400;
        for (const [name,location] of mappedStreets) {
          const gap=distance(point,location);
          if (gap<meters) {meters=gap;street=name;near=true;}
        }
      }
      history.push(state);
      state=mode==='parcel'?{...state,parcels:[...state.parcels,{id,street,near,carrier:form['parcel-carrier'].value,
        office:form.office.checked,station:form.station.checked,away:form.away.checked,returnPickup:form['return-pickup'].checked}]}:{...state,[mode]:id};
      if (mode==='parcel') {
        const {carrier} = state.parcels.at(-1);
        const count = state.parcels.length;
        const message = () => {
          const location = street ? (near ? t(' near ', ' nahe ') : t(' at ', ' an ')) + street : '';
          return t(`${carrier} parcel ${count} added${location}.`, `${carrier}-Paket ${count}${location} hinzugefügt.`);
        };
        if (status!==parcelStatus) setStatus(status, message);
        setStatus(parcelStatus, () => message() + ((near || !street) && modeSelect.value==='parcel'
          ? t(' Keep clicking to add more, or press Esc.', ' Klicken Sie für weitere Pakete erneut auf die Karte oder drücken Sie Esc.') : ''));
      } else {
        setStatus(status, () => ({
          office:t('Office pickup point moved.', 'Büroabholpunkt verschoben.'),
          depot:t('Depot moved.', 'Depot verschoben.'),
        })[mode]);
      }
      recalculate();
      if (mode==='parcel') form['return-pickup'].checked=false;
      return true;
    }
    function updateComparison() {
      const assumption=field=>field.validity.valid && field.value!==''?Number(field.value):0;
      const usage=assumption(form.efficiency)/100;
      const cost=assumption(form.cost);
      const fee=comparison.hasParcels?assumption(form.fee):0;
      const hubCosts={
        fuel:usage,cost,fee,bikeRate:assumption(form['bike-rate']),handling:assumption(form.handling),hubFee:assumption(form['hub-fee'])
      };
      const hubPickup=Boolean(doorstepHubPlan);
      const hubCarKm=pilotPickupKinds.size*assumption(form.detour);
      const hubRows=pilotPlan?microhubImpact(pilotPlan,hubCosts,hubCarKm):null;
      const hubCurrent=hubRows?.[1];
      const hubBase=hubPickup?microhubImpact(doorstepHubPlan,hubCosts)[1]:hubRows?.[0];
      if (hubPickup) {
        hubBase.name=t('Microhubs + doorstep delivery', 'Mikrodepots + Haustürzustellung');
        hubCurrent.name=form.scenario.value==='microhubs-office'?t('Microhubs + office pickup','Mikrodepots + Büroabholung')
          :form.scenario.value==='microhubs-hbf'?t('Microhubs + Hbf pickup','Mikrodepots + Bahnhofabholung')
          :t('Microhubs + office and Hbf pickup', 'Mikrodepots + Büro- und Bahnhofabholung');
        hubRows.splice(1,0,hubBase);
      }
      const hubDistance=row=>row.van+row.bike+row.car;
      const separate=comparison.ownRoutes.reduce((sum,{route})=>sum+route.meters/1000,0);
      const shared=comparison.shared.meters/1000;
      const rows=[
        ...comparison.ownRoutes.map(({brand,route})=>[brand+t(' alone', " einzeln"),route.meters/1000,0]),
        [t('Separate total', "Einzeltouren gesamt"),separate,0],[t('Third-party shared route', "Gemeinsame Tour des Zustelldienstes"),shared,fee]
      ];
      // Every collection scenario is compared with one coordinated doorstep
      // van serving the same parcels. For the Paketstation, the baseline also
      // includes the second attempt for recipients who were not home.
      const pickup=['office','station','paketstation'].includes(scenario.value);
      const locker=scenario.value==='paketstation';
      form['pickup-model'].hidden=!pickup&&!hubPickup;
      form['locker-options'].hidden=!locker;
      const assigned=scenario.assignments.filter(stop=>stop!=='door').length;
      const missed=scenario.assignments.filter(stop=>stop==='missed').length;
      const extraKm=pickup?assigned*assumption(form.detour):0;
      const lockerCost=locker?assigned*assumption(form['locker-fee']):0;
      const vanKm=scenario.route.meters/1000;
      // A second attempt usually joins the next day's round. Its marginal
      // distance is estimated from the average doorstep kilometres per stop;
      // a dedicated run is the upper bound.
      const retryKm=form.retry.value==='dedicated'?comparison.secondAttempt.meters/1000:
        comparison.doorStops?comparison.secondStops*shared/comparison.doorStops:0;
      const baseKm=locker?shared+retryKm:shared;
      const baseStops=comparison.doorStops+(locker?comparison.secondStops:0);
      const baseLabel=locker?(form.retry.value==='dedicated'?t('Doorstep + second-attempt run', "Haustür + separate zweite Fahrt"):t('Doorstep + retries in next round', "Haustür + erneute Versuche auf der nächsten Tour")):t('Coordinated doorstep', "Gemeinsame Haustürzustellung");
      if (hubPickup) {
        const hbfCount=[...pilotPickupKinds.values()].filter(kind=>kind==='station').length;
        const officeCount=pilotPickupKinds.size-hbfCount;
        form['pickup-summary'].textContent=t(
          `${officeCount} office pickups · ${hbfCount} Hamm Hbf pickups · ${decimal(hubCarKm,1)} extra recipient car km.`,
          `${officeCount} Abholungen im Büro · ${hbfCount} Abholungen am Hbf · ${decimal(hubCarKm,1)} zusätzliche Pkw-km.`
        );
        root.querySelector('[data-pickup-location]').textContent=t(
          'O marks the office and Hbf marks the station. Recipients leave after the feeder van hands over their parcels.',
          'O markiert das Büro und Hbf den Bahnhof. Die Abholenden fahren erst nach der Übergabe durch den Zubringer nach Hause.'
        );
      } else if (pickup) {
        root.querySelector('[data-pickup-location]').textContent={
          office:t('O marks the office drop on Gustav-Heinemann-Straße, by the Technisches Rathaus. Recipients who work there and opt in collect at reception and take the parcel home after work. Move the office under Map editing.',
            'O markiert den Abholpunkt an der Gustav-Heinemann-Straße am Technischen Rathaus. Teilnehmende Beschäftigte holen das Paket am Empfang ab. Der Standort lässt sich in den Karteneinstellungen verschieben.'),
          station:t('Hbf marks the pickup point at Willy-Brandt-Platz. Recipients who already pass Hamm Hbf opt in.',
            'Hbf markiert den Abholpunkt am Willy-Brandt-Platz. Empfänger, die ohnehin am Hauptbahnhof vorbeikommen, können teilnehmen.'),
          paketstation:t('Hbf marks a proposed carrier-neutral Paketstation at Willy-Brandt-Platz. Opt-in parcels go straight into the locker. When a recipient is not home, the van keeps the parcel and loads it into the locker later in the same round instead of trying again on another run. The baseline assumes every second attempt succeeds.',
            'Hbf markiert die vorgeschlagene anbieterneutrale Paketstation am Willy-Brandt-Platz. Pakete mit Abholwunsch gehen direkt ins Schließfach. Ist jemand nicht zu Hause, kommt das Paket später auf derselben Tour zur Station. Im Vergleichsszenario gelingt jeder zweite Zustellversuch.'),
        }[scenario.value];
        const minutes=((baseKm-vanKm)*1000/pace+(baseStops-scenario.count)*stopSeconds)/60;
        const place={office:t('the modeled office', "dem Büro im Modell"),station:'Hamm Hbf',paketstation:t('the Hbf Paketstation', "der Paketstation am Hauptbahnhof")}[scenario.value];
        const breakdown = locker ? t(` (${missed} after a missed delivery, ${assigned-missed} by choice)`,
          ` (${missed} nach einem erfolglosen Zustellversuch, ${assigned-missed} auf Wunsch)`) : '';
        const comparisonType = locker ? t('doorstep delivery with a second attempt', 'Haustürzustellung mit zweitem Versuch')
          : t('one doorstep van', 'gemeinsamer Haustürzustellung');
        const time = decimal(Math.abs(minutes), 1);
        form['pickup-summary'].textContent=t(
          `${assigned} of ${state.parcels.length} parcels collected at ${place}${breakdown} · ${time} van-driver minutes ${minutes<0?'added':'saved'} vs. ${comparisonType}. ${decimal(extraKm,1)} extra recipient car km.`,
          `${assigned} von ${state.parcels.length} Paketen zur Abholung bei ${place}${breakdown} · ${time} Minuten ${minutes<0?'mehr':'weniger'} für den Lieferwagen gegenüber ${comparisonType}. ${decimal(extraKm,1)} zusätzliche Pkw-km für die Abholung.`
        );
      }
      const pickupRows=[
        [baseLabel,baseKm,0,0],[scenario.label+t(' + recipient trips', " + Abholfahrten"),vanKm,extraKm,lockerCost]
      ].map(([label,van,car,extra])=>[label,decimal(van+car)+' km',decimal(van*usage+car*.06)+' L',
        eurosLabel(van*cost+car*.35+fee+extra),decimal(van*usage*2.68+car*.06*2.31)+' kg']);
      const hubDistances=row=>{
        const vehicleKm=t(`${decimal(row.van)} van / ${decimal(row.bike)} bike`, `${decimal(row.van)} Lieferwagen / ${decimal(row.bike)} E-Lastenrad`);
        return row.car?vehicleKm+t(` / ${decimal(row.car)} car`, ` / ${decimal(row.car)} Pkw`):vehicleKm;
      };
      const table=pickup?pickupRows:hubRows?hubRows.map(row=>[row.name,hubDistances(row),
        decimal(row.fuel)+' L',eurosLabel(row.euros),decimal(row.emissions)+' kg']):
        rows.map(([name,km,charge])=>[name,decimal(km)+' km',decimal(km*usage)+' L',
          eurosLabel(km*cost+charge),decimal(km*usage*2.68)+' kg']);
      form.comparison.replaceChildren(...table.map(values=>{
        const row=document.createElement('tr');
        for(const [index,value] of values.entries()){
          const cell=document.createElement(index===0?'th':'td');
          if(index===0) cell.scope='row';
          cell.textContent=value;
          row.append(cell);
        }
        return row;
      }));
      const saved=pickup?baseKm-vanKm-extraKm:hubPickup?hubDistance(hubBase)-hubDistance(hubCurrent):hubRows?hubBase.van-hubCurrent.van:separate-shared;
      const euros=pickup?(baseKm-vanKm)*cost-extraKm*.35-lockerCost:hubRows?hubBase.euros-hubCurrent.euros:saved*cost-fee;
      const fuelSaved=pickup?(baseKm-vanKm)*usage-extraKm*.06:hubRows?hubBase.fuel-hubCurrent.fuel:saved*usage;
      const emissions=pickup?(baseKm-vanKm)*usage*2.68-extraKm*.06*2.31:hubRows?hubBase.emissions-hubCurrent.emissions:saved*usage*2.68;
      root.querySelector('[data-comparison-caption]').textContent=pickup?scenario.label+' vs. '+(locker?t('doorstep with a second attempt', "Haustürzustellung mit zweitem Versuch"):t('coordinated doorstep', "gemeinsame Haustürzustellung"))+t(' (including car detours)', " (inkl. zusätzlicher Pkw-Fahrten)")
        :hubPickup?t('Opt-in pickup vs. doorstep delivery with the same microhubs', 'Abholung nach Wahl im Vergleich zur Haustürzustellung mit denselben Mikrodepots')
        :hubRows?t('Same PaketShops and customers in both scenarios', "Dieselben Paketshops und Empfänger in beiden Szenarien"):t('Shared route vs. separate vans', "Gemeinsame Tour im Vergleich zu einzelnen Lieferwagen");
      root.querySelector('[data-distance-label]').textContent=pickup||hubPickup?(saved<0?t('Additional total distance', "Zusätzliche Gesamtstrecke"):t('Total distance saved', "Eingesparte Gesamtstrecke")):hubRows?(saved<0?t('Additional van distance', "Zusätzliche Lieferwagenstrecke"):t('Van distance saved', "Eingesparte Lieferwagenstrecke")):saved<0?t('Additional distance', "Zusätzliche Strecke"):t('Distance saved', "Eingesparte Strecke");
      root.querySelector('[data-fuel-label]').textContent=pickup||hubPickup?(fuelSaved<0?t('Additional fuel', "Zusätzlicher Kraftstoff"):t('Fuel saved', "Eingesparter Kraftstoff")):fuelSaved<0?t('Additional diesel', "Zusätzlicher Diesel"):t('Diesel saved', "Eingesparter Diesel");
      root.querySelector('[data-emissions-label]').textContent=pickup?(emissions<0?t('Additional tailpipe CO₂', "Zusätzliches CO₂ aus dem Auspuff"):t('Tailpipe CO₂ saved', "Vermiedenes CO₂ aus dem Auspuff")):hubRows?(emissions<0?t('Additional operating CO₂', "Zusätzliches CO₂ im Betrieb"):t('Operating CO₂ saved', "Vermiedenes CO₂ im Betrieb")):emissions<0?t('Additional tailpipe CO₂', "Zusätzliches CO₂ aus dem Auspuff"):t('Tailpipe CO₂ saved', "Vermiedenes CO₂ aus dem Auspuff");
      const impact={
        distance:decimal(Math.abs(saved))+' km',
        fuel:decimal(Math.abs(fuelSaved))+' L',
        emissions:decimal(Math.abs(emissions))+' kg',
        cost:eurosLabel(Math.abs(euros))
      };
      for (const [name,value] of Object.entries(impact)) {
        root.querySelector('[data-impact="'+name+'"]').textContent=comparison.hasParcels?value:'—';
      }
      // Bars: the baseline's van kilometres against the chosen scenario.
      const viaName={office:t('Van with office drop', "Lieferwagen mit Büroabholung"),station:t('Van with Hbf pickup', "Lieferwagen mit Abholung am Hbf"),
        paketstation:t('Van with Hbf Paketstation', "Lieferwagen mit Paketstation am Hbf")}[scenario.value];
      paintBars(pickup?{base:[baseLabel,baseKm,0],next:[viaName+(extraKm?t(' + car trips', " + Pkw-Fahrten"):''),vanKm+extraKm,0]}:
        hubRows?{
          base:[hubPickup?t('Microhubs + doorstep', 'Mikrodepots + Haustür'):t('Separate carrier vans', "Separate Lieferwagen"),hubBase.van,hubBase.bike],
          next:[hubPickup?t('Microhubs + pickup', 'Mikrodepots + Abholung'):t('Feeder van + cargo e-bikes', "Zubringer + E-Lastenräder"),hubCurrent.van,hubCurrent.bike,hubCurrent.car],
        }:
        {base:[comparison.ownRoutes.length+t(' separate carrier vans', " separate Lieferwagen"),separate,0],next:[t('One shared van', "Ein gemeinsamer Lieferwagen"),shared,0]});
      const costLabel=root.querySelector('[data-cost-label]');
      costLabel.textContent=euros<0?t('Additional operating cost', "Zusätzliche Betriebskosten"):t('Operating cost saved', "Eingesparte Betriebskosten");
      costLabel.parentElement.classList.toggle('cost-increase',euros<0);
      if (pickup) {
        form.savings.textContent=form['pickup-summary'].textContent;
      } else if (hubRows) {
        form.savings.textContent=hubRows.map(row=>t(
          `${row.name}: ${hubDistances(row)} km, ${eurosLabel(row.euros)} and ${decimal(row.emissions)} kg CO₂`,
          `${row.name}: ${hubDistances(row)} km, ${eurosLabel(row.euros)} und ${decimal(row.emissions)} kg CO₂`
        )).join('. ');
      } else if (comparison.hasParcels) {
        const direction = saved<0 ? t('more', 'mehr') : t('less', 'weniger');
        const distance = decimal(Math.abs(saved));
        const diesel = decimal(Math.abs(fuelSaved));
        const co2 = decimal(Math.abs(emissions));
        const cost = eurosLabel(Math.abs(euros));
        form.savings.textContent=t(
          `Shared route: ${distance} ${saved<0?'more':'fewer'} km · ${diesel} L ${direction} fuel · ${co2} kg ${direction} tailpipe CO₂ · ${cost} ${euros<0?'higher':'lower'} estimated operating cost.`,
          `Gemeinsame Tour: ${distance} km ${direction} · ${diesel} L ${direction} Kraftstoff · ${co2} kg ${direction} CO₂ aus dem Auspuff · ${cost} ${euros<0?'höhere':'geringere'} geschätzte Betriebskosten.`
        );
      } else {
        form.savings.textContent=t('Add parcels to compare the two operating models.', 'Fügen Sie Pakete hinzu, um die beiden Tourenmodelle zu vergleichen.');
      }
    }
    const barBox=root.querySelector('[data-impact-bars]');
    function paintBars({base,next}) {
      const max=Math.max(base[1]+base[2]+(base[3]??0),next[1]+next[2]+(next[3]??0),.001);
      barBox.hidden=!comparison.hasParcels;
      for (const [key,[label,van,bike,car=0]] of Object.entries({base,next})) {
        const row=barBox.querySelector('[data-bar="'+key+'"]');
        row.querySelector('.bar-label').textContent=label;
        row.querySelector('.bar-van').style.width=(van/max*100)+'%';
        row.querySelector('.bar-bike').style.width=(bike/max*100)+'%';
        row.querySelector('.bar-car').style.width=(car/max*100)+'%';
        const vanAndBike=bike
          ? t(`${decimal(van,1)} km van · ${decimal(bike,1)} km e-bike`, `${decimal(van,1)} km Lieferwagen · ${decimal(bike,1)} km E-Lastenrad`)
          : decimal(van,1)+' km';
        row.querySelector('.bar-value').textContent=vanAndBike+(car?t(` · ${decimal(car,1)} km car`, ` · ${decimal(car,1)} km Pkw`):'');
      }
    }
    function paint(context, project, color) {
      if (!scenario) return;
      context.lineWidth=3.5;
      context.lineJoin='round';
      const paints=pilotPlan?pilotVehicles.map(vehicle=>[vehicle.route,vehicle.color,vehicle.bike?[]:[5,5]]):form.scenario.value==='independent'
        ? comparison.ownRoutes.map(({brand,route})=>[route,carriers[brand].color,carriers[brand].dash])
        : [[scenario.route,color('--viz-series-1','--blue'),[]]];
      for (const [route,stroke,dash] of paints) {
        context.strokeStyle=stroke;
        context.setLineDash(dash);
        for (const line of route.lines) {
          context.beginPath();
          line.forEach((point,i)=>{const [x,y]=project(point);if(i) context.lineTo(x,y);else context.moveTo(x,y);});
          context.strokeStyle='#101619';
          context.lineWidth=7;
          context.stroke();
          context.strokeStyle=stroke;
          context.lineWidth=3.5;
          context.stroke();
        }
      }
      context.setLineDash([]);
      const mode=form.mode.value;
      // Brand palette: mint = doorstep, amber = handed over at a pickup point,
      // coral = recipient not home (goes to the Paketstation).
      const fills={door:['#14967F','#fff'],handoff:['#F59E0B','#1E293B'],missed:['#E85D4A','#fff'],place:['#F59E0B','#1E293B'],depot:['#F8FAFC','#1E293B']};
      const radius=markerRadius();
      const marks=state.parcels.map((parcel,i)=>{
        const kind=pilotPlan?pilotPickupKinds.get(parcel)??'door':scenario.assignments[i];
        return [parcel.id,String(i+1),kind==='door'?'door':kind==='missed'?'missed':'handoff',radius];
      });
      if (scenario.value==='office' || mode==='office' || pilotPlan?.feeder.stops.some(stop=>stop.kind==='office')) marks.push([state.office,'O','place',12]);
      if (['station','paketstation'].includes(scenario.value) || pilotPlan?.feeder.stops.some(stop=>stop.kind==='station')) marks.push([station,'Hbf','place',16]);
      marks.push([state.depot,'D','depot',12]);
      const labelFont=context.font;
      context.textAlign='center';
      context.textBaseline='middle';
      for (const [id,label,kind,size] of marks) {
        const [x,y]=project(nodes[id].point);
        const [fill,ink]=fills[kind];
        context.beginPath();
        context.arc(x,y,size,0,Math.PI*2);
        context.fillStyle=fill;
        context.shadowColor='#0008';
        context.shadowBlur=6;
        context.fill();
        context.shadowBlur=0;
        context.strokeStyle='#0F172A';
        context.lineWidth=1.5;
        context.stroke();
        context.fillStyle=ink;
        context.font=(size<9?'700 9.5px ':size>9?'800 12px ':'700 11px ')+'Inter, system-ui, sans-serif';
        context.fillText(label,x,y+.5);
      }
      context.textAlign='start';
      context.textBaseline='alphabetic';
      context.font=labelFont;
      if (pilotPlan) {
        const shops=new Map(pilotPlan.active.map(hub=>[hub.shop.address,hub.shop.position]));
        for (const [label,location] of shops) {
          const [x,y]=project(location);
          context.fillStyle='#182a2c';
          context.fillRect(x-5,y-5,10,10);
          context.strokeStyle='#ffcc7b';
          context.lineWidth=2;
          context.strokeRect(x-5,y-5,10,10);
          context.strokeStyle='#142325';
          context.lineWidth=4;
          context.strokeText(label,x+9,y-8);
          context.fillStyle='#ffcc7b';
          context.fillText(label,x+9,y-8);
        }
      }
      for (const {site,pin} of hubPins) {
        const [x,y]=project(site.position);
        pin.hidden=!pilotPlan || x<0 || x>width || y<0 || y>height;
        pin.style.left=x+'px';
        pin.style.top=y+'px';
        pin.setAttribute('aria-pressed',String(site===focusedHub && Boolean(pilotPlan)));
      }
    }
    form.undo.addEventListener('click',()=>{
      if (!history.length) return;
      state=history.pop();
      setStatus(parcelStatus, () => t('Last change undone.', 'Letzte Änderung rückgängig gemacht.'));
      recalculate();
    });
    form.demo.addEventListener('click',()=>{
      history.push(state);
      state=presets[activePreset]?.empty?{...example(),parcels:[]}:example();
      const count = state.parcels.length;
      setStatus(parcelStatus, () => t(`Scenario reset to the ${count} sample addresses.`, `Szenario auf die ${count} Beispieladressen zurückgesetzt.`));
      recalculate();
    });
    root.querySelector('[data-clear]').addEventListener('click',()=>{
      history.push(state);state={...state,parcels:[]};
      setStatus(parcelStatus, () => t('Parcels cleared.', 'Pakete gelöscht.'));
      recalculate();
    });
    form.scenario.addEventListener('change',()=>recalculate());
    form.retry.addEventListener('change',updateComparison);
    root.querySelector('[data-show-microhubs]').addEventListener('click',()=>{
      tracking.stopFollowing();
      if (!form.scenario.value.startsWith('microhubs')) form.scenario.value='microhubs';
      focusedHub=undefined;
      center=[7.8113,51.6895];
      zoom=3.1;
      activeDistrict='';
      mapPlace.textContent='Hamm';
      recalculate();
    });
    batchButton.addEventListener('click',()=>{
      const hub=focusedHub;
      const nearby=[...mappedStreets].sort((a,b)=>distance(a[1],hub.position)-distance(b[1],hub.position));
      const batch=[];
      const used=new Set([hub.node]);
      for (const [street,point] of nearby) {
        const id=snap(point);
        if (id<0 || used.has(id) || cache.get(hub.node).cost[id]>3000) continue;
        used.add(id);
        batch.push({id,street,carrier:deliveryPartners[batch.length%deliveryPartners.length],office:false,station:false,away:false});
        if (batch.length===4) break;
      }
      history.push(state);
      state={...state,parcels:[...state.parcels,...batch]};
      setStatus(detail, () => t(`Added ${batch.length} sample deliveries near ${hub.shortName}.`, `${batch.length} Beispielzustellungen nahe ${hub.shortName} hinzugefügt.`));
      recalculate();
    });
    form.manifest.addEventListener('click',event=>{
      const button=event.target.closest('[data-remove]');
      if (!button) return;
      const index=Number(button.dataset.remove);
      removeParcel(index);
      const next=form.manifest.querySelector('[data-remove="'+Math.min(index,state.parcels.length-1)+'"]');
      (next || form['parcel-carrier']).focus();
    });
    form.manifest.addEventListener('change',event=>{
      const index=Number(event.target.dataset.index), field=event.target.dataset.field;
      if (!Number.isInteger(index) || !state.parcels[index] || !['away','returnPickup'].includes(field)) return;
      history.push(state);
      state={...state,parcels:state.parcels.map((parcel,i)=>
        i===index?{...parcel,[field]:event.target.checked}:parcel)};
      recalculate();
      form.manifest.querySelector('[data-index="'+index+'"][data-field="'+field+'"]').focus();
    });
    for (const field of [form.detour,form['locker-fee'],form.efficiency,form.cost,form.fee,form['bike-rate'],form.handling,form['hub-fee']]) field.addEventListener('input',updateComparison);
    function start() {
      const name=new URLSearchParams(location.search).get('scenario');
      applyPreset(presets[name]?name:'ebikes',{initial:true});
    }
    return {click,parcelAt,place,paint,recalculate,start};
  })();

  function draw() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = devicePixelRatio;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    const flat = geoMercator().center(center).translate([width / 2, height / 2])
      .scale(Math.min(width / area, height / (0.177 * Math.PI / 180 / Math.cos(51.661 * Math.PI / 180))) * zoom);
    projection = point => flat(point);
    projection.invert = point => flat.invert(point);
    const theme = getComputedStyle(canvas);
    const color = (name, fallback) => theme.getPropertyValue(name).trim() || theme.getPropertyValue(fallback).trim();
    ctx.fillStyle = color('--background','--muted');
    ctx.fillRect(0, 0, width, height);
    const cityPath=new Path2D();
    districtPaths = districtGeometry.features.map(feature => {
      const path = new Path2D();
      for (const ring of feature.geometry.coordinates) {
        ring.forEach((point,index) => {
          const [x,y] = projection(point);
          if (index === 0) path.moveTo(x,y);
          else path.lineTo(x,y);
        });
        path.closePath();
      }
      cityPath.addPath(path);
      return [feature.properties.name, path];
    });
    ctx.save();
    ctx.clip(cityPath);
    ctx.fillStyle=color('--muted','--background');
    ctx.fillRect(0,0,width,height);
    for (const [name, path] of districtPaths) {
      ctx.globalAlpha = name === activeDistrict ? .21 : .035;
      ctx.fillStyle = color('--viz-series-1', '--blue');
      ctx.fill(path, 'evenodd');
    }
    for (const [layer, token, opacity, weight] of [
      ['street','--muted-foreground',.24,.65], ['road','--foreground',.39,1.05],
      ['rail','--foreground',.42,1.25], ['water','--blue',.92,2.4]
    ]) {
      ctx.globalAlpha = opacity;
      ctx.strokeStyle = color(token, '--foreground');
      ctx.lineWidth = weight;
      ctx.setLineDash(layer === 'rail' ? [4,4] : []);
      ctx.beginPath();
      for (const line of geometry[layer]) {
        line.forEach((point, index) => {
          const [x,y] = projection(point);
          if (index === 0) ctx.moveTo(x,y);
          else ctx.lineTo(x,y);
        });
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const [name, path] of districtPaths) {
      const active = name === activeDistrict;
      ctx.globalAlpha = active ? 1 : .40;
      ctx.strokeStyle = active ? color('--viz-series-1', '--blue') : color('--foreground', '--muted-foreground');
      ctx.lineWidth = active ? 2.5 : .85;
      ctx.stroke(path);
    }
    ctx.globalAlpha = 1;
    ctx.font = (theme.getPropertyValue('--font-size-base').trim() || '14px') + ' system-ui';
    const boxes = [];
    function label(name, x, y, leader) {
      const w = ctx.measureText(name).width;
      const box = [x-3,y-13,x+w+3,y+4];
      if (box[0] < 2 || box[1] < 2 || box[2] > width-2 || box[3] > height-2 ||
          boxes.some(b => box[0]<b[2] && box[2]>b[0] && box[1]<b[3] && box[3]>b[1])) return false;
      boxes.push(box);
      if (leader) {
        ctx.strokeStyle = color('--muted-foreground','--foreground');
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(...leader);
        ctx.lineTo(Math.max(x, Math.min(leader[0],x+w)),y-4);
        ctx.stroke();
      }
      ctx.lineWidth = 4;
      ctx.strokeStyle = color('--muted','--background');
      ctx.fillStyle = color('--foreground','--muted-foreground');
      ctx.strokeText(name,x,y);
      ctx.fillText(name,x,y);
      return true;
    }
    simulator.paint(ctx, projection, color);
    for (const place of carrierPlaces) {
      const hub=place.category!=='Locker' && place.category!=='Pickup shop';
      const [x,y] = projection(place.position);
      if(x<0||x>width||y<0||y>height) continue;
      ctx.beginPath();
      ctx.arc(x,y,place===activeCarrier?10:hub?8:4,0,Math.PI*2);
      ctx.fillStyle = place.brands.length===1 ? carriers[place.brands[0]]?.color || '#c3e1dc' : '#8be5d2';
      ctx.strokeStyle = '#172d29';
      ctx.lineWidth = place===activeCarrier?3:1;
      ctx.fill();
      ctx.stroke();
      if (hub) {
        ctx.font='600 12px system-ui';
        ctx.fillStyle='#13222b';
        ctx.textAlign='center';
        ctx.fillText(place.brands[0][0],x,y+4);
        ctx.textAlign='start';
      }
    }
    const pointPositions = places.map(([,point]) => projection(point));
    const markerRects = [];
    for (const index of [0,2,1,3,4,8,5,6,9,7,10,11]) {
      const [x,y] = pointPositions[index];
      const button = buttons[index];
      const collision = markerRects.some(([mx,my]) => Math.abs(mx-x)<25 && Math.abs(my-y)<24);
      button.hidden = root.querySelector('[data-mode]').value !== 'inspect' || collision || x < 16 || y < 16 || x > width - 16 || y > height - 16;
      if (!button.hidden) {
        markerRects.push([x,y]);
        boxes.push([x-13,y-12,x+13,y+12]);
      }
      button.style.left = x + 'px';
      button.style.top = y + 'px';
    }
    for (const index of [0,2,1,3,4,8,5,6,9,7,10,11]) {
      if (buttons[index].hidden) continue;
      const [x,y] = pointPositions[index];
      const name = index === 2 ? 'Hamm Hbf' : places[index][0];
      const w = ctx.measureText(name).width;
      const offsets = index === 0 ? [[-w-19,4],[17,-16]] :
        index === 2 ? [[17,18],[-w-17,20]] : [[17,-12],[-w-19,-12],[17,18],[-w-17,20]];
      offsets.some(([dx,dy]) => label(name,x+dx,y+dy,[x,y]));
    }
    for (const [name,[point]] of Object.entries(districtNotes)) {
      const [x,y] = projection(point);
      const left = x-ctx.measureText(name).width/2;
      [[0,0],[0,-17],[0,17],[-18,9],[18,9]].some(([dx,dy]) => label(name,left+dx,y+dy));
    }
    for (const place of carrierPlaces) {
      if(place.category==='Locker' || place.category==='Pickup shop') continue;
      const [x,y]=projection(place.position);
      label(place.name.replace('Zustellbasis ','').replace('Logistik-Center ',''),x+13,y+4);
    }
    ctx.restore();
    tracking.project(projection,width,height);
  }
  select.addEventListener('change', () => {
    if (select.value.startsWith('district:')) chooseDistrict(select.value.slice(9), true);
    else if (select.value) choose(Number(select.value), true);
  });
  root.querySelectorAll('[data-zoom]').forEach(button => button.addEventListener('click', () => {
    zoom = Math.min(60, Math.max(.8, zoom * Number(button.dataset.zoom)));
    draw();
  }));
  canvas.addEventListener('pointerdown', event => {
    canvas.setPointerCapture(event.pointerId);
    drag = {x:event.clientX, y:event.clientY, projection, moved:false};
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag) {
      // Show that a parcel marker can be clicked to remove it.
      const bounds = canvas.getBoundingClientRect();
      const index = simulator.parcelAt([event.clientX-bounds.left,event.clientY-bounds.top], projection);
      canvas.classList.toggle('over-parcel', index>=0);
      if (index>=0) canvas.title = t(`Click to remove parcel ${index+1} from the route`, `Klicken, um Paket ${index+1} aus der Tour zu entfernen`);
      else canvas.removeAttribute('title');
      return;
    }
    if (!drag.moved && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5) return;
    if(!drag.moved) tracking.stopFollowing();
    drag.moved = true;
    center = drag.projection.invert([width / 2 + drag.x - event.clientX, height / 2 + drag.y - event.clientY]);
    const [west,south,east,north]=city.bounds;
    center[0] = Math.max(west,Math.min(east,center[0]));
    center[1] = Math.max(south,Math.min(north,center[1]));
    draw();
  });
  canvas.addEventListener('pointerup', event => {
    if (drag && !drag.moved) {
      const bounds = canvas.getBoundingClientRect();
      const location = projection.invert([event.clientX-bounds.left,event.clientY-bounds.top]);
      if (simulator.click(location,[event.clientX-bounds.left,event.clientY-bounds.top],projection)) {drag=undefined;return;}
      const place = carrierPlaces.find(({position}) => {
        const [x,y] = projection(position);
        return Math.hypot(x-(event.clientX-bounds.left),y-(event.clientY-bounds.top))<=11;
      });
      if (place) {showCarrier(place);drag=undefined;return;}
      const dpr = devicePixelRatio;
      const match = districtPaths.find(([,path]) => ctx.isPointInPath(path,
        (event.clientX-bounds.left)*dpr,(event.clientY-bounds.top)*dpr,'evenodd'));
      if (match) chooseDistrict(match[0], false);
    }
    drag = undefined;
  });
  for (const name of ['pointercancel','lostpointercapture']) {
    canvas.addEventListener(name, () => {drag = undefined;});
  }
  canvas.addEventListener('pointerleave', () => {
    canvas.classList.remove('over-parcel');
    canvas.removeAttribute('title');
  });
  new ResizeObserver(draw).observe(canvas);
  root.querySelector('[data-mode]').addEventListener('change', draw);
  simulator.start();
  onLanguageChange(() => {
    canvas.removeAttribute('title');
    simulator.recalculate(true);
    for (const render of messages.values()) render();
  });
  root.addEventListener('carrier:layer', event => {
    carrierPlaces = event.detail;
    if (!carrierPlaces.includes(activeCarrier)) activeCarrier = undefined;
    draw();
  });
  root.addEventListener('carrier:focus', event => {
    tracking.stopFollowing();
    activeCarrier = event.detail;
    center = [...activeCarrier.position];
    zoom = 3;
    root.querySelector('[data-mode]').value = 'inspect';
    syncPicking();
    showCarrier(activeCarrier);
  });
  root.dispatchEvent(new Event('carrier:ready'));
