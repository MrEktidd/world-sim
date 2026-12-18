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
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});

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
  addHelpPreview(help,{title:good.name,text:percent.format(rule.bonus)+' faster gathering per equipped worker. Shift estimates compare '+rule.outputLabel.toLowerCase()+' before other crews compete for stock or unloading space. Tools remain reserved locally until returned.'});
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
  const policy=element('div',undefined,'equipment-policy');
  const choice=element('label',undefined,'equipment-policy-toggle');
  const auto=element('input');
  auto.type='checkbox';
  choice.append(auto,element('span','Keep this crew equipped'));
  const targetHelp=helpTrigger('About local equipment targets');
  addHelpPreview(targetHelp,{title:'Local equipment target',text:'Reserve up to this many tools from free local stock. This does not order or ship tools.'});
  const stepper=element('div',undefined,'equipment-target');
  stepper.setAttribute('role','group');
  stepper.setAttribute('aria-label','Equipment target');
  const targetCount=element('output');
  const commandTarget=units=>economic?.({type:'set-equipment-target',id:site.id,good:rule.good,units});
  const current=()=>{
   const state=getState(),live=economicIndex(state).holders.get(site.id);
   return live?equipmentReport(state,live,rule,world.radius):null;
  };
  auto.addEventListener('change',()=>{
   const live=current();
   if(!live)return;
   if(!auto.checked)commandTarget(null);
   else if(live.maximum)commandTarget(Math.min(live.maximum,Math.max(1,live.units)));
  });
  const adjustTarget=delta=>{
   const live=current();
   if(live?.target==null)return;
   const units=delta<0?Math.max(1,live.target-1):Math.min(live.maximum,live.target+1);
   if(delta>0&&units<=live.target)return;
   if(units!==live.target)commandTarget(units);
  };
  const less=button('−',()=>adjustTarget(-1),'entity-action');
  less.setAttribute('aria-label','Lower equipment target');
  const more=button('+',()=>adjustTarget(1),'entity-action');
  more.setAttribute('aria-label','Raise equipment target');
  stepper.append(less,targetCount,more);
  const policyStatus=element('p',undefined,'equipment-policy-status');
  policy.append(choice,targetHelp,stepper,policyStatus);
  const next=element('dl',undefined,'equipment-metrics');
  const metric=(name)=>{
   const group=element('div'),value=element('dd');
   group.append(element('dt',name),value);next.append(group);return value;
  };
  const boost=metric('Crew harvest rate'),estimate=metric(rule.outputLabel+' next harvest'),baseline=metric('Without equipment');
  const insight=element('div',undefined,'equipment-insight'),finding=element('strong');
  const advice=element('p'),partialCaption=element('p'),partial=element('progress');
  partial.max=1;
  const inspect=button('Inspect town storage',()=>{
   const {holders}=economicIndex(getState());
   openStorage?.(holders.get(holders.get(site.id)?.settlementId));
  },'entity-action');
  const move=button('Haul now',()=>deliver?.run(),'entity-action');
  insight.append(finding,advice,partialCaption,partial,inspect,move);
  const lastUse=element('p',undefined,'equipment-last-use');
  const note=element('div',undefined,'equipment-note');
  const producer=catalogueLink(rule.producer,null,'place');
  panel.append(header,allocation,icons.root,policy,next,lastUse,insight,note);
  root.append(panel);
  let last;
  updates.push((state,live)=>{
   if(last===state)return;
   last=state;
   const {workers,units,available,equipped,maximum,unlocked,target}=equipmentReport(state,live,rule,world.radius);
   panel.hidden=!unlocked;
   if(!unlocked)return;
   summary.textContent=equipped+' of '+workers+' equipped';
   supply.textContent=number.format(available)+' local '+(available===1?'spare':'spares');
   const automatic=target!=null;
   controls.hidden=automatic;
   auto.checked=automatic;
   auto.disabled=!maximum&&!automatic;
   stepper.hidden=!automatic;
   less.disabled=!automatic||target<=1;
   more.disabled=!maximum||target>=maximum;
   const effective=automatic?Math.min(target,maximum):0;
   targetCount.textContent='Target '+(target??0);
   policyStatus.hidden=!automatic;
   const readiness=units<effective?(available?'Ready to top up':'Waiting for local spares'):'Target met';
   policyStatus.textContent=!maximum?'Waiting for assigned workers':
    target>maximum?'Crew limit: '+maximum+' · '+readiness:readiness;
   policyStatus.classList.toggle('is-short',automatic&&units<effective&&!available);
   const activity=state.worksiteActivity?.[live.id];
   const hours=activity?.calculation?.extractionHours;
   lastUse.hidden=!Number.isFinite(hours);
   if(!lastUse.hidden)lastUse.textContent=(activity.day===state.day?'Last shift':'Last recorded shift')+
    ': '+number.format(hours)+' '+(hours===1?'worker-hour':'worker-hours')+' cutting';
   add.disabled=!available||units>=maximum;
   remove.disabled=!units;
   icons.update(equipped,workers);
   const impact=rule.bonus*equipped/(workers||1);
   boost.textContent=(impact?'+':'')+percent.format(impact);
   boost.classList.toggle('is-gain',impact>0);
   const {baseline:without,expected,diagnostic,partial:carry}=shiftForecast(state,world,live,rule.outputGoods);
   estimate.textContent='≈ '+formatQuantity(rule.outputGoods[0],expected);
   baseline.textContent='≈ '+formatQuantity(rule.outputGoods[0],without);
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
   const short=staffed&&!available&&(automatic?units<effective:units<maximum);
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
