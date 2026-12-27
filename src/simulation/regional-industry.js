import {processingRecipes,recipeInputGoods,siteRecipes} from '../definitions/production.js';
import {regionalAuthorityBlocker} from './development.js';
import {economicIndex,localInventories} from './economy.js';
import {stockObjective} from './economic-policy.js';
import {facilityReport,orderReport,storageConnected} from './production.js';
import {primaryGood,stockOf} from './production-orders.js';
import {addQuantity,validInventoryQuantity} from './quantity.js';
import {validRegionalScope} from './regional-programs.js';

const manufacturing=recipe=>recipe?.workClass==='manufacturing';
const hasWorkshop=(site,town,recipe)=>site?.ownerId===town.ownerId&&site.settlementId===town.id&&
 site.lifecycle==='established'&&!site.placementWarning&&manufacturing(recipe)&&recipe.site===site.definitionId;
const cap=workers=>Number.isSafeInteger(workers)&&workers>=1&&workers<=12;

export function industrialOptions(state,town){
 const knowledge=state.nations.find(nation=>nation.id===town.ownerId).knowledge;
 const {bySettlement}=economicIndex(state);
 return (bySettlement.get(town.id)??[]).flatMap(site=>{
  if(site.recipeId||site.orders||site.batch||!state.assignments[site.id]?.workers)return [];
  return (siteRecipes.get(site.definitionId)??[]).filter(recipe=>hasWorkshop(site,town,recipe)&&knowledge.includes(recipe.knowledge))
   .map(recipe=>({site,recipe,target:stockObjective(town,primaryGood(recipe))}));
 });
}

export function regionalIndustryPlan(state,world,scope){
 const id='industry',blocker=regionalAuthorityBlocker(state,id);
 if(blocker)return {blocker,rows:[]};
 if(state.regionalPrograms?.[id])return {blocker:'Revoke the current program before authorizing a replacement.',rows:[]};
 if(!validRegionalScope(state,scope,state.playerId)||scope.some(row=>!cap(row.workers)||row.carriers!==0||
   typeof row.siteId!=='string'||typeof row.recipeId!=='string'))
  return {blocker:'Choose up to 12 owned settlements with valid workshop and workforce limits.',rows:[]};
 const {holders}=economicIndex(state),nation=state.nations.find(row=>row.id===state.playerId);
 const normalized=scope.map(({townId,siteId,recipeId,workers,keepFree,exportBuffer=0})=>({townId,siteId,recipeId,workers,keepFree,carriers:0,exportBuffer}))
  .sort((a,b)=>a.townId.localeCompare(b.townId));
 const rows=normalized.map(policy=>{
  const {townId,siteId,recipeId,workers}=policy;
  const town=holders.get(townId),site=holders.get(siteId),recipe=processingRecipes.get(recipeId),row={town,site,recipe,policy};
  if(!hasWorkshop(site,town,recipe)||!nation.knowledge.includes(recipe.knowledge)||!storageConnected(state,site,town,world.radius))
   return {...row,blocker:'Choose a reachable workshop and a learned manufacturing recipe.'};
  if(site.recipeId||site.orders||site.batch)return {...row,blocker:'This workshop already has an order or a funded batch.'};
  const crew=state.assignments[siteId]?.workers??0;
  if(!crew||crew>workers)return {...row,blocker:'Staff the workshop within the approved crew cap.'};
  const good=primaryGood(recipe),reserve=stockObjective(town,good);
  if(!reserve)return {...row,blocker:'Set a local stock target for the selected output in National Economy.'};
  if(!validInventoryQuantity(good,policy.exportBuffer))
   return {...row,blocker:'Enter an export buffer in the stock good’s inventory units.'};
  let target;
  try{target=addQuantity(good,reserve,policy.exportBuffer);}
  catch{return {...row,blocker:'The stock target and export buffer exceed inventory limits.'};}
  const reserves=Object.fromEntries(recipeInputGoods(recipe).map(id=>[id,stockObjective(town,id)]).filter(([,amount])=>amount>0));
  const order={type:'production-order',action:'add',id:siteId,recipeId,mode:'maintain',target,reserves,linkedStockTarget:true};
  const quote=facilityReport(state,{...site,recipeId},world.radius,order);
  const stock=stockOf(localInventories(state,townId,world.radius),good);
  return {...row,order,quote,stock,good,crew,reserve};
 });
 return {rows,scope:normalized,token:JSON.stringify(rows.map(({policy,order,quote,stock,crew,blocker})=>
  [policy,order,stock,crew,blocker,quote?.status,quote?.expectedDays,quote?.missing,quote?.materials]))};
}

export function enactRegionalIndustry(state,world,plan,command){
 let next=state;
 const commissioned=new Map();
 for(const {order,policy} of plan.rows){
  next=command(next,order,world);
  commissioned.set(order.id,policy.exportBuffer);
 }
 return {...next,regionalPrograms:{...next.regionalPrograms,industry:{ownerId:state.playerId,scope:plan.scope,paused:false}},
  facilities:next.facilities.map(site=>commissioned.has(site.id)?
   {...site,orders:site.orders.map(order=>({...order,regionalProgram:'industry',
    ...(commissioned.get(site.id)?{regionalExportBuffer:commissioned.get(site.id)}:{})}))}:site)};
}

export function industrialOrderBlocker(state,site){
 const program=state.regionalPrograms?.industry;
 if(program?.ownerId!==site.ownerId)return 'Program authorization is missing';
 if(program.paused)return 'Industrial Development is paused';
 const policy=program.scope.find(row=>row.siteId===site.id&&row.townId===site.settlementId);
 if(!policy)return 'Workshop is outside the approved settlement scope';
 if((state.assignments[site.id]?.workers??0)>policy.workers)return 'Assigned crew exceeds the program cap';
 return regionalAuthorityBlocker(state,'industry',program.ownerId);
}

export function regionalIndustryReport(state,world){
 const program=state.regionalPrograms?.industry;
 if(program?.ownerId!==state.playerId)return null;
 const {holders}=economicIndex(state);
 const rows=program.scope.map(policy=>{
  const town=holders.get(policy.townId),site=holders.get(policy.siteId),recipe=processingRecipes.get(policy.recipeId);
  const index=site?.orders?.findIndex(order=>order.regionalProgram==='industry');
  return {town,site,recipe,policy,order:index>=0?site.orders[index]:null,
   quote:index>=0?orderReport(state,site,index,world.radius):null};
 });
 return {program,rows,blocker:regionalAuthorityBlocker(state,'industry')};
}

export function revokeRegionalIndustry(state,world,program,command){
 let next=state;
 for(const {siteId} of program.scope){
  const site=economicIndex(next).holders.get(siteId);
  const index=site?.orders?.findIndex(order=>order.regionalProgram==='industry');
  if(index>=0)next=command(next,{type:'production-order',action:'cancel',id:siteId,index},world);
 }
 return next;
}

export function validRegionalIndustry(state,program){
 const {holders}=economicIndex(state);
 if(program&&!program.scope.every(row=>{
  const recipe=processingRecipes.get(row.recipeId),site=holders.get(row.siteId);
  return typeof row.siteId==='string'&&manufacturing(recipe)&&cap(row.workers)&&row.carriers===0&&
   validInventoryQuantity(primaryGood(recipe),row.exportBuffer??0)&&
   (!site||site.ownerId===program.ownerId&&site.definitionId===recipe.site);
 }))return false;
 return state.facilities.every(site=>{
  const orders=(site.orders??[]).filter(order=>order.regionalProgram!==undefined);
  if(!orders.length)return true;
  return orders.length===1&&orders[0].regionalProgram==='industry'&&program?.ownerId===site.ownerId&&
   program.scope.some(row=>row.siteId===site.id&&row.recipeId===orders[0].recipeId&&
    (row.exportBuffer??0)===(orders[0].regionalExportBuffer??0));
 });
}
