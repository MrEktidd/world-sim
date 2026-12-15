import {landArea} from '../world/hydrology.js';
import {placementTerrain,searchDryLand} from '../world/geographic-terrain.js';
import {geographicRules} from '../definitions/geographic.js';
import {CellData,validCellCache,cellRings} from '../world/cell-data.js';

export function foundation(data,radius,hydrology,surface){
 if(!validCellCache(data)||!data.adjacency.length||!Number.isFinite(radius)||radius<=0)
  throw Error('Dawn requires Azgaar Full JSON with cell polygons, land classification and adjacency.');
 const cells=new CellData(data);
 cells.hydrology=hydrology;
 setPlacementSurface(cells,surface,radius);
 let land=false;
 for(let row=0;row<data.ids.length;row++){
  if(data.kinds[row]>2||!(data.areas[row]>0)||!Number.isFinite(data.areas[row])||!data.columns.adjacency?.[row])
   throw Error('Missing geometry, land classification or neighbors for cell '+data.ids[row]+'. Export Full JSON.');
  land ||= landArea(data,row)>0;
  for(let j=data.neighbors[row];j<data.neighbors[row+1];j++){
   const other=cells.row(data.adjacency[j]);
   if(other<0||other===row)throw Error('Invalid adjacency at cell '+data.ids[row]+'.');
  }
 }
 if(!land)throw Error('This map has no land to settle.');
 return {cells,radius};
}

export function claim({cells,radius},id,rules,owners){
 const {data}=cells;
 const queue=[id],seen=new Set(queue),ids=[];
 let area=0;
 for(const candidate of queue){
  const row=cells.row(candidate);
  if(row<0)throw Error('Select a mapped cell.');
  if(!landArea(data,row)||Object.hasOwn(owners,candidate)){
   if(candidate===id)throw Error('Select unoccupied land.');
   continue;
  }
  const size=landArea(data,row)*radius**2;
  // The capital cell is indivisible even on a coarse map.
  if(ids.length&&area+size>rules.areaKm2)continue;
  ids.push(candidate);
  area+=size;
  if(ids.length>=rules.maxCells||area>=rules.areaKm2)break;
  for(const neighbor of cells.neighbors(row)){
   if(!seen.has(neighbor)){seen.add(neighbor);queue.push(neighbor);}
  }
 }
 return {ids,area};
}

export function setPlacementSurface(cells,surface,radius){
 cells.radius=radius;
 cells.placementSurface=surface?.data?{...surface,planet:{...surface.planet,radiusKm:radius}}:null;
}

// Cells GeoJSON has polygons but usually no separate site coordinate.
export function settlementPosition(cells,id,preferred){
 const row=cells.row(id),{data}=cells;
 if(row<0)throw Error('Select a mapped cell.');
 let [lon,lat]=data.centers.subarray(row*2,row*2+2);
 if(!Number.isFinite(lon)){
  const [west,south,east,north]=data.bounds.subarray(row*4,row*4+4);
  lon=((west+east)/2+540)%360-180;
  lat=(south+north)/2;
 }
 const habitable=(x,y)=>{
  const site=placementTerrain(cells,[x,y]);
  return site.terrain==='land'&&site.row===row;
 };
 const wrap=x=>((x+180)%360+360)%360-180;
 const origin=preferred??[wrap(lon),lat];
 const site=searchDryLand(cells,origin,cells.radius,geographicRules.automaticSearchM,p=>cells.pick(...p)===row);
 if(site)return site;
 // A rounded or concave source center need not prevent founding.
 // Find a deterministic interior point using actual polygon scanlines.
 const [,south,,north]=data.bounds.subarray(row*4,row*4+4);
 const rings=cellRings(data,row);
 for(const fraction of [.5,.25,.75,.125,.875,.375,.625]){
  const y=south+(north-south)*fraction,hits=[];
  for(const ring of rings)for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
   const ax=ring[j],ay=ring[j+1],bx=ring[i],by=ring[i+1];
   if((ay>y)!==(by>y))hits.push(ax+(y-ay)*(bx-ax)/(by-ay));
  }
  hits.sort((a,b)=>a-b);
  for(let i=0;i+1<hits.length;i+=2){
   for(const offset of [.5,.25,.75,.125,.875]){
    const x=wrap(hits[i]+(hits[i+1]-hits[i])*offset);
    if(habitable(x,y))return [x,y];
   }
  }
 }
 throw Error('This cell lacks a valid settlement site. Select nearby land.');
}
