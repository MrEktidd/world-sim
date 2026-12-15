import {wrap,toUV} from '../geo.js';
import {toGeographic} from '../river-model.js';
import {buildCellIndex,cellCandidates} from '../world/cell-index.js';

const cache=new WeakMap();
const radians=Math.PI/180;
export function waterways(surface){
 if(cache.has(surface))return cache.get(surface);
 const segments=[],bounds=[];
 const radius=surface.planet?.radiusKm||6371;
 for(const river of surface.routedRivers??surface.riverModel??[]){
  const flow=Math.max(1,Number(river.properties?.discharge)||60);
  const widthKm=Math.min(.9,.035*(flow/10)**.42)*(river.widthScale??1);
  const nodes=river.nodes.map(toGeographic);
  for(let i=1;i<nodes.length;i++){
   const [lon,lat]=nodes[i-1],end=nodes[i],dx=wrap(end[0]-lon),dy=end[1]-lat;
   const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/.25));
   for(let k=0;k<steps;k++){
    const a=[wrap(lon+dx*k/steps),lat+dy*k/steps],b=[a[0]+dx/steps,a[1]+dy/steps];
    const cos=Math.max(.01,Math.cos((a[1]+b[1])/2*radians));
    const pad=widthKm/(2*radius*radians),lengthKm=Math.hypot((b[0]-a[0])*cos,b[1]-a[1])*radius*radians;
    bounds.push(Math.min(a[0],b[0])-pad/cos,Math.min(a[1],b[1])-pad,
     Math.max(a[0],b[0])+pad/cos,Math.max(a[1],b[1])+pad);
    segments.push({a,b,cos,widthKm,lengthKm,flow,riverId:river.id});
   }
  }
 }
 const result={segments,index:segments.length?buildCellIndex(Float64Array.from(bounds)):null};
 cache.set(surface,result);
 return result;
}
export function riverAt(surface,lon,lat){
 const {segments,index}=waterways(surface);
 if(!index)return null;
 const radius=surface.planet?.radiusKm||6371;
 for(const i of cellCandidates(index,lon,lat)){
  const s=segments[i],x=wrap(lon-s.a[0])*s.cos,y=lat-s.a[1];
  const dx=(s.b[0]-s.a[0])*s.cos,dy=s.b[1]-s.a[1],length=dx*dx+dy*dy;
  const t=length?Math.min(1,Math.max(0,(x*dx+y*dy)/length)):0;
  if(Math.hypot(x-t*dx,y-t*dy)*radius*radians<=s.widthKm/2)return s;
 }
 return null;
}
export function waterHabitat(surface,lon,lat,cell){
 if(cell.type===2)return 'lake';
 if(cell.type===1)return riverAt(surface,lon,lat)?'river':'land';
 // Sample a small physical neighborhood to distinguish coastal shelf habitat.
 const reach=50/((surface.planet?.radiusKm||6371)*radians);
 const dx=reach/Math.max(.08,Math.cos(lat*radians));
 const {width,height,data}=surface;
 function dry(x,y){
  const [u,v]=toUV(x,y);
  return data[(Math.min(height-1,Math.floor(v*height))*width+Math.floor(u*width))*4+2]===1;
 }
 return dry(lon-dx,lat)||dry(lon+dx,lat)||dry(lon,lat-reach)||dry(lon,lat+reach)?'coast':'ocean';
}


// Enumerate only index buckets intersecting a catchment's spherical bounds.
export function riversNear(surface,center,km){
 const {index,segments}=waterways(surface);
 if(!index)return [];
 const angle=Math.min(Math.PI,km/((surface.planet?.radiusKm||6371)));
 const dy=angle/radians;
 const dx=Math.abs(center.lat)+dy>=90?180:Math.asin(Math.min(1,Math.sin(angle)/Math.cos(center.lat*radians)))/radians;
 const step=4,ids=new Set(),west=center.lon-dx,east=center.lon+dx;
 const south=Math.max(-90,center.lat-dy),north=Math.min(90,center.lat+dy);
 for(let y=Math.floor((south+90)/step);y<=Math.floor((north+90)/step);y++){
  for(let x=Math.floor((west+180)/step);x<=Math.floor((east+180)/step);x++){
   for(const id of cellCandidates(index,x*step-178,Math.min(90,y*step-88)))ids.add(id);
  }
 }
 return [...ids].sort((a,b)=>a-b).map(id=>segments[id]);
}
