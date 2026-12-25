import test from 'node:test';
import assert from 'node:assert/strict';
import {nationPantries,nationWorkforceDetail,nationFoodDetail} from '../src/game-ui/gamebar-data.js';
import {command,advanceCampaign} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {nationalEconomy} from '../src/simulation/economy.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {recordEconomicTransactions} from '../src/simulation/economic-history.js';
const world=foundation(buildCellData({features:[0,1,2].map(id=>({properties:{id,type:'land',neighbors:[id-1,id+1].filter(i=>i>=0&&i<3)},geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}}))}),1180);
const initialize=()=>command(command(null,{type:'initialize',id:'gamebar',seed:22},world),
 {type:'found',nation:'Kestrel',capital:'Fieldside',color:'#778899',cell:0,rivals:1},world);
const playerTowns=s=>nationalEconomy(s).towns;
test('gamebar uses actual player-only food and population, with no rival or seed stock',()=>{
 let state=initialize(),town=playerTowns(state)[0];
 const initial=nationPantries(state,world,playerTowns(state));
 assert.equal(initial.days,30);assert.equal(initial.demand,120);assert.equal(initial.rations,3600);
 const labour=nationWorkforceDetail(state,playerTowns(state));
 assert.equal(labour.population,120);assert.equal(labour.eligible,nationalEconomy(state).eligible);
 assert.equal(labour.categories.find(g=>g.id==='research').workers,0);
 assert.equal(nationFoodDetail(state,world,initial).output,null);
 state=command(state,{type:'reserve-goods',inventoryId:inventoryId(town.id),resourceId:'dried-apples',amount:240,purpose:'Reserved shipment',requester:{type:'project',id:'reserve'}},world);
 state=command(state,{type:'deposit-goods',inventoryId:inventoryId(town.id),resourceId:'barley-crop',amount:8},world);
 const reserved=nationPantries(state,world,playerTowns(state));
 assert.equal(reserved.days,6);assert.equal(reserved.atRisk,1);
 assert.deepEqual(nationFoodDetail(state,world,reserved).types.map(({id,stored})=>[id,stored]),[['dried-apples',720]]);
});
test('running summary reuses end-of-day pantry snapshots; recorded production excludes transfers and initialization',()=>{
 let state=advanceCampaign(initialize(),2,world);
 const towns=playerTowns(state),town=towns[0];
 const exact=nationPantries(state,world,towns);
 assert.deepEqual(nationPantries(state,world,towns,{sampled:true}),exact);
 assert.equal(exact.days,28);
 state=recordEconomicTransactions(state,[{day:state.day,operation:'deposit',reason:'production',resourceId:'dried-apples',amount:10,to:inventoryId(town.id),destination:{nationId:state.playerId,settlementId:town.id}}]);
 const detail=nationFoodDetail(state,world,exact);
 assert.equal(detail.span,2);
 assert.equal(detail.output,60);
 assert.equal(detail.types.find(r=>r.id==='dried-apples').produced,60);
});
