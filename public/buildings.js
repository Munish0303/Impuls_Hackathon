const cellSize = 0.008;
const cell = value => Math.floor(value / cellSize);
const key = (x,y) => x + ':' + y;

export function indexBuildings(footprints) {
  const index = new Map();
  for (const [meters,ring] of footprints) {
    const [lon,lat] = ring[0];
    const id = key(cell(lon),cell(lat));
    if (!index.has(id)) index.set(id,[]);
    index.get(id).push({meters,ring,lon,lat});
  }
  return index;
}

export function paintBuildings(context, project, index, width, height, verticalScale, zoom) {
  if (zoom < 4) return;
  const [west,north] = project.invert([-35,-35]);
  const [east,south] = project.invert([width+35,height+65]);
  const visible = [];
  for (let x=cell(west);x<=cell(east);x++) {
    for (let y=cell(south);y<=cell(north);y++) {
      for (const building of index.get(key(x,y)) || []) {
        if (building.lon>=west && building.lon<=east && building.lat>=south && building.lat<=north) {
          visible.push(building);
        }
      }
    }
  }
  visible.sort((a,b)=>b.lat-a.lat);
  const shape = points => {
    context.beginPath();
    points.forEach(([x,y],i)=>{if(i) context.lineTo(x,y);else context.moveTo(x,y);});
    context.closePath();
    context.fill();
  };
  for (const {meters,ring} of visible) {
    const base=ring.map(project);
    const rise=Math.max(.4,Math.min(meters*verticalScale,110));
    const roof=base.map(([x,y])=>[x,y-rise]);
    if (zoom >= 9) {
      for (let i=0;i<base.length;i++) {
        const next=(i+1)%base.length;
        const [ax,ay]=base[i], [bx,by]=base[next];
        context.fillStyle=Math.abs(ax-bx)>Math.abs(ay-by)?'#9b9d91':'#b0a697';
        shape([base[i],base[next],roof[next],roof[i]]);
      }
    }
    context.fillStyle='#d8c6b3';
    shape(roof);
    if (zoom >= 14) {
      context.strokeStyle='#948b7c';
      context.lineWidth=.55;
      context.stroke();
    }
  }
}
