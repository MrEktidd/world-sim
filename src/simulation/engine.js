import {landArea} from '../world/hydrology.js';
import {dawn} from '../definitions/dawn.js';
import {claim,settlementPosition} from './foundation.js';

const name=value=>typeof value==='string'&&value.trim()&&value.length<=60;
const uint=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;
export const randomStep=value=>(Math.imul(1664525,value)+1013904223)>>>0;

export function command(state,input,world){
 if(input?.type==='initialize'){
  if(state||!world?.cells||!name(input.id)||!uint(input.seed))throw Error('Invalid campaign initialization.');
  return {version:1,mode:'dawn',id:input.id,seed:input.seed,random:input.seed,day:0,
   playerId:null,nations:[],settlements:[],owners:{},events:[],rules:dawn};
 }
 if(input?.type!=='found'||!state)throw Error('Unknown campaign command.');
 if(state.playerId||state.nations.length||state.settlements.length)throw Error('This campaign already has a capital.');
 const {nation,color,capital,cell}=input;
 if(!name(nation)||!name(capital)||typeof color!=='string'||!/^#[a-f0-9]{6}$/i.test(color))
  throw Error('Enter nation and capital names and choose a national color.');
 const {ids}=claim(world,cell,state.rules,state.owners);
 const position=settlementPosition(world.cells,cell);
 let random=state.random;
 function identity(){
  const hex=Array.from({length:4},()=> (random=randomStep(random)).toString(16).padStart(8,'0')).join('');
  return 'wb-'+[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
 }
 const playerId=identity(),capitalId=identity();
 const settlement={id:capitalId,name:capital.trim(),cell,position,stateId:playerId,capital:true,
  population:state.rules.population,assigned:0,inventory:{...state.rules.inventory}};
 const country={id:playerId,name:nation.trim(),color,capitalId};
 return {...state,random,playerId,nations:[country],settlements:[settlement],
  owners:Object.fromEntries(ids.map(id=>[id,playerId])),
  events:[{type:'found',day:state.day,nationId:playerId,settlementId:capitalId,
   text:country.name+' was founded at '+settlement.name+'.'}]};
}

// Version 1 has no mutable economy. Replay the only possible transition to
// check all references, inventories, geography and founding history together.
function same(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
export function restore(saved,world){
 if(saved?.version!==1||!Number.isSafeInteger(saved.day)||saved.day<0)throw Error('Unsupported or invalid simulation save.');
 let expected=command(null,{type:'initialize',id:saved.id,seed:saved.seed},world);
 if(saved.playerId){
  const nation=saved.nations?.[0],capital=saved.settlements?.[0];
  expected=command(expected,{type:'found',nation:nation?.name,color:nation?.color,capital:capital?.name,cell:capital?.cell},world);
  expected.day=saved.day;
 }
 if(!same(expected,saved))throw Error('Campaign data disagrees with the founding rules or geography.');
 return expected;
}

export function totals(state,world,id=state.playerId){
 const towns=state.settlements.filter(t=>t.stateId===id);
 const population=towns.reduce((sum,t)=>sum+t.population,0);
 const assigned=towns.reduce((sum,t)=>sum+t.assigned,0);
 const available=Math.floor(population*state.rules.workforceFraction);
 let area=0;
 for(const [cell,owner] of Object.entries(state.owners))
  if(owner===id)area+=landArea(world.cells.data,world.cells.row(Number(cell)))*world.radius**2;
 return {population,available,assigned,unassigned:available-assigned,area,count:towns.length};
}
