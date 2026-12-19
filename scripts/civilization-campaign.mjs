import assert from 'node:assert/strict';
import {landRecord as r,year} from './benchmark-food-labour.mjs';
import {plans} from './playtest-first-year.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {townReport,frontier,council} from '../src/simulation/council.js';
const w=r.world;
for(const [index,rivals] of [[0,1],[2,4]]){
 const plan=plans[index];
 let s=command(r.edits.simulation,{type:'found',cell:plan.cell,nation:'Haven',capital:'Reed',color:'#478abb',rivals},w);
 const act=input=>s=command(s,input,w);
 if(index===2)act({type:'council',action:'priority',key:'provisions',townId:s.settlements[0].id});
 for(const site of plan.sites){
  act({type:'place-entity',position:site.position(s.settlements[0]),definitionId:site.definitionId,
   resourceTargets:[site.id],region:{type:'circle',radiusM:site.radiusM}});
  act({type:'assign-workers',holderId:s.facilities.at(-1).id,workers:site.workers});
 }
 act({type:'start-research',id:'pathfinding',workers:4});
 act({type:'council',action:'policy',key:'expansion'});
 act({type:'council',action:'policy',key:'reserves'});
 const cell=frontier(s,w).find(id=>s.owners[id]);
 if(cell!=null)act({type:'council',action:'expedition',cell});
 act({type:'council',action:'recruit'});
 for(let month=1;month<=120;month++){
  s=advanceCampaign(s,30,w);
  if(month===1){
   const key=Object.keys(council(s).relations)[0];
   assert.ok(key);
   act({type:'council',action:'gift',key});
   act({type:'council',action:'trade',key,offer:0});
  }
  if(month===2){
   const key=Object.keys(council(s).relations)[0];
   assert.equal(s.council.trades,1);
   act({type:'council',action:'access',key});
   if(!s.research[s.playerId].project)act({type:'start-research',id:'colonies',workers:4});
  }
  if(month===12||month===120){
   s=restore(JSON.parse(JSON.stringify(s)),w);
   assert.equal(s.day,year*month/12);
   console.log(plan.name,month/12,'years',s.facilities.length,'sites',Object.keys(s.owners).length,'cells');
   console.table(s.settlements.map(t=>{
    const {rank,people,days}=townReport(s,t,w);
    return {name:t.name,rank,people,days:Math.round(days),tech:s.nations.find(n=>n.id===t.ownerId).knowledge.length};
   }));
   assert.equal(s.nations.length,rivals+1);
   assert.ok(s.nations.slice(1).every(n=>n.knowledge.length>6&&s.facilities.some(a=>a.ownerId===n.id)));
   assert.ok(s.settlements.every(t=>townReport(s,t,w).people>0));
  }
 }
}
