import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {exportableStock,tradeableStock,validateDeal} from '../src/simulation/exchange.js';
import {exchangeTravel} from '../src/simulation/council.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {settlementMarket,complementaryTrade,rivalExportOpportunities} from '../src/simulation/market-summary.js';

function start(rivals=1){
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
 act('found',{cell:50,nation:'Vale',capital:'Hearth',color:'#676a99',rivals});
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
 assert.equal(market.goods.get('stone').exportable<=exportableStock(state,f.world,home,'stone'),true);
 assert.ok(exportableStock(state,f.world,home,'stone')>=tradeableStock(state,f.world,home,'stone'));
 assert.ok(market.goods.get('stone').exportable>tradeableStock(state,f.world,home,'stone'),'market reports ready surplus, not only a single caravan');
 const quote=complementaryTrade(state,f.world,home,other,f.days,relation);
 assert.ok(quote);
 assert.equal(quote.give,'stone');
 assert.ok(market.needs.some(row=>row.id===quote.get&&row.amount>=quote.k),'Buy a genuinely needed good; evolving AI may now offer finished goods as well as tools');
 assert.deepEqual(quote,complementaryTrade(state,f.world,home,other,f.days,relation));
 assert.doesNotThrow(()=>validateDeal(state,f.world,{...f.terms,...quote},f.days));
 assert.throws(()=>validateDeal(state,f.world,{...f.terms,give:quote.get,q:quote.k,get:quote.give,k:quote.q},f.days));
 assert.equal(complementaryTrade(state,f.world,home,other,f.days,{...relation,embargo:true}),null);
 assert.equal(complementaryTrade(state,f.world,home,other,0,relation),null);
 const protectedState={...state,settlements:state.settlements.map(t=>t.id===home.id?{...t,economicPlan:{...t.economicPlan,goods:{...t.economicPlan.goods,stone:500}}}:t)};
 assert.equal(settlementMarket(protectedState,f.world,protectedState.settlements.find(t=>t.id===home.id)).goods.get('stone').exportable,0);
 assert.notEqual(complementaryTrade(protectedState,f.world,protectedState.settlements.find(t=>t.id===home.id),other,f.days,relation)?.give,'stone','No quote may offer protected stone, even if other complementary goods exist');
});

test('AI investment prospects require real foreign demand, input, knowledge and a reachable non-player market',()=>{
 const f=start(2),actor=f.state.nations[1],partner=f.state.nations[2];
 const origin=f.state.settlements.find(t=>t.id===actor.capitalId),other=f.state.settlements.find(t=>t.id===partner.capitalId);
 f.act('deposit-goods',{inventoryId:inventoryId(origin.id),resourceId:'dried-apples',amount:600,ownerId:origin.ownerId,reason:'initialization'});
 f.act('deposit-goods',{inventoryId:inventoryId(origin.id),resourceId:'leather',amount:8,ownerId:origin.ownerId,reason:'initialization'});
 const state=f.state,opportunities=rivalExportOpportunities(state,f.world,origin);

 assert.ok(opportunities.length<=4);
 const housewares=opportunities.find(row=>row.recipeId==='sew-tunics');
 assert.ok(housewares,'Actual unmet household needs and available leather justify a small export buffer');
 assert.equal(housewares.partner,other.id);
 assert.ok(housewares.target>=3&&housewares.target<=12);
 assert.deepEqual(rivalExportOpportunities(state,f.world,origin),opportunities);
 assert.ok(opportunities.every(row=>row.partner!==f.home.id));
 const embargo={...state,council:{...state.council,foreignRelations:{[JSON.stringify([actor.id,partner.id].sort())]:{standing:0,tradePact:false,embargo:true}}}};
 assert.deepEqual(rivalExportOpportunities(embargo,f.world,origin),[]);
});

test('one genuine shortage can be paid with recently useful durable goods; no surplus swap',()=>{
 const f=start(),relation=f.state.council.relations[f.terms.key];
 const {home,other}=f,store=inventoryId(home.id);
 f.act('deposit-goods',{inventoryId:inventoryId(other.id),resourceId:'pine-planks',amount:30,ownerId:other.ownerId,reason:'initialization'});
 const plan=state=>({...state,settlements:state.settlements.map(t=>t.id===other.id?{...t,economicPlan:{specialization:'generalist',foodDays:0,goods:{stone:500,housewares:100}}}:t)});
 const plain=plan(f.state);
 assert.equal(complementaryTrade(plain,f.world,home,other,f.days,relation),null,'Unneeded surplus is not payment');
 // Model recent measured consumption of a durable workshop input; not a
 // new stock objective. No finished good is injected into the barter result.
 f.act('deposit-goods',{inventoryId:store,resourceId:'pine-planks',amount:30,reason:'initialization'});
 f.act('withdraw-goods',{inventoryId:store,resourceId:'pine-planks',amount:f.state.inventories[store].goods['pine-planks'],reason:'consumption'});
 const state=plan(f.state),buyer=state.settlements.find(t=>t.id===other.id);
 const quote=complementaryTrade(state,f.world,home,buyer,f.days,relation);
 assert.ok(quote,'One actual shortage and useful durable payment are a legitimate match');
 assert.equal(quote.give,'stone');assert.equal(quote.get,'pine-planks');
 assert.ok(quote.k<=14);
 assert.doesNotThrow(()=>validateDeal(state,f.world,{...f.terms,...quote},f.days));
 assert.equal(complementaryTrade(f.state,f.world,home,other,f.days,relation),null,'Neither side alone has a genuine shortage; no circulation');
});
