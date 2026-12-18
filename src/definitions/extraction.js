import {recipeKnowledge} from './technologies.js';
import {foodLabour} from './food-labour.js';
import {extractionRecipeContent} from './extraction-content.js';

export {recoveryDays,renewableProducts} from './extraction-content.js';
export const extractionRecipes=new Map([...extractionRecipeContent].map(([site,recipes])=>{
 const knowledge=recipeKnowledge(site);
 return [site,new Map([...recipes].map(([id,recipe])=>[id,{...recipe,knowledge}]))];
}));
export const extractionByResource=new Map([...extractionRecipes.values()].flatMap(recipes=>[...recipes]));
export const extractionAreaShare=site=>site==='fishing'?foodLabour.fishing.productiveAreaShare:productionBalance.areaShare;
export const extractionAbundanceShare=site=>
 (site==='hunting'?foodLabour.hunting.abundanceShare:site==='food-gathering'?foodLabour.gathering.abundanceShare:
  productionBalance.abundanceShare);
export const productionBalance=Object.freeze({distanceKm:6,areaShare:.35,abundanceShare:.3});
export const hauling=Object.freeze({speedKmH:3,kgPerTrip:25,m3PerTrip:.075,hoursPerWorker:8,loadingHours:.4});
