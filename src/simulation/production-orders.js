import {processingRecipes,recipeInputGoods,siteRecipes} from '../definitions/production.js';
import {availableQuantity} from './inventory.js';
import {addQuantity,quantityFromTicks,quantityTicks,validInventoryQuantity} from './quantity.js';

export const primaryGood=recipe=>Object.keys(recipe.outputs)[0];
const modes=['quantity','maintain','continuous','surplus'];
const targeted=mode=>mode==='quantity'||mode==='maintain';
export const orderComplete=order=>order.mode==='quantity'&&order.produced>=order.target;
const eligible=order=>!order.paused&&!orderComplete(order);

function validOrder(site,knowledge,order){
 const recipe=processingRecipes.get(order?.recipeId);
 if(!recipe||recipe.site!==site.definitionId||!knowledge?.includes(recipe.knowledge))return false;
 const good=primaryGood(recipe),{mode,priority,paused,target,produced,reserves,linkedStockTarget,commercialDemand,regionalProgram,regionalExportBuffer}=order;
 if(regionalProgram!==undefined&&(regionalProgram!=='industry'||!linkedStockTarget))return false;
 if(regionalExportBuffer!==undefined&&(!regionalProgram||!validInventoryQuantity(good,regionalExportBuffer)||regionalExportBuffer<=0))return false;
 if(linkedStockTarget!==undefined&&(linkedStockTarget!==true||mode!=='maintain'))return false;
 if(commercialDemand!==undefined&&(commercialDemand!==true||mode!=='maintain'||linkedStockTarget))return false;
 if(!modes.includes(mode)||![0,1,2].includes(priority)||typeof paused!=='boolean'||
  !validInventoryQuantity(good,produced)||!validInventoryQuantity(good,target)||
  (targeted(mode)?target<=0:target!==0)||!reserves||typeof reserves!=='object'||Array.isArray(reserves))return false;
 const inputs=recipeInputGoods(recipe);
 return Object.entries(reserves).every(([id,value])=>inputs.includes(id)&&validInventoryQuantity(id,value))&&
  (mode!=='surplus'||Object.values(reserves).some(value=>value>0));
}

export function validOrders(site,knowledge){
 if(site.commerceManaged!==undefined&&(site.commerceManaged!==true||!siteRecipes.has(site.definitionId)))return false;
 const index=site.batch?.orderIndex;
 if(index!==undefined&&(!Number.isInteger(index)||index<0||site.orders?.[index]?.recipeId!==site.recipeId))return false;
 if(site.finishOnly!==undefined&&(!site.batch||site.finishOnly!==true))return false;
 if(site.orders===undefined)return true;
 return site.lifecycle==='established'&&siteRecipes.has(site.definitionId)&&Array.isArray(site.orders)&&
  site.orders.length>0&&site.orders.length<=64&&site.orders.every(order=>validOrder(site,knowledge,order))&&
  (Boolean(site.batch)||site.recipeId===selectedRecipe(site.orders));
}

function selectedRecipe(orders){
 let best;
 for(const order of orders)if(eligible(order)&&(!best||order.priority>best.priority))best=order;
 return best?.recipeId??null;
}

export function editOrders(site,knowledge,input){
 if(site.lifecycle!=='established'||!siteRecipes.has(site.definitionId))throw Error('Choose an operational workshop.');
 const {action,index,recipeId,mode,priority=1,reserves={}}=input;
 const orders=site.orders?.slice()??[],funded=orders[site.batch?.orderIndex];
 if(action==='add'){
  const order={recipeId,mode,target:targeted(mode)?input.target:0,priority,reserves,produced:0,paused:false,
   ...(input.linkedStockTarget===true?{linkedStockTarget:true}:{}),
   ...(input.commercialDemand===true?{commercialDemand:true}:{})};
  if(orders.length>=64)throw Error('Cancel an order before adding another.');
  if(!validOrder(site,knowledge,order))throw Error('Check recipe knowledge, target and input reserves in catalogue units.');
  orders.push({...order,reserves:{...reserves}});
 }else{
  if(!Number.isInteger(index)||!orders[index])throw Error('Choose an existing order.');
  if(action==='cancel')orders.splice(index,1);
  else if(action==='up'||action==='down'){
   const to=index+(action==='up'?-1:1);
   if(!orders[to])throw Error('Order is already at the boundary.');
   [orders[to],orders[index]]=[orders[index],orders[to]];
  }else if(action==='pause'||action==='resume')orders[index]={...orders[index],paused:action==='pause'};
  else if(action==='unlink'&&(orders[index].linkedStockTarget||orders[index].commercialDemand)){
   const {linkedStockTarget,commercialDemand,regionalProgram,regionalExportBuffer,...manual}=orders[index];
   orders[index]=manual;
  }
  else throw Error('Unknown order action.');
 }
 const next={...site,orders};
 if(action==='add'&&input.commercialDemand===true&&orders.every(order=>order.commercialDemand))next.commerceManaged=true;
 else if(action==='add'||action==='unlink')delete next.commerceManaged;
 if(!orders.length){
  delete next.orders;
  if(site.batch)next.finishOnly=true;
 }
 if(!site.batch)next.recipeId=selectedRecipe(orders);
 // Never discard paid work. Cancellation detaches its eventual delivery.
 else if(funded){
  next.batch={...site.batch};
  if(action==='cancel'&&funded===site.orders[index])delete next.batch.orderIndex;
  else if(action==='cancel'||action==='up'||action==='down')next.batch.orderIndex=orders.indexOf(funded);
 }
 return next;
}

// Only an explicitly delegated maintain order follows local stock policy.
// Removing its target cancels future batches without discarding funded work.
export function syncLinkedStockOrders(site,knowledge,targets){
 let next=site;
 for(let index=(site.orders?.length??0)-1;index>=0;index--){
  const order=next.orders[index];
  if(!order.linkedStockTarget)continue;
  const recipe=processingRecipes.get(order.recipeId),good=primaryGood(recipe),reserve=targets[good]??0;
  if(!reserve){next=editOrders(next,knowledge,{action:'cancel',index});continue;}
  const target=addQuantity(good,reserve,order.regionalExportBuffer??0);
  const reserves=Object.fromEntries(recipeInputGoods(recipe).filter(id=>targets[id]).map(id=>[id,targets[id]]));
  if(order.target===target&&Object.keys(reserves).length===Object.keys(order.reserves).length&&
   Object.entries(reserves).every(([id,value])=>order.reserves[id]===value))continue;
  const orders=next.orders.slice();
  orders[index]={...order,target,reserves};
  next={...next,orders};
 }
 return next;
}

export function candidates(workshops){
 const jobs=[];
 for(const {site,town} of workshops){
  if(!site.orders||site.batch)jobs.push({site,town,priority:1,index:site.batch?.orderIndex});
  else site.orders.forEach((order,index)=>{
   if(eligible(order))jobs.push({site,town,index,priority:order.priority});
  });
 }
 return jobs.sort((a,b)=>b.priority-a.priority);
}

export function stockOf(network,id){
 return network.reduce((sum,inventory)=>addQuantity(id,sum,availableQuantity(inventory,id)),0);
}

// Allocate each order's floor once across the reachable network, after holds,
// seed and construction. It constrains this order, not unrelated consumers.
export function aboveReserves(network,available,reserves){
 const floors=new Map();
 for(const [id,amount] of Object.entries(reserves)){
  let remaining=amount;
  if(!remaining)continue;
  const byInventory=new Map();
  for(const inventory of network){
   const keep=Math.min(remaining,available(inventory,id));
   byInventory.set(inventory.id,keep);
   remaining=addQuantity(id,remaining,-keep);
   if(!remaining)break;
  }
  floors.set(id,byInventory);
 }
 return (inventory,id)=>addQuantity(id,available(inventory,id),-(floors.get(id)?.get(inventory.id)??0));
}

export function lotsNeeded(recipe,order,network,inProgress=0){
 if(!targeted(order.mode))return Infinity;
 const id=primaryGood(recipe);
 const current=order.mode==='quantity'?order.produced:stockOf(network,id)+inProgress;
 return Math.ceil((order.target-current)/recipe.outputs[id]-1e-10);
}

export function finishOrder(site,index,recipe,lots){
 const orders=site.orders?.slice();
 if(index!==undefined){
  const order=orders[index],id=primaryGood(recipe);
  orders[index]={...order,produced:addQuantity(id,order.produced,quantityFromTicks(id,quantityTicks(id,recipe.outputs[id])*lots))};
 }
 const {finishOnly,...done}=site;
 return orders?{...done,orders,recipeId:selectedRecipe(orders)}:{...done,recipeId:null};
}
