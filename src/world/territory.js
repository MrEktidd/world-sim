import {landArea} from './hydrology.js';
import {CellData,cellPopulation} from './cell-data.js';
import {BIOMES} from '../geo.js';

export const RESTORE=Symbol('restore-source');

// Keys in saves are source cell IDs. All rendering and browsing work in row
// order, so sparse IDs never dictate allocation size.
export class ResolvedCells extends CellData {
 constructor(data,rows=[],mask=[]){
  super(data);
  this.update(rows,mask);
 }
 update(rows,mask){
  if(rows===this.rowsSource&&mask===this.maskSource)return false;
  const before=this.patches;
  const oldMask=this.mask;
  this.rowsSource=rows;
  this.maskSource=mask;
  this.mask=new Set(mask);
  this.patches=new Map(rows);
  this.layers=new Set(mask);
  for(const patch of this.patches.values())for(const kind of Object.keys(patch))this.layers.add(kind);
  this.layerRevisions??=new Map();
  this.coverages??=new Map();
  const changed=new Set([...this.mask,...(oldMask??[])].filter(kind=>this.mask.has(kind)!==Boolean(oldMask?.has(kind))));
  for(const id of new Set([...(before?.keys()??[]),...this.patches.keys()])){
   const prior=before?.get(id), next=this.patches.get(id);
   if(prior===next)continue;
   for(const kind of new Set([...Object.keys(prior??{}),...Object.keys(next??{})])){
    if(prior?.[kind]!==next?.[kind])changed.add(kind);
   }
  }
  for(const kind of changed){
   this.layerRevisions.set(kind,this.layerRevision(kind)+1);
   this.coverages.delete(kind);
  }
  this.updateMembers(before,oldMask);
  return true;
 }
 layerRevision(kind){return this.layerRevisions.get(kind)??0;}
 coverage(kind,id){
  if(!this.data)return null;
  if(kind==='state')return this.stats(id,1);
  if(!this.coverages.has(kind)){
   const group=new Map();
   for(let row=0;row<this.data.ids.length;row++){
    const owner=this.value(row,kind), area=landArea(this.data,row);
    if(!owner||!(area>0)||this.data.kinds[row]!==1)continue;
    if(!group.has(owner))group.set(owner,{count:0,area:0});
    const result=group.get(owner);
    result.count++;
    result.area+=area;
   }
   this.coverages.set(kind,group);
  }
  return this.coverages.get(kind).get(id)??{count:0,area:0};
 }

 base(row,kind){
  if(row<0||!this.data||row>=this.data.ids.length)return null;
  if(this.mask.has(kind))return kind==='population'?null:0;
  return super.value(row,kind);
 }
 value(row,kind){
  return this.patches.get(this.data?.ids[row])?.[kind]??this.base(row,kind);
 }
 population(row,radius,rural=false){
  if(!this.data||row<0||row>=this.data.ids.length)return null;
  const density=this.patches.get(this.data.ids[row])?.population;
  if(density!==undefined)return Number.isFinite(this.data.areas[row])?density*landArea(this.data,row)*radius**2:null;
  if(this.mask.has('population'))return 0;
  if(rural&&this.data.format!=='fmg')return null;
  return cellPopulation(this.data,row);
 }
 rowPatches(){
  const rows=[];
  for(const [id,patch] of this.patches){
   const row=this.row(id);
   if(row>=0)rows.push([row,patch]);
  }
  return rows;
 }
 updateMembers(before,oldMask){
  if(!this.data)return;
  if(!this.members||oldMask?.has('state')!==this.mask.has('state')){
   this.members=new Map();
   for(let row=0;row<this.data.ids.length;row++)this.addMember(this.value(row,'state'),row);
   this.statistics=new Map();
   return;
  }
  if(oldMask?.has('culture')!==this.mask.has('culture')||oldMask?.has('religion')!==this.mask.has('religion')||
     oldMask?.has('population')!==this.mask.has('population'))this.statistics.clear();
  const ids=new Set([...before.keys(),...this.patches.keys()]);
  for(const id of ids){
   const previous=before.get(id), next=this.patches.get(id);
   if(previous===next||['state','culture','religion','population'].every(kind=>previous?.[kind]===next?.[kind]))continue;
   const row=this.row(id);
   if(row<0)continue;
   const from=previous?.state??this.base(row,'state'), to=next?.state??this.base(row,'state');
   this.statistics.delete(from);
   this.statistics.delete(to);
   if(from===to)continue;
   this.members.get(from)?.delete(row);
   this.addMember(to,row);
   for(const neighbour of this.neighbors(row)??[])this.statistics.delete(this.value(this.row(neighbour),'state'));
  }
 }
 addMember(id,row){
  if(!id||this.data.kinds[row]!==1)return;
  if(!this.members.has(id))this.members.set(id,new Set());
  this.members.get(id).add(row);
 }
 stats(id,radius){
  if(!this.members)return null;
  const cached=this.statistics.get(id);
  if(cached?.radius===radius)return cached;
  const result={radius,area:0,biomes:new Float64Array(BIOMES.length),minHeight:null,maxHeight:null,
   neighbours:new Set(),coastal:false,rural:0,count:0,culture:new Map(),religion:new Map()};
  for(const row of this.members.get(id)??[]){
   const area=landArea(this.data,row);
   if(!(area>0))continue;
   result.area+=area;
   result.count++;
   const biome=this.value(row,'biome')??0;
   result.biomes[BIOMES[biome]?biome:0]+=area;
   const elevation=this.value(row,'elevation');
   if(this.data.format==='fmg'&&elevation!==null){
    result.minHeight=Math.min(result.minHeight??elevation,elevation);
    result.maxHeight=Math.max(result.maxHeight??elevation,elevation);
   }
   const rural=this.population(row,radius,true);
   result.rural=rural===null||result.rural===null?null:result.rural+rural;
   for(const kind of ['culture','religion']){
    const value=this.value(row,kind);
    if(value)result[kind].set(value,(result[kind].get(value)??0)+area);
   }
   for(const neighbour of this.neighbors(row)??[]){
    const other=this.row(neighbour), owner=this.value(other,'state');
    if(this.data.kinds[other]===0)result.coastal=true;
    if(this.data.kinds[other]===1&&owner&&owner!==id)result.neighbours.add(owner);
   }
  }
  this.statistics.set(id,result);
  return result;
 }
}

export function applyTerritory(rows,cells,kind,changes){
 const edited=new Map(rows);
 for(const [row,value] of changes){
  const id=cells.data.ids[row];
  if(id===undefined||cells.data.kinds[row]!==1)continue;
  const patch={...edited.get(id)};
  if(value===RESTORE||kind!=='population'&&value===cells.base(row,kind))delete patch[kind];
  else patch[kind]=value;
  if(Object.keys(patch).length)edited.set(id,patch);
  else edited.delete(id);
 }
 return [...edited];
}
