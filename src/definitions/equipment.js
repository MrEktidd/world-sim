import {capabilitySources} from './technologies.js';
import {geographicDefinitions} from './geographic.js';
import {processingRecipes} from './production.js';
import {extractionRecipes} from './extraction.js';
import {measurement,validInventoryQuantity} from '../simulation/quantity.js';

export function equipmentIndex(rows){
 const bySite=new Map();
 for(const rule of rows){
  const {good,site,capability,workersPerUnit,bonus,output}=rule;
  const recipes=[...processingRecipes.values()].filter(recipe=>recipe.outputs[good]);
  if(!recipes.length||measurement(good).precision||![...extractionRecipes.get(site)?.values()??[]].some(recipe=>recipe.outputs[output])||
   !capabilitySources.has(capability)||geographicDefinitions.get(site)?.category!=='worksite'||
   !Number.isSafeInteger(workersPerUnit)||workersPerUnit<1||!Number.isFinite(bonus)||bonus<=0||
   recipes.some(recipe=>!recipe.knowledge||!geographicDefinitions.has(recipe.site)||
    Object.entries({...recipe.inputs,...recipe.outputs}).some(([id,n])=>!validInventoryQuantity(id,n)||n<=0)))
   throw Error('Invalid equipment definition '+good);
  if(!bySite.has(site))bySite.set(site,new Map());
  const rules=bySite.get(site);
  if(rules.has(good))throw Error('Duplicate equipment '+good);
  rules.set(good,{...rule,producer:recipes[0].site});
 }
 return bySite;
}
export const equipmentBySite=equipmentIndex([
 {site:'wood-gathering',good:'hafted-stone-axe',output:'wood',capability:'hafted-cutting',workersPerUnit:1,bonus:.18}
]);
