import {cellRings} from './cell-data.js';
import {cellsInBounds} from './cell-index.js';
import {stockKey,stockResolution,stockTile} from '../resources/stocks.js';
import {intersectConvex,localChart,regionGeometry,subtractConvex,triangulate} from './operating-region.js';

function geographicRing(flat,chart){
 const points=[];
 for(let i=0;i<flat.length;i+=2){
  const j=(i+2)%flat.length;
  const dx=flat[j]-flat[i],dy=flat[j+1]-flat[i+1];
  // Source cell edges are linear in longitude/latitude, unlike worksite edges.
  const pieces=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/.1));
  for(let k=0;k<pieces;k++){
   const p=chart.project([flat[i]+dx*k/pieces,flat[i+1]+dy*k/pieces]);
   if(!p)return [];
   points.push(p);
  }
 }
 return points;
}

export function mappedIntersection(geometry,rings){
 const [outer,...holes]=rings;
 const triangles=triangulate(geographicRing(outer,geometry.chart));
 let parts=triangles.flatMap(triangle=>geometry.parts.map(part=>intersectConvex(part,triangle)).filter(part=>part.length));
 for(const ring of holes){
  for(const triangle of triangulate(geographicRing(ring,geometry.chart))){
   parts=parts.flatMap(part=>subtractConvex(part,triangle));
  }
 }
 return parts;
}

function tileRing(tile){
 const {west,south,width,height}=tile;
 return [west,south,west+width,south,west+width,south+height,west,south+height];
}

// Integrate the union in a shared gnomonic chart. Merge cross-section
// intervals before weighting so overlapping faces contribute once.
function unionArea(polygons,radius){
 const edges=polygons.map(part=>part.map(([x,y],i)=>{
  const [previousX,previousY]=part.at(i-1);
  return x<previousX?[x,y,previousX,previousY]:[previousX,previousY,x,y];
 }).filter(([x,,end])=>end-x>1e-9));
 const spans=edges.map(poly=>[Math.min(...poly.map(edge=>edge[0])),Math.max(...poly.map(edge=>edge[2]))]);
 const west=Math.min(...spans.map(span=>span[0])),east=Math.max(...spans.map(span=>span[1]));
 const step=(east-west)/192;
 const cuts=[...new Set([...spans.flat(),...Array.from({length:193},(_,i)=>west+i*step)])].sort((a,b)=>a-b);
 const radiusM=radius*1000;
 let area=0;
 for(let i=1;i<cuts.length;i++){
  const dx=cuts[i]-cuts[i-1],x=cuts[i-1]+dx/2,intervals=[];
  if(dx<1e-7)continue;
  for(let k=0;k<edges.length;k++){
   if(x<=spans[k][0]||x>=spans[k][1])continue;
   let low=Infinity,high=-Infinity;
   for(const [a,y,b,endY] of edges[k])if(x>=a&&x<b){
    const at=y+(x-a)*(endY-y)/(b-a);
    low=Math.min(low,at);high=Math.max(high,at);
   }
   if(low<high)intervals.push([low,high]);
  }
  intervals.sort((a,b)=>a[0]-b[0]);
  const offset=1+(x/radiusM)**2;
  const integral=y=>y/(offset*Math.sqrt(offset+(y/radiusM)**2));
  let top=-Infinity;
  for(const [low,high] of intervals){
   const start=Math.max(low,top);
   if(start>=high)continue;
   area+=(integral(high)-integral(start))*dx;
   top=high;
  }
 }
 return area;
}

export class WorksiteSpatial {
 constructor(data,radius,{resolutionM=100}={}){
  if(!Number.isInteger(resolutionM)||resolutionM<1||resolutionM>100000)
   throw Error('Invalid physical accounting resolution.');
  Object.assign(this,{data,radius,resolutionM,cache:new Map()});
 }

 subdivision(position){
  const id=stockKey(...position,this.radius,this.resolutionM);
  return {id,...stockTile(id,this.radius)};
 }

 cached(position,region){
  const key=JSON.stringify([position,region]);
  const entry=this.cache.get(key)??{geometry:regionGeometry(position,region,this.radius)};
  this.cache.delete(key);
  this.cache.set(key,entry);
  if(this.cache.size>96)this.cache.delete(this.cache.keys().next().value);
  return entry;
 }

 shape(position,region){return this.cached(position,region).geometry;}

 query(position,region){
  const entry=this.cached(position,region);
  if(entry.result)return entry.result;
  const {geometry}=entry,{data}=this,intersections=[];
  if(data)for(const row of cellsInBounds(data.index,data.bounds,geometry.bounds)){
   const parts=mappedIntersection(geometry,cellRings(data,row));
   const areaM2=geometry.area(parts);
   if(areaM2>.001)intersections.push({row,cell:data.ids[row],parts,areaM2});
  }
  entry.result={...geometry,intersections};
  return entry.result;
 }

 // Imported reserves are totals for whole source cells. A footprint receives
 // the fraction represented by its intersected physical area.
 estimate(query,cellTotal){
  return query.intersections.reduce((total,hit)=>{
   const areaM2=this.data.areas[hit.row]*(this.radius*1000)**2;
   return total+(cellTotal(hit)??0)*Math.min(1,hit.areaM2/areaM2);
  },0);
 }

 // Report the union of site footprints in a shared stock tile. Site IDs
 // express access and carry no allocation priority.
 sharedSubdivision(id,sites,density,stock=()=>1){
  const tile=stockTile(id,this.radius);
  if(!tile||stockResolution(id)!==this.resolutionM)throw Error('Invalid subdivision identifier.');
  const ring=tileRing(tile),chart=localChart([tile.lon,tile.lat],this.radius);
  const used=new Map();
  let areaM2=0,quantity=0;
  const siteIds=[];
  for(const {id:siteId,position,region} of [...sites].sort((a,b)=>a.id.localeCompare(b.id))){
   const [west,south,east,north]=this.shape(position,region).bounds;
   const delta=((tile.lon-(west+east)/2+540)%360+360)%360-180;
   if(tile.south>north||tile.south+tile.height<south||Math.abs(delta)>(east-west+tile.width)/2)
    continue;
   const query=this.query(position,region);
   const tileParts=mappedIntersection(query,[ring]);
   const sameChart=p=>chart.project(query.chart.unproject(p));
   const covered=[];
   const add=(hit,pieces)=>{
    if(!pieces.length)return;
    const entry=used.get(hit.cell)??{hit,parts:[]};
    entry.parts.push(...pieces.map(part=>part.map(sameChart)));
    used.set(hit.cell,entry);
   };
   for(const hit of query.intersections){
    const pieces=hit.parts.flatMap(part=>tileParts.map(tilePart=>intersectConvex(part,tilePart)).filter(p=>p.length));
    covered.push(...pieces);
    add(hit,pieces);
   }
   // Open water can exist outside the imported footprint. Keep that part of
   // the tile addressable so fisheries share the same stock there as well.
   if(query.area(tileParts)-query.area(covered)>.001){
    let unmapped=tileParts;
    for(const part of covered)unmapped=unmapped.flatMap(piece=>subtractConvex(piece,part));
    add({row:-1,cell:null},unmapped);
   }
   if(tileParts.length)siteIds.push(siteId);
  }
  for(const {hit,parts} of used.values()){
   const area=unionArea(parts,this.radius);
   areaM2+=area;
   quantity+=area/1e6*density(hit)*stock(id,hit);
  }
  return {id,siteIds,areaM2,quantity};
 }
}
