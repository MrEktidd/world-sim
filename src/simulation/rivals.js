import {charterBlocker} from './settlement-charters.js';
import {logGoods} from '../resources/timber.js';
import {facilityReport} from './production.js';
import {reviewDevelopment,staffedInstitution} from './development.js';
import {orderComplete} from './production-orders.js';
import {corridorLevel} from './corridors.js';
import {routeCrews} from './transport.js';
import {cohortTotal} from './demographics.js';
import {localDecision} from './administration.js';
import {rivalPlanning} from '../definitions/national-economy.js';
import {defaultFarmCropId,crops} from '../definitions/cultivation.js';
import {assessNation} from './economic-assessment.js';
import {distributionPlans} from './distribution-plans.js';
import {establishOutpost,foundingPartyPlan} from './founders.js';
import {localCropStock} from './seed-reserves.js';
import {availableQuantity,inventoryUsage} from './inventory.js';
import {siteRecipes,recipeInputGoods,processingRecipes} from '../definitions/production.js';
import {formatQuantity,quantityTicks,quantityFromTicks} from './quantity.js';
import {landArea} from '../world/hydrology.js';
import {registry} from '../resources/registry.js';
import {inventoryId} from './inventory.js';
import {geographicDefinitions,eligibleResources} from '../definitions/geographic.js';
import {strategies} from '../definitions/civilization.js';
import {destination,distanceM} from '../world/operating-region.js';
import {settlementPosition,claim} from './foundation.js';
import {economicIndex,workforceSummary,housingId,localInventories,localDepositPlan,storageReach} from './economy.js';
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
   yield {cell,position,personality:personalities[i<=3?(i+state.seed)%3:(i+state.seed)%personalities.length],name:['Orin','Vela','Kest','Aster','Tarn'][i%5]+' '+i,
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

const territories=new WeakMap();
function ownedDistricts(state,nation){
 if(!territories.has(state.owners))territories.set(state.owners,Map.groupBy(Object.keys(state.owners),
  cell=>state.owners[cell]));
 return territories.get(state.owners).get(nation.id)??[];
}

function developSite(state,world,town,definitionId,position,command,{region,targets,workers}={}){
 const created=command(state,{type:'place-entity',definitionId,position,region,resourceTargets:targets,
  associationMode:'manual',settlementId:town.id},world);
 const site=created.facilities.at(-1);
 let next=created;
 if(site.construction)next=command(next,{type:'queue-construction',id:site.id},world);
 if(workers)next=command(next,{type:'assign-workers',holderId:site.id,workers},world);
 return next;
}

function improveTown(s,world,nation,town,command,phase){
 const sites=economicIndex(s).bySettlement.get(town.id)??[];
 const food=settlementFood(s,town,world.radius);
 const free=workforceSummary(s,town).unassigned;
 const stock=s.inventories[inventoryId(town.id)];
 const attempt=action=>{try{return action();}catch{return s;}};
 const hasStockpile=sites.some(site=>site.definitionId==='stockpile');
 const expandStorage=()=>{
  // A settlement's minimum separation (75m) applies to the stockpile
  // as well: the old 55m offset could never be valid. Try only four
  // local positions using the same placement/ownership rules as players.
  const offset=Math.max(geographicDefinitions.get('settlement').spacingM,geographicDefinitions.get('stockpile').spacingM)+25;
  for(let i=0;i<4;i++){
   const position=destination(town.position,offset,phase*2.4+i*Math.PI/2,world.radius);
   if(storageReach(town,position,world.radius)>s.logistics.localStorageM)continue;
   const expanded=attempt(()=>developSite(s,world,town,'stockpile',position,command));
   if(expanded!==s)return expanded;
  }
  return s;
 };
 // Returning foreign lots are still owned by this town. Unload pressure
 // can take priority over routine development, within the existing cap.
 if(!hasStockpile){
  const returns=(s.council?.missions??[]).filter(m=>m.actorId&&m.returning&&m.blocked)
   .flatMap(m=>m.cargo??[]).filter(parcel=>parcel.from===town.id);
  if(returns.length){
   const network=localInventories(s,town.id,world.radius);
   if(returns.some(p=>localDepositPlan(network,p.id,quantityTicks(p.id,p.amount)).outstanding)){
    const expanded=expandStorage();
    if(expanded!==s)return expanded;
   }
  }
 }
 if(!town.housingProject&&workforceSummary(s,town).population>=town.housing-3&&free>=2&&nation.knowledge.includes('primitive-shelter')){
  const housed=attempt(()=>command(command(s,{type:'queue-housing',settlementId:town.id},world),
   {type:'assign-workers',holderId:housingId(town.id),workers:2},world));
  if(housed!==s)return housed;
 }
 const farmers=sites.filter(site=>site.definitionId==='farm');
 const farm=crops.get(defaultFarmCropId);
 if(nation.knowledge.includes(farm.knowledge)&&free>=3&&food.days>=12&&farmers.length<2&&
   localCropStock(s,town,world.radius,farm.seedGood)>=4){
  const field=attempt(()=>{
   const position=destination(town.position,450+farmers.length*140,phase*2.4,world.radius);
   const next=developSite(s,world,town,'farm',position,command,{region:{type:'circle',radiusM:56},workers:3});
   const id=next.facilities.at(-1).id;
   return command(command(next,{type:'configure-farm',id,repeat:true},world),{type:'sow-farm',id},world);
  });
  if(field!==s)return field;
 }
 const hearth=sites.find(site=>site.definitionId==='communal-hearth');
 if(farmers.length&&!hearth&&free>=2&&availableQuantity(stock,'stone')>=8){
  const next=attempt(()=>developSite(s,world,town,'communal-hearth',destination(town.position,40,phase*2.4,world.radius),command,{workers:2}));
  if(next!==s)return next;
 }
 if(hearth?.lifecycle==='established'&&!hearth.recipeId)
  return attempt(()=>command(s,{type:'set-facility-recipe',id:hearth.id,recipeId:'make-barley-porridge'},world));
 // Artisans can commit one extra log to joinery. Other towns keep two.
 // Keep scarce crews on food and select a saw only from physical stock.
 if(food.days>=35&&nation.knowledge.includes('woodworking')){
  const floor=nation.personality==='Artisan'?1:2;
  const workshop=sites.find(site=>site.definitionId==='woodworking-shelter');
  if(!workshop||workshop.lifecycle==='established'&&!workshop.recipeId&&!workshop.orders){
   const saw=siteRecipes.get('woodworking-shelter').find(recipe=>recipe.id.startsWith('saw-')&&
    availableQuantity(stock,Object.keys(recipe.inputs)[0])>=floor+(workshop?1:3));
   if(saw){
    if(!workshop&&free>=4&&availableQuantity(stock,'stone')>=8){
     const placed=attempt(()=>developSite(s,world,town,'woodworking-shelter',destination(town.position,75,phase*2.4,world.radius),command,{workers:2}));
     if(placed!==s)return placed;
    }else if(workshop){
     const order={type:'production-order',action:'add',id:workshop.id,mode:'maintain'};
     const next=attempt(()=>command(command(s,{...order,recipeId:saw.id,target:3,
      reserves:{[Object.keys(saw.inputs)[0]]:floor}},world),{...order,recipeId:'carve-housewares',target:4,priority:2},world));
     if(next!==s)return next;
    }
   }
  }
 }
 if(nation.personality==='Artisan'&&food.days>=21){
  const industries=[
   {tech:'permanent-storage',id:'pottery-kiln',recipe:'fire-jars'},
   {tech:'guilds',id:'loom-house',recipe:'weave-cloth'}
  ];
  for(const industry of industries){
   if(!nation.knowledge.includes(industry.tech))continue;
   const existing=sites.find(site=>site.definitionId===industry.id);
   if(existing?.lifecycle==='established'&&!existing.recipeId)
    return attempt(()=>command(s,{type:'set-facility-recipe',id:existing.id,recipeId:industry.recipe},world));
   if(!existing&&free>=2){
    const placed=attempt(()=>developSite(s,world,town,industry.id,destination(town.position,90,phase*2.4,world.radius),command,{workers:2}));
    if(placed!==s)return placed;
   }
  }
 }
 const usage=inventoryUsage(stock);
 if(usage.volumeM3>usage.capacity.volumeM3*.8&&!hasStockpile){
  const expanded=expandStorage();
  if(expanded!==s)return expanded;
 }
 if(free<3)return s;
 const wild=sites.filter(site=>site.resourceTargets?.length);
 const needsFood=food.days<35;
 const hasPoorGround=wild.some(site=>s.worksiteActivity[site.id]?.status==='depleted');
 // Food grounds and scarce material sources compete for labour, not a
 // single arbitrary site cap. A well-fed town with idle workers may
 // diversify into at most one stone and one timber ground.
 const foodGrounds=wild.filter(site=>['hunting','food-gathering','fishing'].includes(site.definitionId));
 const maxWild=needsFood?(town.capital?6:3):4;
 const materialRoom=!needsFood&&free>=6&&wild.length<(town.capital?7:5);
 const lacksStone=materialRoom&&availableQuantity(stock,'stone')<8&&!wild.some(site=>site.definitionId==='stone-gathering');
 const lacksTimber=materialRoom&&!wild.some(site=>site.definitionId==='wood-gathering');
 if(!lacksStone&&!lacksTimber&&foodGrounds.length>=maxWild&&!hasPoorGround)return s;
 if(wild.length>=(town.capital?8:6)&&!hasPoorGround)return s;
 const i=wild.length;
 const definitionId=!needsFood&&lacksStone?'stone-gathering':!needsFood&&lacksTimber?'wood-gathering':
  i===1||phase%5===4?'hunting':'food-gathering';
 const region={type:'circle',radiusM:definitionId==='hunting'?1500:790};
 const position=destination(town.position,1300+i*380,(phase+i)*2.4,world.radius);
 const targets=survey(s,world,definitionId,position,region.radiusM);
 return targets.length?attempt(()=>developSite(s,world,town,definitionId,position,command,{region,targets,workers:Math.min(['stone-gathering','wood-gathering'].includes(definitionId)?4:8,free)})):s;
}

function settleDistrict(s,world,nation,capital,command,phase,settings){
 if(!nation.knowledge.includes('colonies'))return s;
 const food=settlementFood(s,capital,world.radius);
 const departure=foundingPartyPlan(s,capital,settings.founders);
 if(!departure||departure.assigned>departure.workersRemaining||departure.workersMoving<3||
   food.rations<departure.residentsRemaining*settings.capitalFoodDays+settings.founders*settings.departureFoodDays)return s;
 const occupied=new Set(economicIndex(s).settlementsByOwner.get(nation.id).map(town=>town.cell));
 const district=ownedDistricts(s,nation).map(Number).filter(cell=>!occupied.has(cell));
 if(!district.length)return s;
 const rangeM=nation.knowledge.includes('pathfinding')?170000:85000;
 for(let offset=0;offset<Math.min(3,district.length);offset++){
  const cell=district[(phase+offset)%district.length];
  try{
   const position=settlementPosition(world.cells,cell);
   if(distanceM(position,capital.position,world.radius)<2500)continue;
   return establishOutpost(s,world,{originId:capital.id,cell,rangeM,population:settings.founders,
    foodDays:settings.departureFoodDays,name:nation.name+' March '+cell},command);
  }catch{/* Retry a different eligible district on a later turn. */}
 }
 return s;
}

const preferredCharter={Agrarian:'agriculture',Artisan:'industry',Pioneer:'territory',Merchant:'industry',Guardian:'learning'};

function developCivilInstitutions(state,world,nation,town,phase,command){
 const {holders,bySettlement}=economicIndex(state);
 const charter=preferredCharter[nation.personality];
 if(!town.charter&&!charterBlocker(state,nation,town,charter))
  return command(state,{type:'set-charter',townId:town.id,charter},world);
 // Try a single institution on eligible review turns. Routine food and
 // material decisions keep their existing priority and do not fund it.
 const capital=holders.get(nation.capitalId);
 if(!capital)return state;
 const sites=bySettlement.get(capital.id)??[];
 const id=staffedInstitution(state,'records-office',nation.id)?'public-works':'records-office';
 const planned=sites.find(site=>site.definitionId===id);
 if(planned&&(planned.lifecycle!=='established'||state.assignments[planned.id]?.workers))return state;
 if(!planned){
  const stock=state.inventories[inventoryId(capital.id)];
  const cost=geographicDefinitions.get(id).construction.materials;
  if(availableQuantity(stock,'stone')<cost[1].amount||
    logGoods.reduce((sum,good)=>sum+availableQuantity(stock,good),0)<cost[0].amount)return state;
 }
 if(workforceSummary(state,capital).unassigned<5||settlementFood(state,capital,world.radius).days<21)return state;
 if(planned)return command(state,{type:'assign-workers',holderId:planned.id,workers:1},world);
 try{
  const position=destination(capital.position,105+(phase%4)*15,phase*2.4,world.radius);
  const next=developSite(state,world,capital,id,position,command,{workers:2});
  return facilityReport(next,next.facilities.at(-1),world.radius).missing.length?state:next;
 }catch{return state;}
}

// Independent civic rotation: a 36-day review must not lock to one
// residue of the 12-day town rotation in nations with 3, 6, 9 ... towns.
export function reviewRivalCivilization(state,world,nation,command,settings,slot,ordinal){
 const turn=Math.floor((state.day-slot)/settings.interval);
 const reviewTurns=Math.ceil(30/settings.interval);
 const reviewOffset=(ordinal-1+Math.floor((ordinal-1)/settings.interval))%reviewTurns;
 if(turn%reviewTurns!==reviewOffset)return state;
 let next=reviewDevelopment(state,nation);
 const reviewed=next.nations.find(row=>row.id===nation.id);
 if(!reviewed?.development||!reviewed.knowledge.includes('charters'))return next;
 const towns=economicIndex(next).settlementsByOwner.get(nation.id)??[];
 if(!towns.length)return next;
 const town=towns[Math.floor(turn/reviewTurns)%towns.length];
 return developCivilInstitutions(next,world,reviewed,town,Math.floor(next.day/settings.interval),command);
}

export function develop(state,world,nation,command,settings=rivalPlanning,slot=1,ordinal=slot){
 const playerId=state.playerId;
 let s={...state,playerId:nation.id};
 const towns=economicIndex(s).settlementsByOwner.get(nation.id);
 const capital=economicIndex(s).holders.get(nation.capitalId);
 const phase=Math.floor(s.day/settings.interval);
 const town=towns[phase%towns.length];
 const chartered=nation.knowledge.includes('charters');
 const expansionLimit=settings.maxSettlements+(chartered?Math.floor(workforceSummary(s,capital).population/80):0);
 if(chartered){
  const house=Boolean(nation.development);
  const roles=['staff','construction','equipment',...(house?['housing']:[])];
  const plan=localDecision(s,world,town,{roles,keepFree:4,carriers:0,
   ...(house?{housingTarget:cohortTotal(town.cohorts)+12}:{}),
   priority:nation.personality==='Artisan'?'building':'food'},{rivalEquipment:true});
  if(plan)try{s=command(s,plan,world);}catch{/* Use the next available work order. */}
 }
 s=manageSurplus(s,town,command,world);
 if(s.research[nation.id]?.rewards.includes('cultivation')){
  try{s=command(s,{type:'claim-research-supplies',id:'cultivation'},world);}catch{/* Full storage leaves the reward available. */}
 }
 s=improveTown(s,world,nation,town,command,phase);
 if(towns.length>1){
  const report=assessNation(s,world,nation.id),townReport=report.byId.get(town.id);
  if(townReport.food.days<10||townReport.jobs.some(job=>job.kind==='materials')){
   const plan=distributionPlans(s,world,{ownerId:nation.id,townId:town.id,limit:2}).find(plan=>plan.cargo);
   if(plan)try{s=command(s,plan.cargo,world);}catch{/* Reassess after staffing or storage changes. */}
  }
 }
 if(workforceSummary(s,capital).unassigned>=3&&!s.research[nation.id]?.project){
  const priority=strategies[nation.personality].study;
  const options=[...learnedKnowledge.values()].filter(d=>d.rp&&!nation.knowledge.includes(d.id)&&eligible(s,nation,d));
  const wantsExpansion=towns.length<expansionLimit;
  const industry=nation.personality==='Artisan'?['food-preservation','wedges','stone-extraction','permanent-storage']:nation.personality==='Merchant'?['food-preservation','route-surveying','road-construction']:nation.personality==='Agrarian'?['cultivation','granaries','food-preservation','grain-processing','field-systems']:[];
  const order=[priority,...industry,...(wantsExpansion?['pathfinding','colonies']:[]),'cultivation','granaries','field-systems','record-keeping','charters'];
  const study=order.map(id=>options.find(d=>d.id===id)).find(Boolean)??options[0];
  if(study)s=command(s,{type:'start-research',id:study.id,workers:3},world);
 }
 if(nation.knowledge.includes('road-construction')&&phase%4===0&&workforceSummary(s,town).unassigned>=5){
  const route=(routeCrews(s).byOrigin.get(town.id)??[]).find(row=>row.lastDelivery&&corridorLevel(s,row)<2);
  if(route)try{s=command(s,{type:'order-road',routeId:route.id,workers:2},world);}catch{/* Existing works or insecure terrain. */}
 }
 // At most one bounded land survey per expansion window, staggered along
 // the development schedule. District ownership was paid for separately.
 const window=Math.max(1,Math.ceil(settings.outpostInterval/settings.interval));
 if(towns.length<expansionLimit&&Math.floor((s.day-slot)/settings.interval)%window===0)
  s=settleDistrict(s,world,nation,capital,command,phase,settings);
 // Spread reviews across successive turns as well as the day's existing
 // rival slots, including when several nations share the same slot.
 s=reviewRivalCivilization(s,world,s.nations.find(row=>row.id===nation.id),command,settings,slot,ordinal);
 return {...s,playerId};
}

// Only an actual blocked food delivery warrants losing stored goods.
// Recheck the live local network: meals may have freed space since hauling.
function blockedProvisions(s,town,sites,radius){
 for(const site of sites){
  if(!site.region||s.worksiteActivity[site.id]?.delivery!=='blocked'||!s.assignments[site.id]?.workers)continue;
  const field=s.inventories[inventoryId(site.id)];
  for(const id of Object.keys(field?.goods??{})){
   const def=registry.definitions.get(id);
   if(!def?.components.food)continue;
   const ticks=quantityTicks(id,availableQuantity(field,id));
   if(!ticks)continue;
   const {outstanding}=localDepositPlan(localInventories(s,town.id,radius),id,ticks);
   if(outstanding)return {id,amount:quantityFromTicks(id,outstanding),...def.components.storage};
  }
 }
}

export function manageSurplus(s,town,command,world,player=false){
 const stock=s.inventories[inventoryId(town.id)];
 const candidates=Object.keys(stock.goods).filter(id=>/-(seed|hide)$/.test(id)&&!registry.definitions.get(id)?.components.food);
 if(!candidates.length)return s;
 const sites=economicIndex(s).bySettlement.get(town.id)??[];
 const food=blockedProvisions(s,town,sites,world.radius);
 if(!food)return s;
 const ingredients=new Set();
 for(const site of sites){
  for(const {recipeId} of [site,...(site.orders??[]).filter(order=>!orderComplete(order))]){
   const recipe=processingRecipes.get(recipeId);
   if(recipe)for(const good of recipeInputGoods(recipe))ingredients.add(good);
  }
 }
 const {goods}=assessNation(s,world,town.ownerId).byId.get(town.id);
 const losses=[];
 for(const id of candidates.sort()){
  if(ingredients.has(id))continue;
  const row=goods.get(id);
  const available=quantityTicks(id,availableQuantity(stock,id));
  const floor=Math.round(Math.max(row.desired,player?10:0)*quantityTicks(id,1));
  const free=Math.min(available,quantityTicks(id,row.available)-floor);
  if(free<=0)continue;
  const {massKg,volumeM3,capacity}=inventoryUsage(s.inventories[stock.id]);
  const size=registry.definitions.get(id).components.storage;
  const needed=Math.max((massKg+food.massKg*food.amount-(capacity.massKg??Infinity))/size.massKg,
   (volumeM3+food.volumeM3*food.amount-(capacity.volumeM3??Infinity))/size.volumeM3);
  if(!(needed>1e-8))break;
  const amount=quantityFromTicks(id,Math.min(free,Math.ceil(needed*quantityTicks(id,1)-1e-8)));
  s=command(s,{type:'withdraw-goods',inventoryId:stock.id,resourceId:id,amount,reason:'loss'},world);
  losses.push(formatQuantity(id,amount)+' '+registry.definitions.get(id).name);
 }
 if(!player||!losses.length)return s;
 const text=town.name+' cleared '+losses.join(', ')+' to make room for blocked '+registry.definitions.get(food.id).name+' under Protect reserves.';
 return {...s,events:[...s.events,{type:'council',day:s.day,text}]};
}
