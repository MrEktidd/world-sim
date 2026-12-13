// Campaign map placement: uniform angular rescaling of the immutable source.
// The source's latitude/longitude projection is retained; physical distances
// away from the reference latitude are approximations, not an isometric warp.
import {buildCellIndex,ringArea} from './cell-index.js';
import {cellRings} from './cell-data.js';
import {validRadius,vector} from '../planet-model.js';
import {geoPoint,toGeographic,deriveRivers,applyRiverAlpha} from '../river-model.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=x=>((x+180)%360+360)%360-180;
export function mappedBounds(data){
 let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
 for(let i=0;i<data.bounds.length;i+=4){
  const [w,s,e,n]=data.bounds.subarray(i,i+4);
  if(!Number.isFinite(w))continue;
  west=Math.min(west,w);east=Math.max(east,e);south=Math.min(south,s);north=Math.max(north,n);
 }
 if(![west,south,east,north].every(Number.isFinite)||east<=west||north<=south)
  throw Error('The imported map has no usable geographical footprint.');
 return {west,south,east,north};
}
export function minimumRadius(bounds,reference){
 return Math.max(10,reference*Math.max((bounds.east-bounds.west)/360,(bounds.north-bounds.south)/180));
}
export function placementFor(bounds,reference,radius){
 if(!validRadius(radius)||!validRadius(reference)||radius+1e-7<minimumRadius(bounds,reference))
  throw Error('Planet is too small for the mapped geography. Use Fit landmass or increase the radius.');
 const scale=reference/radius;
 const axis=(lo,hi,limit)=>clamp((lo+hi)/2*(1-scale),-limit-lo*scale,limit-hi*scale);
 return {version:1,scale,lon:axis(bounds.west,bounds.east,180),lat:axis(bounds.south,bounds.north,90)};
}
export function validPlacement(p){
 return p==null||p.version===1&&Number.isFinite(p.scale)&&p.scale>0&&p.scale<=1000000&&
  Number.isFinite(p.lon)&&Number.isFinite(p.lat)&&Math.abs(p.lon)<=180000180&&Math.abs(p.lat)<=90000090;
}
export const identityPlacement=p=>!p||(p.scale===1&&p.lon===0&&p.lat===0);
export function mapPoint(p,placement){
 if(!placement)return [...p];
 return [p[0]*placement.scale+placement.lon,p[1]*placement.scale+placement.lat];
}
export function inversePoint(p,placement){
 if(!placement)return [...p];
 return [(p[0]-placement.lon)/placement.scale,(p[1]-placement.lat)/placement.scale];
}
function transformedVertices(array,p){
 const out=array.slice();
 for(let i=0;i<out.length;i+=2){
  if(!Number.isFinite(array[i]))continue;
  out[i]=array[i]*p.scale+p.lon;
  out[i+1]=clamp(array[i+1]*p.scale+p.lat,-90,90);
 }
 return out;
}
export function transformCells(data,p){
 if(identityPlacement(p))return data;
 const result={...data,vertices:transformedVertices(data.vertices,p),centers:transformedVertices(data.centers,p),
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
  for(let row=0;row<data.ids.length;row++)if(data.kinds[row]===1)land+=data.areas[row];
  return land;
 }
 for(let row=0;row<data.ids.length;row++){
  if(data.kinds[row]!==1)continue;
  const rings=cellRings(data,row);
  for(let r=0;r<rings.length;r++){
   const ring=rings[r];
   for(let i=0;i<ring.length;i+=2){
    ring[i]=ring[i]*p.scale+p.lon;ring[i+1]=clamp(ring[i+1]*p.scale+p.lat,-90,90);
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
