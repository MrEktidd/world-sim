import assert from 'node:assert/strict';
import test from 'node:test';
import {foodSecurity} from '../src/definitions/food-security.js';
import {growthHeadroom} from '../src/simulation/growth-headroom.js';
import {summarizeProvisioning} from '../src/simulation/provisioning.js';

const buffer=foodSecurity.recoveryBufferDays;
function fixture({capacity=132,food={},settled=144,forecast={},provisioning={}}={}){
 const outlook={demand:120,rations:10*120,days:10,everDelivered:true,net:0,...food};
 const wild=summarizeProvisioning(outlook,[{
  site:{id:'ground'},workers:6,forecast:{settled,firstDeliveryDays:1,...forecast}
 }]);
 return {shelter:{capacity,residents:120,project:{addedCapacity:12}},
  workforce:{population:120,eligible:74,unassigned:41},food:outlook,
  provisioning:{...wild,...provisioning}};
}

test('completed and queued shelter stay separate from modelled food headroom and current labour',()=>{
 const input=fixture();
 const report=growthHeadroom(input);
 assert.deepEqual(report.shelter,{completed:132,pending:12,net:12});
 assert.deepEqual(report.food,
  {net:24,settled:144,demand:120,pantryDays:10,minimumPantryDays:buffer,reason:null});
 assert.equal(report.limiter,'shelter');
 assert.equal(report.residents,120);
 assert.equal(report.eligible,74);
 assert.equal(report.unassigned,41);
 assert.equal(growthHeadroom(fixture({capacity:150})).limiter,'food');
 assert.equal(growthHeadroom(fixture({capacity:144})).limiter,'balanced');
 assert.equal(growthHeadroom(fixture({capacity:100})).shelter.net,-20);
 assert.equal(growthHeadroom(fixture({settled:115.6})).food.net,-5);
 assert.equal(growthHeadroom(fixture({settled:120.8})).food.net,0);
});

test('pantry reserves and real meal evidence qualify a rosy wild-food estimate',()=>{
 const inputs=[
  [{days:buffer-1,rations:120*(buffer-1)},'low-reserve','food'],
  [{everDelivered:false},'no-delivery-yet','unknown'],
  [{meal:{shortfall:4}},'meal-risk','food'],
  [{net:-2},'falling-pantry','unknown']
 ];
 for(const [food,reason,limiter] of inputs){
  const report=growthHeadroom(fixture({food}));
  assert.equal(report.food.net,null,reason);
  assert.equal(report.food.settled,144,reason);
  assert.equal(report.food.reason,reason);
  assert.equal(report.limiter,limiter,reason);
 }
 assert.equal(growthHeadroom(fixture({food:{days:buffer,rations:120*buffer}})).food.net,24);
});

test('waiting and capped wild portfolios are not a zero-capacity prediction',()=>{
 const cases=[
  [{forecast:{settledPending:true}},'pending-estimates'],
  [{provisioning:{limited:true}},'limited-estimates'],
  [{provisioning:{forecastSiteCount:0}},'no-estimate']
 ];
 for(const [args,reason] of cases){
  const report=growthHeadroom(fixture(args));
  assert.equal(report.food.reason,reason);
  assert.equal(report.food.net,null);
  assert.equal(report.food.settled,null);
  assert.equal(report.limiter,'unknown');
 }
 const shortShelter=growthHeadroom(fixture({capacity:115,forecast:{settledPending:true}}));
 assert.equal(shortShelter.food.net,null);
 assert.equal(shortShelter.limiter,'shelter','This is a known shelter shortage, not an unmeasured food ceiling');
});

test('actual deliveries can sustain a town even when modelled wild food is short',()=>{
 const report=growthHeadroom(fixture({settled:45,food:{flow:{readings:5,delivered:140}}}));
 assert.equal(report.food.settled,45);
 assert.equal(report.food.net,null);
 assert.equal(report.food.reason,'coverage-mismatch');
 assert.equal(report.limiter,'unknown');
});
