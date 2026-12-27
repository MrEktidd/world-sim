import {placementTerrain} from './geographic-terrain.js';
import {cellRings} from './cell-data.js';
import {destination,distanceM,localChart,validPosition} from './operating-region.js';
import {sample,wrap} from '../geo.js';
import {lakeAt} from './hydrology.js';
import {riverAt,riversNear} from '../resources/waterways.js';

const radians=Math.PI/180;
// Simulated width, not map-pixel width. Oblique approaches must fit
// the same effective ford width, and shallow angles do not count.
const fordWidthM=85, fordEffortM=900;
const bound=(n,min,max)=>Math.min(max,Math.max(min,n));

class Queue {
 items=[];
 add(entry){
  const a=this.items;let i=a.length;
  while(i){const parent=(i-1)>>1;if(a[parent].score<=entry.score)break;a[i]=a[parent];i=parent;}
  a[i]=entry;
 }
 get size(){return this.items.length;}
 take(){
  const a=this.items,first=a[0],last=a.pop();
  if(a.length){let i=0;
   while(2*i+1<a.length){
    let child=2*i+1;if(child+1<a.length&&a[child+1].score<a[child].score)child++;
    if(a[child].score>=last.score)break;
    a[i]=a[child];i=child;
   }
   a[i]=last;
  }
  return first;
 }
}

function join(a,b){
 return {points:[...a.points,...b.points.slice(1)],distanceM:a.distanceM+b.distanceM,effortM:a.effortM+b.effortM,
  crossings:a.crossings+b.crossings,crossingEffortM:a.crossingEffortM+b.crossingEffortM};
}

function search(world,from,to,budget,maxDistanceM=Infinity,{refine=false,verifyPoints=null}={}){
 const {cells,radius}=world,{data,placementSurface:surface}=cells;
 const nodes=new Map(),anchors=new Map(),edges=new Map(),adjacency=new Map();
 const neighbors=row=>{
  if(!adjacency.has(row))adjacency.set(row,new Set(Array.from(cells.neighbors(row)??[],other=>cells.row(other)).filter(other=>other>=0&&data.kinds[other]===1)));
  return adjacency.get(row);
 };
 // A diagonal across the corner of four dry cells is safe; two isolated
 // polygons touching at a single point (or a water pinch) are not.
 const connected=(a,b)=>a===b||neighbors(a).has(b)||
  [...neighbors(a)].filter(row=>neighbors(b).has(row)).length>=2;
 const dry=(point,row=cells.pick(...point))=>row>=0&&placementTerrain(cells,point,row).terrain==='land';
 const startRow=cells.pick(...from),endRow=cells.pick(...to);
 if(distanceM(from,to,radius)>maxDistanceM||!dry(from,startRow)||!dry(to,endRow))return null;
 const terrain=(p,row)=>{
  const found=surface?sample(surface,...p):null;
  return {height:found?.height??cells.value(row,'elevation')??20,wet:(found?.biome??cells.value(row,'biome'))===12};
 };
 const step=surface?bound(Math.PI*radius*1000/Math.max(surface.height,surface.width/2)/2,30,150):150;
 function fordGround(p,row){
  if(row<0||data.kinds[row]!==1||lakeAt(cells.hydrology,...p))return false;
  const tile=sample(surface,...p);
  return tile.type===1&&tile.biome!==11&&tile.height<95;
 }
 function segment(a,b,rowA,rowB,{multi=false,floor=0}={}){
  const distance=distanceM(a,b,radius),chart=localChart(a,radius),end=chart.project(b);
  if(!end||budget.samples<=floor)return null;
  const allowed=row=>row>=0&&data.kinds[row]===1&&(multi||row===rowA||row===rowB);
  const n=Math.max(2,Math.ceil(distance/step));
  if(n+1>budget.samples-floor)return null;
  const fords=[];
  // Sampling alone can miss a channel. Inspect centerline crossings so
  // even an unsampled crossing has a cost or blocks this edge.
  if(surface&&distance>0){
   const [lon,lat]=chart.unproject(end.map(x=>x/2));
   const length=Math.hypot(...end),side=p=>(end[0]*p[1]-end[1]*p[0])/length;
   const along=p=>(end[0]*p[0]+end[1]*p[1])/length;
   for(const river of riversNear(surface,{lon,lat},distance/2000+.5)){
    const r=chart.project(river.a),s=chart.project(river.b);
    if(!r||!s)continue;
    const x=side(r),y=side(s),first=along(r),last=along(s);
    if(x===0&&y===0&&Math.max(first,last)>=0&&Math.min(first,last)<=length)return null;
    if(x*y>0||x===y)continue;
    const cross=first+(last-first)*x/(x-y);
    if(cross<0||cross>length)continue;
    const sine=Math.abs(y-x)/Math.hypot(s[0]-r[0],s[1]-r[1]);
    const width=river.widthKm*1000/sine;
    if(sine<.5||!(width>0&&width<=fordWidthM))return null;
    if(!fords.some(ford=>ford.id===river.riverId&&Math.abs(ford.cross-cross)<.5))
     fords.push({id:river.riverId,cross,width});
   }
   for(const ford of fords){
    // Check the ford and both approaches independently of normal samples.
    // A channel overlapping a bay/lake isn't a land crossing.
    for(const along of [ford.cross-ford.width/2-3,ford.cross,ford.cross+ford.width/2+3]){
     if(along<0||along>length)return null;
     const point=chart.unproject(end.map(x=>x*along/length)),row=cells.pick(...point);
     if(!allowed(row)||!fordGround(point,row))return null;
     if(along!==ford.cross&&!dry(point,row))return null;
    }
   }
  }
  const crossings=fords.length,crossingEffortM=crossings*fordEffortM;
  let last,lastRow,effortM=crossingEffortM;
  const length=Math.hypot(...end);
  for(let i=0;i<=n;i++){
   budget.samples--;
   const point=i===0?a:i===n?b:chart.unproject(end.map(x=>x*i/n));
   const row=cells.pick(...point);
   if(!allowed(row)||multi&&lastRow!==undefined&&!connected(lastRow,row))return null;
   lastRow=row;
   if(!dry(point,row)){
    if(!surface||!fords.length||!fordGround(point,row))return null;
    const river=riverAt(surface,...point);
    if(!river||!fords.some(ford=>ford.id===river.riverId&&Math.abs(ford.cross-length*i/n)<=ford.width/2+3))return null;
   }
   const now=terrain(point,row);
   if(last)effortM+=distance/n*(1+.8*bound((Math.max(last.height,now.height)-35)/35,0,2)+(.5*(now.wet||last.wet)))
      +28*Math.abs(now.height-last.height);
   last=now;
  }
  return {points:[a,b],distanceM:distance,effortM,crossings,crossingEffortM};
 }

 function anchor(row){
  if(anchors.has(row))return anchors.get(row);
  const c=Array.from(data.centers.subarray(row*2,row*2+2));
  if(!c.every(Number.isFinite)){
   const [w,s,e,n]=data.bounds.subarray(row*4,row*4+4);
   c[0]=wrap((w+e)/2);c[1]=(s+n)/2;
  }
  let position=cells.pick(...c)===row&&dry(c,row)?c:null;
  if(!position){
   const [w,s,e,n]=data.bounds.subarray(row*4,row*4+4);
   outer: for(const y of [.5,.25,.75,.1,.9])for(const x of [.5,.25,.75,.1,.9]){
    const p=[wrap(w+(e-w)*x),s+(n-s)*y];
    if(cells.pick(...p)===row&&dry(p,row)){position=p;break outer;}
   }
  }
  anchors.set(row,position);return position;
 }

 // Shared-edge portals offer land approaches when the center-to-center line
 // crosses an inlet or clips a third polygon.
 function portals(rowA,rowB){
  if(!data.cellRings)return [];
  const a=cellRings(data,rowA)[0],b=cellRings(data,rowB)[0];
  if(!a||!b)return [];
  const key=(x,y)=>wrap(x)+','+y,starts=new Set(),out=[];
  for(let i=0;i<b.length;i+=2){
   const j=(i+2)%b.length;
   const x=key(b[i],b[i+1]),y=key(b[j],b[j+1]);starts.add(x+'|'+y);starts.add(y+'|'+x);
  }
  for(let i=0;i<a.length;i+=2){
   const j=(i+2)%a.length;
   if(!starts.has(key(a[i],a[i+1])+'|'+key(a[j],a[j+1])))continue;
   for(const f of [.5,.25,.75])out.push([wrap(a[i]+f*wrap(a[j]-a[i])),a[i+1]+f*(a[j+1]-a[i+1])]);
  }
  return out;
 }

 function edge(a,b,rowA,rowB){
  const direct=segment(a,b,rowA,rowB);
  if(direct)return direct;
  let best=null;
  const via=p=>{
   const first=segment(a,p,rowA,rowB);
   if(!first)return;
   const last=segment(p,b,rowA,rowB);
   if(!last)return;
   const result=join(first,last);
   if(!best||result.effortM<best.effortM)best=result;
  };
  if(rowA!==rowB)for(const p of portals(rowA,rowB))via(p);
  else {
   const chart=localChart(a,radius),end=chart.project(b);
   if(end){
    const mid=chart.unproject(end.map(x=>x/2)),d=distanceM(a,b,radius);
    // An entire bay or lake can occupy part of a single coarse cell.
    for(const f of [.25,.55,1,1.65]){
     for(let i=0;i<8;i++)via(destination(mid,d*f,i*radians*45,radius));
     if(best)break;
    }
   }
  }
  return best;
 }

 // A separate bounded refinement is only used for newly surveyed domestic
 // routes. The A* search remains the fallback and all shortcuts are checked
 // by the identical terrain, ford, and effort evaluator across multiple cells.
 function checked(a,b,floor){
  return segment(a,b,cells.pick(...a),cells.pick(...b),{multi:true,floor});
 }
 function refineLegs(legs){
  if(!refine||legs.length<2)return legs;
  const initial=budget.samples,floor=Math.max(0,initial-Math.min(12000,Math.floor(initial*.2)));
  let attempts=0;
  const result=[];
  for(let i=0;i<legs.length;){
   let replacement=null,next=i+1;
   for(let j=Math.min(legs.length-1,i+11);j>i&&attempts<48&&budget.samples>floor;j--){
    const a=legs[i].points[0],b=legs[j].points.at(-1);
    const original=legs.slice(i,j+1).reduce(join);
    const acceptable=leg=>leg&&leg.distanceM<=original.distanceM+.001&&leg.effortM<=original.effortM+.001;
    attempts++;
    const direct=checked(a,b,floor);
    if(acceptable(direct))replacement=direct;
    // Try two gently varied routes through lower-cost terrain when the
    // shortest arc is obstructed or costly. No random jitter or fake bends.
    if(!replacement||direct.effortM>direct.distanceM*1.15){
     const chart=localChart(a,radius),end=chart.project(b),length=end&&Math.hypot(...end);
     if(length)for(const amount of [.10,-.10,.22,-.22]){
      if(attempts+2>48||budget.samples<=floor)break;
      attempts++;
      const mid=chart.unproject([end[0]/2-end[1]*amount,end[1]/2+end[0]*amount]);
      const first=checked(a,mid,floor);
      if(!first)continue;
      attempts++;
      const last=checked(mid,b,floor);
      const bend=last&&join(first,last);
      if(acceptable(bend)&&(!replacement||bend.effortM<replacement.effortM))replacement=bend;
     }
    }
    if(replacement){next=j+1;break;}
   }
   result.push(replacement??legs[i]);i=next;
  }
  return result;
 }
 if(verifyPoints){
  // Linear accumulation avoids repeatedly copying a long inherited route.
  const result={points:verifyPoints,distanceM:0,effortM:0,crossings:0,crossingEffortM:0};
  for(let i=1;i<verifyPoints.length;i++){
   const leg=checked(verifyPoints[i-1],verifyPoints[i],0);
   if(!leg)return null;
   result.distanceM+=leg.distanceM;result.effortM+=leg.effortM;
   result.crossings+=leg.crossings;result.crossingEffortM+=leg.crossingEffortM;
   if(result.distanceM>maxDistanceM+1e-7)return null;
  }
  return result;
 }

 // Endpoints are distinct graph nodes even if they're within one cell.
 const START=-1,END=-2,queue=new Queue();
 nodes.set(START,{cost:0,distance:0,path:null});queue.add({id:START,cost:0,score:distanceM(from,to,radius)});
 const rowOf=id=>id===START?startRow:id===END?endRow:id;
 const pointOf=id=>id===START?from:id===END?to:anchor(id);
 while(queue.size&&budget.nodes>0&&budget.samples>0){
  const {id,cost}=queue.take(),current=nodes.get(id);
  if(current.cost!==cost)continue;
  budget.nodes--;
  if(id===END){
   const legs=[];
   for(let u=END;u!==START;){const node=nodes.get(u);legs.push(node.path);u=node.previous;}
   const points=[];let distanceM=0,effortM=0,crossings=0,crossingEffortM=0;
   for(const leg of refineLegs(legs.reverse())){
    points.push(...(points.length?leg.points.slice(1):leg.points));
    distanceM+=leg.distanceM;effortM+=leg.effortM;crossings+=leg.crossings;crossingEffortM+=leg.crossingEffortM;
   }
   return distanceM<=maxDistanceM+1e-7?{points,distanceM,effortM,crossings,crossingEffortM}:null;
  }
  const row=rowOf(id);
  const adjacent=Array.from(cells.neighbors(row)??[],other=>cells.row(other))
   .filter(other=>other>=0&&data.kinds[other]===1).sort((a,b)=>a-b);
  const next=adjacent.includes(endRow)||row===endRow?[END,...adjacent]:adjacent;
  if(id===START&&row!==endRow)next.push(row);
  for(const neighbor of next){
   if(neighbor===id)continue;
   const point=pointOf(neighbor);
   if(!point)continue;
   const remaining=distanceM(point,to,radius);
   if(maxDistanceM!==Infinity&&distanceM(from,point,radius)+remaining>maxDistanceM+1e-7)continue;
   const key=[Math.min(id,neighbor),Math.max(id,neighbor)].join(':');
   if(!edges.has(key))edges.set(key,edge(pointOf(Math.min(id,neighbor)),pointOf(Math.max(id,neighbor)),rowOf(Math.min(id,neighbor)),rowOf(Math.max(id,neighbor))));
   const forward=edges.get(key);
   if(!forward)continue;
   const path=id<neighbor?forward:{...forward,points:[...forward.points].reverse()};
   const total=cost+path.effortM,distance=current.distance+path.distanceM;
   if(distance+remaining>maxDistanceM+1e-7)continue;
   if(total>=(nodes.get(neighbor)?.cost??Infinity))continue;
   nodes.set(neighbor,{previous:id,path,cost:total,distance});
   queue.add({id:neighbor,cost:total,score:total+remaining});
  }
 }
 return null;
}

/** Independent of the clock; compute only at confirmation, preview or geometry change. */
export function landTrail(world,from,to,{waypoint=null,maxNodes=12000,maxSamples=180000,maxDistanceM=Infinity,refine=false}={}){
 if(!world?.cells?.data||!Number.isFinite(world.radius)||world.radius<=0||
    !validPosition(from)||!validPosition(to)||(waypoint!==null&&!validPosition(waypoint)))return null;
 const budget={nodes:bound(Math.floor(maxNodes)||0,0,25000),samples:bound(Math.floor(maxSamples)||0,0,180000)};
 if(!waypoint)return search(world,from,to,budget,maxDistanceM,{refine});
 const first=search(world,from,waypoint,budget,maxDistanceM,{refine});
 if(!first)return null;
 const second=search(world,waypoint,to,budget,maxDistanceM-first.distanceM,{refine});
 return second?join(first,second):null;
}

// Canonical direction makes reciprocal cargo routes share the same physical
// corridor (including a player-selected waypoint). Other simulation paths
// retain their original solver and costs.
export function supplyTrail(world,from,to,options={}){
 if(!validPosition(from)||!validPosition(to))return null;
 const reverse=from[0]>to[0]||from[0]===to[0]&&from[1]>to[1];
 const trail=landTrail(world,reverse?to:from,reverse?from:to,{...options,refine:true});
 return trail&&reverse?{...trail,points:trail.points.toReversed()}:trail;
}

// A previously established corridor remains the same physical road even
// when its last cargo route was removed. Revalidate its exact saved geometry.
export function verifySupplyTrail(world,points,{maxSamples=180000,maxDistanceM=Infinity}={}){
 if(!world?.cells?.data||!Number.isFinite(world.radius)||world.radius<=0||
    !Array.isArray(points)||points.length<2||!points.every(validPosition))return null;
 const budget={nodes:0,samples:bound(Math.floor(maxSamples)||0,0,180000)};
 return search(world,points[0],points.at(-1),budget,maxDistanceM,{verifyPoints:points});
}

// Ownership checks must inspect the entire surveyed route rather than only
// its (now sparse) waypoints. Cache geography, never ownership, so a later
// territorial change still immediately affects road authorization.
const trailCellCache=new WeakMap();
export function trailCellIds(world,points){
 if(!world?.cells?.data||!Array.isArray(points)||points.length<2||!points.every(validPosition))return null;
 const {cells,radius}=world,surface=cells.placementSurface;
 const previous=trailCellCache.get(points);
 if(previous?.cells===cells&&previous.surface===surface&&previous.radius===radius)return previous.ids;
 const step=surface?bound(Math.PI*radius*1000/Math.max(surface.height,surface.width/2)/2,30,150):150;
 const ids=new Set();let budget=180000;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],chart=localChart(a,radius),end=chart.project(b);
  const n=Math.max(2,Math.ceil(distanceM(a,b,radius)/step));
  if(!end||n+1>budget)return null;
  budget-=n+1;
  for(let j=0;j<=n;j++){
   const point=j===0?a:j===n?b:chart.unproject(end.map(x=>x*j/n));
   const row=cells.pick(...point);
   if(row<0||cells.data.kinds[row]!==1)return null;
   ids.add(cells.data.ids[row]);
  }
 }
 const result=Object.freeze([...ids]);trailCellCache.set(points,{cells,surface,radius,ids:result});return result;
}
