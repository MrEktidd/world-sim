import {cellRings} from './cell-data.js';
import {cellsInBounds} from './cell-index.js';
import {polygonArea} from '../planet-model.js';
import {stockKey,stockTile} from '../resources/stocks.js';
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

 // Allocate only the part of each subdivision and source cell not already
 // counted by an earlier site. All sites read the same underlying stock.
 // The caller chooses which subdivisions to materialize and which resource to query.
 allocateSubdivision(id,sites,density,stock=()=>1){
  const tile=stockTile(id,this.radius);
  if(!tile)throw Error('Invalid subdivision identifier.');
  const ring=tileRing(tile),chart=localChart([tile.lon,tile.lat],this.radius);
  const used=new Map();
  return sites.map(({id:siteId,position,region})=>{
   const query=this.query(position,region);
   const [west,south,east,north]=query.bounds;
   const delta=((tile.lon-(west+east)/2+540)%360+360)%360-180;
   if(tile.south>north||tile.south+tile.height<south||Math.abs(delta)>(east-west+tile.width)/2)
    return {id:siteId,areaM2:0,quantity:0};
   const tileParts=mappedIntersection(query,[ring]);
   const sameChart=p=>chart.project(query.chart.unproject(p));
   let areaM2=0,quantity=0;
   for(const hit of query.intersections){
    const allocated=used.get(hit.cell)??[];
    const pieces=hit.parts.flatMap(part=>tileParts.map(tilePart=>intersectConvex(part,tilePart)).filter(p=>p.length))
     .map(part=>part.map(sameChart));
    for(const polygon of pieces){
     let free=[polygon];
     for(const previous of allocated)free=free.flatMap(part=>subtractConvex(part,previous));
     const area=free.reduce((sum,part)=>sum+polygonArea(part.map(p=>{
      const [lon,lat]=chart.unproject(p);
      return {lon,lat};
     }),this.radius)*1e6,0);
     if(!area)continue;
     allocated.push(...free);
     areaM2+=area;
     quantity+=area/1e6*density(hit)*stock(id,hit);
    }
    used.set(hit.cell,allocated);
   }
   return {id:siteId,areaM2,quantity};
  });
 }
}
