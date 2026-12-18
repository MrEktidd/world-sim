import {recipeKnowledge} from './technologies.js';
import {recipes} from '../resources/goods.js';
import {species} from '../resources/species.js';

// One batch at a time per facility. Elapsed days and worker-hours are independent:
// extra workers can finish the labour sooner, but cannot skip the minimum time.
const saw = recipes.filter(recipe=>recipe.id.startsWith('saw-')).map(recipe=>({
 ...recipe,name:'Saw '+recipe.id.slice(4),site:'woodworking-shelter',workClass:'manufacturing',knowledge:recipeKnowledge('woodworking-shelter'),hours:12,days:2
}));
const cook = species.flatMap(({id,group})=>{
 const fish=['Freshwater','Marine'].includes(group);
 if(!fish&&(group!=='Wildlife'||id==='bees'))return [];
 return [{
  id:'cook-'+id,name:'Cook '+id.replace(/^wild-/,'').replaceAll('-',' '),site:'communal-hearth',workClass:'food',
  knowledge:recipeKnowledge('communal-hearth'),hours:4,days:1,
  inputs:{[id+(fish?'-catch':'-meat')]:2,wood:1},outputs:{[fish?'cooked-fish':'cooked-game']:2}
 }];
});
const porridge={id:'make-barley-porridge',name:'Make barley porridge',site:'communal-hearth',workClass:'food',
 knowledge:recipeKnowledge('communal-hearth'),hours:5,days:1,inputs:{'barley-crop':6,wood:1},outputs:{'barley-porridge':6}};
const toolRecipes=[['stone',1],['limestone-raw',.001],['obsidian-raw',.001],['gypsum-raw',.001]].map(([material,amount])=>({
 id:'haft-'+material,name:'Hafted stone axe · '+material.replaceAll('-',' '),site:'toolmaker',workClass:'manufacturing',
 knowledge:recipeKnowledge('toolmaker'),hours:12,days:2,inputs:{wood:2,[material]:amount},outputs:{'hafted-stone-axe':1}
}));
export const processingRecipes=new Map([...saw,...cook,porridge,...toolRecipes].map(recipe=>[recipe.id,recipe]));
export const siteRecipes=Map.groupBy(processingRecipes.values(),recipe=>recipe.site);
export const plankGoods=saw.map(recipe=>Object.keys(recipe.outputs)[0]);
