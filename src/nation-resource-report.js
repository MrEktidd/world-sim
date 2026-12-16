import {lakeAt,visitLakeArea} from './world/hydrology.js';
import {toUV} from './geo.js';
import {isPlayerResource} from './resources/registry.js';
import {brushPartOpacity,segments} from './resource-brush-shape.js';

export const POTENTIAL_THRESHOLD=26; // About 10 on the atlas's 0–100 scale.
const tau=2*Math.PI;
const radians=Math.PI/180;
const location=([x,y,z])=>[Math.atan2(x,z),Math.atan2(y,Math.hypot(x,z))];

function owns({width,height,data,ownership},slot,x,y){
 const i=y*width+x;
 return ownership[i]===slot && data[i*4+2]===1;
}

function inside(surface,slot,lon,lat){
 const [u,v]=toUV(lon,lat);
 return !lakeAt(surface.hydrology,lon,lat)&&owns(surface,slot,Math.min(surface.width-1,Math.floor(u*surface.width)),
  Math.min(surface.height-1,Math.floor(v*surface.height)));
}

export function importedResources(surface,slot){
 const counts=new Map();
 for(const {goodId,position} of surface.goods?.deposits??[]){
  if(inside(surface,slot,...position)){
   const id=String(goodId);
   counts.set(id,(counts.get(id)??0)+1);
  }
 }
 return counts;
}

export function paintedResources(surface,slot,strokes){
 const counts=new Map();
 for(const stroke of strokes){
  if(!isPlayerResource(stroke.resource))continue;
  if(stroke.centers.some(center=>inside(surface,slot,...location(center).map(angle=>angle/radians))) ||
      segments(stroke).some(part=>partTouches(surface,slot,part,stroke))){
   counts.set(stroke.resource,(counts.get(stroke.resource)??0)+1);
  }
 }
 return counts;
}

function partTouches(surface,slot,part,{radius,phase}){
 const {width,height}=surface;
 const [lon,lat]=location(part.center);
 // Bound the brush segment on the sphere, then check actual coverage
 // at owned raster sample centers. The longitude interval can cross the seam.
 const reach=Math.atan(part.span*radius)+Math.atan(1.2*radius);
 const lonReach=Math.abs(lat)+reach>=Math.PI/2?Math.PI:Math.asin(Math.sin(reach)/Math.cos(lat));
 const left=Math.ceil((lon-lonReach+Math.PI)*width/tau-.5);
 const right=Math.min(left+width-1,Math.floor((lon+lonReach+Math.PI)*width/tau-.5));
 const top=Math.max(0,Math.ceil((.5-(lat+reach)/Math.PI)*height-.5));
 const bottom=Math.min(height-1,Math.floor((.5-(lat-reach)/Math.PI)*height-.5));
 const c=Math.cos(phase),s=Math.sin(phase);
 for(let y=top;y<=bottom;y++){
  const phi=(.5-(y+.5)/height)*Math.PI,cp=Math.cos(phi),sp=Math.sin(phi);
  for(let col=left;col<=right;col++){
   const x=(col+width)%width;
   if(!owns(surface,slot,x,y))continue;
   const lambda=((x+.5)/width-.5)*tau;
   if(lakeAt(surface.hydrology,lambda/radians,phi/radians))continue;
   if(brushPartOpacity([Math.sin(lambda)*cp,sp,Math.cos(lambda)*cp],part,radius,phase,c,s)>0)return true;
  }
 }
 return false;
}

export function territoryWeights(surface,slot,fieldWidth,fieldHeight){
 const {width,height}=surface;
 const weights=new Float64Array(fieldWidth*fieldHeight);
 const columns=Uint32Array.from({length:width},(_,x)=>Math.floor((x+.5)*fieldWidth/width));
 let land=0,north=1;
 for(let y=0;y<height;y++){
  const south=Math.cos((y+1)*Math.PI/height);
  const weight=north-south;
  north=south;
  const row=Math.floor((y+.5)*fieldHeight/height)*fieldWidth;
  for(let x=0;x<width;x++){
   if(!owns(surface,slot,x,y))continue;
   weights[row+columns[x]]+=weight;
   land+=weight;
  }
 }
 // Subtract sub-texel lake coverage using the same spherical quadrature
 // as cell land area, assigned to the already-resolved territorial raster.
 for(const lake of surface.hydrology?.features??[]){
  visitLakeArea(lake,(lon,lat,area)=>{
   const [u,v]=toUV(lon,lat);
   const x=Math.min(width-1,Math.floor(u*width)),y=Math.min(height-1,Math.floor(v*height));
   if(!owns(surface,slot,x,y))return;
   const index=Math.floor((y+.5)*fieldHeight/height)*fieldWidth+columns[x];
   const removed=Math.min(weights[index],area*width/tau);
   weights[index]-=removed;
   land-=removed;
  });
 }
 return {weights,land:Math.max(0,land)};
}

export function generatedShare(field,{weights,land}){
 if(!land)return 0;
 let covered=0;
 for(let i=0;i<weights.length;i++)if(field[i]>=POTENTIAL_THRESHOLD)covered+=weights[i];
 return Math.min(1,covered/land);
}
