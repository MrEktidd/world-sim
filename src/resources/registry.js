import {geology} from './geology.js';
import {species} from './species.js';
import {goods,recipes} from './goods.js';

const identifier=/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
const storageDefaults={
 kg:{massKg:1,volumeM3:.002},t:{massKg:1000,volumeM3:.625},
 L:{massKg:1,volumeM3:.001},'m³':{massKg:500,volumeM3:1},
 rations:{massKg:.65,volumeM3:.0015},blocks:{massKg:3,volumeM3:.0015},
 axes:{massKg:1.2,volumeM3:.003},sets:{massKg:1.5,volumeM3:.004},logs:{massKg:55,volumeM3:.12},
 boards:{massKg:8,volumeM3:.018},head:{massKg:180,volumeM3:1.2},
 hides:{massKg:3,volumeM3:.018},units:{massKg:5,volumeM3:.012}
};
function palette(index){
 const hue=index*137.508%360;
 return '#'+[0,240,120].map(offset=>Math.round(157+92*Math.cos((hue+offset)*Math.PI/180)).toString(16)).join('');
}
export function createRegistry(...packs){
 const definitions=new Map(),formulas=new Map();
 for(const pack of packs){
  if(pack.version!==1)throw Error('Unsupported resource pack version');
  for(const raw of pack.resources){
   const {id,name,kind,group}=raw;
   const r={description:name,tags:[],unit:'reserve index',icon:'♦',color:palette(definitions.size),components:{},...raw};
   if(typeof id!=='string'||!identifier.test(id)||definitions.has(id)||![name,group,r.unit].every(v=>typeof v==='string'&&v.trim())||
    !['wild','deposit','legacy','domestic','harvest','processed','manufactured'].includes(kind)||
    !/^#[0-9a-f]{6}$/i.test(r.color)||!Array.isArray(r.tags)||!record(r.components))throw Error('Invalid resource '+id);
   const precision=r.components.measurement?.precision;
   if(precision!==undefined&&(!Number.isInteger(precision)||precision<0||precision>6))throw Error('Invalid inventory precision '+id);
   const food=r.components.food;
   if(food!==undefined&&(!record(food)||!Number.isSafeInteger(food.hunger)||food.hunger<=0||
    (precision??(r.unit==='t'?6:0))>3||
    !Array.isArray(food.groups)||new Set(food.groups).size!==food.groups.length||
    food.groups.some(group=>!['fruit','vegetables','grains','protein'].includes(group))))
    throw Error('Invalid food definition '+id);
   const override=r.components.storage;
   if(override!==undefined&&(!record(override)||Object.entries(override).some(([key,value])=>
    !['massKg','volumeM3'].includes(key)||!Number.isFinite(value)||value<=0)))
    throw Error('Invalid storage dimensions '+id);
   const physical=['domestic','harvest','processed','manufactured'].includes(kind);
   if(physical||override){
    const storage={...(physical&&storageDefaults[r.unit]),...override};
    if([storage.massKg,storage.volumeM3].some(value=>!Number.isFinite(value)||value<=0))
     throw Error('Missing storage dimensions '+id);
    r.components={...r.components,storage};
   }
   const quantity=r.components.quantity;
   if(quantity&&(!Number.isFinite(quantity.density)||quantity.density<=0||(typeof quantity.unit!=='string'||!quantity.unit.trim())||
    !Number.isFinite(quantity.fraction)||quantity.fraction<0||quantity.fraction>1))throw Error('Invalid quantity model '+id);
   if(kind==='deposit'&&!r.province)throw Error('Missing geological province '+id);
   if(kind==='wild'){
    const h=r.components.habitat;
    if(!['land','fresh','sea'].includes(h?.medium)||!Number.isFinite(h.temperature)||
     !Number.isFinite(h.moisture)||h.moisture<0||h.moisture>1||
     (h.forestAffinity!==undefined&&(!Number.isFinite(h.forestAffinity)||h.forestAffinity<0||h.forestAffinity>1))||!Number.isFinite(r.components.capacity)||r.components.capacity<=0)
     throw Error('Invalid habitat '+id);
    r.province=h.medium==='land'?'land':'water';
   }
   definitions.set(id,r);
  }
 }
 for(const recipe of packs.flatMap(p=>p.recipes??[])){
  if(typeof recipe.id!=='string'||!identifier.test(recipe.id)||formulas.has(recipe.id))throw Error('Invalid recipe ID');
  for(const side of [recipe.inputs,recipe.outputs]){
   if(!record(side)||!Object.keys(side).length||Object.entries(side).some(([id,n])=>!definitions.has(id)||!Number.isFinite(n)||n<=0))
    throw Error('Invalid recipe '+recipe.id);
  }
  formulas.set(recipe.id,recipe);
 }
 return {definitions,recipes:formulas,natural:[...definitions.values()].filter(r=>['deposit','wild','legacy'].includes(r.kind)&&!r.tags.includes('retired-inventory-alias'))};
}
export const registry=createRegistry({version:1,resources:[...geology,...species,...goods],recipes});
export const RESOURCES=registry.natural;
// Keep old aggregate field IDs in the registry for generation and save data,
// but only concrete resources and goods belong in player-facing lists.
export const isPlayerResource=(id)=>registry.definitions.has(id)&&registry.definitions.get(id).kind!=='legacy';
export const PLAYER_RESOURCES=RESOURCES.filter(resource=>isPlayerResource(resource.id));
export function visibleResources(generation){
 const eco=generation?.rules?.ecosystem;
 return PLAYER_RESOURCES.filter(r=>r.kind!=='wild'||eco&&(!eco.species||eco.species[r.id]===1));
}
