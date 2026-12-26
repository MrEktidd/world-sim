import {staffedInstitution} from './development.js';
import {developmentStage} from '../definitions/development.js';
import {administrationRules as rules} from '../definitions/exchange.js';
import {processingRecipes,siteRecipes,recipeInputGoods} from '../definitions/production.js';
import {primaryGood,stockOf} from './production-orders.js';
import {economicIndex,housingId,localInventories,workforceSummary,workplace} from './economy.js';
import {facilityReport,housingReport} from './production.js';
import {distributionPlans} from './distribution-plans.js';
import {cohortTotal} from './demographics.js';
import {primitiveHousing} from '../definitions/housing.js';
import {equipmentBySite} from '../definitions/equipment.js';

export const responsibilities=Object.freeze([
 ['staff','Staff established workplaces'],['reserves','Fill missing food reserve objectives'],
 ['supply','Create domestic supply routes'],
 ['construction','Fund placed construction plans'],
 ['industry','Maintain local workshop stock targets'],['housing','Build shelter toward a housing target']
]);
// Legacy saves may include the former equipment permission. Existing targets refill
// through the normal equipment system, not settlement administration.
const roles=new Set([...responsibilities.map(([id])=>id),'equipment']);
const activeRoles=new Set(responsibilities.map(([id])=>id));
const validPolicy=p=>p&&Array.isArray(p.roles)&&p.roles.length<=roles.size&&new Set(p.roles).size===p.roles.length&&
 p.roles.every(id=>roles.has(id))&&Number.isInteger(p.keepFree)&&p.keepFree>=0&&p.keepFree<=100&&
 Number.isInteger(p.carriers)&&p.carriers>=0&&p.carriers<=12&&['food','building','workforce'].includes(p.priority)&&
 (p.roles.includes('housing')?Number.isSafeInteger(p.housingTarget)&&p.housingTarget>0:p.housingTarget===undefined);

export function publicWorksAuthority(state,town){
 const nation=state.nations.find(row=>row.id===town.ownerId);
 const stage=developmentStage(nation);
 if(stage==='tribe')return false;
 const local=stage==='commonwealth'||town.charter==='territory'?undefined:town.id;
 return staffedInstitution(state,'public-works',town.ownerId,local);
}

export function administrationCommand(state,{townId,policy}){
 const town=economicIndex(state).holders.get(townId),nation=state.nations.find(n=>n.id===state.playerId);
 if(town?.definitionId!=='settlement'||town.ownerId!==nation?.id)throw Error('Choose one of your settlements.');
 if(policy!==null&&(!nation.knowledge.includes(rules.knowledge)||!validPolicy(policy)||!policy.roles.every(id=>activeRoles.has(id))))
  throw Error('Research Town charters and set valid limits for the administration.');
 if(policy?.roles.includes('housing')&&
  (!town.administration?.roles.includes('housing')||policy.housingTarget>town.administration.housingTarget)&&!publicWorksAuthority(state,town))
  throw Error('Complete and staff a Public Works Office to delegate housing.');
 return {...state,settlements:state.settlements.map(row=>{
  if(row!==town)return row;
  const {administration,...base}=row;
  return policy===null?base:{...base,administration:{...policy,roles:[...policy.roles]}};
 })};
}

// A budget is a preview of future physical projects. Enactment changes
// authority only, and the same local review still queues and staffs each job.
export function civicHousingPlan(state,scope,buffer){
 const nation=state.nations.find(row=>row.id===state.playerId);
 if(developmentStage(nation)!=='commonwealth'||!nation.knowledge.includes(rules.knowledge))
  return {blocker:'Commonwealth recognition and Town charters are required.',rows:[]};
 if(!staffedInstitution(state,'public-works',nation.id))
  return {blocker:'Staff a Public Works Office to authorize shared investment.',rows:[]};
 if(!Number.isSafeInteger(buffer)||buffer<0||buffer>48)throw Error('Choose zero to 48 extra shelter places.');
 const towns=economicIndex(state).settlementsByOwner.get(nation.id)??[];
 if(scope!=='all'&&!towns.some(town=>town.id===scope))throw Error('Choose one of your settlements.');
 const rows=[];
 for(const town of towns){
  if(scope!=='all'&&town.id!==scope||town.placementWarning)continue;
  const residents=cohortTotal(town.cohorts);
  if(!residents)continue;
  const prior=town.administration;
  const target=Math.min(Number.MAX_SAFE_INTEGER,residents+buffer);
  const existing=town.housingProject?primitiveHousing.capacity:0;
  const shelters=Math.max(0,Math.ceil((target-town.housing-existing)/primitiveHousing.capacity));
  const policy={...prior,roles:[...new Set([...(prior?.roles??[]),'housing'])],keepFree:prior?.keepFree??4,
   carriers:prior?.carriers??0,priority:prior?.priority??'building',housingTarget:target};
  rows.push({id:town.id,name:town.name,residents,capacity:town.housing,existing,target,shelters,policy,
   previousTarget:prior?.housingTarget,changed:target!==prior?.housingTarget});
 }
 const jobs=rows.reduce((sum,row)=>sum+row.shelters,0);
 const token=JSON.stringify([scope,buffer,rows.map(({id,capacity,existing,policy,previousTarget})=>[id,capacity,existing,policy,previousTarget])]);
 return {rows,jobs,token,logs:jobs*primitiveHousing.construction.materials[0].amount,
  hours:jobs*primitiveHousing.construction.hours,changed:rows.filter(row=>row.changed).length};
}

export function enactCivicHousing(state,{scope,buffer,token}){
 const plan=civicHousingPlan(state,scope,buffer);
 if(plan.blocker)throw Error(plan.blocker);
 if(!token||plan.token!==token)throw Error('The housing proposal has changed. Review it again.');
 if(!plan.changed)throw Error('No new housing targets to authorize.');
 const byId=new Map(plan.rows.filter(row=>row.changed).map(row=>[row.id,row.policy]));
 return {...state,settlements:state.settlements.map(town=>byId.has(town.id)?{...town,administration:byId.get(town.id)}:town),
  events:[...state.events,{type:'council',day:state.day,text:'Public Works authorized housing targets for '+plan.changed+' '+(plan.changed===1?'settlement.':'settlements.')}]};
}

export function validAdministration(state){
 const owners=new Map(state.nations.map(n=>[n.id,n]));
 return state.settlements.every(town=>town.administration===undefined||
  validPolicy(town.administration)&&owners.get(town.ownerId)?.knowledge.includes(rules.knowledge)&&
  (!town.administration.roles.includes('housing')||developmentStage(owners.get(town.ownerId))!=='tribe'));
}

const orders={
 food:['reserves','supply','staff','equipment','construction','housing','industry'],
 building:['construction','housing','staff','equipment','industry','reserves','supply'],
 workforce:['staff','equipment','industry','reserves','supply','construction','housing']
};

export function localDecision(state,world,town,policy,{rivalEquipment=false}={}){
 const free=Math.max(0,workforceSummary(state,town).unassigned-policy.keepFree);
 const sites=economicIndex(state).bySettlement.get(town.id)??[];
 for(const role of orders[policy.priority]){
  if(!policy.roles.includes(role))continue;
  if(role==='reserves'&&!town.economicPlan){
   return {type:'set-economic-plan',townId:town.id,foodDays:14};
  }
  if(role==='industry'&&town.economicPlan){
   const targets=town.economicPlan.goods;
   const network=localInventories(state,town.id,world.radius);
   const knowledge=state.nations.find(n=>n.id===town.ownerId).knowledge;
   for(const site of sites){
    if(site.lifecycle!=='established'||site.recipeId||site.batch||site.orders)continue;
    for(const recipe of siteRecipes.get(site.definitionId)??[]){
     const id=primaryGood(recipe),target=targets[id];
     if(!target||!knowledge.includes(recipe.knowledge)||stockOf(network,id)>=target)continue;
     const reserves=Object.fromEntries(recipeInputGoods(recipe).filter(g=>targets[g]).map(g=>[g,targets[g]]));
     const action={type:'production-order',action:'add',id:site.id,recipeId:recipe.id,mode:'maintain',target,reserves,linkedStockTarget:true};
     if(!facilityReport(state,{...site,recipeId:recipe.id},world.radius,action).missing.length&&state.assignments[site.id]?.workers)
      return action;
    }
   }
  }
  if(role==='staff'&&free){
   const site=sites.find(site=>{
    const crew=state.assignments[site.id]?.workers??0;
    if(site.commerceManaged&&!site.batch&&!site.orders?.some(order=>!order.paused&&stockOf(localInventories(state,town.id,world.radius),primaryGood(processingRecipes.get(order.recipeId)))<order.target))return false;
    return site.lifecycle==='established'&&!crew&&workplace(site)&&(!site.region||site.farming?.repeat||site.resourceTargets?.length);
   });
   if(site)return {type:'assign-workers',holderId:site.id,workers:Math.min(free,workplace(site).required)};
  }
  if(role==='construction'&&free){
   const waiting=sites.find(site=>site.construction?.phase==='waiting'&&!state.assignments[site.id]&&
    !facilityReport(state,site,world.radius).missing.length);
   if(waiting)return {type:'assign-workers',holderId:waiting.id,workers:Math.min(2,free)};
   const plan=sites.find(site=>site.construction?.phase==='plan');
   if(plan)return {type:'queue-construction',id:plan.id};
  }
  if(role==='housing'&&free){
   const project=town.housingProject,holderId=housingId(town.id);
   // Don't evaluate inventories or institutional authority on a fulfilled target
   // or an active crew. Existing work can resume even if the target was lowered.
   const resume=project&&['waiting','building'].includes(project.phase)&&!state.assignments[holderId]?.workers;
   const queue=!project&&town.housing<policy.housingTarget;
   if((resume||queue)&&publicWorksAuthority(state,town)){
    if(resume){
     const site=economicIndex(state).housingSites.get(town.id);
     if(site){
      const report=facilityReport(state,site,world.radius);
      if(report.status==='No builders assigned'&&!report.missing.length)
       return {type:'assign-workers',holderId,workers:Math.min(2,free)};
     }
    }else if(housingReport(state,town,world.radius).canQueue)
     return {type:'queue-housing',settlementId:town.id};
   }
  }
  if(role==='supply'&&policy.carriers){
   const capForOrigin=origin=>{
    const authority=origin.town.administration;
    if(!authority?.roles.includes('supply'))return 0;
    return Math.max(0,Math.min(policy.carriers,authority.carriers,origin.workforce.unassigned-authority.keepFree));
   };
   const plan=distributionPlans(state,world,{townId:town.id,limit:2,newRouteWorkerLimit:capForOrigin})
    .find(plan=>plan.kind==='new-route');
   if(plan)return plan.cargo;
  }
  if(role==='equipment'&&rivalEquipment&&state.nations.find(n=>n.id===town.ownerId)?.knowledge.includes('axes')){
   const site=sites.find(site=>equipmentBySite.has(site.definitionId)&&state.assignments[site.id]?.workers&&
    !state.equipmentTargets?.[site.id]);
   if(site)return {type:'set-equipment-target',id:site.id,good:'hafted-stone-axe',units:state.assignments[site.id].workers};
  }
 }
 return null;
}

const enabledBySettlement=new WeakMap();
export function administrationDay(state,world,command){
 let towns=enabledBySettlement.get(state.settlements);
 if(!towns){
  towns=state.settlements.filter(town=>town.administration?.roles.some(role=>activeRoles.has(role))&&cohortTotal(town.cohorts));
  enabledBySettlement.set(state.settlements,towns);
 }
 let next=state;
 const interval=Math.max(rules.interval,Math.ceil(towns.length/rules.maxActions));
 for(let i=(state.day-1)%interval;i<towns.length;i+=interval){
  const town=towns[i];
  if(town.ownerId!==state.playerId)continue;
  const action=localDecision(next,world,town,town.administration);
  if(action)try{next=command(next,action,world);}catch{/* A later review uses updated conditions. */}
 }
 return next;
}
