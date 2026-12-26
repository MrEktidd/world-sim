import {capabilitySources} from './technologies.js';
import {geographicDefinitions} from './geographic.js';
import {processingRecipes,recipeMaterials} from './production.js';
import {logGoods} from '../resources/timber.js';
import {extractionRecipes} from './extraction.js';
import {measurement,validInventoryQuantity} from '../simulation/quantity.js';

export function equipmentIndex(rows){
 const bySite=new Map();
 for(const rule of rows){
  const {good,site,capability,workersPerUnit,bonus,outputGoods,outputLabel}=rule;
  const recipes=[...processingRecipes.values()].filter(recipe=>recipe.outputs[good]);
  const siteOutputs=new Set([...extractionRecipes.get(site)?.values()??[]].flatMap(recipe=>Object.keys(recipe.outputs)));
  if(!recipes.length||measurement(good).precision||!Array.isArray(outputGoods)||!outputGoods.length||
   !outputLabel||outputGoods.some(id=>!siteOutputs.has(id)||measurement(id).unit!==measurement(outputGoods[0]).unit)||
   !capabilitySources.has(capability)||geographicDefinitions.get(site)?.category!=='worksite'||
   !Number.isSafeInteger(workersPerUnit)||workersPerUnit<1||!Number.isFinite(bonus)||bonus<=0||
   recipes.some(recipe=>!recipe.knowledge||!geographicDefinitions.has(recipe.site)||
    Object.entries(recipe.outputs).some(([id,n])=>!validInventoryQuantity(id,n)||n<=0)||
    recipeMaterials(recipe).some(row=>[row,row.alternative].filter(Boolean)
     .some(({goods,amount})=>!goods?.length||goods.some(id=>!validInventoryQuantity(id,amount)||amount<=0)))))
   throw Error('Invalid equipment definition '+good);
  if(!bySite.has(site))bySite.set(site,new Map());
  const rules=bySite.get(site);
  if(rules.has(good))throw Error('Duplicate equipment '+good);
  rules.set(good,{...rule,producer:recipes[0].site});
 }
 return bySite;
}
export const equipmentBySite=equipmentIndex([
 {site:'quarry',good:'stone-pick',outputGoods:[...extractionRecipes.get('quarry').values()].flatMap(recipe=>Object.keys(recipe.outputs)),outputLabel:'Quarried material',capability:'hafted-cutting',workersPerUnit:1,bonus:.22},
 {site:'wood-gathering',good:'hafted-stone-axe',outputGoods:logGoods,outputLabel:'Logs',capability:'hafted-cutting',workersPerUnit:1,bonus:.18}
]);
