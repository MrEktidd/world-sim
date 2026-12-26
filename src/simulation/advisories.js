import {advisories} from '../definitions/civilization.js';
import {inventoryId,inventoryUsage} from './inventory.js';

export function strategicIssues(state,town,workforce){
 if(!town.capital||town.ownerId!==state.playerId)return [];
 const c=state.council,keys=[];
 if(c?.missions.some(m=>m.blocked&&!m.actorId))keys.push('blocked');
 const contacts=Object.values(c?.relations??{});
 if(contacts.some(r=>r.dispute!=null))keys.push('dispute');
 const inv=state.inventories[inventoryId(town.id)];
 if(!c?.policies.reserves&&inv&&Object.entries(inv.goods).some(([id,q])=>q>(town.economicPlan?.goods[id]??0)&&/-(seed|hide)$/.test(id))){
  const {massKg,volumeM3,capacity}=inventoryUsage(inv);
  if(massKg>=.8*capacity.massKg||volumeM3>=.8*capacity.volumeM3)keys.push('storage');
 }
 if(contacts.length&&!c.trades&&!c.missions.some(m=>m.action==='trade'&&!m.actorId))keys.push('contact');
 if(c?.surveyed.some(id=>!state.owners[id]))keys.push('frontier');
 if(state.nations.length>1&&!contacts.length&&workforce.unassigned>=2&&!c?.missions.some(m=>!m.actorId))keys.push('explore');
 return keys.map(key=>{
  const {rank,title,detail,type,label}=advisories[key];
  return {rank,key,title,detail,action:{type,label}};
 });
}
