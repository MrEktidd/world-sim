import {domesticNeeds} from './domestic.js';
import {economicIndex,localInventories,workforceSummary,workplace} from './economy.js';
import {stockObjective} from './economic-policy.js';
import {settlementFood} from './food.js';
import {facilityReport,orderReport} from './production.js';
import {candidates,editOrders,primaryGood,stockOf} from './production-orders.js';
import {processingRecipes,recipeInputGoods,siteRecipes} from '../definitions/production.js';
import {registry,isPlayerResource} from '../resources/registry.js';
import {addQuantity,validInventoryQuantity} from './quantity.js';
import {daysPerMonth} from './clock.js';
import {commercialObligations} from './council.js';
import {rivalExportOpportunities} from './market-summary.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {destination} from '../world/operating-region.js';

export const commerceProductionRules=Object.freeze({horizon:30,reviewDays:12,maxReviewsPerDay:20,keepFree:4,rivalFoodDays:21});
const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
const storable=id=>isPlayerResource(id)&&Boolean(registry.definitions.get(id)?.components.storage);
const validExports=exports=>record(exports)&&Object.entries(exports).every(([id,n])=>storable(id)&&n>0&&validInventoryQuantity(id,n));
const validPolicy=p=>record(p)&&typeof p.enabled==='boolean'&&typeof p.releaseIdle==='boolean'&&(!p.releaseIdle||p.enabled)&&(p.automaticRival===undefined||p.automaticRival===true)&&
 Number.isInteger(p.keepFree)&&p.keepFree>=0&&p.keepFree<=100&&validExports(p.exports??{});
export function validCommercialProduction(state){
 return state.settlements.every(town=>town.commerceProduction===undefined||validPolicy(town.commerceProduction));
}
export function commerceProductionCommand(state,input){
 const town=economicIndex(state).holders.get(input.townId);
 if(town?.definitionId!=='settlement'||town.ownerId!==state.playerId)throw Error('Choose one of your settlements.');
 let policy=town.commerceProduction&&!town.commerceProduction.automaticRival?town.commerceProduction:{enabled:false,releaseIdle:false,keepFree:commerceProductionRules.keepFree,exports:{}};
 if(input.type==='commerce-production-policy'){
  const {enabled,releaseIdle,keepFree}=input;
  policy={...policy,enabled,releaseIdle,keepFree};
 }else if(input.type==='commerce-export-target'){
  const {resourceId,amount}=input;
  if(!storable(resourceId)||!validInventoryQuantity(resourceId,amount))throw Error('Choose goods and a nonnegative export quantity in inventory units.');
  const exports={...policy.exports};
  if(amount)exports[resourceId]=amount;else delete exports[resourceId];
  policy={...policy,exports};
 }
 if(!validPolicy(policy))throw Error('Choose valid workshop delegation settings.');
 const settlements=state.settlements.map(row=>row===town?{...town,commerceProduction:policy}:row);
 let facilities=state.facilities;
 // Stop managed work only. Paid batches retain their ordinary completion path.
 if(!policy.enabled){
  const knowledge=state.nations.find(n=>n.id===town.ownerId).knowledge;
  for(let i=0;i<facilities.length;i++){
   const site=facilities[i];
   if(site.settlementId!==town.id||!site.orders?.some(o=>o.commercialDemand))continue;
   let next=site;
   for(let j=site.orders.length-1;j>=0;j--)if(site.orders[j].commercialDemand)next=editOrders(next,knowledge,{action:'cancel',index:j});
   if(facilities===state.facilities)facilities=facilities.slice();facilities[i]=next;
  }
 }
 return {...state,settlements,facilities};
}

// Demand is a stock goal, not a reservation or an extra consumption stream.
// Count local household needs once and do not double-count an export target
// with signed contract deliveries in the same horizon.
export function commercialDemandTargets(state,town,obligations=[],policy=town.commerceProduction){
 const horizon=state.day+commerceProductionRules.horizon,committed=new Map(),domestic=new Map();
 for(const {originId,good,amount,interval,due} of obligations){
  if(originId!==town.id||!storable(good)||!Number.isFinite(due)||interval<=0||due>horizon)continue;
  const lots=1+Math.floor((horizon-Math.max(state.day,due))/interval);
  committed.set(good,addQuantity(good,committed.get(good)??0,amount*lots));
 }
 for(const sample of [state,{...state,day:state.day+daysPerMonth}])for(const need of domesticNeeds(sample,town)){
  if(need.active)domestic.set(need.good,Math.max(domestic.get(need.good)??0,need.required-need.equipped,0));
 }
 const goods=new Set([...committed.keys(),...domestic.keys(),...Object.keys(policy?.exports??{})]);
 const targets=new Map();
 for(const id of goods){
  const local=domestic.get(id)??0,foreign=committed.get(id)??0,exports=policy?.exports?.[id]??0;
  const target=addQuantity(id,addQuantity(id,stockObjective(town,id),local),Math.max(foreign,exports));
  if(target>0&&validInventoryQuantity(id,target))targets.set(id,{id,target,local,foreign,exports});
 }
 return targets;
}
const ownedBy=(site,town)=>site.ownerId===town.ownerId&&site.settlementId===town.id;
const automaticOnly=site=>site.orders?.length&&site.orders.every(order=>order.commercialDemand);
const eligibleWorkshop=site=>site.lifecycle==='established'&&siteRecipes.has(site.definitionId)&&
 (automaticOnly(site)||!site.orders&&!site.recipeId&&!site.batch);
const inputFloors=(town,recipe,nation,rival)=>Object.fromEntries(recipeInputGoods(recipe).map(id=>[id,Math.max(stockObjective(town,id),rival&&id.endsWith('-logs')?(nation.personality==='Artisan'?1:2):0)]).filter(([,n])=>n>0));
const replaceSite=(state,site,next)=>site===next?state:{...state,facilities:state.facilities.map(row=>row.id===site.id?next:row)};

const idleStatuses=new Set(['Complete','Stock target met','Paused','Missing inputs','Inputs protected by order reserve',
 'Inputs held back for seed','Inputs held back for queued construction','Output storage is full','Outside the settlement storage network']);
function bestManagedRecipe(state,world,town,nation,rival,site,good,order){
 const recipes=siteRecipes.get(site.definitionId).filter(r=>primaryGood(r)===good&&nation.knowledge.includes(r.knowledge));
 const current=recipes.find(r=>r.id===order?.recipeId);
 if(recipes.length<=1)return current??recipes[0];
 // A temporary read-only staffing projection uses the same production
 // report as the real workshop. Do not grant labour or materials to test it.
 const workers=state.assignments[site.id]?.workers??0;
 const preview=workers?state:{...state,assignments:{...state.assignments,[site.id]:{
  workers:Math.max(1,workplace(site).required),settlementId:town.id}}};
 const ready=recipe=>facilityReport(preview,{...site,recipeId:recipe.id,batch:null},world.radius,{
  ...order,reserves:inputFloors(town,recipe,nation,rival)}).status==='Ready for the next day';
 if(current&&ready(current))return current;
 return recipes.find(ready)??current??recipes[0];
}


// One bounded local decision per review. Manual and paused orders are not
// silently replaced or resumed. Existing production/stock accounting remains authoritative.
export function reviewCommercialProduction(state,world,town,policy,obligations,command){
 const nation=state.nations.find(n=>n.id===town.ownerId),actualPlayer=state.playerId,rival=town.ownerId!==actualPlayer;
 let next=state;
 const targets=commercialDemandTargets(state,town,obligations,policy);
 // A blocked managed order can request one real upstream batch. This is
 // bounded to existing known producers and never invents another ledger.
 const localSites=economicIndex(state).bySettlement.get(town.id)??[];
 const producers=new Set(localSites.filter(eligibleWorkshop).flatMap(site=>siteRecipes.get(site.definitionId).filter(r=>nation.knowledge.includes(r.knowledge)).map(primaryGood)));
 for(const site of localSites)for(const [index,order] of (site.orders??[]).entries()){
  if(!order.commercialDemand||order.paused||site.batch?.orderIndex===index)continue;
  const primary=primaryGood(processingRecipes.get(order.recipeId));
  if(!targets.has(primary))continue; // a removed contract must not trigger future input orders
  const staffed=state.assignments[site.id]?.workers?state:{...state,assignments:{...state.assignments,[site.id]:{workers:1}}};
  const report=orderReport(staffed,site,index,world.radius);
  for(const requirement of report.missing){
   const option=[requirement,requirement.alternative].filter(Boolean).find(row=>row.goods.some(good=>producers.has(good)&&good!==primary));
   const id=option?.goods.find(good=>producers.has(good)&&good!==primary);
   if(!id)continue;
   const target=addQuantity(id,stockObjective(town,id),option.amount),prior=targets.get(id);
   if(!prior||target>prior.target)targets.set(id,{id,target,local:prior?.local??0,foreign:prior?.foreign??0,exports:prior?.exports??0,upstream:true});
  }
 }
 const network=()=>localInventories(next,town.id,world.radius);
 const sites=()=>economicIndex(next).bySettlement.get(town.id)??[];
 const run=input=>{const actor=town.ownerId===actualPlayer?next:{...next,playerId:town.ownerId};
  try{const result=command(actor,input,world);next=town.ownerId===actualPlayer?result:{...result,playerId:actualPlayer};return true;}
  catch{return false;}};
 // Update linked obligations, preserve manual queues and any funded lot.
 for(const site of sites()){
  if(!ownedBy(site,town)||!site.orders?.length)continue;
  let updated=site;
  for(let i=site.orders.length-1;i>=0;i--){
   const order=updated.orders[i];
   let recipe=processingRecipes.get(order.recipeId);const good=primaryGood(recipe),target=targets.get(good)?.target;
   const adopt=rival&&order.mode==='maintain'&&!order.paused&&!order.linkedStockTarget&&target>0&&!order.commercialDemand;
   if(!order.commercialDemand&&!adopt)continue;
   if(!target){updated=editOrders(updated,nation.knowledge,{action:'cancel',index:i});continue;}
   // A managed order can switch between unlocked recipes for the exact
   // same output only when no lot is funded and the current recipe cannot
   // run. A ready current recipe stays selected, avoiding oscillation.
   if(order.commercialDemand&&!order.paused&&!updated.batch&&stockOf(network(),good)<target)
    recipe=bestManagedRecipe(next,world,town,nation,rival,updated,good,order)??recipe;
   const reserves=inputFloors(town,recipe,nation,rival);
   if(adopt||order.target!==target||order.recipeId!==recipe.id||JSON.stringify(order.reserves)!==JSON.stringify(reserves)){
    const orders=updated.orders.slice();orders[i]={...order,recipeId:recipe.id,target,reserves,commercialDemand:true};updated={...updated,orders};
    if(!updated.batch){const selected=candidates([{site:updated}])[0]?.index;updated={...updated,recipeId:orders[selected]?.recipeId??null};}
    if(orders.every(o=>o.commercialDemand))updated.commerceManaged=true;
   }
  }
  next=replaceSite(next,site,updated);
 }
 // Release only explicitly governed, entirely managed, completely idle shops.
 // Never release a worker from paid or active work or from a manual queue.
 if(policy.releaseIdle)for(const site of sites()){
  if(!ownedBy(site,town)||site.batch||!next.assignments[site.id]?.workers||(!automaticOnly(site)&&!(site.commerceManaged&&!site.orders&&!site.recipeId)))continue;
  const idle=!site.orders||site.orders.every((order,i)=>order.paused||idleStatuses.has(orderReport(next,site,i,world.radius).status));
  if(idle){if(run({type:'assign-workers',holderId:site.id,workers:0})&&!site.orders){const {commerceManaged,...idle}=economicIndex(next).holders.get(site.id);next=replaceSite(next,site,idle);}break;}
 }
 // Staff an already managed order if work has returned. A trial command is
 // discarded if it cannot start; no paid input or labour is silently taken.
 const readyFree=Math.max(0,workforceSummary(next,town).unassigned-policy.keepFree);
 if(readyFree)for(const site of sites()){
  if(!automaticOnly(site)||site.batch||next.assignments[site.id]?.workers||site.orders.every(o=>o.paused))continue;
  if(!site.orders.some(order=>!order.paused&&stockOf(network(),primaryGood(processingRecipes.get(order.recipeId)))<order.target))continue;
  const before=next,workers=Math.min(readyFree,Math.max(1,workplace(site).required));
  const preview={...next,assignments:{...next.assignments,[site.id]:{workers,settlementId:town.id}}};
  if(facilityReport(preview,site,world.radius).status!=='Ready for the next day')continue;
  if(run({type:'assign-workers',holderId:site.id,workers})&&facilityReport(next,economicIndex(next).holders.get(site.id),world.radius).status==='Ready for the next day')return next;
  next=before;
 }
 // Different sources of demand share one goal per good. A manual order, or an
 // existing linked workshop, takes precedence over a second automatic order.
 const jobs=sites().filter(site=>ownedBy(site,town)&&(eligibleWorkshop(site)||rival&&site.lifecycle==='established'&&site.orders?.length&&siteRecipes.has(site.definitionId)));
 const already=new Set(sites().flatMap(site=>[...(site.recipeId?[site.recipeId]:[]),...(site.orders??[]).map(o=>o.recipeId)])
  .map(id=>processingRecipes.get(id)).filter(Boolean).map(primaryGood));
 const needed=[...targets.values()].filter(row=>!already.has(row.id)&&stockOf(network(),row.id)<row.target)
  .sort((a,b)=>Number(b.foreign>0)-Number(a.foreign>0)||Number(b.exports>0)-Number(a.exports>0)||Number(b.local>0)-Number(a.local>0)||a.id.localeCompare(b.id));
 for(const row of needed){
  for(const site of jobs){
   const recipe=bestManagedRecipe(next,world,town,nation,rival,site,row.id);
   if(!recipe)continue;
   const action={type:'production-order',action:'add',id:site.id,recipeId:recipe.id,mode:'maintain',target:row.target,
    reserves:inputFloors(town,recipe,nation,rival),priority:row.foreign||row.exports?2:1,commercialDemand:true};
   const before=next;
   if(!run(action))continue;
   if(!next.assignments[site.id]?.workers&&readyFree){
    const staffed=run({type:'assign-workers',holderId:site.id,workers:Math.min(readyFree,Math.max(1,workplace(site).required))});
    if(staffed&&facilityReport(next,economicIndex(next).holders.get(site.id),world.radius).status!=='Ready for the next day'){
     // Keep the real order as a demand signal; leave the crew unassigned
     // until materials are available.
     run({type:'assign-workers',holderId:site.id,workers:0});
    }
   }
   if(next!==before)return next;
  }
 }
 return next;
}

// Nations reassess one speculative export good every five local review cycles.
// Invest only with actual nearby demand, unlocked recipes, real available
// construction materials and workforce headroom. Human towns never auto-build.
function rivalInvestment(state,world,town,command){
 const choices=rivalExportOpportunities(state,world,town),best=choices[0];
 const policy={enabled:true,releaseIdle:true,keepFree:commerceProductionRules.keepFree,exports:best?{[best.good]:best.target}:{},automaticRival:true};
 let next={...state,settlements:state.settlements.map(row=>row.id===town.id?{...row,commerceProduction:policy}:row)};
 if(!best)return next;
 const recipe=processingRecipes.get(best.recipeId),definition=geographicDefinitions.get(recipe?.site);
 const sites=economicIndex(next).bySettlement.get(town.id)??[];
 if(!definition?.construction||sites.some(s=>s.definitionId===recipe.site)||sites.filter(s=>siteRecipes.has(s.definitionId)).length>=3)return next;
 const free=workforceSummary(next,town).unassigned-policy.keepFree;
 if(free<2)return next;
 const network=localInventories(next,town.id,world.radius);
 if(!definition.construction.materials.every(req=>[req,req.alternative].filter(Boolean).some(row=>row.goods.reduce((sum,id)=>sum+stockOf(network,id),0)>=row.amount)))return next;
 const actual=state.playerId;
 for(let i=0;i<2;i++)try{
  let actor={...next,playerId:town.ownerId};
  actor=command(actor,{type:'place-entity',definitionId:recipe.site,position:destination(town.position,150+50*i,(Math.floor(state.day/60)+i)*2.4,world.radius),associationMode:'manual',settlementId:town.id},world);
  const id=actor.facilities.at(-1).id;
  actor=command(actor,{type:'queue-construction',id},world);
  actor=command(actor,{type:'assign-workers',holderId:id,workers:Math.min(2,free)},world);
  return {...actor,playerId:actual};
 }catch{/* A later regional review can try another location. */}
 return next;
}
const reviewTowns=new WeakMap();
export function commercialProductionDay(state,world,command){
 let towns=reviewTowns.get(state.settlements);
 if(!towns){towns=state.settlements.filter(town=>town.ownerId!==state.playerId||town.commerceProduction?.enabled&&!town.commerceProduction.automaticRival);reviewTowns.set(state.settlements,towns);}
 if(!towns.length)return state;
 const interval=Math.max(commerceProductionRules.reviewDays,Math.ceil(towns.length/commerceProductionRules.maxReviewsPerDay));
 const obligations=(commercialObligations(state)??[]),byTown=Map.groupBy(obligations,row=>row.originId);
 let next=state;
 for(let i=(state.day-1)%interval;i<towns.length;i+=interval){
  const town=economicIndex(next).holders.get(towns[i].id);if(!town)continue;
  const player=town.ownerId===state.playerId;
  if(!player){
   const investment=state.day>=60&&Math.floor((state.day-1)/interval)%5===0&&workforceSummary(next,town).unassigned>=commerceProductionRules.keepFree+2;
   const hasWorkshop=economicIndex(next).bySettlement.get(town.id)?.some(site=>site.lifecycle==='established'&&siteRecipes.has(site.definitionId));
   if(!investment&&!hasWorkshop)continue;
   if((settlementFood(next,town,world.radius).days??0)<commerceProductionRules.rivalFoodDays)continue;
   if(investment)next=rivalInvestment(next,world,town,command);
  }
  const current=economicIndex(next).holders.get(town.id);
  const policy=player?current.commerceProduction:current.commerceProduction??{enabled:true,releaseIdle:true,keepFree:commerceProductionRules.keepFree,exports:{}};
  if(policy?.enabled)next=reviewCommercialProduction(next,world,current,policy,byTown.get(town.id)??[],command);
 }
 return next;
}
