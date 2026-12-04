const pace = 32_000/3600;
const stopSeconds = 20;
const returnSeconds = 15;
const km = meters => (meters/1000).toFixed(1)+' km';

function itinerary(route, returns, distance, {stops=[],delay=0,bike=false}) {
  const stages=[];
  let time=0, meters=0;
  const speed=bike?18_000/3600:pace;
  if (delay && route.lines[0]?.length) {
    const point=route.lines[0][0];
    time=delay;
    stages.push({time,meters,from:point,to:point,label:'Waiting for the feeder van'});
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
    }
  }
  return {stages,time,meters,bike};
}

function sample(trip, elapsed) {
  if (!trip.stages.length) return null;
  if (elapsed>=trip.time) return {point:trip.stages.at(-1).to,meters:trip.meters,status:trip.bike?'Back at microhub':'Back at depot'};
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
    status:stage.moving?(stage.leg===trip.returnLeg?(trip.bike?'Returning to microhub':'Returning to depot'):'To stop '+(stage.leg+1)):
      stage.label || (stage.returns?'Collecting '+stage.returns+(stage.returns===1?' return':' returns'):'Delivering at stop '+(stage.leg+1)),
  };
}

export function createTracking(root, focus, distance) {
  const list=root.querySelector('[data-fleet]');
  const layer=root.querySelector('[data-vehicle-layer]');
  const follow=root.querySelector('[data-follow]');
  const play=root.querySelector('[data-play]');
  const restart=root.querySelector('[data-restart]');
  const speed=root.querySelector('[data-speed]');
  let vehicles=[], elapsed=0, playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  let previous, frame=0, lastFocus=0, projection, mapSize;
  const options = () => {
    const duration=Math.max(0,...vehicles.map(({trip})=>trip.time));
    play.disabled=restart.disabled=!duration;
    play.textContent=playing&&elapsed<duration?'Pause':elapsed>=duration&&duration?'Replay':'Play';
    return duration;
  };
  function paint() {
    if (!projection) return;
    for (const {trip,marker,readout,progress} of vehicles) {
      const position=sample(trip,elapsed);
      if (!position) {marker.hidden=true;continue;}
      const [x,y]=projection(position.point);
      marker.hidden=x<0||y<0||x>mapSize[0]||y>mapSize[1];
      marker.style.left=x+'px';
      marker.style.top=y+'px';
      const status=position.status+' · '+km(position.meters)+' / '+km(trip.meters);
      if (readout.textContent!==status) readout.textContent=status;
      progress.value=Math.min(100,elapsed/trip.time*100);
    }
  }
  function setFollow(id) {
    follow.value=id;
    for (const vehicle of vehicles) vehicle.marker.setAttribute('aria-pressed',String(vehicle.id===id));
    const selected=vehicles.find(vehicle=>vehicle.id===id);
    if (selected) focus(sample(selected.trip,elapsed).point,true);
  }
  function tick(now) {
    frame=0;
    if (!playing) return;
    if (previous!==undefined) elapsed+=Math.min(.1,(now-previous)/1000)*Number(speed.value);
    previous=now;
    const selected=vehicles.find(vehicle=>vehicle.id===follow.value);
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
  follow.addEventListener('change',()=>setFollow(follow.value));
  play.addEventListener('click',()=>{
    playing=!playing;
    if (playing && elapsed>=options()) elapsed=0;
    start();
  });
  restart.addEventListener('click',()=>{elapsed=0;setFollow(follow.value);paint();start();});
  let routeKey;
  return {
    stopFollowing:()=>setFollow(''),
    project(project,width,height) {projection=project;mapSize=[width,height];paint();},
    setRoutes(routes) {
      const key=JSON.stringify(routes.map(({id,route,returns,stops,delay})=>
        [id,route.order,returns,stops?.map(({label,seconds,returns})=>[label,seconds,returns]),delay]));
      if (key===routeKey) return;
      routeKey=key;
      elapsed=0;
      follow.replaceChildren(new Option('Follow a vehicle…',''));
      layer.replaceChildren();
      list.replaceChildren();
      vehicles=routes.flatMap(({id,name,color,route,returns=[],stops,delay,bike})=>{
        const trip=itinerary(route,returns,distance,{stops,delay,bike});
        if (!trip.time) return [];
        trip.returnLeg=route.lines.length-1;
        const marker=document.createElement('button');
        marker.type='button';
        marker.className='vehicle-marker';
        marker.style.setProperty('--vehicle-color',color);
        marker.setAttribute('aria-label','Follow '+name);
        marker.setAttribute('aria-pressed','false');
        marker.innerHTML=bike
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="17" r="3.5"/><circle cx="19" cy="17" r="3.5"/><path d="m5 17 4-8 4 8H5m8 0 3-9h3m-10 1h3"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h12v10H3z M15 10h3.5l2.5 3v3h-6z"/><circle cx="7" cy="17" r="2"/><circle cx="17.5" cy="17" r="2"/></svg>';
        marker.addEventListener('click',()=>setFollow(follow.value===id?'':id));
        layer.append(marker);
        const row=document.createElement('div');
        row.style.setProperty('--vehicle-color',color);
        const title=document.createElement('strong');
        title.textContent=name;
        const readout=document.createElement('span');
        const progress=document.createElement('progress');
        progress.max=100;
        progress.setAttribute('aria-label',name+' route progress');
        row.append(title,readout,progress);
        list.append(row);
        follow.add(new Option(name,id));
        return [{id,trip,marker,readout,progress}];
      });
      if (!vehicles.length) list.textContent='Add a destination away from the depot to run a vehicle.';
      paint();
      start();
    },
  };
}

export function roadDistance(a,b) {
  return Math.hypot((a[0]-b[0])*69000,(a[1]-b[1])*111200);
}
