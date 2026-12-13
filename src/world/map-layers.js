import {routeLength,polygonArea,vector,angle} from '../planet-model.js';
import {mapPoint} from './world-placement.js';

export const LAYER_TYPES={routes:'route',markers:'poi',zones:'zone'};
export const LAYER_KEYS=Object.keys(LAYER_TYPES);
const hydrology=['worldbuilderId','worldbuilderWidth','source','mouth','basin','discharge','widthFactor','sourceWidth','parent'];

// FMG exports both routes and rivers as lines, and both zones and cells as polygons.
// Do not use filenames (or 'group' alone) to choose a destructive import path.
function featureKind(feature){
 const p=feature?.properties??{};
 switch(feature?.geometry?.type){
  case 'Point':return 'markers';
  case 'LineString':return Object.hasOwn(p,'group')&&!hydrology.some(k=>Object.hasOwn(p,k))?'routes':'rivers';
  case 'MultiPolygon':return 'zones';
  case 'Polygon':return Object.hasOwn(p,'cells')||Object.hasOwn(p,'color')&&!Object.hasOwn(p,'height')?'zones':'cells';
 }
}

export function collectionKind(json){
 if(json.worldbuilderLayer==='rivers'&&json.features.every(f=>f?.geometry?.type==='LineString'))return 'rivers';
 const first=json.features.find(f=>f?.geometry);
 const kind=featureKind(first);
 if(!kind)throw Error('Empty or unsupported GeoJSON. Choose a populated Azgaar export.');
 if(json.features.some(f=>featureKind(f)!==kind))throw Error('Mixed GeoJSON layers. Choose one Azgaar export per file.');
 return kind;
}

const text=value=>typeof value==='string'?value.trim():'';
const validId=id=>Number.isSafeInteger(id)&&id>=0;
const coordinate=p=>({lon:p[0],lat:p[1]});
const normal=p=>vector(coordinate(p));
const validPoint=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&
 Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
const ring=r=>Array.isArray(r)&&r.length>=4&&r.every(validPoint)&&r[0][0]===r.at(-1)[0]&&r[0][1]===r.at(-1)[1];

export function markerGlyph(icon){
 if(/^glyph-[0-9a-f]{1,6}(-[0-9a-f]{1,6}){0,7}$/i.test(icon)){
  const codes=icon.split('-').slice(1).map(code=>parseInt(code,16));
  if(codes.every(code=>code>=32&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)))return String.fromCodePoint(...codes);
 }
 return icon&&icon.length<=4?icon:'◆';
}

// A spherical cap gives a cheap conservative rejection test even across ±180°.
function bounds(points){
 const center=[0,0,0];
 for(const point of points){
  const v=normal(point);
  for(let i=0;i<3;i++)center[i]+=v[i];
 }
 const length=Math.hypot(...center);
 if(length<1e-8)return {center:normal(points[0]),radius:Math.PI};
 for(let i=0;i<3;i++)center[i]/=length;
 let radius=0;
 for(const p of points)radius=Math.max(radius,angle(center,normal(p)));
 return {center,radius:radius>=Math.PI/2?Math.PI:radius};
}

export function parseLayer(kind,json){
 if(!LAYER_KEYS.includes(kind)||json?.type!=='FeatureCollection'||!Array.isArray(json.features)||collectionKind(json)!==kind)
  throw Error('Choose an Azgaar '+kind+' GeoJSON export.');
 const ids=new Set();
 return json.features.map(({type,geometry,properties:p},index)=>{
  const check=(ok,what)=>{if(!ok)throw Error('Invalid '+kind+' feature '+(index+1)+' · '+what+'.');};
  check(type==='Feature'&&validId(p?.id)&&!ids.has(p.id),'missing or duplicate Azgaar ID');
  ids.add(p.id);
  const c=geometry.coordinates;
  const record={id:p.id,key:LAYER_TYPES[kind]+':'+p.id,name:text(p.name),type:text(p.type),layer:kind};
  if(kind==='markers'){
   check(validPoint(c),'expected longitude and latitude');
   const note=text(p.note).replace(/<br\s*\/?>|<\/p>/gi,'\n').replace(/<[^>]*>/g,'').replaceAll('&amp;','&').trim();
   return {...record,position:c.slice(0,2),center:normal(c),radius:0,note,glyph:markerGlyph(text(p.icon)),
    fill:text(p.fill),stroke:text(p.stroke),size:Number.isFinite(p.size)?p.size:null};
  }
  if(kind==='routes'){
   check(Array.isArray(c)&&c.length>=2&&c.every(validPoint)&&text(p.group),'expected a route group and at least two valid points');
   const radians=routeLength(c.map(coordinate),1);
   check(radians>0,'zero length');
   return {...record,...bounds(c),type:text(p.group),points:c,radians,position:c[Math.floor(c.length/2)].slice(0,2)};
  }
  const polygons=geometry.type==='Polygon'?[c]:c;
  check(Array.isArray(polygons)&&polygons.length&&polygons.every(part=>Array.isArray(part)&&part.length&&part.every(ring)),
   'expected closed polygon rings');
  check(p.cells==null||Array.isArray(p.cells)&&p.cells.every(validId),'invalid cell IDs');
  let area=0;
  for(const part of polygons)part.forEach((r,i)=>{area+=(i?-1:1)*polygonArea(r.map(coordinate),1);});
  check(area>0,'empty or degenerate zone');
  const cap=bounds(polygons.flatMap(part=>part[0]));
  const [x,y,z]=cap.center;
  const position=[Math.atan2(x,z)*180/Math.PI,Math.atan2(y,Math.hypot(x,z))*180/Math.PI];
  return {...record,...cap,position,polygons,area,color:text(p.color),cells:p.cells};
 });
}

export function transformMapLayers(layers,placement){
 const transform=p=>{
  const [lon,lat]=mapPoint(p,placement);
  return [Math.max(-180,Math.min(180,lon)),Math.max(-90,Math.min(90,lat))];
 };
 return Object.fromEntries(Object.entries(layers??{}).map(([kind,records])=>[kind,records.map(record=>{
  if(kind==='markers'){
   const position=transform(record.position);
   return {...record,position,center:normal(position)};
  }
  if(kind==='routes'){
   const points=record.points.map(transform);
   return {...record,...bounds(points),points,radians:routeLength(points.map(coordinate),1),position:points[Math.floor(points.length/2)]};
  }
  const polygons=record.polygons.map(part=>part.map(ring=>ring.map(transform)));
  const cap=bounds(polygons.flatMap(part=>part[0]));
  const [x,y,z]=cap.center;
  const position=[Math.atan2(x,z)*180/Math.PI,Math.atan2(y,Math.hypot(x,z))*180/Math.PI];
  let area=0;
  for(const part of polygons)part.forEach((ring,i)=>{area+=(i?-1:1)*polygonArea(ring.map(coordinate),1);});
  return {...record,...cap,polygons,position,area};
 })]));
}
