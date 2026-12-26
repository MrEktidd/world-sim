import {captureCommandTarget} from '../simulation/worker-command-guard.js';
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

function coverageStrip(icon,rule,good){
 const root=element('div',undefined,'equipment-condition');
 const strip=element('button',undefined,'equipment-slots');
 strip.type='button';
 strip.setAttribute('aria-label','Inspect remaining condition: '+good.name);
 const slots=element('span',undefined,'equipment-slot-list');
 slots.setAttribute('aria-hidden','true');
 strip.append(slots);
 const keyLabel=element('span','Tool condition','equipment-condition-key');
 root.append(strip,keyLabel);
 let nodes=[],last='',shownCondition,lastDescription='';
 addHelpPreview(strip,{
  title:good.name+' condition',
  text:'Tools wear during productive work, not while hauling. Green fill shows remaining condition in 10% steps.',
  content:()=>{
   shownCondition=element('p',lastDescription,'equipment-condition-details');
   const details=element('div');details.append(shownCondition,catalogueLink(good.id,good.name,'good'));
   return {extra:details};
  },
  inspect:true
 });

 return {root,update({equipped,workers,condition,conditionMax}){
  root.hidden=!workers;
  keyLabel.hidden=!equipped;
  strip.disabled=!equipped;
  const groups=Array.isArray(condition)&&conditionMax>0?condition:[];
  const n=Math.min(workers,slotLimit);
  const equippedSlots=workers<=slotLimit?equipped:
   !equipped?0:equipped===workers?n:Math.min(n-1,Math.max(1,Math.round(equipped/workers*n)));
  const bins=[];
  let covered=0;
  for(const {remaining,count} of groups){
   if(!count)continue;
   const next=Math.min(equipped,covered+count*rule.workersPerUnit);
   if(next<=covered)break;
   const fill=Math.min(10,Math.max(0,Math.ceil(10*remaining/conditionMax)));
   bins.push({covered:next,fill});
   covered=next;
  }
  const fills=Array.from({length:n},(_,index)=>{
   if(index>=equippedSlots)return -1;
   const worker=(index+.5)*equipped/equippedSlots;
   return bins.find(bin=>worker<bin.covered)?.fill??10;
  });
  const signature=fills.join(',');
  if(last!==signature){
   last=signature;
   while(nodes.length>n)nodes.pop().remove();
   while(nodes.length<n){
    const slot=element('span',undefined,'equipment-slot');
    const shape=element('span',undefined,'equipment-slot-icon');
    if(icon.src)shape.style.setProperty('--tool-icon','url("'+icon.src+'")');
    else{
     shape.textContent=icon.glyph;
     shape.classList.add('is-glyph');
    }
    slot.append(shape);
    slots.append(slot);
    nodes.push(slot);
   }
   fills.forEach((fill,index)=>{
    nodes[index].classList.toggle('is-equipped',fill>=0);
    nodes[index].style.setProperty('--condition-fill',Math.max(0,fill)*10+'%');
   });
  }
  const counts=new Map();
  for(const {remaining,count} of groups){
   if(!count)continue;
   const exact=Math.min(100,Math.max(0,Math.round(100*remaining/conditionMax)));
   counts.set(exact,(counts.get(exact)??0)+count);
  }
  const details=[...counts].map(([exact,count])=>count+' at '+exact+'%').join(' · ');
  const description=(details?details+'.':'')+
   (workers>slotLimit?' Slots represent the crew proportionally.':'');
  if(description!==lastDescription){
   lastDescription=description;
   if(shownCondition?.isConnected)shownCondition.textContent=description;
  }
 }};
}

// The town's free stock is shared, and cargo is not a spare until it unloads.
function replacementReadout(rule,getTown,{openStorage,openSupply}){
 const root=element('div',undefined,'equipment-replacements');
 const header=element('div',undefined,'equipment-replacement-heading');
 const status=element('strong');
 header.append(element('strong','Tool replacements'),status);
 const cover=element('p');
 const cargo=element('p',undefined,'equipment-replacement-cargo');
 const producer=catalogueLink(rule.producer,null,'place');
 const make=element('p');
 make.append('Make more at the ',producer,'.');
 let route,town;
 const open=button('',()=>{
  if(route?.phase==='blocked')openStorage?.(getTown(town));
  else if(route)openSupply?.(getTown(route.originTownId));
 },'entity-action');
 root.append(header,cover,cargo,make,open);
 const count=value=>number.format(value);
 return {root,update(replacement,townId){
  const {nearBreak=0,sharedNearBreak=0,localFree=0,shortfall=0,thresholdPercent,inbound}=replacement??{};
  const {inTransit=0,blocked=0,nextArrivalDays,route:action}=inbound??{};
  route=action;
  town=townId;
  root.hidden=!nearBreak&&!inTransit&&!blocked;
  if(root.hidden)return false;
  const short=nearBreak>0&&shortfall>0;
  root.classList.toggle('is-short',short||blocked>0);
  status.hidden=!short;
  if(short)status.textContent=count(shortfall)+' short across town';
  const stock=count(localFree)+' '+(sharedNearBreak>nearBreak?'shared ':'')+'local '+(localFree===1?'spare':'spares');
  cover.textContent=nearBreak?count(nearBreak)+' at '+count(thresholdPercent)+'% or less here'+
   (sharedNearBreak>nearBreak?' · '+count(sharedNearBreak)+' across town':'')+' · '+stock:stock;
  const deliveries=[];
  if(inTransit){
   const eta=Number.isFinite(nextArrivalDays)?' · next arrival in '+count(nextArrivalDays)+
    (nextArrivalDays===1?' day':' days'):'';
   deliveries.push(count(inTransit)+' en route'+eta);
  }
  if(blocked)deliveries.push(count(blocked)+' waiting for storage');
  cargo.hidden=!deliveries.length;
  cargo.textContent=deliveries.join(' · ');
  open.hidden=!route||(route.phase==='blocked'?!openStorage:!openSupply);
  if(!open.hidden)open.textContent=route.phase==='blocked'?'Inspect town storage':'Open sending town’s routes';
  make.hidden=!short||inTransit+blocked>=shortfall;
  return true;
 }};
}

export function siteEquipment(site,definition,getState,world,economic,{openStorage,openSupply,deliver}={}){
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
  const icons=coverageStrip(resolveItemIcon(good),rule,good);
  const panel=element('section',undefined,'crew-equipment'),header=element('div',undefined,'equipment-heading');
  const label=element('h4');
  label.append(catalogueLink(rule.good,null,'good'));
  header.append(label);
  const help=helpTrigger('Help: '+good.name);
  header.append(help);
  addHelpPreview(help,{title:good.name,text:percent.format(rule.bonus)+' faster gathering per equipped worker. Shift estimates compare '+rule.outputLabel.toLowerCase()+' with and without tools. Shared reserves and unloading space can change before the shift. Tools remain reserved locally until returned.'});
  const summary=element('strong',undefined,'equipment-coverage');
  const supply=element('span',undefined,'equipment-supply');
  const allocation=element('div',undefined,'equipment-allocation');
  let displayedState,displayedReport;
  const send=input=>economic?.(input,{expectedTarget:captureCommandTarget(displayedState,input)});
  const adjust=delta=>{
   if(!displayedReport)return;
   send({type:'set-equipment',id:site.id,good:rule.good,units:displayedReport.units+delta});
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
  const commandTarget=units=>send({type:'set-equipment-target',id:site.id,good:rule.good,units});
  auto.addEventListener('change',()=>{
   const live=displayedReport;
   if(!live)return;
   const requested=auto.checked;
   auto.checked=live.target!=null;
   if(!requested)commandTarget(null);
   else if(live.maximum)commandTarget(Math.min(live.maximum,Math.max(1,live.units)));
  });
  const adjustTarget=delta=>{
   const live=displayedReport;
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
  const replacements=replacementReadout(rule,id=>economicIndex(getState()).holders.get(id),{openStorage,openSupply});
  const lastUse=element('p',undefined,'equipment-last-use');
  const note=element('div',undefined,'equipment-note');
  const producer=catalogueLink(rule.producer,null,'place');
  panel.append(header,allocation,icons.root,replacements.root,policy,next,lastUse,insight,note);
  root.append(panel);
  let last;
  updates.push((state,live)=>{
   if(last===state)return;
   last=state;
   const report=equipmentReport(state,live,rule,world.radius,{replacement:true});
   displayedState=state;displayedReport=report;
   const {workers,units,available,equipped,maximum,unlocked,target}=report;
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
    ': '+number.format(hours)+' '+(hours===1?'worker-hour':'worker-hours')+' cutting across the crew';
   add.disabled=!available||units>=maximum;
   remove.disabled=!units;
   icons.update(report);
   supply.hidden=replacements.update(report.replacement,live.settlementId);
   const impact=rule.bonus*equipped/(workers||1);
   boost.textContent=(impact?'+':'')+percent.format(impact);
   boost.classList.toggle('is-gain',impact>0);
   const {baseline:without,expected,diagnostic,partial:carry,coverage}=shiftForecast(state,world,live,rule.outputGoods);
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
   if(staffed){
    if(note.childNodes.length)note.append(' ');
    note.append(coverage==='isolated'?
     'Conditional estimate. Other crews drawing on the same reserve could reduce this harvest.':
     'Estimate uses current crews and resources. Changes before the next shift can affect it.');
   }
   if(short&&replacements.root.hidden){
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
