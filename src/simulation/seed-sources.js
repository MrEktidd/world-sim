import {crops} from '../definitions/cultivation.js';
import {distanceM} from '../world/operating-region.js';
import {economicIndex} from './economy.js';
import {availableQuantity} from './inventory.js';
import {quantityFromTicks,quantityTicks} from './quantity.js';

const goods=new Set([...crops.values()].map(crop=>crop.seedGood));
const index=new WeakMap();
const empty=new Map();

// One pass per immutable inventory snapshot, shared by farm inspectors.
// Cargo in transit is not a storage holder.
export function seedStocks(state,nationId){
 let byNation=index.get(state.inventories);
 if(!byNation){
  byNation=new Map();
  for(const inv of Object.values(state.inventories)){
   for(const [id,amount] of Object.entries(inv.goods)){
    if(!goods.has(id)||!amount)continue;
    if(!byNation.has(inv.ownerId))byNation.set(inv.ownerId,new Map());
    const byGood=byNation.get(inv.ownerId);
    if(!byGood.has(id))byGood.set(id,{stored:0,available:0,sources:[]});
    const row=byGood.get(id),free=availableQuantity(inv,id);
    row.stored+=quantityTicks(id,amount);
    row.available+=quantityTicks(id,free);
    row.sources.push({inventoryId:inv.id,holderId:inv.holderId,amount,free});
   }
  }
  for(const byGood of byNation.values())for(const [id,row] of byGood){
   row.stored=quantityFromTicks(id,row.stored);
   row.available=quantityFromTicks(id,row.available);
  }
  index.set(state.inventories,byNation);
 }
 return byNation.get(nationId)??empty;
}

export function nearestSeedSources(state,world,farm,good,limit=8){
 const stock=seedStocks(state,farm.ownerId).get(good);
 const {holders}=economicIndex(state);
 const nearest=[],cap=Math.min(8,Math.max(0,Math.floor(limit)));
 if(!cap)return {rows:[],hidden:stock?.sources.length??0};
 let total=0;
 for(const source of stock?.sources??[]){
  const holder=holders.get(source.holderId);
  if(!holder?.position)continue;
  total++;
  const distance=distanceM(farm.position,holder.position,world.radius);
  const row={...source,name:holder.name,distance};
  const at=nearest.findIndex(prior=>prior.distance>distance||prior.distance===distance&&prior.inventoryId>row.inventoryId);
  if(at>=0)nearest.splice(at,0,row);
  else if(nearest.length<cap)nearest.push(row);
  if(nearest.length>cap)nearest.pop();
 }
 return {rows:nearest,hidden:total-nearest.length};
}
