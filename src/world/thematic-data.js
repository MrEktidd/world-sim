import {landArea} from './hydrology.js';
import {cellPopulation,cellRings,cellValue} from './cell-data.js';

export const THEMATIC_FIELDS={4:'state',5:'culture',6:'religion',7:'population',8:'province'};
export const DENSITY_STOPS=[
 [0,'#edf0c5'],[1,'#bae0ac'],[10,'#6dc3a5'],[50,'#31959d'],[100,'#38588c'],[500,'#462969']
];
export const UNKNOWN_COLOR='#505765', UNASSIGNED_COLOR='#bcb7a2';
const palettes={
 state:['#bd8264','#7cabc1','#86aa79','#b79acd','#d4b975','#ca859c'],
 culture:['#dfa75c','#70c8ac','#ba9fd3','#e88378','#8baed7','#bdca8b','#d28caf','#89b7b3'],
 province:['#88c5b1','#c398b0','#a1abe5','#dfbb75','#b0bf82'],
 religion:['#bca4eb','#e6c484','#70adb6','#db8d9d','#91b787','#8f9fdb','#cda3a4','#dfa677']
};
export function thematicColor(kind,id,source){
 if(/^#[0-9a-f]{6}$/i.test(source??''))return source;
 const palette=palettes[kind];
 let hash=typeof id==='number'?id:0;
 if(typeof id==='string')for(const char of id)hash=Math.imul(hash,31)+char.charCodeAt(0);
 return palette[(Math.imul(hash,2654435761)>>>0)%palette.length];
}
const rgb=hex=>[1,3,5].map(offset=>parseInt(hex.slice(offset,offset+2),16));
const stops=DENSITY_STOPS.map(([value,color])=>[value,rgb(color)]);
const pixel=(r,g,b)=>((255<<24)|(b<<16)|(g<<8)|r)>>>0;
const hexPixel=hex=>pixel(...rgb(hex));
function densityPixel(value){
 const upper=stops.findIndex(([stop])=>stop>value);
 if(upper<1)return pixel(...stops.at(value<=0?0:-1)[1]);
 const [min,a]=stops[upper-1],[max,b]=stops[upper];
 const t=(Math.log1p(value)-Math.log1p(min))/(Math.log1p(max)-Math.log1p(min));
 return pixel(...a.map((start,index)=>Math.round(start+(b[index]-start)*t)));
}

// One shared raster of cell slots serves all thematic modes. The display
// raster is derived and the inspector always queries the original polygons.
export function rasterizeCellSlots(data,width,height){
 const slots=new Uint32Array(width*height);
 for(let index=0;index<data.ids.length;index++){
  if(data.kinds[index]===0||data.kinds[index]===2)continue;
  const rings=cellRings(data,index);
  if(!rings.length)continue;
  const bounds=index*4;
  const yStart=Math.max(0,Math.ceil((90-data.bounds[bounds+3])*height/180-.5));
  const yEnd=Math.min(height-1,Math.floor((90-data.bounds[bounds+1])*height/180-.5));
  const hits=[];
  for(let y=yStart;y<=yEnd;y++){
   hits.length=0;
   const latitude=90-(y+.5)*180/height;
   for(const ring of rings){
    for(let a=0,b=ring.length-2;a<ring.length;b=a,a+=2){
     const ay=ring[a+1],by=ring[b+1];
     if((ay>latitude)===(by>latitude))continue;
     const longitude=ring[a]+(ring[b]-ring[a])*(latitude-ay)/(by-ay);
     hits.push((longitude+180)*width/360);
    }
   }
   hits.sort((a,b)=>a-b);
   for(let i=0;i+1<hits.length;i+=2){
    const start=Math.ceil(hits[i]-.5),end=Math.min(start+width-1,Math.floor(hits[i+1]-.5));
    for(let x=start;x<=end;x++)slots[y*width+((x%width)+width)%width]=index+1;
   }
  }
 }
 return slots;
}

export function themeCellColors(data,{kind,radius,selected,colors,patches=[],masked=false}){
 const patchByRow=new Map(patches);
 const byCell=new Uint32Array(data.ids.length+1);
 const none=hexPixel(UNASSIGNED_COLOR),unavailable=hexPixel(UNKNOWN_COLOR);
 const faded=pixel(70,77,89), ocean=pixel(14,27,41), lake=pixel(26,51,61);
 const palette=new Map();
 for(let index=0;index<data.ids.length;index++){
  if(data.kinds[index]===0||data.kinds[index]===2){
   byCell[index+1]=data.kinds[index]===2?lake:ocean;
   continue;
  }
  const edited=patchByRow.get(index);
  const value=edited??(masked?0:cellValue(data,index,kind));
  let color=unavailable;
  if(kind==='population'){
   const population=masked?0:cellPopulation(data,index);
   const area=landArea(data,index)*radius**2;
   if(edited!==undefined)color=densityPixel(edited);
   else if(population!==null&&area>0)color=densityPixel(population/area);
  }else if(value!==null){
   if(value===0)color=none;
   else if(selected!=null&&value!==selected)color=faded;
   else{
    if(!palette.has(value))palette.set(value,hexPixel(thematicColor(kind,value,colors[value])));
    color=palette.get(value);
   }
  }
  byCell[index+1]=color;
 }
 return byCell;
}

export function themePixels(data,slots,settings,byCell=themeCellColors(data,settings)){
 const pixels=new Uint32Array(slots.length);
 for(let i=0;i<slots.length;i++)pixels[i]=byCell[slots[i]];
 return new Uint8Array(pixels.buffer);
}

// Half alpha marks projected unclaimed land. Zero alpha is outside the
// projected land polygons, where the globe can sample a coastal fallback.
export function politicalCellColors(cells,states){
 const byCell=new Uint32Array(cells.data.ids.length+1);
 const palette=new Map(states.map(({id,source})=>[id,hexPixel(thematicColor('state',id,source.color))]));
 const paint=(row,id)=>{byCell[row+1]=palette.get(id)??0x80000000;};
 if(cells.mask.has('state')){
  byCell.fill(0x80000000,1);
  for(const [row,patch] of cells.rowPatches())paint(row,patch.state);
 }else{
  for(let row=0;row<cells.data.ids.length;row++)paint(row,cells.value(row,'state'));
 }
 return byCell;
}
