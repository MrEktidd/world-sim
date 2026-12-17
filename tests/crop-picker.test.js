import assert from 'node:assert/strict';
import test from 'node:test';
import {crops} from '../src/definitions/cultivation.js';
import {extractionRecipes} from '../src/definitions/extraction.js';
import {compactSeedCount} from '../src/game-ui/crop-picker.js';
import {catalogueEntries} from '../src/game-ui/catalogue.js';
import {registry} from '../src/resources/registry.js';
import {nearestSeedSources,seedStocks} from '../src/simulation/seed-sources.js';
import {makeInventory,reserveInventory} from '../src/simulation/inventory.js';

test('every plant has a playable crop, a wild source of planting stock and linked Catalogue data',()=>{
 const plants=registry.natural.filter(row=>row.group==='Plants').map(row=>row.id);
 assert.deepEqual([...crops.keys()],plants);
 for(const crop of crops.values()){
  assert.ok(crop.days>0&&crop.seedPerHa>0&&crop.yieldPerHa>0);
  assert.ok(extractionRecipes.get('food-gathering').get(crop.id).outputs[crop.seedGood]>0);
  const recipe=catalogueEntries().get('recipe/grow-'+crop.id).definition;
  assert.ok(recipe.inputs[crop.seedGood]);
  assert.ok(recipe.outputs[crop.harvestGood]);
  assert.ok(recipe.outputs[crop.seedGood]);
  if(crop.seedGood!==crop.harvestGood)assert.equal(registry.definitions.get(crop.seedGood).components.source,crop.id);
 }
});

test('seed badges round large values and distinguish small nonzero quantities from an empty store',()=>{
 const cases=[[0,'0'],[.1234,'<1'],[6,'6'],[87,'87'],[999,'999'],[1024,'1k'],[1120,'1.1k'],
  [9900,'9.9k'],[10200,'10k'],[59222,'60k'],[100000,'100k'],[1100000,'1.1m'],[999900,'1m']];
 for(const [amount,label] of cases)assert.equal(compactSeedCount(amount),label);
});

test('seed finder includes each national storage once, ranks eight closest and distinguishes reserved stock',()=>{
 const ownerId='home',good='barley-crop',farm={ownerId,position:[0,0]};
 const facilities=Array.from({length:12},(_,i)=>({id:'store-'+i,ownerId:i===11?'away':ownerId,name:'Store '+i,
  position:[(12-i)*.01,0],settlementId:'town'}));
 const inventories=Object.fromEntries(facilities.map((site,i)=>{
  let inventory=makeInventory(site,i%2?'stockpile':'field');
  inventory.goods=i?{[good]:i}:{'grapes-crop':5};
  if(i===10)inventory=reserveInventory(inventory,{id:'reservation:1',inventoryId:inventory.id,
   resourceId:good,amount:i,purpose:'Shipment',requester:{type:'project',id:'route'}});
  return [inventory.id,inventory];
 }));
 const state={facilities,inventories,settlements:[],transportRoutes:[{trip:{cargo:100}}]};
 const stock=seedStocks(state,ownerId).get(good);
 assert.equal(stock.stored,55);
 assert.equal(stock.available,45);
 const {rows,hidden}=nearestSeedSources(state,{radius:1180},farm,good,80);
 assert.deepEqual(rows.map(row=>row.name),[10,9,8,7,6,5,4,3].map(i=>'Store '+i));
 assert.equal(rows[0].free,0);
 assert.equal(rows[0].amount,10);
 assert.equal(hidden,2);
 assert.ok(rows.every((row,i)=>!i||row.distance>rows[i-1].distance));
});
