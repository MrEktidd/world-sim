import {addHelpPreview,helpTrigger} from './help-tooltip.js';
import {catalogueLink} from './catalogue.js';
import {resolveItemIcon} from './content-icons.js';
import {button,element} from './ui.js';
import {equipmentBySite} from '../definitions/equipment.js';
import {registry} from '../resources/registry.js';
import {equipmentReport} from '../simulation/equipment.js';
import {shiftForecast} from '../simulation/extraction.js';
import {economicIndex} from '../simulation/economy.js';
import {formatQuantity} from '../simulation/quantity.js';

// Primitive crews get one slot per worker. A large worksite can still show its
// coverage at a glance without adding a DOM node for every worker.
const slotLimit=24;
const percent=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1});

function coverageStrip(icon){
 const root=element('div',undefined,'equipment-slots');
 root.setAttribute('aria-hidden','true');
 let last;
 return {root,update(equipped,workers){
  const key=equipped+'/'+workers;
  if(key===last)return;
  last=key;
  const slots=Math.min(workers,slotLimit),coverage=equipped/(workers||1);
  const count=workers<=slotLimit?equipped:Math.round(coverage*slots);
  root.title=workers>slotLimit?'Slots show a proportion of the full crew.':'';
  const nodes=Array.from({length:slots},(_,index)=>{
   const slot=element('span',undefined,'equipment-slot');
   slot.classList.toggle('is-equipped',index<count);
   if(icon.src){
    const shape=element('span',undefined,'equipment-slot-icon');
    shape.style.setProperty('--tool-icon','url("'+icon.src+'")');
    slot.append(shape);
   }else slot.textContent=icon.glyph;
   return slot;
  });
  root.replaceChildren(...nodes);
 }};
}

export function siteEquipment(site,definition,getState,world,economic,{openStorage,deliver}={}){
 const root=element('div',undefined,'worksite-equipment');
 const updates=[];
 const hints={
  'town-storage':['Town storage cannot take everything','Free compatible space at the receiving settlement.'],
  'field-storage':['Field storage limits harvest','Clear a load before the crew can harvest another.'],
  hauling:['Hauling limits the next harvest','A shorter trail or nearer ground can leave more time for harvesting.'],
  'no-trail':['No usable delivery trail','Check the supporting settlement and land route before adding tools.'],
  depleted:['No full harvest remains','Change the harvest target or rest this ground.']
 };
 for(const rule of equipmentBySite.get(site.definitionId)?.values()??[]){
  const good=registry.definitions.get(rule.good);
  const icons=coverageStrip(resolveItemIcon(good));
  const panel=element('section',undefined,'crew-equipment'),header=element('div',undefined,'equipment-heading');
  const label=element('h4');
  label.append(catalogueLink(rule.good,null,'good'));
  header.append(label);
  const help=helpTrigger('Help: '+good.name);
  header.append(help);
  addHelpPreview(help,{title:good.name,text:percent.format(rule.bonus)+' faster gathering per equipped worker. Shift estimates compare '+registry.definitions.get(rule.output).name.toLowerCase()+' before other crews compete for stock or unloading space. Tools remain reserved locally until returned.'});
  const summary=element('strong',undefined,'equipment-coverage');
  const supply=element('span',undefined,'equipment-supply');
  const allocation=element('div',undefined,'equipment-allocation');
  const adjust=delta=>{
   const state=getState(),live=economicIndex(state).holders.get(site.id);
   if(!live)return;
   const {units}=equipmentReport(state,live,rule,world.radius);
   economic?.({type:'set-equipment',id:site.id,good:rule.good,units:units+delta});
  };
  const add=button('Equip',()=>adjust(1),'entity-action'),remove=button('Return',()=>adjust(-1),'entity-action');
  const controls=element('div',undefined,'equipment-actions');
  controls.append(add,remove);
  allocation.append(summary,supply,controls);
  const next=element('dl',undefined,'equipment-metrics');
  const metric=(name)=>{
   const group=element('div'),value=element('dd');
   group.append(element('dt',name),value);next.append(group);return value;
  };
  const boost=metric('Crew harvest rate'),estimate=metric(registry.definitions.get(rule.output).name+' next harvest'),baseline=metric('Without equipment');
  const insight=element('div',undefined,'equipment-insight'),finding=element('strong');
  const advice=element('p'),partialCaption=element('p'),partial=element('progress');
  partial.max=1;
  const inspect=button('Inspect town storage',()=>{
   const {holders}=economicIndex(getState());
   openStorage?.(holders.get(holders.get(site.id)?.settlementId));
  },'entity-action');
  const move=button('Haul now',()=>deliver?.run(),'entity-action');
  insight.append(finding,advice,partialCaption,partial,inspect,move);
  const note=element('div',undefined,'equipment-note');
  const producer=catalogueLink(rule.producer,null,'place');
  panel.append(header,allocation,icons.root,next,insight,note);
  root.append(panel);
  let last;
  updates.push((state,live)=>{
   if(last===state)return;
   last=state;
   const {workers,units,available,equipped,maximum,unlocked}=equipmentReport(state,live,rule,world.radius);
   panel.hidden=!unlocked;
   if(!unlocked)return;
   summary.textContent=equipped+' of '+workers+' equipped';
   supply.textContent=available+' available locally';
   add.disabled=!available||units>=maximum;
   remove.disabled=!units;
   icons.update(equipped,workers);
   const impact=rule.bonus*equipped/(workers||1);
   boost.textContent=(impact?'+':'')+percent.format(impact);
   boost.classList.toggle('is-gain',impact>0);
   const {baseline:without,expected,diagnostic,partial:carry}=shiftForecast(state,world,live,rule.output);
   estimate.textContent='≈ '+formatQuantity(rule.output,expected);
   baseline.textContent='≈ '+formatQuantity(rule.output,without);
   estimate.classList.toggle('is-gain',expected>without);
   const staffed=workers>=definition.staffing.required;
   const hint=staffed&&hints[diagnostic?.kind];
   insight.hidden=!hint&&!(staffed&&carry);
   insight.dataset.limit=hint?diagnostic.kind:carry?'partial':'';
   finding.textContent=hint?.[0]??'More progress, same whole harvest';
   advice.textContent=hint?.[1]??'';
   advice.hidden=!hint;
   inspect.hidden=diagnostic?.kind!=='town-storage'||!openStorage;
   move.hidden=diagnostic?.kind!=='field-storage'||!deliver?.ready();
   partial.hidden=partialCaption.hidden=!carry||Boolean(hint)&&diagnostic.kind!=='hauling';
   if(carry&&!partial.hidden){
    partialCaption.textContent='Next '+(registry.definitions.get(carry.resourceId)?.name??'resource').toLowerCase()+
     ' lot: '+percent.format(carry.expected)+' with equipment vs '+percent.format(carry.baseline)+' without.';
    partial.value=carry.expected;
    partial.setAttribute('aria-label','Projected progress toward the next harvest lot');
   }
   const short=staffed&&!available&&units<maximum;
   note.replaceChildren();
   if(!staffed)note.append('Needs at least '+definition.staffing.required+' workers to harvest.');
   else if(!hint&&!carry&&equipped&&expected===without)note.append('Same whole harvest in this estimate.');
   if(short){
    if(note.childNodes.length)note.append(' ');
    note.append('Make more at the ',producer,' or send some here.');
   }
  });
 }
 return {root,update(state,live){
  for(const update of updates)update(state,live);
  root.hidden=!updates.length||[...root.children].every(panel=>panel.hidden);
 }};
}
