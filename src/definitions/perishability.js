import {registry} from '../resources/registry.js';

export const shelfLives=Object.freeze({seafood:12,meat:16,prepared:18,produce:36,grain:270,preserved:720});
const overrides=new Map([['cooked-fish','prepared'],['cooked-game','prepared'],['cooked-grain','prepared'],['barley-porridge','prepared'],['cooked-potatoes','prepared'],['potatoes-crop','produce'],['bread','prepared']]);
export const perishability=new Map([...registry.definitions.values()].flatMap(def=>{
 const type=overrides.get(def.id)??(def.tags.includes('preserved')?'preserved':
  def.tags.includes('grain')&&!def.components.food?'grain':
  def.group==='Seafood'?'seafood':def.components.food&&def.id.endsWith('-meat')?'meat':
  def.components.food&&def.id.endsWith('-crop')?'produce':null);
 return type?[[def.id,shelfLives[type]]]:[];
}));
