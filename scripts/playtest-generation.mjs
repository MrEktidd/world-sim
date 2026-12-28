// Reuse the player-facing survey. Only the starting cell is fixed.
import assert from 'node:assert/strict';
import {landRecord,found,year} from './benchmark-food-labour.mjs';
import {plans} from './playtest-first-year.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {nearbyGrounds} from '../src/game-ui/nearby-grounds.js';
import {workforceSummary} from '../src/simulation/economy.js';
import {settlementFood} from '../src/simulation/food.js';
import {foodRations} from '../src/simulation/food-outlook.js';
import {townDevelopmentFacts} from '../src/simulation/development.js';
import {destination} from '../src/world/operating-region.js';
import {eligible} from '../src/simulation/research.js';
import {learnedKnowledge} from '../src/definitions/scenarios.js';

const {world}=landRecord;
for(const plan of plans){
 let state=found(landRecord,plan.cell),first=null,hunger=0,unmet=0,demand=0,delivered=0;
 const town=()=>state.settlements[0],nation=()=>state.nations[0];
 const free=()=>workforceSummary(state,town()).unassigned;
 const pantry=()=>settlementFood(state,town(),world.radius).days;
 const act=(type,args)=>state=command(state,{type,...args},world);
 const staff=(holderId,workers)=>act('assign-workers',{holderId,workers});
 const agriculture=plan.name!=='ordinary',study=agriculture?'cultivation':'wedges';
 const grounds=[];
 let stoneId=null,stoneDelivered=0;
 for(let day=0;day<year;day++){
  if(day%7===0&&free()>=12&&pantry()<45&&grounds.length<7){
   const survey=nearbyGrounds(state,world,town(),'food-gathering');
   let step;
   do{step=survey.next();}while(!step.done);
   const choice=step.value.filter(row=>!row.overlap&&row.rate>0&&row.first<=pantry())
    .sort((a,b)=>b.rate/(1+b.hours)-a.rate/(1+a.hours))[0];
   if(choice){
    act('place-entity',choice.input);
    staff(state.facilities.at(-1).id,choice.workers);
    grounds.push(choice.row.id);
   }
  }
  if(day===7&&free()>=8&&eligible(state,nation(),learnedKnowledge.get(study)))act('start-research',{id:study,workers:6});
  if(day%10===0&&free()>=5&&nation().knowledge.includes(study)){
   if(!agriculture&&!stoneId&&free()>=12){
    const stone=nearbyGrounds(state,world,town(),'stone-gathering');
    let step;
    do{step=stone.next();}while(!step.done);
    const choice=step.value.find(row=>row.rate>0);
    if(choice){
     act('place-entity',choice.input);
     stoneId=state.facilities.at(-1).id;
     staff(stoneId,choice.workers);
    }
   }
   const definitionId=agriculture?'farm':'woodworking-shelter';
   if(state.research[state.playerId]?.rewards.includes(study))act('claim-research-supplies',{id:study});
   const site=state.facilities.find(s=>s.definitionId===definitionId);
   if(!site){
    const position=destination(town().position,450,day/10,world.radius);
    act('place-entity',{definitionId,position,...(agriculture?{region:{type:'circle',radiusM:55}}:{})});
    const id=state.facilities.at(-1).id;
    if(!agriculture)act('queue-construction',{id});
    staff(id,agriculture?4:1);
    if(agriculture)act('configure-farm',{id,repeat:true});
   }else if(!agriculture&&site.lifecycle==='established'&&!site.orders){
    for(const [recipeId,target] of [['saw-pine',1],['carve-housewares',12]])
     act('production-order',{id:site.id,action:'add',mode:'maintain',recipeId,target});
   }
  }
  if(day===180)state=restore(JSON.parse(JSON.stringify(state)),world);
  state=advanceCampaign(state,1,world);
  const quarry=state.worksiteActivity[stoneId];
  if(quarry?.day===day+1)stoneDelivered+=Object.values(quarry.delivered??{}).reduce((a,b)=>a+b,0);
  if(stoneDelivered>0&&state.assignments[stoneId]?.workers)staff(stoneId,0);
  const meal=state.meals[town().id];
  const amount=Object.entries(meal.delivered).reduce((sum,[id,q])=>sum+foodRations(id,q),0);
  if(amount>0)first??=day+1;
  delivered+=amount;demand+=meal.demand;unmet+=meal.shortfall;
  if(meal.shortfall>0)hunger++;
 }
 assert.equal(state.day,year);
 assert.equal(hunger,0);
 assert.equal(town().rank,'Village');
 assert.ok(first&&nation().knowledge.includes(study));
 assert.ok(townDevelopmentFacts(state,town())[agriculture?'agriculture':'industry']>0);
 if(!agriculture)assert.ok(stoneDelivered>0);
 console.log({case:plan.name,stoneDelivered,grounds,first,hunger,unmet,demand,delivered,pantry:pantry(),free:free(),
  study,known:nation().knowledge.includes(study),facts:townDevelopmentFacts(state,town()),rank:town().rank});
}
