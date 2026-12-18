import {graph,requiredCount} from '../definitions/technologies.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {registry} from '../resources/registry.js';
import {availableQuantity,inventoryId} from '../simulation/inventory.js';
import {formatQuantity} from '../simulation/quantity.js';

const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
const and=new Intl.ListFormat('en',{type:'conjunction'});
const or=new Intl.ListFormat('en',{type:'disjunction'});

export function researchBlockers(d,state,nation,known=new Set(nation.knowledge)){
 const missing=d.prerequisites.filter(id=>!known.has(id)).map(id=>({id,name:graph.get(id)?.name??id}));
 const needed=Math.max(0,requiredCount(d)-(d.prerequisites.length-missing.length));
 const inventory=state.inventories?.[inventoryId(nation.capitalId)];
 const materials=Object.entries(d.materials??{}).map(([id,target])=>({id,amount:target-(inventory?availableQuantity(inventory,id):0)})).filter(x=>x.amount>0);
 const facilities=(d.infrastructure??[]).filter(id=>!state.facilities?.some(site=>site.ownerId===nation.id&&site.lifecycle==='established'&&site.definitionId===id))
  .map(id=>({id,name:geographicDefinitions.get(id)?.name??id}));
 return {prerequisites:needed?missing:[],needed,materials,facilities};
}

export function researchCardComparison(d,phase,live,state){
 if(d.planned)return {cost:'',blocker:'Not playable yet'};
 if(live.known.has(d.id))return {cost:'',blocker:''};
 const progress=live.points[d.id]??{};
 const cost=['rp','xp'].filter(key=>d[key]).map(key=>{
  const done=progress[key]??0;
  return number.format(Math.max(0,d[key]-done))+' '+key.toUpperCase()+(done>0?' left':'');
 }).join(' or ');
 if(phase!=='Locked')return {cost,blocker:''};
 const {prerequisites,needed,materials,facilities}=researchBlockers(d,state,live.nation,live.known);
 const names=prerequisites.map(x=>x.name);
 const rule=needed===1&&names.length===2?'Requires either '+or.format(names):
  needed&&needed<names.length?'Requires '+needed+' of: '+or.format(names):needed?'Requires '+and.format(names):'';
 const material=materials[0];
 const blocker=rule||(material?'Capital needs '+formatQuantity(material.id,material.amount)+' '+(registry.definitions.get(material.id)?.name??material.id):'')||
  (facilities[0]?'Requires established '+facilities[0].name:'')||'Requirements not met';
 return {cost,blocker};
}
