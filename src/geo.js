import {lakeAt} from './world/hydrology.js';
export const BIOMES=['Marine','Hot desert','Cold desert','Savanna','Grassland','Tropical seasonal forest','Temperate deciduous forest','Tropical rainforest','Temperate rainforest','Taiga','Tundra','Glacier','Wetland'];
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const wrap=x=>((x+180)%360+360)%360-180;
export const toUV=(lon,lat)=>[(wrap(lon)+180)/360,(90-clamp(lat,-90,90))/180];
export const DEFAULT_VIEW={yaw:-0.38,pitch:0.23,distance:3.05};
export function rotate(v,yaw,pitch){const c=Math.cos(pitch),s=Math.sin(pitch),a=Math.cos(yaw),b=Math.sin(yaw);const y=c*v[1]+s*v[2],z=-s*v[1]+c*v[2];return [a*v[0]+b*z,y,-b*v[0]+a*z]}
export function pick(x,y,w,h,view){const p=[(2*x-w)/h*.48,(h-2*y)/h*.48,-1],l=Math.hypot(...p),d=p.map(v=>v/l);const b=view.distance*d[2],disc=b*b-view.distance**2+1;if(disc<0)return null;const t=(view.distance-1)*(view.distance+1)/(-b+Math.sqrt(disc));if(t<0)return null;const n=rotate([t*d[0],t*d[1],view.distance+t*d[2]],view.yaw,view.pitch);return {lat:Math.asin(clamp(n[1],-1,1))*180/Math.PI,lon:Math.atan2(n[0],n[2])*180/Math.PI}}
export function sample(surface,lon,lat){const [u,v]=toUV(lon,lat),x=Math.min(surface.width-1,Math.floor(u*surface.width)),y=Math.min(surface.height-1,Math.floor(v*surface.height)),i=(y*surface.width+x)*4;const generatedLake=surface.hydrology&&lakeAt(surface.hydrology,lon,lat);
 if(generatedLake)return {height:Math.round(20+80*generatedLake.level),biome:0,type:2,river:0,generatedLake};
 return {height:surface.data[i],biome:surface.data[i+1],type:surface.data[i+2],river:surface.data[i+3]}}

// Inverse of pick(): world longitude/latitude to canvas CSS pixels.
export function project(lon,lat,w,h,view,clampToHorizon=false){
 return projectPoint(lon,lat,clampToHorizon,w/2,h/2,h/.96,view.distance,
  Math.cos(view.yaw),Math.sin(view.yaw),Math.cos(view.pitch),Math.sin(view.pitch));
}

// Reuse the camera transform when drawing a batch of points in the same view.
export function viewportProjector(w,h,{yaw,pitch,distance}){
 const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),s=Math.sin(pitch);
 const centerX=w/2,centerY=h/2,scale=h/.96;
 return (lon,lat,clampToHorizon=false)=>
  projectPoint(lon,lat,clampToHorizon,centerX,centerY,scale,distance,a,b,c,s);
}

function projectPoint(lon,lat,clampToHorizon,centerX,centerY,scale,distance,a,b,c,s){
 const l=lon*Math.PI/180,p=lat*Math.PI/180,cp=Math.cos(p);
 const x=Math.sin(l)*cp,y=Math.sin(p),z=Math.cos(l)*cp;
 const vx=a*x-b*z,rz=b*x+a*z,vy=c*y-s*rz,vz=s*y+c*rz;
 if(vz<1/distance){
  if(!clampToHorizon)return null;
  // Keep off-globe vertices on the limb for regional polygon fills.
  const length=Math.hypot(vx,vy);
  if(!length)return null;
  const limb=scale/Math.sqrt(distance**2-1);
  return {x:centerX+vx/length*limb,y:centerY-vy/length*limb};
 }
 const k=scale/(distance-vz);
 return {x:centerX+vx*k,y:centerY-vy*k};
}
