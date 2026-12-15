import {geology} from './geology.js';
import {species} from './species.js';
export const goods=[], recipes=[];
function add(id,group,kind='harvest',unit='kg'){
 goods.push({id,group,kind,unit,name:id.replaceAll('-',' ')});
}
// Existing Dawn inventory IDs remain valid alongside specialized goods.
goods.push({id:'wood',name:'Wood',kind:'harvest',group:'Materials',unit:'kg'},
 {id:'food',name:'Food',kind:'processed',group:'Food',unit:'rations'},
 {id:'stone',name:'Stone',kind:'harvest',group:'Materials',unit:'blocks'},
 {id:'tools',name:'Tools',kind:'manufactured',group:'Equipment',unit:'sets'});
for(const {id,group} of species){
 if(group==='Trees'){
  add(id+'-logs','Timber','harvest','logs');
  add(id+'-planks','Timber','processed','boards');
  recipes.push({id:'saw-'+id,inputs:{[id+'-logs']:1},outputs:{[id+'-planks']:6,sawdust:2}});
 }
 if(group==='Plants')add(id+'-crop',['cotton','flax'].includes(id)?'Fibre':'Food');
}
for(const id of ['cattle','sheep','goats']){
 add(id,'Livestock','domestic','head');
 goods.at(-1).components={ancestor:'wild-'+id};
 add(id+'-meat','Food');
 add(id+'-milk','Food','harvest','L');
 add(id+'-hide','Hides','harvest','hides');
}
add('sawdust','Byproducts');
add('bran','Byproducts');
add('flour','Food','processed');
add('bread','Food','manufactured');
add('water','Ingredients','harvest','L');
recipes.push({id:'mill',inputs:{'wheat-crop':10},outputs:{flour:8,bran:2}},
 {id:'bake',inputs:{flour:2,water:1},outputs:{bread:3}});

for(const {id,group} of species){
 if(['Freshwater','Marine'].includes(group))add(id+'-catch','Seafood');
 if(group==='Wildlife'){
  add(id+(id==='bees'?'-honey':'-meat'),'Food');
  if(!['wild-chickens','wild-ducks','bees'].includes(id))add(id+'-hide','Hides','harvest','hides');
  if(['wild-chickens','wild-ducks'].includes(id))add(id+'-feathers','Byproducts');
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


const measurements={
 kg:[1,.002],t:[1000,.625],L:[1,.001],'m³':[500,1],
 rations:[.65,.0015],blocks:[3,.0015],sets:[1.5,.004],logs:[55,.12],
 boards:[8,.018],head:[180,1.2],hides:[3,.018],units:[5,.012]
};
for(const good of goods){
 const [massKg,volumeM3]=measurements[good.unit];
 const tags=[...(good.tags??[])];
 if(['Food','Seafood'].includes(good.group)||good.id==='water')tags.push('provisions');
 if(['wheat-crop','barley-crop','rice-crop','maize-crop'].includes(good.id))tags.push('grain');
 if(good.unit==='head')tags.push('livestock');
 good.tags=tags;
 good.components={...good.components,storage:{massKg,volumeM3}};
}
