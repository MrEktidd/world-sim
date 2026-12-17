// Editable river records are independent of the land raster and derived render atlas.
import {appendRiverSegments,RIVER_W,RIVER_H} from './river-geometry.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const wrap=x=>((x%RIVER_W)+RIVER_W)%RIVER_W;
export function geoPoint(lon,lat){return [wrap((lon+180)/360*RIVER_W),clamp((90-lat)/180*RIVER_H,0,RIVER_H)];}
export function toGeographic(p){return [wrap(p[0])/RIVER_W*360-180,90-p[1]/RIVER_H*180];}
export function makeRiver(id,points,properties={}){
 const nodes=[];for(const p of points){if(!p||!Number.isFinite(p[0])||!Number.isFinite(p[1]))continue;const q=[wrap(p[0]),clamp(p[1],0,RIVER_H)];if(!nodes.length||Math.hypot(q[0]-nodes.at(-1)[0],q[1]-nodes.at(-1)[1])>1e-7)nodes.push(q);}
 const name=String(properties.name||'Unnamed river').slice(0,120);
 return {id:String(id),name,nodes,properties:{...properties},widthScale:clamp(Number(properties.worldbuilderWidth)||1,.25,4)};
}
export function fromGeoJSON(j){
 const result=[],used=new Set();for(const feature of j.features||[]){if(feature.geometry?.type!=='LineString')continue;const p=feature.properties||{};let id=String(p.worldbuilderId??p.id??'river-'+result.length);while(used.has(id))id+='-copy';const r=makeRiver(id,feature.geometry.coordinates.filter(q=>Array.isArray(q)&&Number.isFinite(q[0])&&Number.isFinite(q[1])).map(q=>geoPoint(q[0],q[1])),p);if(r.nodes.length>=2){used.add(id);result.push(r);}}return result;
}
export function exportRivers(rivers){return {type:'FeatureCollection',worldbuilderLayer:'rivers',features:rivers.map(r=>({type:'Feature',geometry:{type:'LineString',coordinates:r.nodes.map(toGeographic)},properties:{...r.properties,name:r.name,worldbuilderId:r.id,worldbuilderWidth:r.widthScale}}))};}
export function deriveRivers(rivers,width=RIVER_W,height=RIVER_H){
 const all=[],alpha=new Uint8Array(width*height),levels=rivers.some(r=>r.stages)?[]:null;
 for(const r of rivers){if(!r.id||!Array.isArray(r.nodes)||r.nodes.length<2)throw Error('A river needs at least two nodes');appendRiverSegments(all,r.nodes,{...r.properties,widthScale:r.widthScale,stages:r.stages},null,levels);}
 for(let i=0;i<all.length;i+=6){const ax=all[i]*width/RIVER_W,ay=all[i+1]*height/RIVER_H,bx=all[i+2]*width/RIVER_W,by=all[i+3]*height/RIVER_H,steps=Math.max(1,Math.ceil(Math.max(Math.abs(bx-ax),Math.abs(by-ay))*2));
  for(let k=0;k<=steps;k++){const t=k/steps,x=((Math.floor(ax+(bx-ax)*t)%width)+width)%width,y=clamp(Math.floor(ay+(by-ay)*t),0,height-1);alpha[y*width+x]=255;}}
 return {segments:new Float32Array(all),alpha,stages:levels?new Float32Array(levels):null};
}
export function applyRiverAlpha(data,alpha){if(data.length!==alpha.length*4)throw Error('River raster size mismatch');for(let i=0;i<alpha.length;i++)data[i*4+3]=alpha[i];}
export function replaceRiver(model,draft,remove=false){const i=model.findIndex(r=>r.id===draft.id);if(remove)return model.filter(r=>r.id!==draft.id);if(draft.nodes.length<2||!draft.nodes.every(p=>p.length===2&&p.every(Number.isFinite)))throw Error('Add at least two valid nodes');const copy=structuredClone(draft);const clean=makeRiver(copy.id,copy.nodes,{...copy.properties,name:copy.name,worldbuilderWidth:copy.widthScale});if(clean.nodes.length<2)throw Error('A river needs two distinct control points');copy.nodes=clean.nodes;copy.widthScale=clean.widthScale;copy.name=clean.name;return i<0?[...model,copy]:model.map((r,j)=>j===i?copy:r);}
