import {compositeFields} from '../resource-model.js';
import {registry} from './registry.js';

export function freshwaterColor(rows){
 const entries=rows.map(row=>({resource:registry.definitions.get(row.id),
  field:[Math.max(1,Math.round(255*row.current/row.reference))]}));
 const [r,g,b,a]=compositeFields(entries,1,1);
 if(!a)return null;
 return 'rgba('+[r,g,b].map(value=>Math.round(value*255/a)).join(',')+','+a/255+')';
}
