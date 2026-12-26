import {charterBlocker} from './settlement-charters.js';
import {nationalMandates,policies,priorities} from '../definitions/civilization.js';

const own=(object,key)=>Object.hasOwn(object,key);
const known=(nation,id)=>!id||nation.knowledge.includes(id);

export function policyBlocker(state,nation,key,value){
 const tech=policies[key][1];
 if(value&&!known(nation,tech))return {type:'research',id:tech};
 if(key==='recruitment'&&state.council?.force)return {type:'militia'};
 return null;
}
export function priorityBlocker(nation,key){
 const tech=priorities[key]?.knowledge;
 return tech&&!known(nation,tech)?{type:'research',id:tech}:null;
}

// Only run on explicit preview or enactment, never in advanceCampaign.
export function governancePlan(state,mandateId,scope='national',{includeCharters=false}={}){
 const nation=state.nations.find(n=>n.id===state.playerId);
 if(!nation||!own(nationalMandates,mandateId))throw Error('Choose a valid national direction.');
 const mandate=nationalMandates[mandateId],towns=state.settlements.filter(t=>t.ownerId===nation.id);
 if(scope!=='national'&&scope!=='all'&&!towns.some(t=>t.id===scope))throw Error('Choose one of your settlements.');
 const selected=scope==='all'?towns:towns.filter(t=>t.id===scope);
 const changes={laws:[],priorities:[],charters:[]};
 const laws=Object.entries(mandate.laws).map(([id,to])=>{
  const from=Boolean(state.council?.policies?.[id]);
  const blocker=from===to?null:policyBlocker(state,nation,id,to);
  const status=from===to?'unchanged':blocker?'blocked':'change';
  if(status==='change')changes.laws.push({id,from,to});
  return {id,from,to,blocker,status};
 });
 const focuses=selected.map(town=>{
  const from=town.priority??'balanced',to=mandate.priority;
  const blocker=from===to?null:priorityBlocker(nation,to),status=from===to?'unchanged':blocker?'blocked':'change';
  if(status==='change')changes.priorities.push({id:town.id,from,to});
  return {id:town.id,name:town.name,from,to,blocker,status};
 });
 const charters=includeCharters===true&&mandate.charter?selected.map(town=>{
  const from=town.charter??null,to=mandate.charter;
  const blocker=from===to?null:charterBlocker(state,nation,town,to);
  const status=from===to?'unchanged':blocker?'blocked':'change';
  if(status==='change')changes.charters.push({id:town.id,from,to});
  return {id:town.id,name:town.name,from,to,blocker,status};
 }):[];
 // Include unchanged/blocked states, not just the executable change list:
 // tech unlocks, militia, lost towns, or another civic edit invalidate a
 // preview rather than silently authorizing newly available changes.
 const token=JSON.stringify([mandateId,scope,laws,focuses.map(({name,...rest})=>rest),charters.map(({name,...rest})=>rest)]);
 return {mandate,mandateId,scope,laws,focuses,charters,changes,token,
  changeCount:changes.laws.length+changes.priorities.length+changes.charters.length,
  blockedCount:[...laws,...focuses,...charters].filter(row=>row.status==='blocked').length};
}

export function applyGovernancePlan(state,input){
 const plan=governancePlan(state,input.mandateId,input.scope,{includeCharters:input.includeCharters});
 if(input.token!==plan.token)throw Error('The national direction has changed. Review the current proposal and apply again.');
 if(!plan.changeCount)throw Error('No available changes in this direction.');
 const c=state.council??{policies:{}};
 const nextLaws={...c.policies};
 for(const {id,to} of plan.changes.laws)nextLaws[id]=to;
 const focus=new Map(plan.changes.priorities.map(({id,to})=>[id,to]));
 const charters=new Map(plan.changes.charters.map(({id,to})=>[id,to]));
 const labour=plan.changes.laws.find(row=>row.id==='labour');
 return {...state,council:{...c,policies:nextLaws},
  nations:labour?state.nations.map(n=>n.id===state.playerId?{...n,guildLabour:labour.to}:n):state.nations,
  settlements:focus.size||charters.size?state.settlements.map(town=>focus.has(town.id)||charters.has(town.id)
   ?{...town,...(focus.has(town.id)?{priority:focus.get(town.id)}:{}),...(charters.has(town.id)?{charter:charters.get(town.id)}:{})}
   :town):state.settlements,
  events:[...state.events,{type:'council',day:state.day,text:plan.mandate.label+' enacted · '+plan.changes.laws.length+' national law '+(plan.changes.laws.length===1?'change':'changes')+', '+plan.changes.priorities.length+' local priority '+(plan.changes.priorities.length===1?'change':'changes')+(charters.size?', '+charters.size+(charters.size===1?' charter':' charters'):'')+'.'}]};
}
