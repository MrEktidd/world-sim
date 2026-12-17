import {angle,cross,dot,polygonArea,vector} from '../planet-model.js';
import {wrap} from '../geo.js';

const rad=Math.PI/180;
const tau=2*Math.PI;
export const MAX_VERTICES=64;
export const validPosition=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
const point=([lon,lat])=>({lon,lat});
const geographic=([x,y,z])=>[wrap(Math.atan2(x,z)/rad),Math.atan2(y,Math.hypot(x,z))/rad];
export const distanceM=(a,b,radius)=>angle(vector(point(a)),vector(point(b)))*radius*1000;

// Gnomonic chart: straight segments here are shortest great-circle arcs.
export function localChart(position,radius){
 const center=vector(point(position)),lon=position[0]*rad,east=[Math.cos(lon),0,-Math.sin(lon)];
 const north=cross(center,east),scale=radius*1000;
 return {
  project(p){
   const v=vector(point(p)),depth=dot(v,center);
   return depth>1e-8?[dot(v,east)*scale/depth,dot(v,north)*scale/depth]:null;
  },
  unproject([x,y]){
   return geographic(center.map((value,i)=>value+(east[i]*x+north[i]*y)/scale));
  }
 };
}

export function destination(position,metres,bearing,radius){
 const center=vector(point(position)),lon=position[0]*rad;
 const east=[Math.cos(lon),0,-Math.sin(lon)],north=cross(center,east);
 const arc=metres/(radius*1000),co=Math.cos(arc),si=Math.sin(arc);
 return geographic(center.map((value,i)=>value*co+(north[i]*Math.cos(bearing)+east[i]*Math.sin(bearing))*si));
}

export function capBounds([lon,lat],metres,radius){
 const arc=metres/(radius*1000),dy=arc/rad;
 const dx=Math.abs(lat)+dy>=90?180:Math.asin(Math.min(1,Math.sin(arc)/Math.cos(lat*rad)))/rad;
 return [lon-dx,Math.max(-90,lat-dy),lon+dx,Math.min(90,lat+dy)];
}

const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const signedArea=ring=>ring.reduce((sum,p,i)=>sum+turn(ring[0],p,ring[(i+1)%ring.length]),0)/2;
const close=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.001;
const contains=(a,b,p)=>Math.min(a[0],b[0])-.001<=p[0]&&Math.max(a[0],b[0])+.001>=p[0]&&
 Math.min(a[1],b[1])-.001<=p[1]&&Math.max(a[1],b[1])+.001>=p[1];
function crosses(a,b,c,d){
 const u=turn(a,b,c),v=turn(a,b,d),w=turn(c,d,a),x=turn(c,d,b);
 const side=n=>Math.abs(n)<1e-7?0:Math.sign(n);
 return side(u)*side(v)<0&&side(w)*side(x)<0||
  !side(u)&&contains(a,b,c)||!side(v)&&contains(a,b,d)||!side(w)&&contains(c,d,a)||!side(x)&&contains(c,d,b);
}

export function triangulate(ring){
 const points=ring.filter((p,i)=>!close(p,ring[(i+ring.length-1)%ring.length]));
 if(signedArea(points)<0)points.reverse();
 const result=[];
 while(points.length>3){
  const ear=points.findIndex((b,i)=>{
   const a=points.at(i-1),c=points[(i+1)%points.length],bend=turn(a,b,c);
   if(Math.abs(bend)<1e-7)return contains(a,c,b);
   return bend>0&&!points.some(p=>p!==a&&p!==b&&p!==c&&
    turn(a,b,p)>=0&&turn(b,c,p)>=0&&turn(c,a,p)>=0);
  });
  if(ear<0)return [];
  const a=points.at(ear-1),b=points[ear],c=points[(ear+1)%points.length];
  if(turn(a,b,c)>1e-7)result.push([a,b,c]);
  points.splice(ear,1);
 }
 if(points.length===3&&signedArea(points)>1e-7)result.push(points);
 return result;
}

function halfPlane(polygon,a,b,sign){
 const edge=Math.hypot(a[0]-b[0],a[1]-b[1]);
 if(edge<1e-7)return polygon;
 const tolerance=edge*1e-7;
 const side=p=>{
  const value=sign*turn(a,b,p);
  return Math.abs(value)<=tolerance?0:value;
 };
 const out=[];
 for(let i=0;i<polygon.length;i++){
  const p=polygon.at(i-1),q=polygon[i],u=side(p),v=side(q);
  if(u*v<0){
   const t=u/(u-v);
   out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);
  }
  if(v>=0)out.push(q);
 }
 return out.length>=3&&signedArea(out)>1e-7?out:[];
}

export function intersectConvex(polygon,clip){
 for(let i=0;i<clip.length&&polygon.length;i++)polygon=halfPlane(polygon,clip.at(i-1),clip[i],1);
 return polygon;
}

export function subtractConvex(polygon,clip){
 if(!intersectConvex(polygon,clip).length)return [polygon];
 const parts=[];
 for(let i=0;i<clip.length&&polygon.length;i++){
  const a=clip.at(i-1),b=clip[i],outside=halfPlane(polygon,a,b,-1);
  if(outside.length)parts.push(outside);
  polygon=halfPlane(polygon,a,b,1);
 }
 return parts;
}

// Inverse of the spherical-cap area used for circle validation.
export function circleRadiusForArea(areaM2,radius){
 return radius*2000*Math.asin(Math.min(1,Math.sqrt(areaM2/Math.PI)/(radius*2000)));
}

export function regionOutline(position,region,radius){
 if(region.type==='polygon')return region.vertices;
 if(!(region.radiusM>0))return [];
 return Array.from({length:128},(_,i)=>destination(position,region.radiusM,-i*tau/128,radius));
}

export function regionGeometry(position,region,radius){
 if(!validPosition(position)||!region)throw Error('Choose a worksite position and operating area.');
 const circle=region.type==='circle';
 if(circle&&(!Number.isFinite(region.radiusM)||region.radiusM<1||region.radiusM>=radius*1000*Math.PI/3))
  throw Error('Enter a positive operating radius within the local hemisphere.');
 if(!circle&&(region.type!=='polygon'||!Array.isArray(region.vertices)||region.vertices.length<3||
  region.vertices.length>MAX_VERTICES||!region.vertices.every(validPosition)))
  throw Error('Complete a polygon with 3–'+MAX_VERTICES+' valid vertices.');
 const chart=localChart(position,radius),outline=regionOutline(position,region,radius);
 const reach=circle?region.radiusM:Math.max(...outline.map(vertex=>distanceM(position,vertex,radius)));
 if(reach>=radius*1000*Math.PI/3)throw Error('Keep the operating region within a local hemisphere.');
 const ring=outline.map(chart.project);
 if(!circle){
  for(let i=0;i<ring.length;i++){
   const a=ring[i],b=ring[(i+1)%ring.length],c=ring.at(i-1);
   if(close(a,b)||Math.abs(turn(c,a,b))<1e-7&&!contains(c,b,a))
    throw Error('The polygon contains duplicate vertices or a reversed edge.');
   for(let j=i+2;j<ring.length;j++){
    if(i===0&&j===ring.length-1)continue;
    if(crosses(a,b,ring[j],ring[(j+1)%ring.length]))throw Error('The polygon crosses itself.');
   }
  }
 }
 const area=parts=>parts.reduce((sum,part)=>sum+polygonArea(part.map(p=>point(chart.unproject(p))),radius)*1e6,0);
 const parts=circle?[signedArea(ring)>0?ring:ring.reverse()]:triangulate(ring);
 const areaM2=circle?4*Math.PI*(radius*1000*Math.sin(reach/(radius*2000)))**2:area(parts);
 if(!parts.length||areaM2<1)throw Error('Select an operating area of at least 1 m².');
 return {chart,outline,parts,area,areaM2,bounds:capBounds(position,reach+1,radius)};
}

export function regionContains(geometry,position){
 const point=geometry.chart.project(position);
 return point&&geometry.parts.some(part=>part.every((vertex,i)=>turn(part.at(i-1),vertex,point)>=-1e-5));
}

export function farthestDistance(origin,position,region,radius){
 if(region.type==='circle')return distanceM(origin,position,radius)+region.radiusM;
 // Check both endpoints and the interior extrema of every great-circle edge.
 const center=vector(point(origin)),vertices=region.vertices.map(p=>vector(point(p)));
 return Math.max(...vertices.map((a,i)=>{
  const b=vertices[(i+1)%vertices.length],span=angle(a,b),normal=cross(a,b),length=Math.hypot(...normal);
  const tangent=cross(normal,a).map(x=>x/length),x=dot(center,a),y=dot(center,tangent);
  const t=(Math.atan2(y,x)+Math.PI+tau)%tau;
  const farthest=t<span?angle(center,a.map((value,k)=>value*Math.cos(t)+tangent[k]*Math.sin(t))):
   Math.max(angle(center,a),angle(center,b));
  return radius*1000*farthest;
 }));
}

// Keep the part west of a local chart ordinate. Bisect by physical area,
// which gives the same excess convention for adding and dragging vertices.
export function splitRegionArea(geometry,permittedM2){
 const {parts,chart,area}=geometry;
 const xs=parts.flatMap(part=>part.map(point=>point[0]));
 let west=Math.min(...xs),east=Math.max(...xs);
 const total=area(parts);
 const target=total*permittedM2/geometry.areaM2;
 const clip=(x,sign)=>parts.map(part=>halfPlane(part,[x,-1],[x,1],sign)).filter(part=>part.length);
 for(let i=0;i<23;i++){
  const mid=(west+east)/2;
  if(area(clip(mid,1))<target)west=mid;
  else east=mid;
 }
 const edge=(west+east)/2;
 return {valid:clip(edge,1).map(part=>part.map(chart.unproject)),
  excess:clip(edge,-1).map(part=>part.map(chart.unproject))};
}
