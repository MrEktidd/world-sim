import {sample,clamp,toUV} from '../geo.js';
import {rulesFor} from '../resource-rules.js';
import {seedHash,noise,vector,lattice} from './noise.js';
import {RESOURCES} from './registry.js';

const wetness=[1,.08,.14,.32,.45,.65,.68,.94,.87,.6,.3,0,.98];
const rad=Math.PI/180;

// Compile once per field. A world gate controls native ranges independently of climate.
export function occurrenceSampler(surface,r,generation){
 const eco=generation?.rules?.ecosystem;
 const {frequency,size,richness,layout}=rulesFor(generation,r.id);
 const abundance=richness*(eco?.categories[r.group]??100)*(eco?.abundance??100)/1000000;
 const planet=surface.planet;
 const seed=seedHash([planet?.seed||planet?.id||surface.name,eco?.version,r.id,layout,eco?.offsets[r.id]??0].join(':'));
 if(!eco||(eco.species&&eco.species[r.id]!==1)||!abundance||(!eco.guarantee&&!eco.diversity)||(!eco.guarantee&&lattice(0,0,0,seed)>.009*eco.diversity))return null;
 const {habitat:h,capacity}=r.components;
 const type={land:1,fresh:2,sea:0}[h.medium];
 const scale=360/size;
 const threshold=.5+(eco.isolation-50)/180+(100-frequency)/400+(100-eco.diversity)/400;
 return (lon,lat)=>{
  const c=sample(surface,lon,lat);
  if(c.type!==type||type===1&&c.biome===11)return null;
  let measured;
  if(type===1&&surface.temperature){
   const [u,v]=toUV(lon,lat);
   measured=surface.temperature[Math.min(surface.height-1,Math.floor(v*surface.height))*surface.width+Math.floor(u*surface.width)];
  }
  const temperature=measured?measured-81:30-.48*Math.abs(lat)-(type===1?Math.max(0,c.height-25)*.32:0);
  const thermal=1-Math.abs(temperature-h.temperature)/15;
  if(thermal<=0)return null;
  let suitability=thermal;
  if(type===1){
   const moisture=Math.min(1,(wetness[c.biome]??.45)+(c.river ? .2 : 0));
   const forest=c.biome>=5&&c.biome<=9;
   suitability*=Math.max(0,1-Math.abs(moisture-h.moisture)/.52);
   if(!forest)suitability*=1-(h.forestAffinity??0);
  }
  if(suitability<.12)return null;
  const [x,y,z]=vector(lon*rad,lat*rad);
  const regional=noise(x,y,z,scale,seed);
  const local=noise(x,y,z,scale*5,seed^0x57336);
  const presence=clamp((regional+.28*(local-.5)-threshold)*5,eco.guarantee ? .065 : 0,1);
  const potential=capacity*suitability;
  const current=potential*clamp(presence*(.45+.55*local)*abundance,0,1);
  return {suitability,current,potential};
 };
}
export function biologicalField(surface,r,width,height,generation,mask){
 const field=new Uint8Array(width*height);
 const at=occurrenceSampler(surface,r,generation);
 if(!at)return field;
 for(let y=0,i=0;y<height;y++){
  const lat=90-(y+.5)*180/height;
  for(let x=0;x<width;x++,i++){
   if(mask&&!mask[i])continue;
   const value=at((x+.5)*360/width-180,lat);
   if(value?.current)field[i]=Math.max(1,Math.round(value.current*255/r.components.capacity));
  }
 }
 return field;
}

export function survey(surface,generation,{lon,lat},nearby=false){
 if(!generation?.rules?.ecosystem)return [];
 const rows=[];
 for(const r of RESOURCES){
  if(r.kind!=='wild')continue;
  const at=occurrenceSampler(surface,r,generation);
  if(!at)continue;
  let best;
  const radius=nearby?1:0;
  for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
   const value=at(lon+x*.35,clamp(lat+y*.35,-90,90));
   if(value?.current&&(!best||best.current<value.current))best=value;
  }
  if(best)rows.push(r.name+' · '+best.current.toPrecision(2)+' / '+best.potential.toPrecision(2)+' '+r.unit+' · '+Math.round(best.suitability*100)+'% suitable');
 }
 return rows;
}
