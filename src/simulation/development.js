import {developmentPaths,developmentRequirements as needs,developmentStage} from '../definitions/development.js';
import {siteRecipes} from '../definitions/production.js';
import {cohortTotal} from './demographics.js';
import {economicIndex} from './economy.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {regionalPrograms} from '../definitions/regional-programs.js';

const check=(label,value,target)=>({label,value,target,met:value>=target});
const reports=new WeakMap();
const pathStudies=Object.values(developmentPaths).map(path=>path.study);
const manufacturingSites=new Set([...siteRecipes].filter(([,recipes])=>recipes.length&&
 recipes.every(recipe=>recipe.workClass==='manufacturing')).map(([id])=>id));

export function townDevelopmentFacts(state,town,sites=economicIndex(state).bySettlement.get(town.id)??[]){
 const residents=cohortTotal(town.cohorts);
 const territory=Number(!town.capital&&residents>=needs.frontierResidents&&state.owners[town.cell]===town.ownerId);
 let agriculture=0,industry=0,halls=0;
 for(const site of sites){
  if(site.ownerId!==town.ownerId||site.lifecycle!=='established'||site.placementWarning)continue;
  if(site.definitionId==='council-hall')halls++;
  if(site.definitionId==='farm'&&state.worksiteActivity[site.id]?.lastDelivery?.settlementId===town.id)agriculture++;
  // Older saves only retain the last completion date. Infer manufacturing
  // only at exclusively manufacturing sites, never from an editable recipe.
  if(Number.isSafeInteger(site.lastManufacturingBatchDay)||
    (Number.isSafeInteger(site.lastBatchDay)&&manufacturingSites.has(site.definitionId)))industry++;
 }
 return {residents,agriculture,industry,territory,halls};
}

const staffedByState=new WeakMap();
export function operationalInstitution(state,definitionId,ownerId,townId,{staffed=false}={}){
 return (economicIndex(state).bySettlement.get(townId)??[]).find(site=>site.definitionId===definitionId&&site.ownerId===ownerId&&
  site.lifecycle==='established'&&!site.placementWarning&&(!staffed||state.assignments[site.id]?.workers>=1));
}
export function staffedInstitution(state,definitionId,ownerId,townId){
 if(townId!==undefined)return Boolean(operationalInstitution(state,definitionId,ownerId,townId,{staffed:true}));
 let byDefinition=staffedByState.get(state);
 if(!byDefinition){byDefinition=new Map();staffedByState.set(state,byDefinition);}
 const key=definitionId+'/'+ownerId;
 if(!byDefinition.has(key)){
  const towns=economicIndex(state).settlementsByOwner.get(ownerId)??[];
  byDefinition.set(key,towns.some(town=>operationalInstitution(state,definitionId,ownerId,town.id,{staffed:true})));
 }
 return byDefinition.get(key);
}

export function regionalAuthorityBlocker(state,id,ownerId=state.playerId){
 const rule=Object.hasOwn(regionalPrograms,id)?regionalPrograms[id]:null;
 const nation=state.nations.find(nation=>nation.id===ownerId);
 if(!rule||developmentStage(nation)!=='commonwealth'||!nation.knowledge.includes('charters'))
  return 'Earn Commonwealth recognition and research Town charters.';
 if(!staffedInstitution(state,rule.institution,ownerId))return 'Staff a '+geographicDefinitions.get(rule.institution).name+'.';
 return null;
}

export function developmentReport(state,nationId=state.playerId){
 if(!reports.has(state))reports.set(state,new Map());
 const cached=reports.get(state);
 if(cached.has(nationId))return cached.get(nationId);
 const nation=state.nations.find(row=>row.id===nationId);
 const previous=nation?.development?.paths??{};
 const {settlementsByOwner,bySettlement}=economicIndex(state);
 const towns=settlementsByOwner.get(nationId)??[];
 const receipts=new Set();
 if(nation?.knowledge.includes(developmentPaths.commerce.study)){
  for(const row of state.council?.tradeHistory??[]){receipts.add(row.from);receipts.add(row.to);}
  for(const row of state.council?.foreignHistory??[]){receipts.add(row.from);receipts.add(row.to);}
 }
 let population=0,villages=0,agriculture=0,industry=0,territory=0,commerce=0,halls=0;
 for(const town of towns){
  const facts=townDevelopmentFacts(state,town,bySettlement.get(town.id)??[]);
  population+=facts.residents;
  if(facts.residents&&town.rank&&town.rank!=='Encampment')villages++;
  agriculture+=facts.agriculture;
  industry+=facts.industry;
  territory+=facts.territory;
  halls+=facts.halls;
  if(receipts.has(town.id)&&(bySettlement.get(town.id)??[]).some(site=>site.ownerId===nationId&&site.definitionId==='marketplace'&&site.lifecycle==='established'&&!site.placementWarning))commerce++;
 }
 const settled=[check('Residents',population,needs.population),check('Recognized villages or larger',villages,1)];
 const counts={agriculture,industry,territory,commerce};
 const paths=Object.entries(developmentPaths).map(([id,definition])=>{
  const checks=[{...check('Research',Number(nation?.knowledge.includes(definition.study)??false),1),study:definition.study},
   check(definition.evidence,counts[id],definition.minimum)];
  return {id,...definition,checks,earnedDay:previous[id],met:checks.every(row=>row.met)};
 });
 const qualified=paths.filter(path=>path.earnedDay!==undefined||path.met).length;
 const commonwealth=[check('Completed Council halls',halls,1)];
 const scale=[check('Residents',population,needs.commonwealthPopulation),check('Development paths',qualified,2)];
 const report={stage:developmentStage(nation),settled,paths,commonwealth,scale,
  canSettle:settled.every(row=>row.met)&&qualified>0,
  canAdvance:commonwealth.every(row=>row.met)&&scale.some(row=>row.met)};
 cached.set(nationId,report);
 return report;
}

export function reviewDevelopment(state,nation){
 if(!nation)return state;
 const previous=nation.development;
 if(!previous&&!pathStudies.some(study=>nation.knowledge.includes(study)))return state;
 if(previous?.stage==='commonwealth'&&Object.keys(previous.paths).length===Object.keys(developmentPaths).length)return state;
 const report=developmentReport(state,nation.id);
 if(report.stage==='tribe'&&!report.canSettle)return state;
 const earned=report.paths.filter(path=>path.earnedDay===undefined&&path.met);
 const stage=report.canAdvance?'commonwealth':report.stage==='tribe'?'settled':report.stage;
 if(stage===report.stage&&!earned.length)return state;
 const paths={...previous?.paths,...Object.fromEntries(earned.map(({id})=>[id,state.day]))};
 const development={stage,stageDay:stage===report.stage?previous.stageDay:state.day,paths};
 return {...state,nations:state.nations.map(row=>row.id===nation.id?{...row,development}:row)};
}

export function validDevelopment(state){
 const validDay=day=>Number.isSafeInteger(day)&&day>0&&day<=state.day;
 return state.nations.every(({development})=>{
  if(development===undefined)return true;
  if(!development||!['settled','commonwealth'].includes(development.stage)||!validDay(development.stageDay))return false;
  const {paths}=development;
  if(!paths||typeof paths!=='object'||Array.isArray(paths))return false;
  const ids=Object.keys(paths);
  return ids.length>0&&ids.every(id=>Object.hasOwn(developmentPaths,id)&&validDay(paths[id]))&&
   ids.some(id=>paths[id]<=development.stageDay);
 });
}
