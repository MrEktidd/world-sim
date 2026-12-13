import {CellData} from './cell-data.js';
import {longitude,anyCellInBounds} from './cell-index.js';
import {RIVER_W,RIVER_H} from '../river-geometry.js';
import {routeRiverNetwork} from '../drainage.js';
import {indexLakes,lakeBounds,visitLakeArea,MAX_GENERATED_LAKES} from './hydrology.js';

const radians=Math.PI/180;
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));

function seedSource(text){
 let h=2166136261;
 for(const ch of text)h=Math.imul(h^ch.codePointAt(0),16777619);
 return ()=>{
  h=(Math.imul(h,1664525)+1013904223)>>>0;
  return h/4294967296;
 };
}

function rasterSampler({data,width,height}){
 const at=(x,y)=>4*(clamp(y,0,height-1)*width+((x%width)+width)%width);
 const xy=(lon,lat)=>[(longitude(lon)+180)*width/360,(90-lat)*height/180];
 const land=(lon,lat)=>{
  const [x,y]=xy(lon,lat);
  return data[at(Math.floor(x),Math.floor(y))+2]===1;
 };
 const heightAt=(lon,lat)=>{
  const [x,y]=xy(lon,lat),i=Math.floor(x-.5),j=Math.floor(y-.5);
  const u=x-.5-i,v=y-.5-j;
  const top=data[at(i,j)]*(1-u)+data[at(i+1,j)]*u;
  const bottom=data[at(i,j+1)]*(1-u)+data[at(i+1,j+1)]*u;
  return top*(1-v)+bottom*v;
 };
 const clearsWater=box=>{
  // Include a three-texel collar for the imported procedural shoreline.
  const [left,top]=xy(box[0],box[3]);
  const right=left+(box[2]-box[0])*width/360;
  const bottom=(90-box[1])*height/180;
  for(let y=Math.floor(top)-3;y<=Math.ceil(bottom)+3;y++){
   for(let x=Math.floor(left)-3;x<=Math.ceil(right)+3;x++){
    if(data[at(x,y)+2]!==1)return false;
   }
  }
  return true;
 };
 return {land,heightAt,clearsWater};
}

export async function generateLakes(surface,radius,settings){
 if(!settings.enabled||!settings.abundance)return [];
 const random=seedSource(JSON.stringify([surface.planet?.seed||surface.planet?.id||surface.name,settings.seed,settings.version]));
 const {land,heightAt,clearsWater}=rasterSampler(surface);
 const cells=new CellData(surface.cellData);
 const {index,bounds,kinds}=surface.cellData;
 const candidates=[];
 // Reuse the priority-flood model with CPU-only elevation and a bounded sample
 // budget. Its basin centers and spill elevations seed the persistent catalog.
 if(surface.riverModel?.length){
  const sample=points=>Float32Array.from({length:points.length/2},(_,i)=>
   clamp((heightAt(points[i*2]*360/RIVER_W-180,90-points[i*2+1]*180/RIVER_H)-20)/80,0,1));
  const {basins}=await routeRiverNetwork(surface,{radiusM:radius*1000},sample,undefined,{sampleBudget:180_000,emitPools:false});
  for(const {x,y,area,level,aspect,angle} of basins){
   candidates.push({lon:longitude(x*360/RIVER_W-180),lat:90-y*180/RIVER_H,
    reach:Math.sqrt(area/Math.PI)*360/RIVER_W,level,aspect,angle,origin:'spillway'});
  }
 }
 // Stratified candidates with a seeded, smooth regional wetness signal.
 // A local low point gets priority over high or exposed terrain.
 const bands=Array.from({length:4},()=>random()*2*Math.PI);
 for(let y=0;y<56;y++)for(let x=0;x<112;x++){
  const lon=(x+random())*360/112-180,lat=90-(y+random())*180/56;
  if(Math.abs(lat)>78||!land(lon,lat))continue;
  candidates.push({lon,lat,origin:'basin'});
 }
 const ranked=[];
 for(const candidate of candidates){
  let {lon,lat,origin}=candidate;
  if(Math.abs(lat)>78||!land(lon,lat))continue;
  const probe=.42;
  if(origin==='basin'){
   // Move within the sampled neighborhood toward the basin floor.
   const startLon=lon,startLat=lat;
   let lowest=heightAt(lon,lat);
   for(let i=0;i<8;i++){
    const angle=i*Math.PI/4,x=longitude(startLon+probe*Math.cos(angle)),y=startLat+probe*Math.sin(angle);
    const h=heightAt(x,y);
    if(h<lowest&&land(x,y)){lon=x;lat=y;lowest=h;}
   }
  }
  const row=cells.pick(lon,lat);
  if(row<0||cells.data.kinds[row]!==1)continue;
  const elevation=heightAt(lon,lat);
  if(elevation>88&&origin!=='spillway')continue;
  const rim=(heightAt(lon-probe,lat)+heightAt(lon+probe,lat)+heightAt(lon,lat-probe)+heightAt(lon,lat+probe))/4;
  const precipitation=cells.value(row,'precipitation');
  const biome=cells.value(row,'biome');
  const wet=precipitation===null?([1,2,3,10,11].includes(biome)?.22:.57):clamp(precipitation/65,0,1);
  const cluster=.5+.25*Math.sin(lon*.067+bands[0])*Math.cos(lat*.081+bands[1])+
   .25*Math.sin(lat*.18+lon*.093+bands[2]);
  const score=.35*wet+.28*cluster+.2*(1-elevation/100)+.25*clamp((rim-elevation)/10,0,1)+
   .2*random()+(origin==='spillway'?.48:0);
  ranked.push({...candidate,lon,lat,score,level:candidate.level??clamp((elevation-17)/80,0,1)});
 }
 ranked.sort((a,b)=>b.score-a.score);
 const target=ranked.length?clamp(Math.round(ranked.length*.21*settings.abundance/100),1,MAX_GENERATED_LAKES):0;
 const accepted=[],boxes=[];
 const max=({ponds:.55,balanced:2.7,large:4})[settings.size];
 const exponent=({ponds:3.5,balanced:2.3,large:1.25})[settings.size];
 const angularScale=clamp(6371/radius,.18,4);
 for(const site of ranked){
  if(accepted.length===target)break;
  const {lon,lat,origin,level}=site;
  const reach=origin==='spillway'?clamp(site.reach*1.3,.004,max):max;
  const aspect=site.aspect??(.43+.49*random());
  const sampledRadius=origin==='spillway'?reach*(.76+.24*random())/Math.sqrt(aspect):
   (.006+reach*random()**exponent)*angularScale;
  const major=clamp(sampledRadius,.001,max);
  const minor=Math.max(.001,major*aspect);
  const lake={lon,lat,major,minor,angle:site.angle??random()*2*Math.PI,phase:random()*2*Math.PI,level,origin};
  const box=lakeBounds(lake),span=(box[2]-box[0])/2;
  if(box[1]<-80||box[3]>80)continue;
  if(boxes.some(b=>box[1]<b.north&&box[3]>b.south&&Math.abs(longitude(lon-b.lon))<span+b.span))continue;
  if(!clearsWater(box)||anyCellInBounds(index,bounds,box,row=>kinds[row]!==1))continue;
  // The exact source polygons can identify narrow water that the raster missed.
  let dry=true;
  visitLakeArea(lake,(x,y)=>{
   if(!dry)return;
   const row=cells.pick(x,y);
   if(row<0||cells.data.kinds[row]!==1)dry=false;
  });
  if(!dry)continue;
  accepted.push(lake);
  boxes.push({lon,span,south:box[1],north:box[3]});
 }
 return accepted;
}

export function buildHydrology(cellData,features){
 const hydrology=indexLakes(features),lakeArea=new Map();
 if(!hydrology)return {hydrology,lakeArea};
 const cells=new CellData(cellData);
 for(const lake of features){
  visitLakeArea(lake,(lon,lat,area)=>{
   const row=cells.pick(lon,lat);
   if(row>=0&&cellData.kinds[row]===1)lakeArea.set(row,(lakeArea.get(row)??0)+area);
  });
 }
 return {hydrology,lakeArea};
}
