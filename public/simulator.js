import {indexBuildings,paintBuildings} from './buildings.js';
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
  let carrierPlaces = [];
  let activeCarrier;
  function showCarrier(place) {
    activeCarrier = place;
    mapPlace.textContent = place.mapTitle || 'Hamm';
    detail.textContent = [place.name, place.brands.join(' + '), place.address, place.note].filter(Boolean).join(' · ');
    draw();
  }
  const geometry = await loadJSON('/data/geometry.json');
  const districtGeometry = await loadJSON('/data/districts.json');
  const city = cityBoundary(districtGeometry.features);
  const microhubSites = await loadJSON('/data/microhubs.json');
  // One sample round of 48 addresses drawn from OpenStreetMap buildings by
  // scripts/build_scenarios.py.
  const realRound = await loadJSON('/data/scenarios.json');
  const view3d = root.querySelector('[data-3d]');
  let buildingIndex, pitched = true, previousView;
  const aerialToggle=root.querySelector('[data-aerial]');
  const photos=[
    ['hamm',[7.64,51.77],[8.03,51.555]],
    ['centre',[7.772,51.711],[7.86,51.656]]
  ].map(([name,northwest,southeast])=>{
    const image=new Image();
    image.src='/imagery/'+name+'.jpg';
    return {image,northwest,southeast};
  });
  let buildingLoad;
  function loadBuildings() {
    if (!buildingLoad) buildingLoad=loadJSON('/data/buildings.json').then(data=>{
      buildingIndex=indexBuildings(data);
    }).catch(error=>{buildingLoad=undefined;throw error;});
    return buildingLoad;
  }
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
    pickButton.textContent=picking?'Stop picking':'Pick on map';
    canvas.classList.toggle('picking',modeSelect.value!=='inspect');
  }
  function setPicking(on) {
    if (on) tracking.stopFollowing();
    modeSelect.value=on?'parcel':'inspect';
    syncPicking();
    detail.textContent=on?'Click the map where the parcel should go. Press Esc to stop.':'';
    if (!on) parcelStatus.textContent=parcelStatus.textContent.replace(' Keep clicking to add more, or press Esc.','');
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
      parcelStatus.textContent='No street entered. Click the map where the parcel should go.';
      return;
    }
    const street = lookup.get(typed.toLocaleLowerCase('de'));
    if (!street) {
      parcelStatus.textContent = mappedStreets.length?'Choose a mapped street from the suggestions, or leave the street empty and pick on the map.':
        'Street search is still loading. You can pick the point on the map.';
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
  }).catch(()=>{parcelStatus.textContent='Street search could not load. You can still add parcels on the map.';});
  const places = [
    ['Radbodstraße', [7.77747,51.67793], 'Canal crossing west of the center. Compare van crossings with and without a shared parcel handoff.'],
    ['Münsterstraße', [7.8133,51.68471], 'Try this alternate crossing when Radbodstraße is unavailable. Compare the detour and total delivery time.'],
    ['Hamm Hauptbahnhof', [7.80771,51.67857], 'Test commuter pickup near Willy-Brandt-Platz and shared unloading for nearby shops.'],
    ['Heessener Markt', [7.83472,51.70474], 'Test parcel pickup or returns on a local shopping trip.'],
    ['Herringer Markt', [7.74359,51.66062], 'Try a staffed parcel and returns counter during the Wednesday market.'],
    ['Wiescherhöfen', [7.76118,51.64614], 'Try moving the same parcel counter to Wiescherhöfen for the Thursday market.'],
    ['Allee-Center', [7.81366,51.68204], 'Compare separate shop deliveries with a shared unloading stop.'],
    ['Pauluskirche', [7.81969,51.68136], 'Landmark by the city-center market and pedestrian shopping streets.'],
    ['Maximilianpark', [7.88375,51.68397], 'Landmark in Werries in the east of Hamm.'],
    ['Kurpark', [7.84202,51.68950], 'Landmark east of the city center.'],
    ['Gustav-Lübcke-Museum', [7.81057,51.67693], 'Museum southeast of Hauptbahnhof.'],
    ['Willy-Brandt-Platz', [7.80954,51.67847], 'Station forecourt and candidate area for pickup on the way home.']
  ];
  const districtNotes = {
    'Mitte': [[7.833,51.675], 'Compare station pickup with shared deliveries to shops in the center.'],
    'Uentrop': [[7.925,51.678], 'Test a pickup point in the east against a trip into Hamm-Mitte.'],
    'Rhynern': [[7.845,51.629], 'Compare one local pickup point with door-to-door rounds in the south.'],
    'Pelkum': [[7.745,51.638], 'Test a shared market-day parcel counter in Wiescherhöfen.'],
    'Herringen': [[7.730,51.671], 'Test parcel pickup or returns during the Herringer Markt.'],
    'Bockum-Hövel': [[7.755,51.707], 'Compare a consolidated van crossing with separate routes to northern addresses.'],
    'Heessen': [[7.838,51.717], 'Test a pickup point near Heessener Markt for errands close to home.']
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
  select.add(new Option('Explore Hamm', ''));
  const landmarkOptions = document.createElement('optgroup');
  landmarkOptions.label = 'Landmarks';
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
  districtOptions.label = 'Districts';
  for (const name of Object.keys(districtNotes)) districtOptions.append(new Option(name, 'district:' + name));
  select.append(districtOptions);
  function choose(index, focus) {
    tracking.stopFollowing();
    mapPlace.textContent='Hamm';
    activeDistrict = '';
    select.value = String(index);
    if (focus) {
      center = [...places[index][1]];
      zoom = Math.max(zoom, 2);
    }
    detail.textContent = places[index][0] + ' — ' + places[index][2];
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    draw();
  }
  function chooseDistrict(name, focus) {
    tracking.stopFollowing();
    mapPlace.textContent='Hamm';
    activeDistrict = name;
    select.value = 'district:' + name;
    const [point, note] = districtNotes[name];
    if (focus) {
      center = [...point];
      zoom = 1.65;
    }
    detail.textContent = 'Hamm-' + name + ' — ' + note;
    buttons.forEach(button => button.setAttribute('aria-pressed', 'false'));
    draw();
  }
  const simulator = (() => {
    const form = Object.fromEntries(['mode','office','detour','pickup-model','pickup-summary','eligible','station','scenario','radius','undo','demo','results','stops',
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
      form.scenario.value='microhubs';
      center=[...site.position];
      zoom=4;
      activeDistrict='';
      mapPlace.textContent=site.shortName;
      detail.textContent=site.name+' · Proposed cargo-bike microhub';
      recalculate();
    }
    const hubPins=hubs.map(site=>{
      const pin=document.createElement('button');
      pin.type='button';
      pin.className='microhub-pin';
      pin.dataset.site=site.id;
      pin.textContent=site.shortName;
      pin.setAttribute('aria-label',site.shortName+' microhub');
      pin.title=site.name+' · Proposed cargo-bike microhub';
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
      note.textContent=site.rationale;
      const shop=document.createElement('a');
      shop.href=site.shop.source;
      shop.textContent=site.shop.name+' · '+site.shop.address;
      const evidence=document.createElement('a');
      evidence.href=site.source;
      evidence.textContent='Site evidence';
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
      depot:snap([7.7720,51.6833]),school:snap([7.8349,51.7047]),office:snap([7.811049,51.679997]),
      parcels:realRound.parcels
        .map(({point,street,carrier,draws}) => ({id:snap(point),street:street || undefined,near:Boolean(street),carrier,draws,
          eligible:true,returnPickup:false}))
        .filter(parcel=>parcel.id>=0)
        .map(parcel=>({...parcel,...flags(parcel)}))
    });
    let state=example(), history=[], scenario, comparison, pilotPlan, pilotVehicles=[];
    // Real-life scenarios: each loads the 48-address sample with one view.
    const presets={
      ebikes:{view:'microhubs',center:[7.8045,51.6872],zoom:2.15},
      office:{view:'office',center:[7.8045,51.6872],zoom:2.15},
      hbf:{view:'paketstation',center:[7.8045,51.6872],zoom:2.15},
      today:{view:'independent',center:[7.8045,51.6872],zoom:2.15},
      custom:{view:'shared',center:[7.8113,51.6830],zoom:3.1,empty:true},
    };
    let activePreset='ebikes';
    const presetCards=[...document.querySelectorAll('[data-preset]')];
    const stories=[...document.querySelectorAll('[data-story]')];
    function syncPreset() {
      const view=form.scenario.value;
      if (presets[activePreset]?.view!==view) activePreset=Object.keys(presets).find(name=>!presets[name].empty && presets[name].view===view) || '';
      for (const card of presetCards) card.setAttribute('aria-pressed',String(card.dataset.preset===activePreset));
      const story=stories.find(item=>item.dataset.story===activePreset) || stories.find(item=>item.dataset.story==='other');
      for (const item of stories) item.hidden=item!==story;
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
      detail.textContent='';
      parcelStatus.textContent=initial?'':preset.empty?'Parcels cleared. Add your own by street or on the map.':'Scenario loaded with '+state.parcels.length+' sample addresses.';
      if (!initial) window.history.replaceState(null,'','?scenario='+activePreset);
      recalculate();
      if (preset.empty && !initial) setPicking(true);
    }
    for (const card of presetCards) card.addEventListener('click',()=>applyPreset(card.dataset.preset));
    for (const input of document.querySelectorAll('[data-rate]')) {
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
    function recalculate() {
      const {depot,school,office,parcels}=state;
      const view=form.scenario.value;
      const useHubs=view==='microhubs';
      root.querySelector('[data-show-microhubs]').setAttribute('aria-pressed',String(useHubs));
      const all=new Set([depot,school,office,station,...parcels.map(parcel=>parcel.id)]);
      if (useHubs) for (const hub of hubs) {all.add(hub.node);all.add(hub.shopNode);}
      for (const id of cache.keys()) if (!all.has(id)) cache.delete(id);
      for (const id of all) if (!cache.has(id)) cache.set(id,shortest(id));
      const radius=Number(form.radius.value);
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
        ['door','Doorstep',false,false],['school','School',true,false],
        ['office','Office',false,false],['station','Hamm Hbf',false,true],['combined','School + Hbf',true,true]
      ].map(([value,label,useSchool,useStation])=>{
        const assignments=parcels.map(parcel=>{
          if (value==='office' && parcel.office) return 'office';
          if (useStation && parcel.station) return 'station';
          if (useSchool && parcel.eligible && cache.get(school).cost[parcel.id]<=radius) return 'school';
          return 'door';
        });
        const destinations=parcels.map((parcel,i)=>assignments[i]==='station'?station:assignments[i]==='school'?school:assignments[i]==='office'?office:parcel.id);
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
      alternatives.push({value:'paketstation',label:'Hbf Paketstation',assignments:lockerAssignments,
        destinations:parcels.map((parcel,i)=>lockerAssignments[i]==='door'?parcel.id:station),attempts:new Set(attempts),
        route:lockerRoute,count:Math.max(0,lockerRoute.order.length-2)});
      const secondAttempt=buildTour([depot,...unique(parcels.filter(parcel=>parcel.away).map(parcel=>parcel.id))],cache);
      comparison={ownRoutes,shared:doorstep.route,doorStops:doorstep.count,secondAttempt,
        secondStops:Math.max(0,secondAttempt.order.length-2),hasParcels:parcels.length>0};
      scenario=alternatives.find(option=>option.value===view) || doorstep;
      pilotPlan=useHubs?planMicrohubs({parcels,hubs,depot,brands:activeBrands,trees:cache,roundTrip:buildTour,routeFromOrder}):null;
      pilotVehicles=pilotPlan?[
        {id:'feeder',name:'PaketShop feeder van',color:'#f9c578',route:pilotPlan.feeder.route,stops:pilotPlan.feeder.stops},
        ...pilotPlan.bikes.map(({hub,route,stops,delay})=>({
          id:hub.id,name:hub.shortName+' cargo e-bike',color:bikeColors[hub.id],route,stops,delay,bike:true
        }))
      ]:[];
      form['hub-options'].hidden=!useHubs;
      form['hub-costs'].hidden=!useHubs;
      batchButton.hidden=!useHubs||!focusedHub;
      if (focusedHub) batchButton.textContent='Add four sample parcels near '+focusedHub.shortName;
      if (pilotPlan) {
        form['hub-summary'].textContent=pilotPlan.bikeParcels+' by e-bike · '+pilotPlan.overflow+
          ' by van outside the 3 km catchment. Shop handovers assume carrier and customer consent.';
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
      const km=value=>(value/1000).toFixed(1)+' km';
      const totalReturns=parcels.filter(parcel=>parcel.returnPickup).length;
      const returnLabel=count=>count?' + '+count+(count===1?' return':' returns'):'';
      const locker=scenario.value==='paketstation';
      const handoffName={school:'School',office:'Office',station:locker?'Hbf Paketstation':'Hamm Hbf',missed:'Hbf Paketstation'};
      const stopParts=id=>{
        const numbers=scenario.destinations.flatMap((stop,i)=>stop===id?[i+1]:[]);
        const labels=[...new Set(numbers.map(number=>scenario.assignments[number-1]).filter(kind=>kind!=='door')
          .map(kind=>handoffName[kind]))];
        const missed=scenario.attempts?.has(id)?parcels.flatMap((parcel,i)=>
          parcel.id===id && scenario.assignments[i]==='missed'?[i+1]:[]):[];
        return {numbers,labels,missed};
      };
      const parcelList=numbers=>(numbers.length===1?'parcel ':'parcels ')+numbers.join(', ');
      const stopName=id=>{
        const {numbers,labels,missed}=stopParts(id);
        if(id===depot) return numbers.length?'Depot (parcels '+numbers.join(', ')+returnLabel(sharedReturns.get(id))+')':'Depot';
        const parts=[];
        if (numbers.length) parts.push((labels.length?labels.join(' / ')+' · '+parcelList(numbers):
          (numbers.length===1?'Parcel ':'Parcels ')+numbers.join(', '))+returnLabel(sharedReturns.get(id)));
        if (missed.length) parts.push((missed.length===1?'Parcel ':'Parcels ')+missed.join(', ')+' · not home');
        return parts.join(' / ');
      };
      // Status shown while the van stands at a stop during playback.
      const vanStop=id=>{
        const {numbers,labels,missed}=stopParts(id);
        if (labels.length) return {label:(locker?'Loading the ':'Handing over at ')+labels.join(' / ')+' · '+parcelList(numbers)};
        if (missed.length) return {label:'Recipient not home · '+parcelList(missed)+' kept for the Paketstation'};
        return {};
      };
      const vehicle=(id,name,color,route,returns,labelled)=>({
        id,name,color,route,returns:route.order.slice(1,-1).map(stop=>returns.get(stop) || 0),
        ...(labelled?{stops:route.order.slice(1,-1).map(stop=>({...vanStop(stop),seconds:stopSeconds,returns:returns.get(stop) || 0}))}:{})
      });
      // Recipients collect from the school, office or Paketstation after the
      // van has handed over, then travel home.
      const pickupNode={school,office,station,missed:station};
      const placeName={school:'the school',office:'the office',station:locker?'the Paketstation':'Hamm Hbf',missed:'the Paketstation'};
      const collectors=new Map();
      if (!useHubs && !['shared','independent'].includes(view)) parcels.forEach((parcel,i)=>{
        const point=pickupNode[scenario.assignments[i]];
        if (!point || point===parcel.id) return;
        const keyId=point+':'+parcel.id;
        if (!collectors.has(keyId)) collectors.set(keyId,{point,home:parcel.id,numbers:[]});
        collectors.get(keyId).numbers.push(i+1);
      });
      const recipientTrips=[...collectors.values()].map(({point,home,numbers},i)=>({
        id:'recipient-'+i,kind:'person',color:'#ffe28a',
        name:'Recipient · '+parcelList(numbers),
        route:routeFromOrder([point,home],cache),
        after:{id:view,stop:scenario.route.order.slice(1,-1).indexOf(point)},
        waitLabel:'Waiting for the van at '+placeName[scenario.assignments[numbers[0]-1]],
      }));
      tracking.setRoutes(useHubs?pilotVehicles:view==='independent'
        ? ownRoutes.map(({brand,route})=>vehicle(brand,brand+' van',carriers[brand].color,route,carrierReturns.get(brand)))
        : [vehicle(view,view==='shared'?'Coordinator van':'Delivery van','#46ead5',scenario.route,sharedReturns,view!=='shared'),...recipientTrips]);
      const parcelCount=parcels.length+(parcels.length===1?' parcel':' parcels');
      form.results.textContent=pilotPlan?parcelCount+returnLabel(totalReturns)+' · '+
        km(pilotPlan.feeder.route.meters)+' feeder van · '+km(pilotPlan.bikes.reduce((sum,bike)=>sum+bike.route.meters,0))+' cargo e-bikes':
        parcelCount+returnLabel(totalReturns)+' · '+alternatives.map(option=>
        option.label+' '+km(option.route.meters)+' / '+option.count+' stops').join(' · ')+
        (comparison.secondStops?' · Second attempt '+km(comparison.secondAttempt.meters)+' / '+comparison.secondStops+' stops':'');
      form.stops.textContent=pilotPlan?(
        pilotPlan.feeder.stops.length?'Depot → '+pilotPlan.feeder.stops.map(stop=>stop.label).join(' → ')+' → Depot':'No collection route.'
      ):view==='independent'
        ? ownRoutes.map(({brand,route})=>brand+' '+route.order.map(id=>{
          const numbers=parcels.flatMap((parcel,i)=>parcel.carrier===brand && parcel.id===id?[i+1]:[]);
          const returns=returnLabel(carrierReturns.get(brand).get(id));
          if(id===depot) return numbers.length?'Depot (parcels '+numbers.join(', ')+returns+')':'Depot';
          return 'Parcels '+numbers.join(', ')+returns;
        }).join(' → ')).join(' · ')
        : scenario.route.order.map(stopName).join(' → ');
      form['manifest-count'].textContent=parcels.length+(parcels.length===1?' delivery':' deliveries')+returnLabel(totalReturns);
      form.manifest.replaceChildren(...parcels.map((parcel,i)=>{
        const item=document.createElement('li');
        const name=document.createElement('span');
        name.textContent=(i+1)+' '+parcelName(parcel);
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
        remove.setAttribute('aria-label','Remove parcel '+(i+1)+' from the route');
        item.append(name,flag('away','Not home','Recipient not home for parcel'),flag('returnPickup','Return','Collect a return for parcel'),remove);
        return item;
      }));
      updateComparison();
      form.undo.disabled=!history.length;
      syncPreset();
      draw();
    }
    function parcelName(parcel) {
      return parcel.carrier+(parcel.street?(parcel.near?' near ':' at ')+parcel.street:'');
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
      const message='Removed parcel '+(index+1)+' ('+parcelName(parcel)+') from the route.';
      detail.textContent=message;
      recalculate();
      // The main Undo button sits in a collapsed section, so offer one here.
      const undo=document.createElement('button');
      undo.type='button';
      undo.className='inline-undo';
      undo.textContent='Undo removal';
      undo.addEventListener('click',()=>{
        form.undo.click();
        detail.textContent='';
        // The button is gone now; keep keyboard focus near the restored parcel.
        const restored=form.manifest.querySelector('[data-remove="'+index+'"]');
        (restored?.offsetParent ? restored : form['parcel-carrier']).focus();
      });
      parcelStatus.replaceChildren(message+' ',undo);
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
      if (!city.contains(point)) {status.textContent='Choose a location inside Hamm’s city boundary.';return false;}
      const id=snap(point);
      if (id<0) {status.textContent='Choose a spot within 500 m of a connected mapped road.';return false;}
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
        office:form.office.checked,eligible:form.eligible.checked,station:form.station.checked,away:form.away.checked,returnPickup:form['return-pickup'].checked}]}:{...state,[mode]:id};
      status.textContent=mode==='parcel'?form['parcel-carrier'].value+' parcel '+state.parcels.length+
        (street?' added '+(near?'near ':'at ')+street+'.':' added.'):mode==='school'?'School pickup point moved.':mode==='office'?'Office pickup point moved.':'Depot moved.';
      if (mode==='parcel') parcelStatus.textContent=status.textContent+(near || !street?' Keep clicking to add more, or press Esc.':'');
      recalculate();
      if (mode==='parcel') form['return-pickup'].checked=false;
      return true;
    }
    function updateComparison() {
      const assumption=field=>field.validity.valid && field.value!==''?Number(field.value):0;
      const usage=assumption(form.efficiency)/100;
      const cost=assumption(form.cost);
      const fee=comparison.hasParcels?assumption(form.fee):0;
      const hubRows=pilotPlan?microhubImpact(pilotPlan,{
        fuel:usage,cost,fee,bikeRate:assumption(form['bike-rate']),handling:assumption(form.handling),hubFee:assumption(form['hub-fee'])
      }):null;
      const separate=comparison.ownRoutes.reduce((sum,{route})=>sum+route.meters/1000,0);
      const shared=comparison.shared.meters/1000;
      const rows=[
        ...comparison.ownRoutes.map(({brand,route})=>[brand+' alone',route.meters/1000,0]),
        ['Separate total',separate,0],['Third-party shared route',shared,fee]
      ];
      // Every collection scenario is compared with one coordinated doorstep
      // van serving the same parcels. For the Paketstation, the baseline also
      // includes the second attempt for recipients who were not home.
      const pickup=['school','office','station','combined','paketstation'].includes(scenario.value);
      const locker=scenario.value==='paketstation';
      form['pickup-model'].hidden=!pickup;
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
      const baseLabel=locker?(form.retry.value==='dedicated'?'Doorstep + second-attempt run':'Doorstep + retries in next round'):'Coordinated doorstep';
      if (pickup) {
        root.querySelector('[data-pickup-location]').textContent={
          office:'O marks the office drop on Gustav-Heinemann-Straße, by the Technisches Rathaus. Recipients who work there and opt in collect at reception and take the parcel home after work. Move the office under Map editing.',
          school:'S marks the modeled school collection point. The example uses Heessen. Families opt in and must live within the selected road-distance radius.',
          station:'Hbf marks the pickup point at Willy-Brandt-Platz. Recipients who already pass Hamm Hbf opt in.',
          combined:'S and Hbf mark the school and station pickup points. Station opt-in takes priority, then eligible families within the school radius.',
          paketstation:'Hbf marks a proposed carrier-neutral Paketstation at Willy-Brandt-Platz. Opt-in parcels go straight into the locker. When a recipient is not home, the van keeps the parcel and loads it into the locker later in the same round instead of trying again on another run. The baseline assumes every second attempt succeeds.',
        }[scenario.value];
        const minutes=((baseKm-vanKm)*1000/pace+(baseStops-scenario.count)*stopSeconds)/60;
        const place={school:'the modeled school',office:'the modeled office',station:'Hamm Hbf',combined:'the school or Hamm Hbf',paketstation:'the Hbf Paketstation'}[scenario.value];
        form['pickup-summary'].textContent=assigned+' of '+state.parcels.length+' parcels collected at '+place+
          (locker?' ('+missed+' after a missed delivery, '+(assigned-missed)+' by choice)':'')+
          ' · '+Math.abs(minutes).toFixed(1)+' van-driver minutes '+(minutes<0?'added':'saved')+' vs. '+
          (locker?'doorstep delivery with a second attempt':'one doorstep van')+'. '+extraKm.toFixed(1)+' extra recipient car km.';
      }
      const pickupRows=[
        [baseLabel,baseKm,0,0],[scenario.label+' + recipient trips',vanKm,extraKm,lockerCost]
      ].map(([label,van,car,extra])=>[label,(van+car).toFixed(2)+' km',(van*usage+car*.06).toFixed(2)+' L',
        '€'+(van*cost+car*.35+fee+extra).toFixed(2),(van*usage*2.68+car*.06*2.31).toFixed(2)+' kg']);
      const table=pickup?pickupRows:hubRows?hubRows.map(row=>[row.name,row.van.toFixed(2)+' van / '+row.bike.toFixed(2)+' bike',
        row.fuel.toFixed(2)+' L','€'+row.euros.toFixed(2),row.emissions.toFixed(2)+' kg']):
        rows.map(([name,km,charge])=>[name,km.toFixed(2)+' km',(km*usage).toFixed(2)+' L',
          '€'+(km*cost+charge).toFixed(2),(km*usage*2.68).toFixed(2)+' kg']);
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
      const saved=pickup?baseKm-vanKm-extraKm:hubRows?hubRows[0].van-hubRows[1].van:separate-shared;
      const euros=pickup?(baseKm-vanKm)*cost-extraKm*.35-lockerCost:hubRows?hubRows[0].euros-hubRows[1].euros:saved*cost-fee;
      const fuelSaved=pickup?(baseKm-vanKm)*usage-extraKm*.06:saved*usage;
      const emissions=pickup?(baseKm-vanKm)*usage*2.68-extraKm*.06*2.31:hubRows?hubRows[0].emissions-hubRows[1].emissions:saved*usage*2.68;
      root.querySelector('[data-comparison-caption]').textContent=pickup?scenario.label+' vs. '+(locker?'doorstep with a second attempt':'coordinated doorstep')+' (including car detours)':hubRows?'Same PaketShops and customers in both scenarios':'Shared route vs. separate vans';
      root.querySelector('[data-distance-label]').textContent=pickup?(saved<0?'Additional total distance':'Total distance saved'):hubRows?(saved<0?'Additional van distance':'Van distance saved'):saved<0?'Additional distance':'Distance saved';
      root.querySelector('[data-fuel-label]').textContent=pickup?(fuelSaved<0?'Additional fuel':'Fuel saved'):fuelSaved<0?'Additional diesel':'Diesel saved';
      root.querySelector('[data-emissions-label]').textContent=pickup?(emissions<0?'Additional tailpipe CO₂':'Tailpipe CO₂ saved'):hubRows?(emissions<0?'Additional operating CO₂':'Operating CO₂ saved'):emissions<0?'Additional tailpipe CO₂':'Tailpipe CO₂ saved';
      const impact={
        distance:Math.abs(saved).toFixed(2)+' km',
        fuel:Math.abs(fuelSaved).toFixed(2)+' L',
        emissions:Math.abs(emissions).toFixed(2)+' kg',
        cost:'€'+Math.abs(euros).toFixed(2)
      };
      for (const [name,value] of Object.entries(impact)) {
        root.querySelector('[data-impact="'+name+'"]').textContent=comparison.hasParcels?value:'—';
      }
      // Bars: the baseline's van kilometres against the chosen scenario.
      const viaName={office:'Van with office drop',station:'Van with Hbf pickup',school:'Van with school pickup',
        combined:'Van with school + Hbf pickup',paketstation:'Van with Hbf Paketstation'}[scenario.value];
      paintBars(pickup?{base:[baseLabel,baseKm,0],next:[viaName+(extraKm?' + car trips':''),vanKm+extraKm,0]}:
        hubRows?{base:['Separate carrier vans',hubRows[0].van,0],next:['Feeder van + cargo e-bikes',hubRows[1].van,hubRows[1].bike]}:
        {base:[comparison.ownRoutes.length+' separate carrier vans',separate,0],next:['One shared van',shared,0]});
      const costLabel=root.querySelector('[data-cost-label]');
      costLabel.textContent=euros<0?'Additional operating cost':'Operating cost saved';
      costLabel.parentElement.classList.toggle('cost-increase',euros<0);
      form.savings.textContent=pickup?form['pickup-summary'].textContent:hubRows?hubRows.map(row=>row.name+': '+row.van.toFixed(2)+' van km, '+
        row.bike.toFixed(2)+' bike km, €'+row.euros.toFixed(2)+' and '+row.emissions.toFixed(2)+' kg CO₂').join('. '):comparison.hasParcels?
        'Shared route: '+Math.abs(saved).toFixed(2)+(saved<0?' more':' fewer')+' km · '+Math.abs(saved*usage).toFixed(2)+
        (saved<0?' L more':' L less')+' fuel · '+Math.abs(saved*usage*2.68).toFixed(2)+(saved<0?' kg more':' kg less')+' tailpipe CO₂ · €'+
        Math.abs(euros).toFixed(2)+(euros<0?' higher':' lower')+' estimated operating cost.':
        'Add parcels to compare the two operating models.';
    }
    const barBox=root.querySelector('[data-impact-bars]');
    function paintBars({base,next}) {
      const max=Math.max(base[1]+base[2],next[1]+next[2],.001);
      barBox.hidden=!comparison.hasParcels;
      for (const [key,[label,van,bike]] of Object.entries({base,next})) {
        const row=barBox.querySelector('[data-bar="'+key+'"]');
        row.querySelector('.bar-label').textContent=label;
        row.querySelector('.bar-van').style.width=(van/max*100)+'%';
        row.querySelector('.bar-bike').style.width=(bike/max*100)+'%';
        row.querySelector('.bar-value').textContent=bike?van.toFixed(1)+' km van · '+bike.toFixed(1)+' km e-bike':van.toFixed(1)+' km';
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
      const marks=state.parcels.map(({id},i)=>{
        const kind=scenario.assignments[i];
        return [id,String(i+1),kind==='door'?'door':kind==='missed'?'missed':'handoff',radius];
      });
      if (scenario.value==='office' || mode==='office') marks.push([state.office,'O','place',12]);
      if (['school','combined'].includes(scenario.value) || mode==='school') marks.push([state.school,'S','place',12]);
      if (['station','combined','paketstation'].includes(scenario.value)) marks.push([station,'Hbf','place',16]);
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
    form.undo.addEventListener('click',()=>{if(history.length){state=history.pop();parcelStatus.textContent='Last change undone.';recalculate();}});
    form.demo.addEventListener('click',()=>{
      history.push(state);
      state=presets[activePreset]?.empty?{...example(),parcels:[]}:example();
      parcelStatus.textContent='Scenario reset to the '+state.parcels.length+' sample addresses.';
      recalculate();
    });
    root.querySelector('[data-clear]').addEventListener('click',()=>{
      history.push(state);state={...state,parcels:[]};parcelStatus.textContent='Parcels cleared.';recalculate();
    });
    form.scenario.addEventListener('change',recalculate);
    form.radius.addEventListener('change',recalculate);
    form.retry.addEventListener('change',updateComparison);
    root.querySelector('[data-show-microhubs]').addEventListener('click',()=>{
      tracking.stopFollowing();
      form.scenario.value='microhubs';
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
        batch.push({id,street,carrier:deliveryPartners[batch.length%deliveryPartners.length],eligible:false,office:false,station:false,away:false});
        if (batch.length===4) break;
      }
      history.push(state);
      state={...state,parcels:[...state.parcels,...batch]};
      detail.textContent='Added '+batch.length+' sample deliveries near '+hub.shortName+'.';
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
    const pitch = pitched ? .64 : 1;
    projection = point => {
      const [x,y] = flat(point);
      return [x,height/2+(y-height/2)*pitch];
    };
    projection.invert = ([x,y]) => flat.invert([x,height/2+(y-height/2)/pitch]);
    const theme = getComputedStyle(canvas);
    const color = (name, fallback) => theme.getPropertyValue(name).trim() || theme.getPropertyValue(fallback).trim();
    const aerial=aerialToggle.getAttribute('aria-pressed')==='true';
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
    if (aerial) {
      for (const {image,northwest,southeast} of photos) {
        if (!image.complete || !image.naturalWidth) continue;
        const [left,top]=projection(northwest), [right,bottom]=projection(southeast);
        if (right<0 || bottom<0 || left>width || top>height) continue;
        ctx.drawImage(image,left,top,right-left,bottom-top);
      }
      ctx.fillStyle='rgba(9,24,24,.24)';
      ctx.fillRect(0,0,width,height);
    }
    for (const [name, path] of districtPaths) {
      ctx.globalAlpha = name === activeDistrict ? .21 : .035;
      ctx.fillStyle = color('--viz-series-1', '--blue');
      ctx.fill(path, 'evenodd');
    }
    for (const [layer, token, opacity, weight] of [
      ['street','--muted-foreground',.24,.65], ['road','--foreground',.39,1.05],
      ['rail','--foreground',.42,1.25], ['water','--blue',.92,2.4]
    ]) {
      ctx.globalAlpha = aerial ? opacity*.62 : opacity;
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
    if (pitched && buildingIndex) {
      const pixelsPerMeter=flat.scale()/(6371000*Math.cos(center[1]*Math.PI/180));
      paintBuildings(ctx,projection,buildingIndex,width,height,pixelsPerMeter*1.35,zoom);
    }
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
  view3d.addEventListener('click', async () => {
    if (pitched) {
      pitched = false;
      if (previousView) ({center,zoom}=previousView);
    } else {
      view3d.disabled = true;
      try {
        if (!buildingIndex) await loadBuildings();
      } catch {
        detail.textContent = 'Building data could not load. Try again to open the 3D view.';
        return;
      } finally {
        view3d.disabled = false;
      }
      previousView = {center:[...center],zoom};
      if (zoom < 9) {
        center = [7.8114,51.6793];
        zoom = 24;
      }
      pitched = true;
    }
    view3d.setAttribute('aria-pressed',String(pitched));
    draw();
  });
  aerialToggle.addEventListener('click',()=>{
    aerialToggle.setAttribute('aria-pressed',String(aerialToggle.getAttribute('aria-pressed')!=='true'));
    draw();
  });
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
      if (index>=0) canvas.title = 'Click to remove parcel '+(index+1)+' from the route';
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
  for (const {image} of photos) image.addEventListener('load',draw);
  loadBuildings().then(draw).catch(()=>{detail.textContent='Building data could not load.';});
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
