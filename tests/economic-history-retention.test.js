import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyEconomicHistory,recordEconomicTransactions,compactEconomicHistory,migrateEconomicHistory,validEconomicHistory,economicDays,economicSeries} from '../src/simulation/economic-history.js';
import {command,advanceCampaign,restore,SIMULATION_VERSION} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
const playerId='player',rival='rival',good='stone';
const key=(nation,town)=>JSON.stringify([nation,town,good,'production']);
const row=(day,nation,town,amount)=>({day,operation:'deposit',reason:'production',resourceId:good,amount,to:'inventory:'+town,destination:{nationId:nation,settlementId:town}});
function rawRows(day){return {[key(playerId,'p')]:day+1,[key(rival,'a')]:2,[key(rival,'b')]:3};}
const total=(history,owner)=>economicSeries(history,'annual',{nationId:owner,groupBy:'nation',resourceId:good}).flatMap(p=>p.rows).reduce((n,r)=>n+r.amount,0);

test('rolling 30 days are exact across daily/monthly/yearly boundaries; older quantities conserved by scope',()=>{
 let state={playerId,day:0,economicHistory:emptyEconomicHistory(),transactions:[]};
 for(let day=0;day<=800;day++){
  state={...state,day,economicHistory:compactEconomicHistory(state.economicHistory,day,playerId)};
  state=recordEconomicTransactions(state,[row(day,playerId,'p',day+1),row(day,rival,'a',2),row(day,rival,'b',3)]);
  if([0,29,30,31,59,60,61,359,360,719,720,721,800].includes(day)){
   const h=state.economicHistory,first=Math.max(0,day-29);
   assert.deepEqual(Object.keys(h.daily).map(Number),Array.from({length:day-first+1},(_,i)=>first+i));
   for(const n of [7,30]){
    const start=Math.max(0,day-n+1),expected=Array.from({length:day-start+1},(_,i)=>start+i+1).reduce((a,b)=>a+b,0);
    assert.equal(economicDays(h,playerId,start,day).reduce((a,b)=>a+b.amount,0),expected);
    assert.equal(economicDays(h,rival,start,day).reduce((a,b)=>a+b.amount,0),5*(day-start+1));
   }
   assert.ok(validEconomicHistory(h,day,{playerId}));
   assert.equal(total(h,playerId),(day+1)*(day+2)/2);
   assert.equal(total(h,rival),5*(day+1));
   for(const tier of ['monthly','annual'])for(const rows of Object.values(h[tier])){
    assert.equal(rows[key(rival,'a')],undefined);assert.equal(rows[key(rival,'b')],undefined);
    assert.ok(rows[key(rival,null)]>0);assert.ok(rows[key(playerId,'p')]>0);
   }
  }
 }
});

test('legacy v24 period migration preserves annual sums, boundary overlap without duplicate amounts, and exact current data',()=>{
 const historical={daily:Object.fromEntries(Array.from({length:70},(_,i)=>[i+720,rawRows(i+720)])),
 monthly:Object.fromEntries(Array.from({length:21},(_,i)=>[i+3,rawRows(i+3)])),annual:{0:rawRows(0)}};
 // Day 789 old retained months 24–26; old monthly 3–23 and annual year0
 assert.ok(validEconomicHistory(historical,789,{legacy:true}));
 const h=migrateEconomicHistory(historical,789,playerId);
 assert.ok(validEconomicHistory(h,789,{playerId}));
 assert.deepEqual(Object.keys(h.daily).map(Number),Array.from({length:30},(_,i)=>760+i));
 assert.deepEqual(h.daily[760],historical.daily[760]);
 assert.deepEqual(Object.values(h.monthly).flatMap(Object.keys).filter(k=>JSON.parse(k)[0]===rival).every(k=>JSON.parse(k)[1]===null),true);
 for(const owner of [playerId,rival])assert.equal(total(h,owner),total(historical,owner));
 assert.deepEqual(migrateEconomicHistory(h,789,playerId),h);
});

test('actual v24 save loads and re-saves as v25 without game-state changes or invented observations',()=>{
 const world=foundation(buildCellData({features:[0,1].map(id=>({properties:{id,type:'land',neighbors:[1-id]},geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}}))}),1180);
 let state=command(null,{type:'initialize',id:'migration',seed:17},world);
 state=command(state,{type:'found',cell:0,nation:'Banks',capital:'Haven',color:'#79ac91'},world);
 state=advanceCampaign(state,61,world);
 const p=state.playerId,town=state.settlements[0].id;
 // A legal v24 retained day outside the new window + existing old month.
 const older={[key(p,town)]:3},old={...state,version:24,economicHistory:{daily:{0:older,31:older,...state.economicHistory.daily},monthly:{},annual:{}}};
 assert.ok(validEconomicHistory(old.economicHistory,old.day,{legacy:true}));
 const migrated=restore(JSON.parse(JSON.stringify(old)),world);
 assert.equal(migrated.version,SIMULATION_VERSION);
 const {economicHistory:before,version:_,...oldGame}=old,{economicHistory:after,version:__,...newGame}=migrated;
 assert.deepEqual(newGame,oldGame);
 assert.equal(total(after,p),total(before,p));
 assert.deepEqual(after.daily,state.economicHistory.daily);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(migrated)),world),migrated);
});
