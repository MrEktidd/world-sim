import {RIVER_W,RIVER_H} from './river-geometry.js';

export const STAGE_SCALE=1_000_000;
const wrap=(x,width)=>((x%width)+width)%width;
const deltaX=(x,y)=>wrap(x-y+RIVER_W/2,RIVER_W)-RIVER_W/2;
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const orthogonal=[[-1,0],[1,0],[0,-1],[0,1]];
const neighbours=[...orthogonal,[-1,-1],[1,-1],[-1,1],[1,1]];
const minLakeDepth=20; // In stage units. Keeps numeric flats from becoming lakes.

class FloodQueue {
 constructor(){this.items=[];}
 static before(a,b){return a.level<b.level||a.level===b.level&&(a.rise<b.rise||a.rise===b.rise&&a.cost<b.cost);}
 push(item){
  const q=this.items;let i=q.length;q.push(item);
  while(i){const parent=(i-1)>>1;if(!FloodQueue.before(item,q[parent]))break;q[i]=q[parent];i=parent;}
  q[i]=item;
 }
 pop(){
  const q=this.items,first=q[0],last=q.pop();
  if(q.length){
   let i=0;
   while(i*2+1<q.length){
    let child=i*2+1;
    if(child+1<q.length&&FloodQueue.before(q[child+1],q[child]))child++;
    if(!FloodQueue.before(q[child],last))break;
    q[i]=q[child];i=child;
   }
   q[i]=last;
  }
  return first;
 }
}

// Priority flood working inland from an outlet. The first criterion is the
// lowest spill elevation, followed by the smallest total uphill climb and
// proximity to the supplied route. Each receiver is settled first.
export function floodDrainage({width:w,height:h,levels,kind,guide},outlets,stop=-1){
 const n=w*h,stage=new Int32Array(n).fill(2147483647),receiver=new Int32Array(n).fill(-1);
 const rise=new Float64Array(n).fill(Infinity),cost=new Float64Array(n).fill(Infinity),done=new Uint8Array(n);
 const queue=new FloodQueue();
 const offer=(i,level,climb,length,down)=>{
  const oldLevel=stage[i];
  if(level>oldLevel||level===oldLevel&&(climb>rise[i]||climb===rise[i]&&length>=cost[i]))return;
  stage[i]=level;rise[i]=climb;cost[i]=length;receiver[i]=down;
  queue.push({i,level,rise:climb,cost:length});
 };
 for(const {i,level=levels[i],cost:distance=0} of outlets)offer(i,level,0,distance,-1);
 while(queue.items.length){
  const {i,level,rise:climb,cost:length}=queue.pop();
  if(done[i])continue;
  done[i]=1;if(i===stop)break;
  const x=i%w,y=Math.floor(i/w);
  for(const [dx,dy] of neighbours){
   const xx=x+dx,yy=y+dy,j=yy*w+xx;
   if(xx<0||xx>=w||yy<0||yy>=h||done[j]||kind[j]!==1&&j!==stop)continue;
   let saddle=Math.max(level,levels[j]);
   if(dx&&dy){
    const a=i+dx,b=i+dy;
    // A diagonal can pass a real corner saddle, but never jump between
    // two cells that are higher than the computed spill level.
    const side=Math.min(kind[a]===1?levels[a]:Infinity,kind[b]===1?levels[b]:Infinity);
    if(!Number.isFinite(side))continue;
    saddle=Math.max(saddle,side);
   }
   offer(j,saddle,climb+Math.max(0,levels[i]-levels[j]),length+(dx&&dy?1.4142:1)*(1+(guide?.[j]??0)*.12),i);
  }
 }
 return {stage,receiver,done};
}
function trace(flood,start){
 if(!flood.done[start])return [];
 const path=[];
 for(let i=start;i>=0;i=flood.receiver[i])path.push({i,level:flood.stage[i]});
 return path;
}
function rasterPoint(surface,x,y){
 const row=clamp(Math.floor(y/RIVER_H*surface.height),0,surface.height-1);
 const col=Math.floor(wrap(x,RIVER_W)/RIVER_W*surface.width);
 return surface.data[(row*surface.width+col)*4+2];
}
function makePlan(river,radius,join,budget){
 const points=[];
 let length=0;
 for(const point of river.nodes){
  const prev=points.at(-1);
  const next=prev?[prev[0]+deltaX(point[0],prev[0]),point[1]]:[...point];
  if(prev)length+=Math.hypot(next[0]-prev[0],next[1]-prev[1]);
  points.push(next);
 }
 if(length<1e-6)return null;
 if(join){
  const last=points.at(-1);
  points.push([last[0]+deltaX(join.point[0],last[0]),join.point[1]]);
 }
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
 for(const [x,y] of points){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
 const metric=Math.max(.12,Math.sin(Math.PI*(top+bottom)*.5/RIVER_H));
 const metres=radius*2*Math.PI/RIVER_W;
 const step=clamp(length*metres/160,230,1500)/metres;
 const margin=Math.max(step*5,Math.min(2.5,length*.23));
 left-=margin/metric;right+=margin/metric;top=Math.max(0,top-margin);bottom=Math.min(RIVER_H,bottom+margin);
 const cap=Math.min(budget,6600,1000+river.nodes.length*30);
 const spacing=Math.max(step,Math.sqrt((right-left)*(bottom-top)*metric/cap),Math.max((right-left)*metric,bottom-top)/136);
 const width=Math.max(3,Math.min(144,Math.ceil((right-left)*metric/spacing))),height=Math.max(3,Math.min(144,Math.ceil((bottom-top)/spacing)));
 const dx=(right-left)/width,dy=(bottom-top)/height;
 const position=i=>[left+(i%width+.5)*dx,top+(Math.floor(i/width)+.5)*dy];
 const cell=([x,y])=>clamp(Math.floor((y-top)/dy),0,height-1)*width+clamp(Math.floor((x-left)/dx),0,width-1);
 const size=width*height,guide=new Uint16Array(size).fill(144);
 for(let i=1;i<points.length;i++){
  const [x,y]=points[i-1],[u,v]=points[i],steps=Math.max(1,Math.ceil(Math.max(Math.abs(u-x)/dx,Math.abs(v-y)/dy)*2));
  for(let k=0;k<=steps;k++)guide[cell([x+(u-x)*k/steps,y+(v-y)*k/steps])]=0;
 }
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*width+x;
  if(y)guide[i]=Math.min(guide[i],guide[i-width]+1);
  if(x)guide[i]=Math.min(guide[i],guide[i-1]+1);
 }
 for(let y=height-1;y>=0;y--)for(let x=width-1;x>=0;x--){
  const i=y*width+x;
  if(y<height-1)guide[i]=Math.min(guide[i],guide[i+width]+1);
  if(x<width-1)guide[i]=Math.min(guide[i],guide[i+1]+1);
 }
 return {river,points,width,height,dx,dy,size,position,cell,guide};
}

function closestLand(grid,from){
 if(grid.kind[from]===1)return from;
 const w=grid.width,h=grid.height,x=from%w,y=Math.floor(from/w);
 let chosen=from,best=Infinity;
 for(let j=Math.max(0,y-4);j<=Math.min(h-1,y+4);j++)for(let i=Math.max(0,x-4);i<=Math.min(w-1,x+4);i++){
  const k=j*w+i,d=(i-x)**2+(j-y)**2;
  if(grid.kind[k]===1&&d<best){best=d;chosen=k;}
 }
 return chosen;
}

function summarizeBasin({position,dx,dy},queue,tail,level){
 let meanX=0,meanY=0,xx=0,xy=0,yy=0;
 for(let j=0;j<tail;j++){
  const [x,y]=position(queue[j]);
  meanX+=x;meanY+=y;xx+=x*x;xy+=x*y;yy+=y*y;
 }
 meanX/=tail;meanY/=tail;
 const cosLat=Math.cos((.5-meanY/RIVER_H)*Math.PI);
 const eastVariance=Math.max(0,xx/tail-meanX**2)*cosLat**2;
 const northVariance=Math.max(0,yy/tail-meanY**2);
 const covariance=-(xy/tail-meanX*meanY)*cosLat;
 const split=Math.hypot(eastVariance-northVariance,2*covariance);
 const major=eastVariance+northVariance+split,minor=eastVariance+northVariance-split;
 const aspect=clamp(Math.sqrt(Math.max(0,minor)/Math.max(.000001,major)),.35,1);
 const angle=(Math.atan2(2*covariance,eastVariance-northVariance)*.5+2*Math.PI)%(2*Math.PI);
 // A bent or crescent-shaped basin can have a centroid on its own bank.
 let x=meanX,y=meanY,closest=Infinity;
 for(let j=0;j<tail;j++){
  const [px,py]=position(queue[j]);
  const distance=((px-meanX)*cosLat)**2+(py-meanY)**2;
  if(distance<closest){x=px;y=py;closest=distance;}
 }
 return {x,y,area:tail*dx*dy,level:level/STAGE_SCALE,aspect,angle};
}

function collectPools(grid,path,emitPools,emitBasins){
 const {width:w,height:h,kind,levels,position,dx,dy}=grid;
 const claimed=new Int32Array(w*h),queue=new Int32Array(w*h),collar=emitPools?new Int32Array(w*h):null,pools=[],basins=[];
 let count=0,clipped=false;
 const corner=(col,row)=>{
  let sum=0,count=0;
  for(let y=row-1;y<=row;y++)for(let x=col-1;x<=col;x++){
   if(x<0||x>=w||y<0||y>=h)continue;
   const i=y*w+x;
   if(kind[i]===1){sum+=levels[i];count++;}
  }
  return count?sum/count:STAGE_SCALE;
 };
 const poolCell=(at,level,bank=false)=>{
  const col=at%w,row=Math.floor(at/w),[x,y]=position(at);
  return {x,y,dx,dy,level,bank,corners:[corner(col,row),corner(col+1,row),corner(col,row+1),corner(col+1,row+1)]};
 };
 // Process the highest spill first so overlapping filled depressions merge.
 for(const {i,level} of path.slice().sort((a,b)=>b.level-a.level)){
  if(kind[i]!==1||level-levels[i]<minLakeDepth||claimed[i]>=level)continue;
  let tail=1,head=0,open=false;
  queue[0]=i;claimed[i]=level;
  while(head<tail){
   const k=queue[head++],x=k%w,y=Math.floor(k/w);
   if(x===0||x===w-1||y===0||y===h-1)open=true;
   for(const [xx,yy] of orthogonal){
    if(x+xx<0||x+xx>=w||y+yy<0||y+yy>=h)continue;
    const j=k+xx+yy*w;
    if(kind[j]!==1||levels[j]>=level||claimed[j]>=level)continue;
    claimed[j]=level;queue[tail++]=j;
   }
  }
  // An open edge is a clipped catchment rather than evidence of a lake.
  if(open){clipped=true;continue;}
  if(tail<2)continue;
  count++;
  if(emitBasins)basins.push(summarizeBasin(grid,queue,tail,level));
  if(!emitPools)continue;
  const banks=[];
  const addBank=k=>{
   if(kind[k]!==1||levels[k]<level||collar[k]>=level)return;
   collar[k]=level;banks.push(k);
   pools.push(poolCell(k,level,true));
  };
  const edgeCells=(at,visit)=>{
   const col=at%w,row=Math.floor(at/w);
   for(const [xx,yy] of neighbours){
    if(col+xx>=0&&col+xx<w&&row+yy>=0&&row+yy<h)visit(at+xx+yy*w);
   }
  };
  for(let j=0;j<tail;j++){
   const at=queue[j];
   pools.push(poolCell(at,level));
   edgeCells(at,addBank);
  }
  // Leave room for the fine, continuous contour to curve across the rim.
  const innerBank=banks.length;
  for(let j=0;j<innerBank;j++)edgeCells(banks[j],addBank);
 }
 return {pools,basins,count,clipped};
}

function routePlan(plan,surface,sampled,join,emitPools,emitBasins){
 const {width:w,height:h,size,position,points,cell}=plan;
 const kind=new Uint8Array(size),levels=new Int32Array(size);
 for(let i=0;i<size;i++){
  const [x,y]=position(i);kind[i]=rasterPoint(surface,x,y);
  levels[i]=Math.round(clamp(sampled[i],0,1)*STAGE_SCALE);
 }
 const grid={...plan,kind,levels};
 const start=closestLand(grid,cell(points[0])),end=cell(points.at(-1));
 const opens=[];
 // An imported land mouth may be a closed depression. Follow its actual
 // lowest way out of the sampled catchment when a spill is required.
 if(!join&&kind[end]===1)for(let i=0;i<size;i++){
  const col=i%w,row=Math.floor(i/w);
  if(i!==end&&(kind[i]!==1||col===0||col===w-1||row===0||row===h-1))opens.push({i,cost:plan.guide[i]});
 }
 const exit=opens.length?floodDrainage(grid,opens,end):null;
 const spilled=exit?.done[end]&&exit.stage[end]-levels[end]>=minLakeDepth;
 const outlet=join?join.level:spilled?exit.stage[end]:levels[end];
 const main=floodDrainage(grid,[{i:end,level:outlet}],start);
 let path=trace(main,start);
 if(spilled&&path.length){
  const tail=trace(exit,end),seen=new Map(path.map(({i},n)=>[i,n]));
  let match=0;
  for(let n=1;n<tail.length;n++)if(seen.has(tail[n].i))match=n;
  path.splice(seen.get(tail[match].i)+1,Infinity,...tail.slice(match+1));
 }
 if(path.length<2)return null;
 for(let i=path.length-2;i>=0;i--)path[i].level=Math.max(path[i].level,path[i+1].level);
 let lakes=collectPools(grid,path,emitPools,emitBasins);
 if(lakes.clipped&&opens.length){
  const alternative=trace(floodDrainage(grid,opens,start),start);
  if(alternative.length>1&&alternative[0].level+minLakeDepth<path[0].level){
   path=alternative;lakes=collectPools(grid,path,emitPools,emitBasins);
  }
 }
 const nodes=path.map(({i})=>{const [x,y]=position(i);return [wrap(x,RIVER_W),y];});
 if(join)nodes[nodes.length-1]=join.point;
 else if(path.at(-1).i===end&&kind[end]!==1)nodes[nodes.length-1]=plan.river.nodes.at(-1);
 return {river:{...plan.river,nodes,stages:path.map(p=>p.level/STAGE_SCALE)},pools:lakes.pools,basins:lakes.basins,count:lakes.count};
}

function networkOrder(model){
 const byId=new Map(model.map(r=>[String(r.id),r])),parents=new Map(),ordered=[],done=new Set(),visiting=new Set();
 const crossings=new Map(),key=([x,y])=>Math.round(x*64)+':'+Math.round(y*64);
 const importance=r=>Number(r.properties?.discharge)||r.nodes.length;
 for(const r of model)for(let i=1;i<r.nodes.length-1;i++){
  const at=key(r.nodes[i]),previous=crossings.get(at);
  if(!previous||importance(r)>importance(previous))crossings.set(at,r);
 }
 function visit(r){
  if(done.has(r))return;
  visiting.add(r);
  const inferred=crossings.get(key(r.nodes.at(-1)));
  const parent=byId.get(String(r.properties?.parent))??(inferred&&importance(inferred)>importance(r)?inferred:null);
  if(parent&&!visiting.has(parent)){parents.set(r,parent);visit(parent);}
  visiting.delete(r);done.add(r);ordered.push(r);
 }
 for(const r of model)visit(r);
 return {ordered,parents};
}

export async function routeRiverNetwork(surface,profile,sample,onProgress=()=>{},{sampleBudget=2_000_000,emitPools=true,emitBasins=true}={}){
 const {ordered,parents}=networkOrder(surface.riverModel),results=new Map(),pools=[],basins=[];
 let lakeCount=0,routed=0;
 const weight=ordered.reduce((sum,river)=>sum+Math.sqrt(river.nodes.length),0);
 function attachment(r){
  const parent=results.get(parents.get(r));
  if(!parent?.stages)return null;
  const [x,y]=r.nodes.at(-1);
  let nearest=0,distance=Infinity;
  for(let i=0;i<parent.nodes.length;i++){
   const [px,py]=parent.nodes[i],d=deltaX(px,x)**2+(py-y)**2;
   if(d<distance){distance=d;nearest=i;}
  }
  return {point:parent.nodes[nearest],level:Math.round(parent.stages[nearest]*STAGE_SCALE)};
 }
 // Sample in batches. Tributary plans depend on their parent's solved route,
 // so flush the batch when one of its receivers has yet to be solved.
 let batch=[],total=0;
 const flush=async()=>{
  if(!batch.length)return;
  const points=new Float32Array(total*2);
  let offset=0;
  for(const {plan} of batch)for(let i=0;i<plan.size;i++){points.set(plan.position(i),offset);offset+=2;}
  const heights=await sample(points);
  offset=0;
  for(const {plan,join} of batch){
   const result=routePlan(plan,surface,heights.subarray(offset,offset+plan.size),join,emitPools,emitBasins);
   offset+=plan.size;
   results.set(plan.river,result?.river??plan.river);
   if(result){routed++;lakeCount+=result.count;for(const pool of result.pools)pools.push(pool);for(const basin of result.basins)basins.push(basin);}
  }
  onProgress(results.size,ordered.length);
  batch=[];total=0;
 };
 for(const river of ordered){
  if(parents.has(river)&&!results.has(parents.get(river)))await flush();
  const budget=Math.max(260,sampleBudget*Math.sqrt(river.nodes.length)/Math.max(1,weight));
  const join=attachment(river),plan=makePlan(river,profile.radiusM,join,budget);
  if(!plan)continue;
  if(total+plan.size>65536)await flush();
  batch.push({plan,join});total+=plan.size;
 }
 await flush();
 return {model:surface.riverModel.map(r=>results.get(r)??r),routed,pools,basins,lakeCount};
}
