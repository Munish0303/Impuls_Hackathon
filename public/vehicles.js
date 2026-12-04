import {t, language, formatNumber} from './language.js';
export const pace = 32_000/3600;
export const stopSeconds = 20;
export const returnSeconds = 15;
const speeds = {van:pace,bike:18_000/3600,person:20_000/3600};
const statusText = () => ({
  van:{returning:t('Returning to depot', "Rückfahrt zum Depot"),done:t('Back at depot', "Zurück im Depot")},
  bike:{returning:t('Returning to microhub', "Rückfahrt zum Mikrodepot"),done:t('Back at microhub', "Zurück im Mikrodepot")},
  person:{returning:t('Taking the parcel home', "Paket auf dem Heimweg"),done:t('Parcel collected', "Paket abgeholt")},
});
const km = meters => formatNumber(meters/1000,1,false)+' km';
function clock(seconds) {
  const total=Math.floor(seconds);
  const minutes=String(Math.floor(total/60)%60).padStart(2,'0');
  const remainder=String(total%60).padStart(2,'0');
  return total>=3600?Math.floor(total/3600)+':'+minutes+':'+remainder:minutes+':'+remainder;
}

function itinerary(route, returns, distance, {stops=[],delay=0,kind='van',waitLabel=t('Waiting for the feeder van', "Warten auf den Zubringer")}) {
  const stages=[], handoffs=[];
  let time=0, meters=0;
  const speed=speeds[kind];
  if (delay && route.lines[0]?.length) {
    const point=route.lines[0][0];
    time=delay;
    stages.push({time,meters,from:point,to:point,label:waitLabel});
  }
  for (const [leg,line] of route.lines.entries()) {
    for (let i=1;i<line.length;i++) {
      const from=line[i-1], to=line[i], length=distance(from,to);
      if (!length) continue;
      time+=length/speed;
      meters+=length;
      stages.push({time,meters,from,to,leg,moving:true});
    }
    if (leg<route.lines.length-1) {
      const stop=stops[leg];
      time+=stop?.seconds ?? stopSeconds;
      const to=line.at(-1);
      stages.push({time,meters,from:to,to,leg,moving:false,label:stop?.label});
      const collected=stop?.returns ?? returns[leg];
      if (collected) {
        time+=returnSeconds*collected;
        stages.push({time,meters,from:to,to,leg,moving:false,returns:collected});
      }
      handoffs[leg]=time;
    }
  }
  return {stages,time,meters,kind,handoffs};
}

function sample(trip, elapsed) {
  if (!trip.stages.length) return null;
  if (elapsed>=trip.time) return {point:trip.stages.at(-1).to,meters:trip.meters,status:trip.status.done};
  let low=0,high=trip.stages.length-1;
  while (low<high) {
    const mid=(low+high)>>1;
    if (trip.stages[mid].time>elapsed) high=mid;
    else low=mid+1;
  }
  const stage=trip.stages[low], previous=trip.stages[low-1];
  const startTime=previous?.time ?? 0;
  const startMeters=previous?.meters ?? 0;
  const fraction=(elapsed-startTime)/(stage.time-startTime);
  return {
    point:stage.from.map((value,i)=>value+(stage.to[i]-value)*fraction),
    meters:startMeters+(stage.meters-startMeters)*fraction,
    status:stage.moving?(stage.leg===trip.returnLeg?trip.status.returning:t('To stop ', "Fahrt zu Stopp ")+(stage.leg+1)):
      stage.label || (stage.returns?t('Collecting ', 'Abholung von ')+stage.returns+(stage.returns===1?t(' return', " Retoure"):t(' returns', " Retouren")):t('Delivering at stop ', "Zustellung an Stopp ")+(stage.leg+1)),
  };
}

export function createTracking(root, focus, distance) {
  const list=root.querySelector('[data-fleet]');
  const layer=root.querySelector('[data-vehicle-layer]');
  const play=root.querySelector('[data-play]');
  const restart=root.querySelector('[data-restart]');
  const speed=root.querySelector('[data-speed]');
  const timeline=root.querySelector('[data-timeline]');
  const timelineTime=root.querySelector('[data-timeline-time]');
  let vehicles=[], followedId='', elapsed=0, playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  let previous, frame=0, lastFocus=0, projection, mapSize;
  let duration=0;
  const options = () => {
    play.disabled=restart.disabled=!duration;
    const action=playing&&elapsed<duration?'Pause':elapsed>=duration&&duration?t('Replay', "Erneut abspielen"):t('Play', "Abspielen");
    if (play.textContent!==action) play.textContent=action;
    const position=Math.min(elapsed,duration);
    timeline.value=duration?Math.round(position/duration*Number(timeline.max)):0;
    timeline.style.setProperty('--playhead',(duration?position/duration*100:0)+'%');
    const readout=clock(position)+' / '+clock(duration);
    if (timelineTime.textContent!==readout) timelineTime.textContent=readout;
    const timeLabel = clock(position)+t(' of ', ' von ')+clock(duration);
    if (timeline.getAttribute('aria-valuetext')!==timeLabel) timeline.setAttribute('aria-valuetext',timeLabel);
    return duration;
  };
  function paint() {
    if (!projection) return;
    for (const {trip,marker,statusLine,distanceLine,progress} of vehicles) {
      const position=sample(trip,elapsed);
      if (!position) {marker.hidden=true;continue;}
      const [x,y]=projection(position.point);
      marker.hidden=x<0||y<0||x>mapSize[0]||y>mapSize[1];
      marker.style.left=x+'px';
      marker.style.top=y+'px';
      const routeDistance=km(position.meters)+' / '+km(trip.meters);
      if (statusLine.textContent!==position.status) statusLine.textContent=position.status;
      if (distanceLine.textContent!==routeDistance) distanceLine.textContent=routeDistance;
      progress.value=Math.min(100,elapsed/trip.time*100);
    }
  }
  function setFollow(id,recenter=true) {
    followedId=id;
    for (const vehicle of vehicles) {
      const selected=String(vehicle.id===id);
      vehicle.marker.setAttribute('aria-pressed',selected);
      vehicle.cardButton.setAttribute('aria-pressed',selected);
    }
    const selected=vehicles.find(vehicle=>vehicle.id===id);
    if (selected) focus(sample(selected.trip,elapsed).point,recenter);
  }
  function tick(now) {
    frame=0;
    if (!playing) return;
    if (previous!==undefined) elapsed+=Math.min(.1,(now-previous)/1000)*Number(speed.value);
    previous=now;
    const selected=vehicles.find(vehicle=>vehicle.id===followedId);
    if (selected && now-lastFocus>90) {
      focus(sample(selected.trip,elapsed).point,false);
      lastFocus=now;
    }
    paint();
    if (elapsed<options()) frame=requestAnimationFrame(tick);
    else {playing=false;previous=undefined;options();}
  }
  function start() {
    previous=undefined;
    options();
    if (!frame && playing && options()>0) frame=requestAnimationFrame(tick);
  }
  play.addEventListener('click',()=>{
    playing=!playing;
    if (playing && elapsed>=options()) elapsed=0;
    start();
  });
  restart.addEventListener('click',()=>{elapsed=0;setFollow(followedId);paint();start();});
  timeline.addEventListener('input',()=>{
    playing=false;
    elapsed=Number(timeline.value)/Number(timeline.max)*duration;
    setFollow(followedId,false);
    paint();
    start();
  });
  let routeKey;
  return {
    stopFollowing:()=>setFollow(''),
    project(project,width,height) {projection=project;mapSize=[width,height];paint();},
    setRoutes(routes, preservePlayback) {
      const key=JSON.stringify([language,routes.map(({id,name,route,returns,stops,delay,after})=>
        [id,name,route.order,returns,stops?.map(({label,seconds,returns})=>[label,seconds,returns]),delay,after])]);
      if (key===routeKey) return;
      routeKey=key;
      if (!preservePlayback) {
        elapsed=0;
        followedId='';
      }
      layer.replaceChildren();
      list.replaceChildren();
      // Trips that start after another vehicle's handover (a recipient
      // collecting from a school, office or Paketstation) need that
      // vehicle's timing first.
      const trips=new Map();
      for (const pass of [false,true]) for (const {id,route,returns=[],stops,delay,bike,kind,after,waitLabel} of routes) {
        if (Boolean(after)!==pass) continue;
        const start=after?trips.get(after.id)?.handoffs[after.stop] ?? 0:delay;
        trips.set(id,itinerary(route,returns,distance,{stops,delay:start,kind:kind || (bike?'bike':'van'),waitLabel}));
      }
      vehicles=routes.flatMap(({id,name,color,route})=>{
        const trip=trips.get(id);
        trip.status=statusText()[trip.kind];
        if (!trip.time) return [];
        trip.returnLeg=route.lines.length-1;
        const marker=document.createElement('button');
        marker.type='button';
        marker.className='vehicle-marker';
        marker.dataset.kind=trip.kind;
        marker.style.setProperty('--vehicle-color',color);
        marker.setAttribute('aria-label',t('Follow '+name, name+' auf der Karte verfolgen'));
        marker.setAttribute('aria-pressed','false');
        marker.innerHTML=trip.kind==='person'
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2.6"/><path d="M12 8v7m0 0-3.5 6M12 15l3.5 6M7 11.5h10"/></svg>'
          : trip.kind==='bike'
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="17" r="3.5"/><circle cx="19" cy="17" r="3.5"/><path d="m5 17 4-8 4 8H5m8 0 3-9h3m-10 1h3"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h12v10H3z M15 10h3.5l2.5 3v3h-6z"/><circle cx="7" cy="17" r="2"/><circle cx="17.5" cy="17" r="2"/></svg>';
        marker.addEventListener('click',()=>setFollow(followedId===id?'':id));
        layer.append(marker);
        const row=document.createElement('div');
        row.dataset.kind=trip.kind;
        row.style.setProperty('--vehicle-color',color);
        const cardButton=document.createElement('button');
        cardButton.type='button';
        cardButton.className='vehicle-card-button';
        cardButton.setAttribute('aria-label',t('Track '+name, name+' verfolgen'));
        cardButton.setAttribute('aria-pressed','false');
        cardButton.addEventListener('click',()=>setFollow(followedId===id?'':id));
        const title=document.createElement('strong');
        title.textContent=name;
        const statusLine=document.createElement('span');
        statusLine.className='vehicle-status';
        const distanceLine=document.createElement('span');
        distanceLine.className='vehicle-distance';
        const progress=document.createElement('progress');
        progress.max=100;
        progress.setAttribute('aria-label',t(name+' route progress', 'Tourfortschritt: '+name));
        cardButton.append(title,distanceLine,statusLine);
        row.append(cardButton,progress);
        list.append(row);
        return [{id,trip,marker,cardButton,statusLine,distanceLine,progress}];
      });
      duration=Math.max(0,...vehicles.map(({trip})=>trip.time));
      timeline.disabled=!duration;
      if (!vehicles.length) {
        const empty=document.createElement('p');
        empty.className='fleet-empty';
        empty.textContent=t('Add a parcel destination to start a route.', "Fügen Sie eine Zustelladresse hinzu, um eine Tour zu starten.");
        list.append(empty);
      }
      if (preservePlayback) setFollow(followedId,false);
      paint();
      start();
    },
  };
}

export function roadDistance(a,b) {
  return Math.hypot((a[0]-b[0])*69000,(a[1]-b[1])*111200);
}
