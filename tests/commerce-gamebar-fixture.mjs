// A deterministic real-command fixture for populated Commerce readouts.
// It constructs and staffs the industry, scouts actual contacts, delivers gifts,
// charters physical exchanges, and advances the simulation. Supplemental starting
// materials are raw goods only, never injected completed exchanges or UI rows.
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';
import {exchangeTravel} from '../src/simulation/council.js';
import {validateDeal} from '../src/simulation/exchange.js';
import {commerceSnapshot} from '../src/game-ui/gamebar-commerce.js';

export function commerceFixture(){
 const width=24,height=6,side=.16;
 const world=foundation(buildCellData({features:Array.from({length:width*height},(_,id)=>{
  const col=id%width,row=Math.floor(id/width),x=col*side,y=row*side;
  return {properties:{id,type:'land',suitability:100-row,neighbors:[
   ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row+1<height?[id+width]:[])]},
   geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
 })}),1180);
 let state;
 const act=(type,args={})=>state=command(state??null,{type,...args},world);
 const tick=(days=1)=>{for(let i=0;i<days;i++)state=advanceCampaign(state,1,world);};
 act('initialize',{id:'commerce-populated',seed:25});
 act('configure-scenario',{scenario:{...state.scenario,foodDays:365,population:90,shelterPercent:200,logs:40,stone:85}});
 act('found',{cell:50,nation:'Vale',capital:'Hearth',color:'#676a99',rivals:2});
 const initial=structuredClone(state);
 assert.equal(state.nations.length,3);
 const home=state.settlements[0],partners=state.nations.slice(1).map(rival=>({rival,town:state.settlements.find(t=>t.id===rival.capitalId)}));
 const deposit=(town,resourceId,amount)=>act('deposit-goods',{inventoryId:inventoryId(town.id),resourceId,amount,ownerId:town.ownerId,reason:'initialization'});
 deposit(partners[0].town,'stone',80);
 deposit(partners[1].town,'flax-crop',15);
 act('place-entity',{definitionId:'woodworking-shelter',position:destination(home.position,150,0,world.radius)});
 const mill=state.facilities.at(-1).id;
 act('queue-construction',{id:mill});act('assign-workers',{holderId:mill,workers:2});tick(4);
 act('production-order',{id:mill,action:'add',mode:'maintain',recipeId:'saw-pine',target:6,priority:1});
 act('production-order',{id:mill,action:'add',mode:'quantity',recipeId:'carve-housewares',target:96,priority:2});
 act('set-economic-plan',{townId:home.id,resourceId:'housewares',amount:4});
 tick(10);
 // Both contacts and pacts arise from ordinary scout and gift missions.
 for(const {rival,town} of partners)act('council',{action:'scout',cell:town.cell});
 tick(30);
 for(const {rival} of partners)assert.ok(state.council.relations[rival.id]);
 for(let i=0;i<3;i++){
  for(const {rival} of partners)act('council',{action:'gift',key:rival.id});
  tick(20);
 }
 const deals=[];
 for(const [index,{rival,town}] of partners.entries()){
  act('council',{action:'trade-pact',key:rival.id});
  const deal={key:rival.id,from:home.id,to:town.id,give:'housewares',q:4,get:index?'flax-crop':'stone',k:index?1:2,interval:30};
  const travel=exchangeTravel(state,world,deal.key,deal.from,deal.to);
  validateDeal(state,world,deal,travel);act('council',{action:'charter-exchange',...deal});deals.push(deal);
 }
 tick(65);
 // Advance to a phase with at least one real in-flight caravan after delivery.
 for(let i=0;i<30&&!state.council.missions.some(m=>m.action==='trade'&&!m.actorId);i++)tick();
 const report=commerceSnapshot(state);
 assert.equal(report.totals.partners,2);
 assert.ok(report.totals.completed>=4,'actual exchanges must have completed');
 assert.ok(report.totals.caravans>=1,'real caravan must be underway');
 assert.ok(report.goods.some(g=>g.id==='housewares'&&g.exports>0));
 assert.ok(report.goods.some(g=>g.id==='stone'&&g.imports>0));
 assert.ok(report.goods.some(g=>g.id==='flax-crop'&&g.imports>0));
 const saved=JSON.parse(JSON.stringify(state));
 assert.deepEqual(restore(saved,world),saved,'normal save roundtrip succeeds');
 return {initial,state,world,report,deals};
}
