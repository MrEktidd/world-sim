import {industrialGoods} from '../definitions/industry.js';
import {cropContent} from '../definitions/crop-content.js';
import {geology} from './geology.js';
import {species} from './species.js';
import {meatGood,meatNames,hideGood,hideNames,featherGood,featherNames} from './animal-products.js';
import {timberSpecies,logGood,plankGood,billetGood} from './timber.js';
export const goods=[], recipes=[];
function add(id,group,kind='harvest',unit='kg'){
 goods.push({id,group,kind,unit,name:id.replaceAll('-',' ')});
}
goods.push({id:'food',name:'Food',kind:'processed',group:'Food',unit:'rations'},
 {id:'stone',name:'Stone',kind:'harvest',group:'Materials',unit:'blocks'},
 {id:'hafted-stone-axe',name:'Hafted stone axe',kind:'manufactured',group:'Equipment',unit:'axes',iconFile:'hafted-axe.svg'},
 {id:'spear-kit',name:'Militia spear kit',kind:'manufactured',group:'Equipment',unit:'sets'},
 {id:'tools',name:'Primitive tool sets',kind:'manufactured',group:'Equipment',unit:'sets'});
goods.push({id:'dried-apples',name:'Dried apples',kind:'processed',group:'Food',unit:'kg',tags:['preserved']});
add('cooked-fish','Food','processed');
add('cooked-game','Food','processed');
goods.push({id:'barley-porridge',name:'Barley porridge',kind:'processed',group:'Food',unit:'kg'});
export const starterFood='dried-apples';
const edible={
 'smoked-meat':[16,['protein']],
 'smoked-fish':[18,['protein']], 'cooked-grain':[10,['grains']], 'cooked-fish':[11,['protein']], 'cooked-game':[9,['protein']], 'barley-porridge':[12,['grains']],
 'cooked-potatoes':[6,['vegetables']],
 food:[1,[]], // Provisions from existing saves.
 'dried-apples':[12,['fruit']],bread:[8,['grains']],
 'tomatoes-crop':[2,['vegetables']], 'carrots-crop':[3,['vegetables']],
 'apples-crop':[3,['fruit']], 'blueberries-crop':[3,['fruit']], 'strawberries-crop':[3,['fruit']],
 'grapes-crop':[3,['fruit']], 'dates-crop':[8,['fruit']], 'olives-crop':[5,['fruit']],
 'bees-honey':[6,[]]
};
for(const {id,group} of species){
 if(group==='Trees'){
  add(logGood(id),'Timber','harvest','logs');
  add(plankGood(id),'Timber','processed','boards');
  recipes.push({id:'saw-'+id,inputs:{[logGood(id)]:1},outputs:{[plankGood(id)]:6,sawdust:2}});
 }
 if(group==='Plants')add(id+'-crop',['cotton','flax'].includes(id)?'Fibre':'Food');
}
for(const id of ['cattle','sheep','goats']){
 add(id,'Livestock','domestic','head');
 goods.at(-1).components={ancestor:'wild-'+id};
 // Reserve the old registry color slot, but never expose a second inventory good.
 goods.push({id:id+'-meat',name:meatNames[meatGood(id)]+' (retired alias)',group:'Food',kind:'legacy',unit:'kg',tags:['retired-inventory-alias']});
 add(id+'-milk','Food','harvest','L');
 goods.push({id:id+'-hide',name:hideNames[hideGood(id)]+' (retired alias)',group:'Hides',kind:'legacy',unit:'hides',tags:['retired-inventory-alias']});
}
add('sawdust','Byproducts');
add('bran','Byproducts');
add('flour','Food','processed');
add('bread','Food','manufactured');
add('water','Ingredients','harvest','L');
recipes.push({id:'mill',inputs:{'wheat-crop':10},outputs:{flour:8,bran:2}},
 {id:'bake',inputs:{flour:2,water:1},outputs:{bread:3}});

for(const {id,group,components} of species){
 if(['Freshwater','Marine'].includes(group)){
  add(id+'-catch','Seafood');
  edible[id+'-catch']=[10,['protein']];
 }
 if(group==='Wildlife'){
  const good=id==='bees'?'bees-honey':meatGood(id);
  add(good,'Food');
  if(id!=='bees'){
   if(meatNames[good])goods.at(-1).name=meatNames[good];
   edible[good]=[8,['protein']];
  }
  if(!['wild-chickens','wild-ducks','bees'].includes(id)){
   const hide=hideGood(id);
   add(hide,'Hides','harvest','hides');
   if(hideNames[hide])goods.at(-1).name=hideNames[hide];
   const massKg=Math.round(components.physical.typicalMassKg*80)/1000;
   goods.at(-1).components={storage:{massKg,volumeM3:massKg*.006}};
  }
  if(['wild-chickens','wild-ducks'].includes(id)){
   const feathers=featherGood(id);add(feathers,'Byproducts');
   if(featherNames[feathers])goods.at(-1).name=featherNames[feathers];
  }
  if(id==='bees')add('bees-wax','Byproducts');
 }
}

for(const {id,group,kind} of geology){
 if(kind!=='deposit')continue;
 add(id+(group==='Metals'?'-ore':'-raw'),'Raw materials','harvest','t');
 if(group==='Metals'){
  add(id+'-refined','Refined metals','processed','t');
  recipes.push({id:'refine-'+id,inputs:{[id+'-ore']:10},outputs:{[id+'-refined']:2}});
 }
}


// Append these after existing goods to preserve marker and item palette ids.
for(const crop of cropContent.values())if(crop.seedName)goods.push({
 id:crop.seedGood,name:crop.seedName,group:'Seeds and planting stock',kind:'harvest',unit:'kg',
 description:'Planting stock for '+crop.id+'. Collect it from wild stands or recover more at harvest.',
 tags:['seed'],components:{source:crop.id,measurement:{precision:4},storage:{massKg:1,volumeM3:.002}}
});

for(const id of timberSpecies)goods.push({
 id:billetGood(id),name:id+' billets',group:'Timber',kind:'processed',unit:'kg',
 description:'Small pieces split from '+id+' logs for hearth fuel and tool handles.',
 tags:['timber-billet'],components:{storage:{massKg:1,volumeM3:.002}}
});

goods.push({id:'smoked-fish',name:'Smoked fish',kind:'processed',group:'Food',unit:'kg',tags:['preserved']},
 {id:'cooked-grain',name:'Cooked grain',kind:'processed',group:'Food',unit:'kg',tags:['grain']});

add('ceramic-jar','Storage goods','manufactured','jars');
add('woven-cloth','Textiles','manufactured','bolts');
add('pack-frame','Equipment','manufactured','frames');
goods.push(...industrialGoods);
// Append new goods to preserve all established catalogue/palette indices.
goods.push({id:'cooked-potatoes',name:'Cooked potatoes',kind:'processed',group:'Food',unit:'kg',
 description:'Potatoes prepared at a communal hearth, ready to eat.'});

// Volumes are packed or loose bulk estimates. Livestock volumes represent
// standing space with clearance. Metal estimates include room between ingots.
const bulkByResource={
 'coal-raw':1.25,'iron-ore':.40,'copper-ore':.56,'gold-ore':.54,'bauxite-ore':.80,
 'limestone-raw':.68,'clay-raw':.64,'gypsum-raw':.76,'salt-raw':.91,
 'iron-refined':.17,'copper-refined':.15,'gold-refined':.069,'silver-refined':.12,
 'lead-refined':.11,'platinum-refined':.063,'tin-refined':.18,'nickel-refined':.15,'zinc-refined':.18,
 'wheat-crop':.00138,'barley-crop':.00165,'rice-crop':.00152,'maize-crop':.00145,
 flour:.002, bread:.0033, sawdust:.0057, water:.001,'cattle-milk':.001,'goats-milk':.001,'sheep-milk':.001
};
const individualStorage={
 'pack-frame':{massKg:4,volumeM3:.024},'ceramic-jar':{massKg:2,volumeM3:.01},'woven-cloth':{massKg:1,volumeM3:.003},
 'spear-kit':{massKg:5,volumeM3:.025},
 cattle:{massKg:420,volumeM3:2.8},sheep:{massKg:55,volumeM3:.65},goats:{massKg:42,volumeM3:.56},
 'oak-logs':{massKg:75,volumeM3:.13},'pine-logs':{massKg:48,volumeM3:.13},
 'birch-logs':{massKg:62,volumeM3:.13},'cedar-logs':{massKg:42,volumeM3:.13},
 'oak-planks':{massKg:9,volumeM3:.016},'pine-planks':{massKg:6,volumeM3:.016},'cedar-planks':{massKg:6,volumeM3:.016},
 'cattle-milk':{massKg:1.03},'sheep-milk':{massKg:1.04},'goats-milk':{massKg:1.03}
};
for(const good of goods){
 const tags=[...(good.tags??[])];
 if(['Food','Seafood'].includes(good.group)||good.id==='water')tags.push('provisions');
 if(['wheat-crop','barley-crop','rice-crop','maize-crop'].includes(good.id))tags.push('grain');
 if(good.unit==='head')tags.push('livestock');
 good.tags=tags;
 const food=edible[good.id];
 if(food)good.components={...good.components,food:{hunger:food[0],groups:food[1]}};
 const volumeM3=bulkByResource[good.id],individual=individualStorage[good.id];
 if(volumeM3!==undefined||individual||good.components?.storage)good.components={...good.components,storage:{
  ...(volumeM3===undefined?{}:{volumeM3}),...individual,...good.components?.storage
 }};
}
