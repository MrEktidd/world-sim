import {afterSeedReserve} from './seed-reserves.js';
import {landArea} from '../world/hydrology.js';
import {registry} from '../resources/registry.js';
import {inventoryId} from './inventory.js';
import {geographicDefinitions,eligibleResources} from '../definitions/geographic.js';
import {strategies} from '../definitions/civilization.js';
import {destination,distanceM} from '../world/operating-region.js';
import {settlementPosition,claim} from './foundation.js';
import {economicIndex,workforceSummary,housingId} from './economy.js';
import {settlementFood} from './food.js';
import {learnedKnowledge} from '../definitions/technologies.js';
import {eligible} from './research.js';

const personalities=Object.keys(strategies);
const dryAreas=new WeakMap();
export function rivalCount(world,amount=0,perKm2=0){
 if(!Number.isInteger(amount)||amount<0||amount>200||![0,1e6,1e7].includes(perKm2))
  throw Error('Choose 0–200 rivals and a valid land area.');
 if(!perKm2||!amount)return amount;
 const data=world.cells.data;
 if(!dryAreas.has(data)){
  let area=0;
  for(let row=0;row<data.ids.length;row++)area+=landArea(data,row);
  dryAreas.set(data,area);
 }
 return Math.min(200,Math.round(dryAreas.get(data)*world.radius**2*amount/perKm2));
}
// Prefer a nearby trading partner, then disperse over a bounded seed-dependent sample.
export function* locations(world,state,count){
 const {cells,radius}=world,ids=cells.data.ids,home=state.settlements[0];
 const queue=new Set([home.cell]);
 for(const id of queue){
  if(queue.size>48)break;
  for(const near of cells.neighbors(cells.row(id)))queue.add(near);
 }
 const adjacent=new Set(cells.neighbors(cells.row(home.cell)));
 const limit=Math.min(ids.length,Math.max(128,count*24));
 for(let i=0;i<limit;i++)queue.add(ids[(state.seed+Math.floor(i*ids.length/limit))%ids.length]);
 // Rank the bounded sample by imported settlement suitability within
 // distance bands. Keep one immediate neighbour, then leave frontier room.
 const band=id=>adjacent.has(id)?0:1;
 const score=id=>cells.value(cells.row(id),'suitability')??0;
 const candidates=[...queue].filter(id=>cells.data.kinds[cells.row(id)]===1)
  .sort((a,b)=>band(a)-band(b)||score(b)-score(a));
 const occupied={...state.owners},positions=[home.position];
 for(const cell of candidates){
  if(positions.length>count)return;
  if(occupied[cell]||positions.length>1&&adjacent.has(cell))continue;
  try{
   const position=settlementPosition(cells,cell);
   if(positions.some(p=>distanceM(p,position,radius)<6000))continue;
   const district=claim(world,cell,state.rules,occupied);
   const i=positions.length;
   for(const id of district.ids)occupied[id]=true;
   positions.push(position);
   yield {cell,position,personality:personalities[(i+state.seed)%3],name:['Orin','Vela','Kest','Aster','Tarn'][i%5]+' '+i,
    color:'#'+((i*731231%0xbfbfbf)+0x303030).toString(16)};
  }catch{continue;}
 }
}

// Planning only needs a shortlist. Sample live stock near the marker
// instead of integrating the full inspector report over every changed tile.
// Placement validates the region, and extraction still uses its full footprint.
const targetIds=new Map();
function survey(s,world,type,position,radius){
 if(!targetIds.has(type)){
  const rows=eligibleResources(geographicDefinitions.get(type));
  targetIds.set(type,new Set(rows.filter(r=>type!=='food-gathering'||
   registry.definitions.get(r.id+'-crop')?.components.food).map(r=>r.id)));
 }
 const query=world.geography?.resources?.(s);
 if(!query)return [];
 const scores=new Map();
 for(let i=0;i<5;i++){
  const [lon,lat]=i?destination(position,radius*.6,i*Math.PI/2,world.radius):position;
  for(const row of query.point({lon,lat},{ids:targetIds.get(type)})){
   if(row.extractableDensity>0)scores.set(row.id,(scores.get(row.id)??0)+row.extractableDensity);
  }
 }
 return [...scores.keys()].sort((a,b)=>scores.get(b)-scores.get(a)).slice(0,2);
}

export function develop(state,world,nation,command){
 const playerId=state.playerId;
 let s={...state,playerId:nation.id};
 const town=economicIndex(s).holders.get(nation.capitalId);
 const sites=economicIndex(s).bySettlement.get(town.id)??[];
 const food=settlementFood(s,town,world.radius);
 const free=()=>workforceSummary(s,town).unassigned;
 const act=input=>command(s,input,world);
 s=manageSurplus(s,town,command,world);
 if(food.demand&&!town.housingProject&&workforceSummary(s,town).population>=town.housing-3&&free()>=2&&
    nation.knowledge.includes('primitive-shelter')){
  s=act({type:'queue-housing',settlementId:town.id});
  s=act({type:'assign-workers',holderId:housingId(town.id),workers:2});
 }
 const need=food.days<35;
 if(free()>=6&&sites.length<(need?6:4)){
  const i=sites.length,phase=Math.floor(s.day/12);
  const definitionId=i===3&&!need?'wood-gathering':i===1||phase%5===4?'hunting':'food-gathering';
  const region={type:'circle',radiusM:definitionId==='hunting'?1500:790};
  const position=destination(town.position,1300+i*380,(phase+i)*2.4,world.radius);
  const targets=survey(s,world,definitionId,position,region.radiusM);
  if(targets.length)try{
   const placed=act({type:'place-entity',definitionId,position,region,resourceTargets:targets});
   s=command(placed,{type:'assign-workers',holderId:placed.facilities.at(-1).id,workers:Math.min(8,free())},world);
  }catch{/* A blocked site is retried on another bearing. */}
 }
 if(free()>=3&&!s.research[nation.id]?.project){
  const priority=strategies[nation.personality].study;
  const options=[...learnedKnowledge.values()].filter(d=>d.rp&&!nation.knowledge.includes(d.id)&&eligible(s,nation,d));
  const study=options.find(d=>d.id===priority)??options[0];
  if(study)s=act({type:'start-research',id:study.id,workers:3});
 }
 return {...s,playerId};
}

export function manageSurplus(s,town,command,world,player=false){
 const stock=s.inventories[inventoryId(town.id)];
 const unprotected=afterSeedReserve(s,town.id,[stock]);
 // Discard unusable byproducts before hides and seeds crowd out provisions.
 for(const id of Object.keys(stock.goods)){
  if(player&&!/-(seed|hide)$/.test(id))continue;
  if(registry.definitions.get(id)?.components.food)continue;
  const amount=Math.floor(unprotected(stock,id))-(id.endsWith('-logs')?4:40);
  if(amount>0)s=command(s,{type:'withdraw-goods',inventoryId:stock.id,resourceId:id,amount,reason:'loss'},world);
 }
 return s;
}
