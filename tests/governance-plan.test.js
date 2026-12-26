import test from 'node:test';
import assert from 'node:assert/strict';
import {landRecord as fixture} from '../scripts/benchmark-food-labour.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {governancePlan} from '../src/simulation/governance-plan.js';
import {nationalMandates,priorities} from '../src/definitions/civilization.js';
import {productivity} from '../src/definitions/technologies.js';
import {projectedResearch,projectedResearchForCrew} from '../src/simulation/research.js';
import {researchCrewPlan} from '../src/game-ui/research-crew.js';
import {learnedKnowledge} from '../src/definitions/technologies.js';
import {frontier} from '../src/simulation/council.js';
import {nationalEconomy} from '../src/simulation/economy.js';

const world=fixture.world;
const found=(rivals=0)=>command(fixture.edits.simulation,{type:'found',nation:'Vale',capital:'Port',color:'#113355',cell:130,rivals},world);
const doCivic=(s,action,extra={})=>command(s,{type:'council',action,...extra},world);
const reload=s=>restore(JSON.parse(JSON.stringify(s)),world);
const learn=(s,...ids)=>({...s,nations:s.nations.map(n=>n.id!==s.playerId?n:{...n,knowledge:[...new Set([...n.knowledge,...ids])]})});
const plan=(s,id,scope)=>governancePlan(s,id,scope);
const enact=(s,p)=>doCivic(s,'mandate',{mandateId:p.mandateId,scope:p.scope,token:p.token});

test('all national directions are read-only drafts, with explicit eligible, blocked and unchanged rows',()=>{
 const s=found(1),before=JSON.stringify(s),town=s.settlements[0];
 for(const id of Object.keys(nationalMandates)){
  const p=plan(s,id,town.id);
  assert.equal(p.focuses.length,1);
  assert.equal(p.laws.length,Object.keys(nationalMandates[id].laws).length);
  assert.equal(p.changeCount,p.changes.laws.length+p.changes.priorities.length);
  assert.equal(p.blockedCount,[...p.laws,...p.focuses].filter(r=>r.status==='blocked').length);
 }
 assert.equal(JSON.stringify(s),before);
 const p=plan(s,'stability',town.id);
 assert.equal(p.laws.find(row=>row.id==='food').blocker.id,'granaries');
 assert.equal(p.blockedCount,1);
 assert.equal(p.changeCount,2);
 const next=reload(enact(s,p));
 assert.equal(next.council.policies.reserves,true);
 assert.equal(next.council.policies.food,undefined);
 assert.equal(next.settlements[0].priority,'provisions');
 assert.equal(next.settlements[1].priority,s.settlements[1].priority);
 assert.deepEqual(next.inventories,s.inventories);
 assert.deepEqual(next.assignments,s.assignments);
 assert.equal(next.events.length,s.events.length+1);
 assert.equal(s.council?.policies?.reserves,undefined);
 assert.throws(()=>enact(next,p),/Review the current proposal/);
 assert.throws(()=>plan(s,'stability',s.settlements[1].id),/your settlements/);
 assert.throws(()=>doCivic(s,'mandate',{mandateId:'stability',scope:'national'}),/Review the current proposal/);
});

test('newly unlocked or newly blocked proposals must be re-reviewed; militia cannot change recruitment',()=>{
 const s=found(),old=plan(s,'stability','national'),unlocked=learn(s,'granaries');
 assert.throws(()=>enact(unlocked,old),/changed/);
 const capable=learn(s,'guilds');
 const industry=plan(capable,'industry','national');
 const next=reload(enact(capable,industry));
 assert.ok(next.council.policies.labour&&next.nations[0].guildLabour);
 const defense=plan(next,'defence','national');
 const mobilized=doCivic(next,'recruit');
 assert.throws(()=>enact(mobilized,defense),/changed/);
 const blocked=plan(mobilized,'defence','national');
 assert.equal(blocked.laws.find(row=>row.id==='recruitment').blocker.type,'militia');
 assert.throws(()=>doCivic(mobilized,'policy',{key:'recruitment'}),/Stand down/);
 assert.equal(mobilized.council.force,4);
 const revocation=enact(next,plan(next,'stability','national'));
 assert.equal(Boolean(revocation.nations[0].guildLabour),false);
 assert.equal(Boolean(revocation.council.policies.labour),false);
});

test('national-only scope never changes local priorities, and all scope includes each owned town but excludes rivals',()=>{
 let s=learn(found(1),'pathfinding','colonies');
 const cell=frontier(s,world).find(c=>!s.owners[c]);
 assert.notEqual(cell,undefined);
 s=advanceCampaign(doCivic(s,'expedition',{cell}),6,world);
 s=doCivic(s,'claim',{cell});s=doCivic(s,'outpost',{cell});
 const selected=s.settlements.filter(t=>t.ownerId===s.playerId);
 assert.equal(selected.length,2);
 const l=plan(s,'industry','national');assert.equal(l.focuses.length,0);
 const next=enact(s,plan(s,'stability','all'));
 for(const town of next.settlements){
  const old=s.settlements.find(t=>t.id===town.id);
  assert.equal(town.priority,town.ownerId===next.playerId?'provisions':old.priority);
 }
 assert.equal(nationalEconomy(next).population,nationalEconomy(s).population);
 assert.deepEqual(next.assignments,s.assignments);
 assert.deepEqual(reload(next).settlements,next.settlements);
});

test('Knowledge focus needs Record Keeping and gives a true local RP boost with explicit extraction costs',()=>{
 const initial=found(1),town=initial.settlements[0];
 assert.equal(plan(initial,'learning',town.id).focuses[0].status,'blocked');
 assert.throws(()=>doCivic(initial,'priority',{townId:town.id,key:'knowledge'}),/Research record-keeping/);
 const base=learn(initial,'record-keeping'),s=reload(doCivic(base,'priority',{townId:town.id,key:'knowledge'}));
 const n=s.nations[0],t=s.settlements[0];
 assert.equal(productivity(n,'research',t),1.25);
 assert.equal(productivity(n,'food-gathering',t),.9);
 assert.equal(productivity(n,'hunting',t),.9);
 assert.equal(productivity(n,'fishing',t),.9);
 assert.equal(productivity(n,'wood-gathering',t),.85);
 assert.equal(productivity(n,'stone-gathering',t),.85);
 assert.equal(productivity(s.nations[1],'research',s.settlements[1]),1);
 const start=state=>command(state,{type:'start-research',id:'fishing',settlementId:town.id,workers:2},world);
 const a=start(base),b=start(s);
 const expected=projectedResearch(a,a.nations[0]);
 assert.equal(projectedResearch(b,b.nations[0]),expected*1.25);
 const live={nation:n,project:null,workers:0,points:{}};
 assert.equal(researchCrewPlan(s,live,learnedKnowledge.get('fishing'),t,2).rate,projectedResearchForCrew(n,2,t));
 const dayA=advanceCampaign(a,1,world),dayB=advanceCampaign(b,1,world);
 assert.equal(dayA.research[a.playerId].progress.fishing.rp,expected);
 assert.equal(dayB.research[b.playerId].progress.fishing.rp,expected*1.25);
 assert.equal(reload(dayB).research[b.playerId].progress.fishing.rp,expected*1.25);
 assert.throws(()=>reload({...initial,settlements:initial.settlements.map(t=>t.ownerId===initial.playerId?{...t,priority:'knowledge'}:t)}));
});
