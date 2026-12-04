// Index edges by latitude so point checks stay cheap when building the road graph.
export function cityBoundary(features) {
  const resolution=400;
  const band=latitude=>Math.floor(latitude*resolution);
  const bounds=[Infinity,Infinity,-Infinity,-Infinity];
  const districts=features.map(({geometry})=>{
    const edges=new Map();
    for (const ring of geometry.coordinates) {
      for (let i=1;i<ring.length;i++) {
        const [ax,ay]=ring[i-1], [bx,by]=ring[i];
        bounds[0]=Math.min(bounds[0],ax,bx);
        bounds[1]=Math.min(bounds[1],ay,by);
        bounds[2]=Math.max(bounds[2],ax,bx);
        bounds[3]=Math.max(bounds[3],ay,by);
        if (ay===by) continue;
        const edge=[ax,ay,bx,by];
        for(let row=band(Math.min(ay,by));row<=band(Math.max(ay,by));row++){
          if(!edges.has(row)) edges.set(row,[]);
          edges.get(row).push(edge);
        }
      }
    }
    return edges;
  });
  return {
    bounds,
    contains([lon,lat]){
      if(lon<bounds[0]||lon>bounds[2]||lat<bounds[1]||lat>bounds[3])return false;
      const row=band(lat);
      return districts.some(edges=>{
        let inside=false;
        for(const [ax,ay,bx,by] of edges.get(row)||[]){
          if((ay>lat)!==(by>lat) && lon<ax+(lat-ay)*(bx-ax)/(by-ay)) inside=!inside;
        }
        return inside;
      });
    }
  };
}
