import test from 'node:test';
import assert from 'node:assert/strict';
import {destination} from '../src/world/operating-region.js';
import {landRecord} from '../scripts/benchmark-food-labour.mjs';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {advance} from '../src/simulation/clock.js';
import {townReport} from '../src/simulation/council.js';
import {housingId} from '../src/simulation/economy.js';
import {reviewSettlementRanks,settlementRecognition} from '../src/simulation/settlement-rank.js';

const world=landRecord.world;
const act=(s,type,input)=>command(s,{type,...input},world);
const found=(scenario={})=>{
 const draft=landRecord.edits.simulation;
 return act({...draft,scenario:{...draft.scenario,population:130,...scenario}},'found',
  {nation:'Vale',capital:'Port',color:'#113355',cell:130,rivals:0});
};
const reload=s=>restore(JSON.parse(JSON.stringify(s)),world);
const report=s=>townReport(s,s.settlements[0],world);
const month=(s,day)=>reviewSettlementRanks(advance(s,day-s.day),world.radius);

function mixed(scenario){
 let s=found(scenario);
 const town=s.settlements[0];
 for(const [i,[definitionId,target]] of [['food-gathering','apples'],['hunting','deer'],
  ['wood-gathering','oak'],['stone-gathering','salt']].entries()){
  const position=destination(town.position,1300+i*100,i*.7,world.radius);
  s=act(s,'place-entity',{definitionId,position,resourceTargets:[target],region:{type:'circle',radiusM:750}});
  s=act(s,'assign-workers',{holderId:s.facilities.at(-1).id,workers:3});
 }
 return s;
}

test('Town requires actual delivered goods, complete shelter and pantry; working alternatives are explicit',()=>{
 const s=mixed(),town=s.settlements[0];
 assert.deepEqual(report(s).promotion.roleOptions.map(r=>r.met),[false,false]);
 const facts={people:130,established:4,industries:4,jobs:{},worksites:['food','food','materials','materials'],
  staffed:4,recentDeliveries:new Set(['food','materials']),recentProcessing:false};
 const get=(days,settings={},f=facts)=>settlementRecognition(s,{...town,...settings},days,f).promotion;
 assert.equal(get(22).met,true);
 assert.equal(get(20).met,false,'stored food below 21 days is not enough');
 assert.equal(get(22,{housing:129}).met,false,'only completed shelter counts');
 assert.equal(get(22,{}, {...facts,recentDeliveries:new Set(['food'])}).met,false,'stockpiled materials at the site do not count');
 assert.equal(get(22,{}, {...facts,people:124}).met,false);
 const workshop=get(22,{}, {...facts,worksites:['food','food'],recentProcessing:true});
 assert.equal(workshop.roleOptions[1].met,true);
 assert.equal(workshop.met,true);
});

test('saved earned ranks cannot be lost and malformed review records are rejected',()=>{
 const s=mixed(),town=s.settlements[0];
 const city=reload({...s,settlements:[{...town,rank:'City'}]});
 assert.equal(month(city,30).settlements[0].rank,'City');
 assert.throws(()=>reload({...s,settlements:[{...town,rank:'Unknown'}]}));
 assert.throws(()=>reload({...s,settlements:[{...town,rank:'Village',rankReview:{month:2,streak:1}}]}));
});

test('advanceCampaign awards Town after two monthly reviews, including a reload and real shelter construction',()=>{
 let s=advanceCampaign(mixed({population:140,foodDays:100}),30,world);
 assert.equal(s.settlements[0].rank,'Village');
 assert.deepEqual(s.settlements[0].rankReview,{month:1,streak:1});
 assert.deepEqual(month(s,30).settlements[0].rankReview,{month:1,streak:1});
 const town=s.settlements[0];
 assert.equal(advanceCampaign(s,30,world).settlements[0].rankReview,undefined,
  'the second review fails if the new residents lack shelter');
 s=act(s,'queue-housing',{settlementId:town.id});
 s=act(s,'assign-workers',{holderId:housingId(town.id),workers:2});
 s=advanceCampaign(reload(s),30,world);
 assert.equal(s.settlements[0].rank,'Town');
 assert.equal(s.settlements[0].rankReview,undefined);
 assert.ok(s.events.some(e=>e.type==='settlement-rank'&&e.day===60&&e.text.includes('Town')));
 s=act(s,'assign-workers',{holderId:s.facilities.at(-1).id,workers:0});
 assert.equal(reload(advanceCampaign(s,30,world)).settlements[0].rank,'Town');
});

test('Village describes scale; Town review requires sustained food reliability in addition to reserves',()=>{
 const s=advanceCampaign(mixed({population:140,foodDays:100}),30,world),town=s.settlements[0];
 assert.equal(town.rank,'Village');
 const entry=s.populationDynamics[town.id];
 const hungry={...s,populationDynamics:{...s.populationDynamics,[town.id]:{...entry,nutrition:{...entry.nutrition,shortageShare:.12}}}};
 const p=report(hungry).promotion;
 assert.equal(p.checks.find(c=>c.label.includes('rations met')).value,88);
 assert.equal(p.met,false);
 assert.equal(report(hungry).rank,'Village');
 const next=month(hungry,60);
 assert.equal(next.settlements[0].rank,'Village');
 assert.equal(next.settlements[0].rankReview,undefined);
 assert.equal(report(s).mealCoverage,100);
});

test('City recognition requires shelter, food and sustained productive livelihoods, not size alone',()=>{
 const s=mixed(),town={...s.settlements[0],rank:'Town',housing:520};
 const facts={people:520,established:8,industries:4,jobs:{},worksites:[],staffed:8,recentDeliveries:new Set(['food']),recentProcessing:true,recentCommerce:false};
 const get=(days,t=town,f=facts)=>settlementRecognition(s,t,days,f).promotion;
 assert.equal(get(30).met,true);
 assert.equal(get(29).met,false);
 assert.equal(get(30,{...town,housing:519}).met,false);
 assert.equal(get(30,town,{...facts,recentProcessing:false}).met,false);
 assert.equal(get(30,town,{...facts,recentProcessing:false,recentCommerce:true}).met,true);
 assert.equal(get(30).reviewRequired,3);
 const valid=reload({...advance(s,60-s.day),settlements:[{...s.settlements[0],rank:'Town',rankReview:{month:2,streak:2}}]});
 assert.equal(valid.settlements[0].rankReview.streak,2);
 assert.throws(()=>reload({...advance(s,90-s.day),settlements:[{...s.settlements[0],rank:'Town',rankReview:{month:3,streak:3}}]}));
});
