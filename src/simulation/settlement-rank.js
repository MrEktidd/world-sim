import {ranks} from '../definitions/civilization.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {daysPerMonth} from './clock.js';
import {cohortTotal} from './demographics.js';
import {economicIndex} from './economy.js';
import {settlementFood} from './food.js';
import {registry} from '../resources/registry.js';

const order=new Map(ranks.map((definition,index)=>[definition.name,index]));
const [camp,village,townRank,city]=ranks;
const whole=n=>Number.isSafeInteger(n)&&n>=0;

export function settlementRankFacts(state,town){
 const sites=(economicIndex(state).bySettlement.get(town.id)??[]).filter(site=>site.lifecycle==='established');
 const jobs=Object.create(null),worksites=[],recentDeliveries=new Set();
 let staffed=0,recentProcessing=false;
 for(const site of sites){
  const workers=state.assignments[site.id]?.workers??0;
  if(!workers||site.region&&!site.farming&&!site.resourceTargets?.length)continue;
  const category=geographicDefinitions.get(site.definitionId)?.labourCategory;
  jobs[site.definitionId]=(jobs[site.definitionId]??0)+workers;
  if(site.region&&category){
   worksites.push(category);
   const last=state.worksiteActivity[site.id]?.lastDelivery;
   if(last?.settlementId===town.id&&state.day-last.day<daysPerMonth&&Object.keys(last.goods).some(id=>
    category!=='food'||registry.definitions.get(id)?.components.food?.hunger>0))
    recentDeliveries.add(category);
  }
  staffed++;
  if(site.recipeId&&Number.isSafeInteger(site.lastBatchDay)&&state.day-site.lastBatchDay<daysPerMonth)
   recentProcessing=true;
 }
 return {people:cohortTotal(town.cohorts),established:sites.length,industries:Object.keys(jobs).length,
  jobs,worksites,staffed,recentDeliveries,recentProcessing};
}

const qualifiesScale=(f,def)=>f.people>=def.residents&&f.established>=def.established&&f.industries>=def.industries;

// Old campaigns didn't save a rank. Preserve the status they displayed at
// save time; only future promotions use the new criteria.
function previousRank(f){
 if(qualifiesScale(f,city))return city.name;
 if(qualifiesScale(f,{residents:180,established:4,industries:2}))return townRank.name;
 return qualifiesScale(f,village)?village.name:camp.name;
}
export function restoreSettlementRanks(state){
 let changed=false;
 const settlements=state.settlements.map(town=>{
  if(town.rank!==undefined)return town;
  changed=true;
  return {...town,rank:previousRank(settlementRankFacts(state,town))};
 });
 return changed?{...state,settlements}:state;
}

const check=(label,value,target)=>({label,value,target,met:value>=target});
function townPaths(facts){
 return townRank.roles.map(({name,sites,kinds,recentProcessing})=>{
  const checks=kinds
   ? [check('Staffed food and materials worksites',facts.worksites.filter(kind=>kinds.includes(kind)).length,sites),
    ...kinds.map(kind=>check(kind==='food'?'Food delivered in the last 30 days':'Materials delivered in the last 30 days',Number(facts.recentDeliveries.has(kind)),1))]
   : [check('Staffed sites',facts.staffed,sites),...(recentProcessing?[check('Workshop completed a batch this month',Number(facts.recentProcessing),1)]:[])];
  return {name,checks,met:checks.every(item=>item.met)};
 });
}
// The population engine already measures total unmet rations each month.
// Use that aggregate after a real review, rather than simulate or store another history.
export function recentFoodCoverage(state,town){
 const entry=state.populationDynamics?.[town.id];
 if(!entry?.history?.length||!entry.nutrition)return null;
 return Math.floor((1-entry.nutrition.shortageShare)*1000+1e-9)/10;
}
function promotionFor(def,town,facts,days,unfed,coverage){
 if(!def)return null;
 const checks=[check('Residents',facts.people,def.residents)];
 let roleOptions=[];
 if(def===townRank){
  checks.push(check('Completed shelter places',town.housing,facts.people),check('Days of food on hand',days,def.foodDays));
  roleOptions=townPaths(facts);
  checks.push(check('Latest meal met',Number(!unfed),1));
  if(coverage!==null)checks.push(check('Previous month’s rations met (%)',coverage,def.mealCoverage));
 }else checks.push(check('Established sites',facts.established,def.established),check('Staffed industries',facts.industries,def.industries));
 return {name:def.name,checks,roleOptions,reviewCount:town.rankReview?.streak??0,reviewRequired:def.reviews??0,
  met:checks.every(item=>item.met)&&(!roleOptions.length||roleOptions.some(option=>option.met))};
}

export function settlementRecognition(state,town,days,facts=settlementRankFacts(state,town)){
 const rank=town.rank??previousRank(facts);
 // Show immediately attainable Village, as before, while its lasting
 // recognition is awarded at the next monthly review.
 const index=Math.max(order.get(rank)??0,qualifiesScale(facts,village)?order.get(village.name):0);
 return {rank:ranks[index].name,promotion:promotionFor(ranks[index+1],town,facts,days,state.meals[town.id]?.shortfall>0,recentFoodCoverage(state,town))};
}

export function reviewSettlementRanks(state,radius){
 const month=Math.floor(state.day/daysPerMonth);
 if(!month||state.day%daysPerMonth)return state;
 let changed=false;
 const events=[];
 const settlements=state.settlements.map(town=>{
  if(town.rank===city.name)return town;
  const facts=settlementRankFacts(state,town);
  let rank=town.rank??camp.name,rankReview=town.rankReview;
  if(rank===camp.name&&qualifiesScale(facts,village))rank=village.name;
  if(rank===village.name&&rankReview?.month!==month){
   const testsWithoutPantry=promotionFor(townRank,town,facts,townRank.foodDays,state.meals[town.id]?.shortfall>0,recentFoodCoverage(state,town));
   const ready=testsWithoutPantry.met&&
    (settlementFood(state,town,radius).days??0)>=townRank.foodDays;
   if(ready){
    rankReview={month,streak:rankReview?.month===month-1?rankReview.streak+1:1};
    if(rankReview.streak>=townRank.reviews){
     rank=townRank.name;
     rankReview=undefined;
    }
   }else rankReview=undefined;
  }else if(rank===townRank.name&&qualifiesScale(facts,city))rank=city.name;
  if(rank===town.rank&&rankReview===town.rankReview)return town;
  changed=true;
  if(rank!==town.rank&&town.ownerId===state.playerId)
   events.push({type:'settlement-rank',day:state.day,text:town.name+' earned '+rank+' rank.'});
  const next={...town,rank};
  if(rankReview)next.rankReview=rankReview;
  else delete next.rankReview;
  return next;
 });
 return changed?{...state,settlements,events:[...state.events,...events]}:state;
}

export function validSettlementRanks(state){
 return state.settlements.every(({rank,rankReview})=>(rank===undefined||order.has(rank))&&
  (rankReview===undefined||rank===village.name&&rankReview&&whole(rankReview.month)&&rankReview.month>0&&
    rankReview.month<=Math.floor(state.day/daysPerMonth)&&whole(rankReview.streak)&&rankReview.streak>0&&
    rankReview.streak<townRank.reviews&&rankReview.streak<=rankReview.month));
}
