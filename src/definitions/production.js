import {industryRecipes} from './industry.js';
import {recipeKnowledge} from './technologies.js';
import {recipes} from '../resources/goods.js';
import {billetGood,billetGoods,logGood,timberSpecies} from '../resources/timber.js';
import {registry} from '../resources/registry.js';
import {species} from '../resources/species.js';
import {meatGood} from '../resources/animal-products.js';

// Fixed and interchangeable inputs share the same planner representation.
// Cache static definitions so planning and inspectors don't rebuild each list.
const materialCache=new WeakMap();
export function recipeMaterials(recipe){
 let rows=materialCache.get(recipe);
 if(!rows){
  rows=Object.freeze([
   ...Object.entries(recipe.inputs??{}).map(([id,amount])=>({goods:[id],amount})),
   ...(recipe.ingredients??[])
  ]);
  materialCache.set(recipe,rows);
 }
 return rows;
}
export const recipeInputGoods=recipe=>[...new Set(recipeMaterials(recipe).flatMap(
 row=>[...row.goods,...(row.alternative?.goods??[])]
))];

const timberBillets=amount=>({goods:billetGoods,amount,label:'Any timber billets'});

// One batch at a time per facility. Elapsed days and worker-hours are independent:
// extra workers can finish the labour sooner, but cannot skip the minimum time.
const saw = recipes.filter(recipe=>recipe.id.startsWith('saw-')).map(recipe=>({
 ...recipe,family:'Saw boards',name:'Saw '+recipe.id.slice(4),site:'woodworking-shelter',workClass:'manufacturing',knowledge:recipeKnowledge('woodworking-shelter'),hours:12,days:2
}));
// Split a whole log without creating more mass than the wood brought in.
const split=timberSpecies.map(id=>{
 const log=logGood(id);
 const definition=registry.definitions.get(log);
 const amount=Math.floor(definition.components.storage.massKg*.75);
 return {id:'split-'+id,family:'Split billets',name:'Split '+definition.name,site:'woodworking-shelter',workClass:'manufacturing',
  knowledge:recipeKnowledge('woodworking-shelter'),hours:6,days:1,inputs:{[log]:1},
  outputs:{[billetGood(id)]:amount}};
});
const cook = species.flatMap(({id,group})=>{
 const fish=['Freshwater','Marine'].includes(group);
 if(!fish&&(group!=='Wildlife'||id==='bees'))return [];
 return [{
  id:'cook-'+id,name:'Cook '+id.replace(/^wild-/,'').replaceAll('-',' '),site:'communal-hearth',workClass:'food',
  knowledge:recipeKnowledge('communal-hearth'),hours:4,days:1,
  inputs:{[fish?id+'-catch':meatGood(id)]:2},ingredients:[timberBillets(1)],outputs:{[fish?'cooked-fish':'cooked-game']:2}
 }];
});
const porridge={id:'make-barley-porridge',name:'Make barley porridge',site:'communal-hearth',workClass:'food',
 knowledge:recipeKnowledge('communal-hearth'),hours:5,days:1,inputs:{'barley-crop':6},ingredients:[timberBillets(1)],outputs:{'barley-porridge':6}};
// Basic staple preparation is inherited with Fire-making. The grain kitchen
// remains the larger and more fuel-efficient way to process grain.
const stapleCooking=['wheat','maize','rice'].map(id=>({
 id:'cook-'+id,name:'Cook '+id,site:'communal-hearth',workClass:'food',
 knowledge:recipeKnowledge('communal-hearth'),hours:6,days:1,
 inputs:{[id+'-crop']:4},ingredients:[timberBillets(1)],outputs:{'cooked-grain':4}
}));
const cookedPotatoes={id:'cook-potatoes',name:'Cook potatoes',site:'communal-hearth',workClass:'food',
 knowledge:recipeKnowledge('communal-hearth'),hours:5,days:1,inputs:{'potatoes-crop':6},
 ingredients:[timberBillets(1)],outputs:{'cooked-potatoes':6}};
const toolRecipes=[['stone',1],['limestone-raw',.001],['obsidian-raw',.001],['gypsum-raw',.001]].map(([material,amount])=>({
 id:'haft-'+material,name:'Hafted stone axe · '+material.replaceAll('-',' '),site:'toolmaker',workClass:'manufacturing',
 knowledge:recipeKnowledge('toolmaker'),hours:12,days:2,inputs:{[material]:amount},ingredients:[timberBillets(2)],outputs:{'hafted-stone-axe':1}
}));
const spears={id:'make-spears',name:'Militia spear kit',site:'spear-workshop',workClass:'manufacturing',
 knowledge:recipeKnowledge('spear-workshop'),hours:12,days:2,inputs:{stone:4},ingredients:[timberBillets(2)],outputs:{'spear-kit':1}};
const preserved=[
 {id:'dry-apples',name:'Dry apples',hours:8,days:2,inputs:{'apples-crop':8},outputs:{'dried-apples':2}},
 {id:'smoke-fish',name:'Smoke fish',hours:8,days:2,ingredients:[
  {goods:species.filter(row=>['Freshwater','Marine'].includes(row.group)).map(row=>row.id+'-catch'),amount:6,label:'Any fresh fish'},
  timberBillets(1)],outputs:{'smoked-fish':3}}
].map(recipe=>({...recipe,site:'drying-shed',workClass:'food',knowledge:recipeKnowledge('drying-shed')}));
const grain=['barley','wheat','maize','rice'].map(id=>({
 id:'cook-bulk-'+id,name:'Cook '+id+' in bulk',site:'grain-kitchen',workClass:'food',
 knowledge:recipeKnowledge('grain-kitchen'),hours:16,days:1,inputs:{[id+'-crop']:16},
 ingredients:[{...timberBillets(2),alternative:{goods:['charcoal'],amount:1}}],outputs:{'cooked-grain':16}
}));
const pottery={id:'fire-jars',name:'Fire clay jars',site:'pottery-kiln',workClass:'manufacturing',
 knowledge:recipeKnowledge('pottery-kiln'),hours:16,days:2,inputs:{'clay-raw':.012},ingredients:[{...timberBillets(3),alternative:{goods:['charcoal'],amount:1}}],outputs:{'ceramic-jar':4}};
const weave={id:'weave-cloth',name:'Weave cloth',site:'loom-house',workClass:'manufacturing',
 knowledge:recipeKnowledge('loom-house'),hours:12,days:2,ingredients:[{goods:['flax-crop','cotton-crop'],amount:3,label:'Plant fibre'}],
 outputs:{'woven-cloth':2}};
const packs={id:'make-pack-frame',name:'Make pack frame',site:'woodworking-shelter',workClass:'manufacturing',
 knowledge:'pack-trains',hours:8,days:1,ingredients:[{goods:saw.flatMap(recipe=>Object.keys(recipe.outputs).filter(id=>id.endsWith('-planks'))),amount:1},
 {goods:['woven-cloth'],amount:1,alternative:{goods:['cordage'],amount:3}}],outputs:{'pack-frame':1}};
export const processingRecipes=new Map([spears,...saw,...split,...cook,porridge,...stapleCooking,cookedPotatoes,...toolRecipes,...preserved,...grain,pottery,weave,packs,...industryRecipes.map(recipe=>({...recipe,knowledge:recipeKnowledge(recipe.site)}))].map(recipe=>[recipe.id,recipe]));
export const siteRecipes=Map.groupBy(processingRecipes.values(),recipe=>recipe.site);
export const plankGoods=saw.map(recipe=>Object.keys(recipe.outputs)[0]);
