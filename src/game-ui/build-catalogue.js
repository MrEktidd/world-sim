import {developmentBuildingBlocker} from '../definitions/development.js';
import {buildGroups,geographicDefinitions} from '../definitions/geographic.js';
import {futureTechnologies,learnedKnowledge} from '../definitions/scenarios.js';
import {geographicEntities} from '../simulation/geographic.js';
import {bindCatalogueReference,catalogueLink,catalogueMaterials,illustratedLabel} from './catalogue.js';
import {helpTrigger} from './help-tooltip.js';
import {facilityPhase} from './economy.js';
import {button,element} from './ui.js';

const intros={
 settlements:'Found a settlement or place camps to support nearby work.',
 storage:'Place stockpiles and storehouses for goods and provisions.',
 workshops:'Plan buildings that turn raw goods into materials or meals.',
 worksites:'Choose what to gather, fish, hunt, or cultivate, then mark its operating area.',
 infrastructure:'Build public works for administration and defence.'
};

function buildStatus(definition,nation){
 if(definition.upcoming)return ['upcoming','Coming later'];
 if(definition.planningOnly)return ['planned','Planned only · no production yet'];
 const gate=definition.placementKnowledge;
 if(gate&&!nation?.knowledge.includes(gate))return ['locked','Research '+learnedKnowledge.get(gate).name];
 if(definition.construction&&definition.technology.some(id=>!nation?.knowledge.includes(id)))
  return ['locked','Knowledge required'];
 const developmentLock=developmentBuildingBlocker(definition,nation);
 if(developmentLock)return ['locked',developmentLock];
 if(definition.category==='settlement')return ['available','Settlement site'];
 if(definition.activation==='immediate')return ['available','Place directly'];
 if(definition.category==='building')return ['available','Save building plan'];
 return ['available','Draw operating area'];
}

export function renderBuildCatalogue(root,state,{start,openResearch,select}){
 const group=root.dataset.buildGroup??'';
 const search=root.querySelector('#development-search');
 const upcoming=root.querySelector('#development-upcoming');
 const intro=root.querySelector('#development-intro');
 const catalogue=root.querySelector('#development-catalogue'),list=root.querySelector('#development-entities');
 const query=group?'':search.value.trim().toLowerCase();
 search.hidden=Boolean(group);
 upcoming.parentElement.hidden=Boolean(group);
 intro.textContent=intros[group]??'Find a building or worksite, or choose a category to browse.';
 const nation=state?.nations.find(item=>item.id===state.playerId);
 const definitions=[...geographicDefinitions.values()].filter(definition=>(
  (!group||definition.buildGroup===group)&&(!definition.upcoming||upcoming.checked||group)&&
  [definition.name,definition.category,...definition.capabilities,buildGroups.find(item=>item.id===definition.buildGroup)?.label,
   ...(definition.technology??[]).map(id=>learnedKnowledge.get(id)?.name??futureTechnologies.get(id)?.name??id)].join(' ').toLowerCase().includes(query)
 ));
 const fragments=document.createDocumentFragment();
 for(const {id,label} of buildGroups){
  const entries=definitions.filter(definition=>definition.buildGroup===id);
  if(!entries.length)continue;
  const section=element('section',undefined,'development-group');
  if(!group)section.append(element('h3',label));
  for(const def of entries){
   const row=element('article',undefined,'development-row');
   const [status,label]=buildStatus(def,nation);
   const action=button(null,()=>start(def.id),'entity-action build-choice');
   action.append(illustratedLabel(def.id,def.name));
   action.disabled=status==='upcoming'||status==='locked';
   action.dataset.definition=def.id;
   const head=element('div',undefined,'build-choice-head');
   const help=helpTrigger('Help: '+def.name);
   head.append(action,bindCatalogueReference(help,def.id,'place'));
   const body=element('div',undefined,'build-choice-details');
   const badge=element('span',label,'build-choice-status');
   badge.dataset.status=status;
   body.append(badge);
   const useful=def.capabilities.filter(value=>value!=='Construction');
   if(useful.length)body.append(element('small',useful.join(' · '),'muted'));
   if(def.construction){
    const materials=element('small',undefined,'build-choice-materials');
    materials.append(catalogueMaterials(def.construction.materials),' · '+def.construction.hours+' labour-hours');
    body.append(materials);
   }
   if(status==='locked'||status==='upcoming'||status==='planned'){
    const requirements=element('small',undefined,'build-choice-materials');
    if(def.technology?.length){
     requirements.append('Knowledge: ');
     def.technology.forEach((id,i)=>{
      if(i)requirements.append(', ');
      requirements.append(catalogueLink(id,null,'knowledge'));
     });
     body.append(requirements);
    }
    if(status==='locked'&&def.placementKnowledge&&!nation?.knowledge.includes(def.placementKnowledge))body.append(button('Go to Research',()=>openResearch(def.placementKnowledge),'entity-action'));
   }
   row.append(head,body);
   section.append(row);
  }
  fragments.append(section);
 }
 if(!definitions.length)fragments.append(element('p','No matching build options.','muted'));
 catalogue.replaceChildren(fragments);
 const rows=document.createDocumentFragment();
 if(state)for(const entity of geographicEntities(state)){
  if(entity.ownerId!==state.playerId||query&&!entity.name.toLowerCase().includes(query)||
    group&&geographicDefinitions.get(entity.definitionId)?.buildGroup!==group)continue;
  const row=element('li');
  row.append(button(entity.name,()=>select(entity,true),'entity-action'),element('small',
   entity.construction?facilityPhase[entity.construction.phase]:entity.lifecycle==='planned'?
    'Planned':entity.extraterritorial?'Extraterritorial':'Established'));
  rows.append(row);
 }
 list.parentElement.hidden=!rows.childElementCount;
 list.replaceChildren(rows);
}
