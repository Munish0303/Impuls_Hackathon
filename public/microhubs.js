import {t} from './language.js';
import {pace,stopSeconds,returnSeconds} from './vehicles.js';
export const transferSeconds=90;
const shopSeconds=60;
const bikeCapacity=12;

export function planMicrohubs({parcels,hubs,depot,brands,trees,roundTrip,routeFromOrder,pickups=[]}) {
  const leg=(from,to)=>trees.get(from).cost[to];
  const allocated=hubs.map(hub=>({...hub,parcels:[],bike:[]}));
  const overflow=[];
  const pickupParcels=new Set(pickups.flatMap(pickup=>pickup.parcels));
  const sourceHub=new Map();
  for (const parcel of parcels) {
    const nearest=allocated.reduce((best,hub)=>!best || leg(hub.node,parcel.id)<leg(best.node,parcel.id)?hub:best,null);
    nearest.parcels.push(parcel);
    sourceHub.set(parcel,nearest);
    if (pickupParcels.has(parcel)) continue;
    if (leg(nearest.node,parcel.id)<=3000) nearest.bike.push(parcel);
    else overflow.push(parcel);
  }
  const active=allocated.filter(hub=>hub.parcels.length);
  const destinations=batch=>[...new Set(batch.map(parcel=>parcel.id))];
  const drops=(start,batch)=>roundTrip([start,...destinations(batch).filter(id=>id!==start)],trees).order.slice(1,-1);
  const returnsAt=(batch,node)=>batch.filter(parcel=>parcel.id===node&&parcel.returnPickup).length;
  const shops=new Map();
  for (const hub of active) {
    if (!shops.has(hub.shopNode)) {
      shops.set(hub.shopNode,{node:hub.shopNode,label:t('Collecting at ', "Abholung bei ")+hub.shop.address,seconds:shopSeconds});
    }
  }
  const transfers=[
    ...shops.values(),
    ...active.filter(hub=>hub.bike.length).map(hub=>({
      node:hub.node,label:t('Unloading at ', "Entladen am Standort ")+hub.shortName,seconds:transferSeconds,hub,
      pickup:shops.get(hub.shopNode)
    }))
  ];

  // The number of shops and hubs is small. Check every valid transfer order
  // using road distance and include the return leg to the depot.
  let bestOrder=[];
  let bestDistance=Infinity;
  function search(order,remaining,from,meters) {
    if (!remaining.length) {
      const total=meters+leg(from,depot);
      if (total<bestDistance) {
        bestDistance=total;
        bestOrder=order;
      }
      return;
    }
    for (const stop of remaining) {
      if (remaining.includes(stop.pickup)) continue;
      const nextDistance=meters+leg(from,stop.node);
      if (nextDistance>=bestDistance) continue;
      search([...order,stop],remaining.filter(other=>other!==stop),stop.node,nextDistance);
    }
  }
  search([],transfers,depot,0);

  // Insert van deliveries and pickup handoffs after their parcels' source shops.
  const vanDrops=[
    ...destinations(overflow).map(node=>({
      node,label:t('Delivering by van', 'Zustellung per Lieferwagen'),
      parcels:overflow.filter(parcel=>parcel.id===node),
    })),
    ...pickups,
  ];
  const stops=bestOrder;
  for (const {node,label,parcels:batch,kind} of vanDrops) {
    const sourceShops=batch.map(parcel=>stops.indexOf(shops.get(sourceHub.get(parcel).shopNode)));
    const earliest=Math.max(...sourceShops)+1;
    let position=earliest;
    let extra=Infinity;
    for (let index=earliest;index<=stops.length;index++) {
      const before=stops[index-1]?.node ?? depot;
      const after=stops[index]?.node ?? depot;
      const detour=leg(before,node)+leg(node,after)-leg(before,after);
      if (detour<extra) {
        extra=detour;
        position=index;
      }
    }
    stops.splice(position,0,{node,label,kind,seconds:stopSeconds,returns:batch.filter(parcel=>parcel.returnPickup).length});
  }
  const order=stops.length?[depot,...stops.map(stop=>stop.node),depot]:[depot];
  const feeder={stops,route:routeFromOrder(order,trees)};
  let seconds=0;
  for (const [index,stop] of feeder.stops.entries()) {
    seconds+=leg(feeder.route.order[index],stop.node)/pace+stop.seconds;
    seconds+=returnSeconds*(stop.returns ?? 0);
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
        stops.push({label:t('Reloading at ', "Nachladen am Standort ")+hub.shortName,seconds:transferSeconds});
      }
      const batch=sorted.slice(start,start+bikeCapacity);
      if (batch.some(parcel=>parcel.id===hub.node)) {
        order.push(hub.node);
        stops.push({label:t('Handing over at ', "Übergabe am Standort ")+hub.shortName,seconds:20,returns:returnsAt(batch,hub.node)});
      }
      for (const node of drops(hub.node,batch)) {
        order.push(node);
        stops.push({label:t('Delivering by cargo e-bike', "Zustellung per E-Lastenrad"),seconds:20,returns:returnsAt(batch,node)});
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
  return {active,feeder,bikes,direct,overflow:overflow.length,bikeParcels:parcels.length-overflow.length-pickupParcels.size};
}

export function microhubImpact(plan, {fuel,cost,bikeRate,handling,hubFee,fee}, extraCarKm=0) {
  const km=routes=>routes.reduce((sum,route)=>sum+route.meters/1000,0);
  const row=(name,van,bike,extra,car=0)=>({
    name,van,bike,car,fuel:van*fuel+car*.06,emissions:van*fuel*2.68+bike*.02*.344+car*.06*2.31,
    euros:van*cost+bike*bikeRate+extra+car*.35,
  });
  return [
    row(t('Separate vans', "Getrennte Lieferwagen"),km(plan.direct),0,0),
    row(t('Coordinator + e-bikes', "Zubringer und E-Lastenräder"),km([plan.feeder.route]),km(plan.bikes.map(bike=>bike.route)),
      plan.bikes.length*hubFee+plan.bikeParcels*handling+fee,extraCarKm),
  ];
}
