export const transferSeconds=90;
const shopSeconds=60;
const bikeCapacity=12;

export function planMicrohubs({parcels,hubs,depot,brands,trees,roundTrip,routeFromOrder}) {
  const leg=(from,to)=>trees.get(from).cost[to];
  const allocated=hubs.map(hub=>({...hub,parcels:[],bike:[]}));
  const overflow=[];
  for (const parcel of parcels) {
    const nearest=allocated.reduce((best,hub)=>!best || leg(hub.node,parcel.id)<leg(best.node,parcel.id)?hub:best,null);
    if (leg(nearest.node,parcel.id)<=3000) nearest.bike.push(parcel);
    else overflow.push(parcel);
    nearest.parcels.push(parcel);
  }
  const active=allocated.filter(hub=>hub.parcels.length);
  const destinations=batch=>[...new Set(batch.map(parcel=>parcel.id))];
  const drops=(start,batch)=>roundTrip([start,...destinations(batch).filter(id=>id!==start)],trees).order.slice(1,-1);
  const permutations=active.length===2?[active,[active[1],active[0]]]:[active];
  const transferOrders=permutations.map(order=>{
    const transfers=order.flatMap(hub=>[
      {node:hub.shopNode,label:'Collecting at '+hub.shop.address,seconds:shopSeconds},
      ...(hub.bike.length?[{node:hub.node,label:'Unloading at '+hub.shortName,seconds:transferSeconds,hub}]:[])
    ]);
    const end=transfers.at(-1)?.node ?? depot;
    const fallback=drops(end,overflow).map(node=>({node,label:'Delivering by van',seconds:20}));
    if (overflow.some(parcel=>parcel.id===end)) fallback.unshift({node:end,label:'Delivering by van',seconds:20});
    const stops=[...transfers,...fallback];
    return {stops,route:stops.length?routeFromOrder([depot,...stops.map(stop=>stop.node),depot],trees):routeFromOrder([depot],trees)};
  }).sort((a,b)=>a.route.meters-b.route.meters);
  const feeder=transferOrders[0];
  const returnsAt=(batch,node)=>batch.filter(parcel=>parcel.id===node&&parcel.returnPickup).length;
  for (const stop of feeder.stops) if (stop.label==='Delivering by van') stop.returns=returnsAt(overflow,stop.node);
  let seconds=0;
  for (const [index,stop] of feeder.stops.entries()) {
    seconds+=leg(feeder.route.order[index],stop.node)/(32_000/3600)+stop.seconds;
    if (stop.hub) stop.hub.readyAt=seconds;
  }
  const bikes=active.filter(hub=>hub.bike.length).map(hub=>{
    // Order nearby deliveries first, then split into loadable rounds.
    const sorted=[...hub.bike].sort((a,b)=>leg(hub.node,a.id)-leg(hub.node,b.id));
    const order=[hub.node];
    const stops=[];
    for (let start=0;start<sorted.length;start+=bikeCapacity) {
      if (start) {
        order.push(hub.node);
        stops.push({label:'Reloading at '+hub.shortName,seconds:transferSeconds});
      }
      const batch=sorted.slice(start,start+bikeCapacity);
      if (batch.some(parcel=>parcel.id===hub.node)) {
        order.push(hub.node);
        stops.push({label:'Handing over at '+hub.shortName,seconds:20,returns:returnsAt(batch,hub.node)});
      }
      for (const node of drops(hub.node,batch)) {
        order.push(node);
        stops.push({label:'Delivering by cargo e-bike',seconds:20,returns:returnsAt(batch,node)});
      }
    }
    order.push(hub.node);
    return {hub,route:routeFromOrder(order,trees),stops,delay:hub.readyAt};
  });
  const direct=brands.flatMap(brand=>{
    const batch=parcels.filter(parcel=>parcel.carrier===brand);
    if (!batch.length) return [];
    const shops=[...new Set(active.filter(hub=>hub.parcels.some(parcel=>parcel.carrier===brand)).map(hub=>hub.shopNode))];
    const pickups=roundTrip([depot,...shops.filter(node=>node!==depot)],trees).order.slice(1,-1);
    const end=pickups.at(-1) ?? depot;
    const delivery=drops(end,batch);
    if (batch.some(parcel=>parcel.id===end)) delivery.unshift(end);
    return [routeFromOrder([depot,...pickups,...delivery,depot],trees)];
  });
  return {active,feeder,bikes,direct,overflow:overflow.length,bikeParcels:parcels.length-overflow.length};
}

export function microhubImpact(plan, {fuel,cost,bikeRate,handling,hubFee,fee}) {
  const km=routes=>routes.reduce((sum,route)=>sum+route.meters/1000,0);
  const row=(name,van,bike,extra)=>({
    name,van,bike,fuel:van*fuel,emissions:van*fuel*2.68+bike*.02*.344,
    euros:van*cost+bike*bikeRate+extra,
  });
  return [
    row('Separate vans',km(plan.direct),0,0),
    row('Coordinator + e-bikes',km([plan.feeder.route]),km(plan.bikes.map(bike=>bike.route)),
      plan.bikes.length*hubFee+plan.bikeParcels*handling+fee),
  ];
}
