import {learnedKnowledge,meets,productivity,sources} from '../definitions/technologies.js';
import {hauling} from '../definitions/extraction.js';
import {economicCommand,economicIndex,maxResearchWorkers,researchId,workforceSummary} from './economy.js';
import {budgetFor,labourForDay,reconcileLabour,spend} from './extraction.js';
import {availableQuantity,inventoryId} from './inventory.js';

export const researchActions=new Set(['start-research','pause-research','cancel-research','claim-research-supplies']);
const empty={project:null,rewards:[],progress:{},rates:{}};
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const each=Object.entries;
export function researchView(state){
 const nation=state?.nations.find(n=>n.id===state.playerId);
 return {nation,...empty,...state?.research?.[nation?.id]};
}
export function projectedResearchForCrew(nation,workers,town){
 return workers*hauling.hoursPerWorker*productivity(nation,'research',town);
}
export function projectedResearch(state,nation){
 const p=state.research?.[nation.id]?.project;
 if(!p||p.paused||!eligible(state,nation,learnedKnowledge.get(p.id)))return 0;
 return projectedResearchForCrew(nation,state.assignments[researchId(nation.id)]?.workers??0,
  state.settlements.find(town=>town.id===p.settlementId));
}
export function eligible(state,nation,d,known=new Set(nation.knowledge)){
 if(!meets(d,known))return false;
 if(d.materials&&!each(d.materials).every(([id,amount])=>
  availableQuantity(state.inventories[inventoryId(nation.capitalId)],id)>=amount))return false;
 return !d.infrastructure||d.infrastructure.every(id=>state.facilities.some(site=>
  site.ownerId===nation.id&&site.lifecycle==='established'&&site.definitionId===id));
}
function update(state,id,row){
 return {...state,research:{...state.research,[id]:row}};
}
function release(state,id,row){
 const assignments={...state.assignments};
 delete assignments[researchId(id)];
 return reconcileLabour(state,{...update(state,id,row),assignments},{});
}
export function researchCommand(state,input,world){
 const {nation}=researchView(state);
 if(!nation)throw Error('Found a settlement before starting research.');
 const row=state.research[nation.id]??empty;
 if(input.type==='start-research'||input.type==='pause-research'||input.type==='cancel-research'){
  const previous=row.project,start=input.type==='start-research';
  if(!start&&!previous)throw Error('No active research project.');
  if(input.type==='cancel-research')return release(state,nation.id,{...row,project:null});
  const priorCrew=previous?.paused?(previous.resumeWorkers??1):state.assignments[researchId(nation.id)]?.workers??0;
  if(start&&input.carryCrew!==undefined&&typeof input.carryCrew!=='boolean')throw Error('Choose whether to carry the research crew.');
  if(!start){
   if(typeof input.paused!=='boolean'||input.paused===previous.paused)throw Error('Choose pause or resume.');
   if(input.paused)return release(state,nation.id,{...row,project:{...previous,paused:true,resumeWorkers:priorCrew}});
  }
  const id=start?input.id:previous.id,d=learnedKnowledge.get(id);
  if(!d?.rp||nation.knowledge.includes(id)||!eligible(state,nation,d))throw Error('Choose an available research technology.');
  if(start&&previous?.id===id)throw Error('The research slot is already occupied.');
  const settlementId=start?input.settlementId??nation.capitalId:previous.settlementId;
  const town=state.settlements.find(t=>t.id===settlementId&&t.ownerId===nation.id);
  if(!town)throw Error('Choose a supporting settlement.');
  const project={id,settlementId,paused:false,retention:start?'normal':previous.retention};
  const keepCrew=start&&input.carryCrew&&previous&&!previous.paused&&previous.settlementId===settlementId;
  // A direct switch at the same town keeps the assignment and its spent hours together.
  const next=keepCrew?update(state,nation.id,{...row,project}):release(state,nation.id,{...row,project});
  // Remember staffing on pause but never reserve those people or silently take them back from other jobs.
  const requested=start&&previous?(input.carryCrew?priorCrew??0:0):start?1:priorCrew??1;
  const workers=input.workers??Math.min(requested,workforceSummary(next,town).unassigned+(keepCrew?priorCrew:0));
  return reconcileLabour(next,economicCommand(next,{type:'assign-workers',holderId:researchId(nation.id),workers},world),{});
 }
 const def=learnedKnowledge.get(input.id);
 if(!row.rewards.includes(input.id)||!nation.knowledge.includes(input.id))throw Error('No research supplies waiting for collection.');
 let next=state;
 for(const [resourceId,amount] of each(def.starterGoods))next=economicCommand(next,
  {type:'deposit-local-goods',settlementId:nation.capitalId,resourceId,amount,reason:'initialization'},world);
 return update(next,nation.id,{...row,rewards:row.rewards.filter(id=>id!==def.id)});
}

// Aggregate once per nation and event before applying the daily soft cap.
export function activityLog(){
 const totals=new Map();
 return {totals,record(owner,event,value){
  if(!sources.has(event)||!(value>0))return;
  if(!totals.has(owner))totals.set(owner,new Map());
  const bucket=totals.get(owner);
  for(const {d,weight} of sources.get(event))bucket.set(d,(bucket.get(d)??0)+weight*value);
 }};
}
export const experience=(amount,scale)=>scale*Math.log1p(amount/scale);
export function researchDay(state,totals=new Map()){
 // All nations draw on disjoint crews. Stage the day once, including
 // simultaneous completions, then release workers in a single reconciliation.
 let labour,index,research,assignments;
 const discoveries=new Map(),chronicle=[];
 for(const nation of state.nations){
  const id=nation.id,row=state.research?.[id]??empty,active=row.project&&!row.project.paused?learnedKnowledge.get(row.project.id):null;
  const evidence=totals.get(id)??new Map();
  if(!active&&!evidence.size&&!Object.keys(row.rates).length)continue;
  const known=new Set(nation.knowledge),progress={...row.progress},rates={},rewards=[...row.rewards],events=[];
  let project=row.project;
  const candidates=new Set(evidence.keys());
  if(active)candidates.add(active);
  for(const d of candidates){
   if(known.has(d.id)||!eligible(state,nation,d,known))continue;
   const old=progress[d.id]??{rp:0,xp:0};
   let rp=0,xp=0;
   if(active===d){
    index??=economicIndex(state);
    labour??=labourForDay(state);
    const site=index.holders.get(researchId(id)),town=index.holders.get(project.settlementId);
    const factor=productivity(nation,'research',town);
    const hours=Math.min((d.rp-old.rp)/factor,budgetFor(state,labour,site,town,state.assignments[site.id]?.workers??0));
    spend(labour,site,town,hours);
    rp=Math.min(d.rp-old.rp,hours*factor);
   }
   if(evidence.has(d))xp=Math.min(d.xp-old.xp,experience(evidence.get(d),d.scale));
   if(!rp&&!xp)continue;
   rates[d.id]={rp,xp};
   const points=progress[d.id]={rp:old.rp+rp,xp:old.xp+xp};
   const deliberate=d.rp&&points.rp>=d.rp-1e-8;
   if(!deliberate&&!(d.xp&&points.xp>=d.xp-1e-8))continue;
   if(project?.id===d.id)project=null;
   if(d.starterGoods)rewards.push(d.id);
   events.push({day:state.day,type:deliberate?'research-complete':'discovery',nationId:id,technology:d.id,
    text:nation.name+(deliberate?' completed research: ':' discovered through practice: ')+d.name+'.'});
  }
  research??={...state.research};
  research[id]={project,progress,rates,rewards};
  if(row.project&&!project){
   assignments??={...state.assignments};
   delete assignments[researchId(id)];
  }
  if(events.length){
   chronicle.push(...events);
   discoveries.set(id,events.map(e=>e.technology));
  }
 }
 if(!research)return state;
 const next={...state,research,worksiteLabour:labour??state.worksiteLabour};
 if(chronicle.length){
  next.events=[...state.events,...chronicle];
  next.nations=state.nations.map(n=>discoveries.has(n.id)?
   {...n,knowledge:[...n.knowledge,...discoveries.get(n.id)]}:n);
 }
 return assignments?reconcileLabour(next,{...next,assignments},{}):next;
}
export function migrateResearch(state){
 const research={};
 if(!record(state.research))throw Error('Invalid research state.');
 for(const [id,row] of each(state.research)){
  const p=row.project,progress={};
  if(p){
   if(!['fishing','cultivation'].includes(p.id)||!Number.isInteger(p.days)||p.days<0||p.days>state.day)throw Error('Invalid research timer.');
   progress[p.id]={rp:p.days*hauling.hoursPerWorker,xp:0};
  }
  research[id]={progress,rates:{},rewards:row.rewards,project:p?{id:p.id,paused:p.paused,
   settlementId:state.nations.find(n=>n.id===id)?.capitalId,retention:'normal'}:null};
 }
 return {...state,research};
}
export function validResearch(state){
 return record(state.research)&&each(state.research).every(([id,row])=>{
  const nation=state.nations.find(n=>n.id===id);
  if(!nation||!record(row)||!Array.isArray(row.rewards)||new Set(row.rewards).size!==row.rewards.length||
   !row.rewards.every(tech=>nation.knowledge.includes(tech)&&learnedKnowledge.get(tech)?.starterGoods))return false;
  const known=new Set(nation.knowledge);
  for(const table of [row.progress,row.rates]){
   if(!record(table))return false;
   for(const [key,points] of each(table)){
    const d=learnedKnowledge.get(key);
    if(!d||!record(points)||!meets(d,known))return false;
    for(const path of ['rp','xp']){
     const value=points[path];
     if(!Number.isFinite(value)||value<0||value>(d[path]??0)||value&&value===d[path]&&!known.has(key))return false;
    }
   }
  }
  const p=row.project;
  if(p===null)return true;
  const d=learnedKnowledge.get(p?.id);
  return !!d?.rp&&!known.has(p.id)&&meets(d,known)&&typeof p.paused==='boolean'&&
   ['low','normal','high'].includes(p.retention)&&
   (p.resumeWorkers===undefined||p.paused&&Number.isInteger(p.resumeWorkers)&&p.resumeWorkers>=0&&p.resumeWorkers<=maxResearchWorkers)&&
   state.settlements.some(t=>t.id===p.settlementId&&t.ownerId===id);
 });
}
