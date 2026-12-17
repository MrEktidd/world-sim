import {learnedKnowledge} from '../definitions/scenarios.js';
import {economicCommand} from './economy.js';

export const researchActions=new Set(['start-research','pause-research','claim-research-supplies']);
const empty=Object.freeze({project:null,rewards:[]});
const each=Object.entries;
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const knows=(nation,id)=>nation?.knowledge.includes(id);
const meets=(nation,def)=>nation&&def.prerequisites.every(id=>knows(nation,id));

export function researchView(state){
 const nation=state?.nations.find(n=>n.id===state.playerId);
 const row=(nation&&state.research[nation.id])||empty;
 return {nation,project:row.project,rewards:row.rewards};
}

function update(state,nationId,row){
 return {...state,research:{...state.research,[nationId]:row}};
}
export function researchCommand(state,input,world){
 const {nation}=researchView(state);
 if(!nation)throw Error('Found a settlement before starting research.');
 const row=state.research[nation.id]??empty;
 if(input.type==='start-research'){
  const def=learnedKnowledge.get(input.id);
  if(!def||knows(nation,def.id)||!meets(nation,def))throw Error('Choose a technology with known prerequisites.');
  if(row.project)throw Error('The research slot is already occupied.');
  return update(state,nation.id,{...row,project:{id:def.id,days:0,paused:false}});
 }
 if(input.type==='pause-research'){
  if(!row.project||typeof input.paused!=='boolean')throw Error('No research project to pause or resume.');
  return update(state,nation.id,{...row,project:{...row.project,paused:input.paused}});
 }
 if(!row.rewards.includes(input.id)||!knows(nation,input.id))throw Error('No research supplies waiting for collection.');
 const def=learnedKnowledge.get(input.id);
 // Commands build immutable drafts; if any particular deposit fails, the
 // caller retains the original state and the unclaimed reward.
 let next=state;
 for(const [resourceId,amount] of each(def.starterGoods))next=economicCommand(next,
  {type:'deposit-local-goods',settlementId:nation.capitalId,resourceId,amount,reason:'initialization'},world);
 return update(next,nation.id,{...row,rewards:row.rewards.filter(id=>id!==def.id)});
}
export function researchDay(state){
 let next=state;
 for(const [nationId,row] of each(state.research??{})){
  const {project}=row;
  if(!project||project.paused)continue;
  const def=learnedKnowledge.get(project.id),nation=next.nations.find(n=>n.id===nationId);
  if(!def||!meets(nation,def)||knows(nation,project.id))continue;
  if(project.days+1<def.researchDays){
   next=update(next,nationId,{...row,project:{...project,days:project.days+1}});
   continue;
  }
  next=update(next,nationId,{project:null,rewards:def.starterGoods?[...row.rewards,def.id]:row.rewards});
  next={...next,nations:next.nations.map(n=>n.id===nationId?{...n,knowledge:[...n.knowledge,def.id]}:n),
   events:[...next.events,{day:next.day,type:'research-complete',text:nation.name+' completed research: '+def.name+'.'}]};
 }
 return next;
}
export function validResearch(state){
 if(!record(state.research))return false;
 return each(state.research).every(([id,row])=>{
  const nation=state.nations.find(n=>n.id===id);
  if(!nation||!record(row)||!Array.isArray(row.rewards)||new Set(row.rewards).size!==row.rewards.length||
   !row.rewards.every(tech=>knows(nation,tech)&&learnedKnowledge.get(tech)?.starterGoods))return false;
  if(row.project===null)return true;
  const project=row.project,def=learnedKnowledge.get(project?.id);
  return !!def&&!knows(nation,def.id)&&Boolean(meets(nation,def))&&Number.isInteger(project.days)&&project.days>=0&&
    project.days<def.researchDays&&project.days<=state.day&&typeof project.paused==='boolean';
 });
}
