import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeProvisioning} from '../src/simulation/provisioning.js';

const town=(rations=1200,demand=120)=>({rations,demand});
const ground=(id,workers,forecast,delivery)=>({site:{id,name:id},workers,forecast,delivery});
const load=(id,days,rations,kind='route')=>({id,days,rations,kind});
const available=(settled,firstDeliveryDays)=>({settled,firstDeliveryDays});

test('sums staffed settled supply and exposes concentration without imposing a site quota',()=>{
 const result=summarizeProvisioning(town(),[
  ground('near',12,available(85,1)),
  ground('far',8,available(45,3)),
  ground('empty',0,available(999,1))
 ]);
 assert.equal(result.pantryDays,10);
 assert.equal(result.settled,130);
 assert.equal(result.coverage,130/120);
 assert.equal(result.workers,20);
 assert.equal(result.siteCount,3);
 assert.equal(result.forecastSiteCount,2);
 assert.deepEqual(result.largest,{site:{id:'near',name:'near'},rations:85,share:85/130});
 assert.equal(result.nextAction.kind,'hold-course');
 assert.equal(result.nextDelivery.days,1);
 assert.equal(result.warning,null);
});

test('does not present a partial estimate or temporarily missing ETA as a complete picture',()=>{
 const pending=summarizeProvisioning(town(),[
  ground('meadow',6,available(60,3)),
  ground('rend',6,{settledPending:true,timingPending:true})
 ]);
 assert.equal(pending.settled,null);
 assert.equal(pending.coverage,null);
 assert.equal(pending.knownSettled,60);
 assert.equal(pending.largest,null);
 assert.equal(pending.timingPending,true);
 assert.equal(pending.calculating,true);
 assert.equal(pending.advice.kind,'waiting-for-estimates');
 assert.equal(pending.warning,null);
 const blocked=summarizeProvisioning(town(),[ground('blocked',5,{reason:'unavailable'})]);
 assert.equal(blocked.unavailable,true);
 assert.equal(blocked.calculating,false);
 assert.equal(blocked.warning,null);
});

test('distinguishes a productive ground from a delivery too late for the pantry',()=>{
 const sites=[ground('bison',12,available(130,26))];
 const result=summarizeProvisioning(town(2280),sites,[
  load('unknown',null,10000),load('too late',30,2000)
 ]);
 assert.equal(result.coverage,130/120);
 assert.equal(result.knownRunway,19);
 assert.deepEqual(result.warning,{kind:'meal-gap',days:19,deliveryDays:26,conditional:true});
 assert.equal(result.nextAction.kind,'add-source');
 assert.equal(result.nextDelivery.confirmed,false);
 assert.deepEqual(result.knownArrivals.map(item=>item.id),['too late']);
});

test('unload before the meal; bridge only with reachable known cargo, not an assumed harvest',()=>{
 const sites=[ground('meadow',6,available(45,8))];
 const one=summarizeProvisioning(town(4*120),sites,[load('bridge',5,3*120)]);
 assert.equal(one.knownRunway,7);
 assert.equal(one.warning,null);
 assert.equal(one.firstConfirmed.days,5);
 assert.equal(one.firstProjected.days,8);
 const late=summarizeProvisioning(town(4*120),sites,[load('late',6,3*120)]);
 assert.equal(late.knownRunway,4);
 assert.equal(late.warning.kind,'meal-gap');
 assert.equal(late.warning.deliveryDays,6);
 const duplicate=summarizeProvisioning(town(4*120),sites,[load('meadow',8,3*120,'site')]);
 assert.equal(duplicate.firstProjected,null);
 assert.equal(duplicate.knownRunway,4);
 const smallRelief=summarizeProvisioning(town(120),[ground('bison',6,available(130,26))],[load('small load',2,120)]);
 assert.equal(smallRelief.nextDelivery.days,2);
 assert.equal(smallRelief.knownRunway,2);
 assert.equal(smallRelief.warning.deliveryDays,26);
 assert.equal(smallRelief.advice.kind,'add-source');
});

test('an actual missed meal and fixable delivery or staffing blockers take precedence',()=>{
 const report=summarizeProvisioning({...town(),meal:{shortfall:24}},[
  ground('stranded',5,{reason:'no-route',settled:0}),
  ground('empty',0,null)
 ]);
 assert.deepEqual(report.warning,{kind:'current-shortfall',shortfall:24});
 assert.equal(report.advice.kind,'resolve-hauling');
 const idle=summarizeProvisioning(town(),[ground('empty',0,null)]);
 assert.equal(idle.advice.kind,'staff-site');
 assert.equal(idle.warning.kind,'no-delivery');
 assert.equal(summarizeProvisioning(town(0,0)).advice.kind,'none');
});


test('stable measured deliveries can cover needs beyond the wild-food plan',()=>{
 const outlook={demand:120,rations:1920,net:2,flow:{readings:7,delivered:124}};
 const report=summarizeProvisioning(outlook);
 assert.equal(report.coverage,0);
 assert.equal(report.advice.kind,'hold-course');
 const afterOneDelivery={...outlook,net:null,flow:{readings:1,delivered:400}};
 assert.equal(summarizeProvisioning(afterOneDelivery).advice.kind,'add-source');
});

test('classifies each source from validated cargo, estimates and local pantry alone',()=>{
 const entries=[
  ground('berries',4,available(60,2)),
  ground('hunt',4,available(95,18)),
  ground('idle',0,null),
  {...ground('held',4,{settledPending:true}),blocked:{rations:20,reason:'blocked'}},
  ground('unknown',4,{reason:'unavailable'}),
  ground('depleted',4,{reason:'no-stock',settled:0})
 ];
 const report=summarizeProvisioning(town(7*120),entries,[load('berries',8,20,'site'),load('unrelated',1,9)]);
 const [berries,hunt,idle,held,unknown,depleted]=report.sources;
 assert.deepEqual(berries.delivery,{days:8,rations:20,confirmed:true,blocked:false});
 assert.equal(berries.late,false,'an arrival on day eight still serves the eighth meal');
 assert.equal(hunt.delivery.days,18);
 assert.equal(hunt.delivery.confirmed,false);
 assert.equal(hunt.late,true);
 assert.equal(idle.issue,'no-crew');
 assert.equal(held.delivery.days,null);
 assert.equal(held.delivery.blocked,true);
 assert.equal(held.settled,null);
 assert.equal(held.pending,true);
 assert.equal(unknown.settled,null);
 assert.equal(unknown.pending,false);
 assert.equal(depleted.settled,0);
 assert.equal(report.knownArrivals.some(item=>item.id==='held'),false);
 assert.equal(summarizeProvisioning(town(7*120-1),entries,[load('berries',8,20,'site')]).sources[0].late,true);
});

test('larger portfolios carry facts but neither synthetic zero yields nor running spinners',()=>{
 const sites=Array.from({length:9},(_,i)=>ground('site-'+i,1,null));
 const report=summarizeProvisioning(town(),sites,[load('site-8',2,25,'site')],{limited:true});
 assert.equal(report.sources.length,9);
 assert.ok(report.sources.every(row=>row.settled===null&&!row.pending));
 assert.equal(report.sources[8].delivery.confirmed,true);
});
