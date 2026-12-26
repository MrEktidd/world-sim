import {developmentStage,settlementCharters} from '../definitions/development.js';
import {economicIndex} from './economy.js';
import {staffedInstitution,townDevelopmentFacts} from './development.js';

export function charterBlocker(state,nation,town,id){
 if(!nation||town?.ownerId!==nation.id) return 'Choose an owned settlement.';
 if(id===null)return null;
 const definition=settlementCharters[id];
 if(typeof id!=='string'||!Object.hasOwn(settlementCharters,id))return 'Choose a valid settlement charter.';
 if(developmentStage(nation)==='tribe')return 'Earn Settled communities recognition.';
 if(!nation.knowledge.includes('charters'))return 'Research Town charters.';
 if(!staffedInstitution(state,'records-office',nation.id))return 'Staff a Records Office in your nation.';
 const qualified=id==='learning'?town.rank&&town.rank!=='Encampment'&&staffedInstitution(state,'records-office',nation.id,town.id):
  townDevelopmentFacts(state,town)[id]>0;
 return qualified?null:definition.requirement;
}

export function charterCommand(state,{townId,charter}){
 const town=economicIndex(state).holders.get(townId);
 const nation=state.nations.find(row=>row.id===state.playerId);
 if(town?.definitionId!=='settlement'||town.ownerId!==nation?.id)throw Error('Choose one of your settlements.');
 if((town.charter??null)===charter)return state;
 const blocked=charterBlocker(state,nation,town,charter);
 if(blocked)throw Error(blocked);
 const {charter:prior,...rest}=town;
 const replacement=charter===null?rest:{...rest,charter};
 return {...state,settlements:state.settlements.map(row=>row===town?replacement:row)};
}

export function validCharters(state){
 const nations=new Map(state.nations.map(nation=>[nation.id,nation]));
 return state.settlements.every(town=>{
  if(town.charter===undefined)return true;
  const nation=nations.get(town.ownerId);
  // A charter is permanent recognition, not a live eligibility check.
  // Require a real string key (not an array/object coercible to one) and a
  // recognized owner with the enabling research. Do not revoke on lost stock
  // or an idle office.
  return typeof town.charter==='string'&&Object.hasOwn(settlementCharters,town.charter)&&
    developmentStage(nation)!=='tribe'&&nation?.knowledge.includes('charters');
 });
}
