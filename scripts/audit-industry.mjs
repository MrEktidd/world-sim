// Catalogue reachability assumes suitable terrain and all research.
// A recipe still needs a physical path from field, mine or cultivated plot.
import {extractionRecipes} from '../src/definitions/extraction.js';
import {processingRecipes,recipeMaterials,recipeInputGoods} from '../src/definitions/production.js';
import {crops} from '../src/definitions/cultivation.js';
import {goods} from '../src/definitions/dawn.js';
import {industrialGoods} from '../src/definitions/industry.js';
import {measurement,validInventoryQuantity} from '../src/simulation/quantity.js';
import assert from 'node:assert/strict';

const known=new Set([...extractionRecipes.values()].flatMap(group=>[...group.values()].flatMap(r=>Object.keys(r.outputs))));
for(const crop of crops.values())for(const good of [crop.harvestGood,crop.seedGood])known.add(good);
const pending=new Set(processingRecipes.values());
const possible=group=>group.goods.some(id=>known.has(id));
for(const recipe of pending){
 for(const row of recipeMaterials(recipe)){
  for(const option of [row,row.alternative].filter(Boolean)){
   assert.equal(new Set(option.goods.map(id=>measurement(id).unit)).size,1,recipe.id);
   for(const id of option.goods)assert.ok(validInventoryQuantity(id,option.amount),recipe.id+' '+id);
  }
 }
 for(const [id,n] of Object.entries(recipe.outputs))assert.ok(validInventoryQuantity(id,n),recipe.id+' '+id);
}
let previous;
do{
 previous=pending.size;
 for(const recipe of pending){
  if(!recipeMaterials(recipe).every(row=>possible(row)||row.alternative&&possible(row.alternative)))continue;
  for(const id of Object.keys(recipe.outputs))known.add(id);
  pending.delete(recipe);
 }
}while(pending.size<previous);
const missing=Object.keys(goods).filter(id=>!known.has(id));
const inaccessibleInputs=[...new Set([...processingRecipes.values()].flatMap(recipeInputGoods))].filter(id=>!known.has(id));
console.log({goods:Object.keys(goods).length,recipes:processingRecipes.size,withoutProducer:missing.length,unreachableRecipes:[...pending].map(r=>r.id),inaccessibleInputs,missing});
for(const good of industrialGoods)assert.ok(known.has(good.id),good.id);
assert.equal(pending.size,0,'Every workshop recipe must have a production path.');
