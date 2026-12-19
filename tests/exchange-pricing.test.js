import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {dynamicMarket,validateDeal} from '../src/simulation/exchange.js';
import {exchangeTravel} from '../src/simulation/council.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';

function start(){
 const width=24,side=.16;
 const world=foundation(buildCellData({features:Array.from({length:144},(_,id)=>{
  const col=id%width,row=Math.floor(id/width),x=col*side,y=row*side;
  return {properties:{id,type:'land',suitability:100-row,neighbors:[
   ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row<5?[id+width]:[])]},
   geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
 })}),1180);
 let state;
 const act=(type,args)=>state=command(state??null,{type,...args},world);
 const tick=days=>state=advanceCampaign(state,days,world);
 act('initialize',{id:'economic-campaign',seed:25});
 act('configure-scenario',{scenario:{...state.scenario,foodDays:365,population:90,shelterPercent:200,logs:40,stone:85}});
 act('found',{cell:50,nation:'Vale',capital:'Hearth',color:'#676a99',rivals:1});
 const home=state.settlements[0],rival=state.nations[1],other=state.settlements.find(t=>t.id===rival.capitalId);
 const terms={key:rival.id,from:home.id,to:other.id};
 act('council',{action:'scout',cell:other.cell});tick(16);
 for(let i=0;i<3;i++){act('council',{action:'gift',key:rival.id});tick(16);}
 act('council',{action:'trade-pact',key:rival.id});
 for(const town of [home,other])for(const resourceId of ['tools','stone'])
  act('deposit-goods',{inventoryId:inventoryId(town.id),resourceId,amount:80,ownerId:town.ownerId,reason:'initialization'});
 const days=exchangeTravel(state,world,terms.key,terms.from,terms.to);
 return {world,home,other,terms,days,act,tick,get state(){return state;}};
}

test('same-depot tools and stone cannot be cycled into a free extra tool',()=>{
 const f=start();
 const forward={...f.terms,give:'tools',q:4,get:'stone',k:4};
 const reverse={...f.terms,give:'stone',q:4,get:'tools',k:5};
 const verdict=terms=>{try{validateDeal(f.state,f.world,terms,f.days);return true;}catch{return false;}};
 assert.equal(verdict(forward)&&verdict(reverse),false);
 const quote=dynamicMarket(f.state,f.world,f.terms.key,f.home,f.other,f.days);
 assert.ok(quote.length);
 for(const row of quote)assert.doesNotThrow(()=>validateDeal(f.state,f.world,{...f.terms,...row},f.days));
 const validForward=quote.find(row=>row.give==='tools'&&row.get==='stone');
 assert.ok(validForward);
 f.act('council',{action:'exchange',...f.terms,...validForward});
 f.tick(f.days);
 assert.throws(()=>f.act('council',{action:'exchange',...f.terms,give:'stone',q:validForward.k,
  get:'tools',k:validForward.q+1}),/asking price/);
});

test('recurring deal keeps written terms and reports why live pricing declined after reload',()=>{
 const f=start(),{key}=f.terms;
 const quote=dynamicMarket(f.state,f.world,key,f.home,f.other,f.days);
 const relations={...f.state.council.relations,[key]:{...f.state.council.relations[key],standing:-5}};
 const lowered={...f.state,council:{...f.state.council,relations}};
 const row=quote.find(offer=>{
  try{validateDeal(lowered,f.world,{...f.terms,...offer},f.days);return false;}
  catch(err){return /asking price/.test(err.message);}
 });
 assert.ok(row,'find a fair deal that becomes unattractive when goodwill falls');
 f.act('council',{action:'charter-exchange',...f.terms,...row,interval:30});
 f.tick(f.days);
 const contract=f.state.council.contracts[0],duties=f.state.council.missions.length;
 const before={...f.state,council:{...f.state.council,relations}};
 const restored=restore(JSON.parse(JSON.stringify(before)),f.world);
 const next=advanceCampaign(restored,contract.due-restored.day,f.world);
 const skipped=next.council.contracts[0];
 assert.match(skipped.lastSkip,/asking price/);
 assert.equal(skipped.q,contract.q);
 assert.equal(skipped.k,contract.k);
 assert.equal(skipped.due,contract.due+7);
 assert.equal(next.council.missions.length,duties);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(next)),f.world).council.contracts[0],skipped);
});
