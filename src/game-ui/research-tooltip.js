import {categories,capabilities,effectText,graph,requiredCount} from '../definitions/technologies.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {registry} from '../resources/registry.js';
import {availableQuantity,inventoryId} from '../simulation/inventory.js';
import {projectedResearch,projectedResearchForCrew} from '../simulation/research.js';
import {element} from './ui.js';

const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const format=value=>number.format(value);
const placeName=id=>geographicDefinitions.get(id)?.name??id;
const goodName=id=>registry.definitions.get(id)?.name??id;
const summary=items=>items.slice(0,3).join(', ')+(items.length>3?' · +'+(items.length-3)+' more':'');

// Derive the preview on demand; browsing does not add work to the daily tick.
export function researchTooltip(d,getLive,getState){
 return {title:d.name,text:d.description,hint:categories.get(d.category),content:()=>{
  const {known,points,nation,project}=getLive(),state=getState();
  const done=known.has(d.id),active=project?.id===d.id;
  const extra=element('div',null,'tech-tip-facts');
  const row=(label,value)=>{
   const p=element('p');
   p.append(element('strong',label+' · '),document.createTextNode(value));
   extra.append(p);
  };
  const outcomes=[...new Set([
   ...d.unlocks.map(u=>u.type==='capability'?capabilities.get(u.id)?.label:placeName(u.id)).filter(Boolean),
   ...d.effects.map(effectText),
   ...Object.entries(d.starterGoods??{}).map(([id,amount])=>format(amount)+' '+goodName(id)+' (starter supplies)'),
  ])];
  if(outcomes.length)row('Unlocks',summary(outcomes));
  if(d.planned){
   row('Planned',d.plans?.length?'Not playable yet · '+summary(d.plans.map(placeName)):'Not playable yet');
   return {extra};
  }
  if(done){
   row('Status',d.inherited?'Inherited knowledge':'Researched');
   return {extra};
  }
  const missing=d.prerequisites.filter(id=>!known.has(id));
  const stillNeeded=requiredCount(d)-(d.prerequisites.length-missing.length);
  if(stillNeeded>0){
   const prefix=stillNeeded<missing.length?stillNeeded+' of: ':'';
   row('Requires',prefix+summary(missing.map(id=>graph.get(id).name)));
  }
  const inventory=state.inventories[inventoryId(nation.capitalId)];
  const available=id=>inventory?availableQuantity(inventory,id):0;
  const materials=Object.entries(d.materials??{}).filter(([id,amount])=>available(id)<amount);
  if(materials.length)row('Capital stock needed',summary(materials.map(([id,amount])=>format(amount-available(id))+' '+goodName(id))));
  const buildings=(d.infrastructure??[]).filter(id=>!state.facilities.some(site=>site.ownerId===nation.id&&site.lifecycle==='established'&&site.definitionId===id));
  if(buildings.length)row('Establish first',summary(buildings.map(placeName)));
  const locked=stillNeeded>0||materials.length||buildings.length;
  const progress=points[d.id]??{};
  if(d.rp){
   const remaining=Math.max(0,d.rp-(progress.rp??0));
   const rate=active?projectedResearch(state,nation):projectedResearchForCrew(nation,3);
   const timing=locked?'':active?(project.paused?' · paused':rate?' · ~'+format(Math.ceil(remaining/rate))+' days at current staffing':' · no researchers assigned'):
    rate?' · ~'+format(Math.ceil(remaining/rate))+' days with 3 researchers':'';
   row(d.xp?'Research path':'Research',format(progress.rp??0)+' / '+format(d.rp)+' RP'+timing);
  }
  if(d.xp){
   const sources=[...new Set(d.sources.map(s=>{
    const [type,id]=s.event.split(':');
    return type==='output'?'produce '+goodName(id):'work at '+placeName(id);
   }))];
   row(d.rp?'Or discover through practice':'Practical discovery',format(progress.xp??0)+' / '+format(d.xp)+' XP'+(sources.length?' · '+summary(sources):''));
  }
  return {extra};
 }};
}
