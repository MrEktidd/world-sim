// Seed prior research effort so tests of completion and unrelated systems do
// not replay seasons just to reach the behaviour they exercise.
import {graph} from '../src/definitions/technologies.js';

export function withRemainingResearch(state,tech,rp){
 const id=state.playerId,row=state.research[id]??{project:null,rewards:[],progress:{},rates:{}};
 return {...state,research:{...state.research,[id]:{...row,progress:{...row.progress,
  [tech]:{rp:graph.get(tech).rp-rp,xp:row.progress[tech]?.xp??0}}}}};
}
