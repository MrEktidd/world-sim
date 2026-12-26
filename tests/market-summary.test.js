import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {tradeableStock,validateDeal} from '../src/simulation/exchange.js';
import {exchangeTravel} from '../src/simulation/council.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {settlementMarket,complementaryTrade} from '../src/simulation/market-summary.js';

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


function complementary(f){
 return {...f.state,settlements:f.state.settlements.map(t=>({...t,economicPlan:{specialization:'generalist',foodDays:0,goods:t.ownerId===f.home.ownerId?{tools:200}:{stone:200}}}))};
}
test('actual complementary market rows, cache, reserve, and deterministic quotes',()=>{
 const f=start(),state=complementary(f);
 const home=state.settlements.find(t=>t.id===f.home.id),other=state.settlements.find(t=>t.id===f.other.id);
 const relation=state.council.relations[f.terms.key];
 const market=settlementMarket(state,f.world,home);
 assert.equal(market,settlementMarket(state,f.world,home));
 assert.ok(market.needs.find(row=>row.id==='tools')?.amount>0);
 assert.equal(market.goods.get('tools').exportable,0);
 assert.ok(market.goods.get('stone').exportable>0);
 assert.equal(market.goods.get('stone').exportable<=tradeableStock(state,f.world,home,'stone'),true);
 const quote=complementaryTrade(state,f.world,home,other,f.days,relation);
 assert.ok(quote);
 assert.equal(quote.give,'stone');assert.equal(quote.get,'tools');
 assert.deepEqual(quote,complementaryTrade(state,f.world,home,other,f.days,relation));
 assert.doesNotThrow(()=>validateDeal(state,f.world,{...f.terms,...quote},f.days));
 assert.throws(()=>validateDeal(state,f.world,{...f.terms,give:'tools',q:quote.k,get:'stone',k:quote.q},f.days));
 assert.equal(complementaryTrade(state,f.world,home,other,f.days,{...relation,embargo:true}),null);
 assert.equal(complementaryTrade(state,f.world,home,other,0,relation),null);
 const protectedState={...state,settlements:state.settlements.map(t=>t.id===home.id?{...t,economicPlan:{...t.economicPlan,goods:{...t.economicPlan.goods,stone:500}}}:t)};
 assert.equal(settlementMarket(protectedState,f.world,protectedState.settlements.find(t=>t.id===home.id)).goods.get('stone').exportable,0);
 assert.equal(complementaryTrade(protectedState,f.world,protectedState.settlements.find(t=>t.id===home.id),other,f.days,relation),null);
});
