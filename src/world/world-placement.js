import {landArea} from './hydrology.js';
// Campaign map placement: uniform angular rescaling of the immutable source.
// The source's latitude/longitude projection is retained; physical distances
// away from the reference latitude are approximations, not an isometric warp.
import {buildCellIndex,ringArea} from './cell-index.js';
import {cellRings} from './cell-data.js';
import {validRadius,vector} from '../planet-model.js';
import {geoPoint,toGeographic,deriveRivers,applyRiverAlpha} from '../river-model.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// Avoid the equirectangular projection's polar singularity. A degree of
// longitude becomes progressively shorter toward the poles, so fitting
// land to ±90° produces needle-shaped cells. Keep land/lakes equatorward
// of 60°, all imported cells equatorward of 75°, and leave the caps ocean.
export const LAND_LATITUDE_LIMIT=60, MAP_LATITUDE_LIMIT=75;
export function mappedBounds(data){
 const outer={west:Infinity,east:-Infinity,south:Infinity,north:-Infinity};
 const land={...outer};
 const extend=(target,w,s,e,n)=>{
  target.west=Math.min(target.west,w);target.east=Math.max(target.east,e);
  target.south=Math.min(target.south,s);target.north=Math.max(target.north,n);
 };
 for(let row=0;row<data.ids.length;row++){
  const [w,s,e,n]=data.bounds.subarray(row*4,row*4+4);
  if(!Number.isFinite(w))continue;
  extend(outer,w,s,e,n);
  // Lakes are part of the geographical core. Only ocean-only margins
  // outside this envelope may be compressed by the automatic fit.
  if(data.kinds[row]!==0)extend(land,w,s,e,n);
 }
 if(!Object.values(outer).every(Number.isFinite)||outer.east<=outer.west||outer.north<=outer.south||
    !Object.values(land).every(Number.isFinite))throw Error('The imported map has no usable geographical footprint.');
 return {...outer,land};
}
const margin=(outer,core)=>Math.min(1,Math.max(0,Math.abs(outer-core)));
function fitAxis(lo,hi,coreLo,coreHi,limit){
 const full=(hi-lo)/(2*limit);
 const core=(coreHi-coreLo)/(2*limit-margin(lo,coreLo)-margin(hi,coreHi));
 return Math.min(full,core);
}
export function minimumRadius(bounds,reference){
 const {west,east,south,north,land=bounds}=bounds;
 return Math.max(10,reference*Math.max(
  fitAxis(west,east,land.west,land.east,180),
  (land.north-land.south)/(2*LAND_LATITUDE_LIMIT)));
}
function fitPlacementAxis(lo,hi,coreLo,coreHi,limit,scale){
 const desired=(lo+hi)/2*(1-scale);
 if((hi-lo)*scale<=2*limit+1e-7){
  return {offset:clamp(desired,-limit-lo*scale,limit-hi*scale)};
 }
 const lowerMargin=margin(lo,coreLo),upperMargin=margin(hi,coreHi);
 const offset=clamp(desired,-limit+lowerMargin-coreLo*scale,limit-upperMargin-coreHi*scale);
 const targetLo=coreLo*scale+offset,targetHi=coreHi*scale+offset;
 const lower=lo<coreLo&&lo*scale+offset< -limit?[coreLo,(targetLo+limit)/(coreLo-lo)]:null;
 const upper=hi>coreHi&&hi*scale+offset>limit?[coreHi,(limit-targetHi)/(hi-coreHi)]:null;
 return {offset,margins:{lower,upper}};
}
// Fit the geographical core into a safe latitude band. Prefer a single
// uniform affine transformation, but if that would push mapped ocean into
// the reserved caps, compress only the ocean-only margins. This preserves
// cell IDs, adjacency and shared boundaries without clipping or wrapping.
function fitLatitude(lo,hi,coreLo,coreHi,scale){
 const desired=(lo+hi)/2*(1-scale);
 const minCore=-LAND_LATITUDE_LIMIT-coreLo*scale;
 const maxCore= LAND_LATITUDE_LIMIT-coreHi*scale;
 const minFull=Math.max(minCore,-MAP_LATITUDE_LIMIT-lo*scale);
 const maxFull=Math.min(maxCore, MAP_LATITUDE_LIMIT-hi*scale);
 if(minFull<=maxFull)return {offset:clamp(desired,minFull,maxFull)};
 const offset=clamp(desired,minCore,maxCore);
 const targetLo=coreLo*scale+offset,targetHi=coreHi*scale+offset;
 const lower=lo<coreLo&&lo*scale+offset< -MAP_LATITUDE_LIMIT?
  [coreLo,(targetLo+MAP_LATITUDE_LIMIT)/(coreLo-lo)]:null;
 const upper=hi>coreHi&&hi*scale+offset> MAP_LATITUDE_LIMIT?
  [coreHi,(MAP_LATITUDE_LIMIT-targetHi)/(hi-coreHi)]:null;
 return {offset,margins:{lower,upper}};
}
export function placementFor(bounds,reference,radius){
 if(!validRadius(radius)||!validRadius(reference)||radius+1e-7<minimumRadius(bounds,reference))
  throw Error('Planet is too small to fit the mapped land with polar buffers. Use Fit landmass or increase the radius.');
 const scale=reference/radius,{west,east,south,north,land=bounds}=bounds;
 const x=fitPlacementAxis(west,east,land.west,land.east,180,scale);
 const y=fitLatitude(south,north,land.south,land.north,scale);
 const p={version:1,scale,lon:x.offset,lat:y.offset};
 if(x.margins||y.margins)p.margins={lon:x.margins??null,lat:y.margins??null};
 return p;
}
export function validPlacement(p){
 if(p==null)return true;
 if(p.version!==1||!Number.isFinite(p.scale)||p.scale<=0||p.scale>1000000||
  !Number.isFinite(p.lon)||!Number.isFinite(p.lat)||Math.abs(p.lon)>180000180||Math.abs(p.lat)>90000090)return false;
 if(p.margins==null)return true;
 const validAxis=(axis,limit)=>{
  if(axis==null)return true;
  if(typeof axis!=='object'||Array.isArray(axis))return false;
  const edge=e=>e==null||Array.isArray(e)&&e.length===2&&Number.isFinite(e[0])&&Math.abs(e[0])<=limit+1e-5&&
   Number.isFinite(e[1])&&e[1]>0&&e[1]<=p.scale+1e-7;
  return edge(axis.lower)&&edge(axis.upper)&&(!axis.lower||!axis.upper||axis.lower[0]<axis.upper[0]);
 };
 return typeof p.margins==='object'&&!Array.isArray(p.margins)&&validAxis(p.margins.lon,360)&&validAxis(p.margins.lat,90);
}
export const identityPlacement=p=>!p||(p.scale===1&&p.lon===0&&p.lat===0&&!p.margins);
function mapAxis(value,scale,offset,axis){
 for(const [edge,lower] of [[axis?.lower,true],[axis?.upper,false]]){
  if(edge&&(lower?value<edge[0]:value>edge[0]))return edge[0]*scale+offset+(value-edge[0])*edge[1];
 }
 return value*scale+offset;
}
function inverseAxis(value,scale,offset,axis){
 for(const [edge,lower] of [[axis?.lower,true],[axis?.upper,false]]){
  if(!edge)continue;
  const target=edge[0]*scale+offset;
  if(lower?value<target:value>target)return edge[0]+(value-target)/edge[1];
 }
 return (value-offset)/scale;
}
export function mapPoint(p,placement){
 if(!placement)return [...p];
 const {scale,lon,lat,margins}=placement;
 return [mapAxis(p[0],scale,lon,margins?.lon),mapAxis(p[1],scale,lat,margins?.lat)];
}
export function inversePoint(p,placement){
 if(!placement)return [...p];
 const {scale,lon,lat,margins}=placement;
 return [inverseAxis(p[0],scale,lon,margins?.lon),inverseAxis(p[1],scale,lat,margins?.lat)];
}
function transformedVertices(array,p){
 const out=array.slice();
 for(let i=0;i<out.length;i+=2){
  if(!Number.isFinite(array[i]))continue;
  out[i]=mapAxis(array[i],p.scale,p.lon,p.margins?.lon);
  out[i+1]=mapAxis(array[i+1],p.scale,p.lat,p.margins?.lat);
 }
 return out;
}
// A piecewise-linear axis warp bends an edge at each margin boundary.
// Split crossing edges at those exact boundaries, reusing inserted vertex IDs
// for both neighboring polygons, so the transformed topology stays watertight.
function transformTopology(data,p){
 const vertices=transformedVertices(data.vertices,p);
 if(!p.margins)return {vertices};
 const cuts=[[],[]];
 for(const [axis,index] of [[p.margins.lon,0],[p.margins.lat,1]]){
  for(const edge of [axis?.lower,axis?.upper])if(edge)cuts[index].push(edge[0]);
 }
 const extra=[],expanded=[],ringStarts=new Uint32Array(data.ringStarts.length),shared=new Map();
 const source=data.vertices;
 const split=(a,b)=>{
  if(a===b)return [];
  const forward=a<b,lo=Math.min(a,b),hi=Math.max(a,b),key=lo*(source.length/2)+hi;
  if(shared.has(key)){const points=shared.get(key);return forward?points:[...points].reverse();}
  const from=[source[lo*2],source[lo*2+1]],to=[source[hi*2],source[hi*2+1]],times=[];
  for(let axis=0;axis<2;axis++){
   const delta=to[axis]-from[axis];
   if(!delta)continue;
   for(const cut of cuts[axis]){
    const t=(cut-from[axis])/delta;
    if(t>1e-8&&t<1-1e-8)times.push(t);
   }
  }
  if(!times.length)return [];
  times.sort((a,b)=>a-b);
  const ids=[];
  let last=-1;
  for(const t of times){
   if(t-last<1e-8)continue;
   last=t;
   const point=mapPoint(from.map((x,axis)=>x+(to[axis]-x)*t),p);
   ids.push(vertices.length/2+extra.length/2);extra.push(...point);
  }
  shared.set(key,ids);
  return forward?ids:[...ids].reverse();
 };
 for(let ring=0;ring<data.ringStarts.length-1;ring++){
  const start=data.ringStarts[ring],end=data.ringStarts[ring+1];
  for(let i=start;i<end;i++){
   const a=data.ringVertices[i],b=data.ringVertices[i+1<end?i+1:start];
   expanded.push(a,...split(a,b));
  }
  ringStarts[ring+1]=expanded.length;
 }
 if(!extra.length)return {vertices};
 const all=new Float32Array(vertices.length+extra.length);
 all.set(vertices);all.set(extra,vertices.length);
 return {vertices:all,ringStarts,ringVertices:Uint32Array.from(expanded)};
}
export function transformCells(data,p){
 if(identityPlacement(p))return data;
 const result={...data,...transformTopology(data,p),centers:transformedVertices(data.centers,p),
  bounds:new Float32Array(data.bounds.length),areas:new Float64Array(data.areas.length)};
 for(let row=0;row<data.ids.length;row++){
  const rings=cellRings(result,row);
  let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity,area=0;
  for(let r=0;r<rings.length;r++){
   const ring=rings[r];
   for(let j=0;j<ring.length;j+=2){
    west=Math.min(west,ring[j]);east=Math.max(east,ring[j]);south=Math.min(south,ring[j+1]);north=Math.max(north,ring[j+1]);
   }
   area+=(r===0?1:-1)*ringArea(ring);
  }
  if(!Number.isFinite(west)||!(area>0))throw Error('Planetary scale would collapse a source cell.');
  if(west< -180.0001||east>180.0001||south< -90.0001||north>90.0001)throw Error('Planetary scale would clip a source cell.');
  result.bounds.set([west,south,east,north],row*4);result.areas[row]=area;
 }
 result.index=buildCellIndex(result.bounds);
 return result;
}
// Exact spherical area of mapped land, using transformed polygon edges.
export function landSolidAngle(data,p){
 let land=0;
 if(identityPlacement(p)){
  for(let row=0;row<data.ids.length;row++)land+=landArea(data,row);
  return land;
 }
 for(let row=0;row<data.ids.length;row++){
  if(data.kinds[row]!==1)continue;
  const rings=cellRings(data,row);
  for(let r=0;r<rings.length;r++){
   const ring=rings[r];
   for(let i=0;i<ring.length;i+=2){
    const [lon,lat]=mapPoint([ring[i],ring[i+1]],p);ring[i]=lon;ring[i+1]=lat;
   }
   land+=(r===0?1:-1)*ringArea(ring);
  }
 }
 return land;
}
// Same inverse projection for setup preview and the derived game raster.
export function resampleSurface(source,p,width=source.width,height=source.height){
 const {width:sw,height:sh}=source;
 const data=new Uint8Array(width*height*4),temperature=source.temperature?new Uint8Array(width*height):null;
 const ownership=source.politics?.ownership.length?new Uint16Array(width*height):null;
 const input=new Uint32Array(source.data.buffer,source.data.byteOffset,source.data.byteLength/4);
 const output=new Uint32Array(data.buffer);
 const cols=new Int32Array(width).fill(-1),rows=new Int32Array(height).fill(-1);
 for(let x=0;x<width;x++){
  const [lon]=inversePoint([(x+.5)*360/width-180,0],p);
  if(lon>=-180&&lon<180)cols[x]=Math.min(sw-1,Math.floor((lon+180)*sw/360));
 }
 for(let y=0;y<height;y++){
  const [,lat]=inversePoint([0,90-(y+.5)*180/height],p);
  if(lat<=90&&lat> -90)rows[y]=Math.min(sh-1,Math.floor((90-lat)*sh/180));
 }
 for(let y=0;y<height;y++){
  if(rows[y]<0)continue;
  const srcRow=rows[y]*sw,dstRow=y*width;
  for(let x=0;x<width;x++){
   if(cols[x]<0)continue;
   const from=srcRow+cols[x],to=dstRow+x;
   output[to]=input[from];
   if(temperature)temperature[to]=source.temperature[from];
   if(ownership)ownership[to]=source.politics.ownership[from];
  }
 }
 return {data,temperature,ownership,width,height};
}
const safePoint=(point,p)=>{
 const [lon,lat]=mapPoint(point,p);
 return [clamp(lon,-180,180),clamp(lat,-90,90)];
};
export function transformRivers(rivers,p){
 if(!rivers||identityPlacement(p))return rivers;
 return rivers.map(r=>({...r,nodes:r.nodes.map(node=>geoPoint(...safePoint(toGeographic(node),p)))}));
}
function transformPolitics(source,p,raster){
 if(!source)return source;
 const positions=rows=>rows.map(r=>({...r,position:r.position?safePoint(r.position,p):null}));
 const boundaries=transformedVertices(source.boundaries,p);
 return {...source,width:raster.width,height:raster.height,states:positions(source.states),burgs:positions(source.burgs),
  ownership:raster.ownership??new Uint16Array(),boundaries};
}
export function transformSurface(source,p){
 if(identityPlacement(p))return source;
 if(!validPlacement(p))throw Error('Invalid campaign geography placement.');
 const raster=resampleSurface(source,p);
 const cellData=transformCells(source.cellData,p);
 const riverModel=transformRivers(source.riverModel??[],p);
 const {segments,alpha}=deriveRivers(riverModel,raster.width,raster.height);
 applyRiverAlpha(raster.data,alpha);
 return {...source,data:raster.data,temperature:raster.temperature??undefined,cellData,
  riverModel,riverSegments:segments,politics:transformPolitics(source.politics,p,raster),
  goods:source.goods?{...source.goods,deposits:source.goods.deposits.map(d=>({...d,position:safePoint(d.position,p)}))}:source.goods,
  notes:[...source.notes,'Campaign geography is rescaled from its original immutable source.']};
}
function positionOf([x,y,z]){return [Math.atan2(x,z)*180/Math.PI,Math.atan2(y,Math.hypot(x,z))*180/Math.PI];}
export function transformRenderEdits(edits,p){
 if(identityPlacement(p))return edits;
 const normal=center=>{const [lon,lat]=safePoint(positionOf(center),p);return vector({lon,lat});};
 return {...edits,rivers:transformRivers(edits.rivers,p),
  paint:edits.paint.map(s=>({...s,centers:s.centers.map(normal),radius:s.radius*p.scale})),
  geology:edits.geology.map(zone=>{
   const [x,y,z,cos]=zone.position;
   return {...zone,position:[...normal([x,y,z]),Math.cos(Math.min(Math.PI,Math.acos(cos)*p.scale))]};
  })};
}
