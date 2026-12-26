import {captureCommandTarget} from '../simulation/worker-command-guard.js';
import {cohortTotal} from '../simulation/demographics.js';
import {settlementFood} from '../simulation/food.js';
import {localInventories,workforceSummary} from '../simulation/economy.js';
import {availableQuantity} from '../simulation/inventory.js';
import {formatScaledQuantity,measurement} from '../simulation/quantity.js';
import {transportCapacity,transportReport,transportTrailDays} from '../simulation/transport.js';
import {goods} from '../definitions/dawn.js';
import {foundingShelterCapacity} from '../definitions/housing.js';
import {foundingPartyPlan} from '../simulation/founders.js';
import {registry} from '../resources/registry.js';
import {catalogueLink} from './catalogue.js';
import {button,element} from './ui.js';

const numeric=n=>n.toLocaleString(undefined,{maximumFractionDigits:1});
const dayText=n=>numeric(n)+(n===1?' day':' days');
const name=(state,id)=>state.settlements.find(town=>town.id===id)?.name??'Unknown settlement';
const descriptions={
 ready:'Ready for the next dispatch',paused:'Paused · no new departures',
 'no-stock':'Waiting for available stock','no-crew':'Waiting for carriers',
 'no-capacity':'Load too heavy for this crew · assign more carriers',
 'minimum-over-capacity':'Minimum load exceeds the assigned crew’s capacity',
 'seed-reserve':'Stock held back for sowing',
 'construction-reserve':'Stock held back for queued construction',
 'origin-reserve':'Origin stock reserve reached','food-reserve':'Stock held back for local meals and food reserves',
 'target-below-minimum':'Destination needs less than the minimum load',
 outbound:'Cargo on the trail',blocked:'Waiting for space to unload',returning:'Carriers returning empty',
 'target-met':'Destination stock target covered','below-minimum':'Waiting for minimum load',
 recalling:'Cargo returning to origin','recall-blocked':'Origin is full · waiting to return cargo',
 'no-route':'No valid land route',disconnected:'No valid land route'
};
const crossingText=trail=>{
 const n=trail?.crossings??0;
 return n?' · '+n+' stream '+(n===1?'crossing':'crossings'):'';
};
const listableGoods=Object.keys(goods).filter(id=>registry.definitions.get(id)?.components.storage||id==='timber')
 .sort((a,b)=>registry.definitions.get(a).name.localeCompare(registry.definitions.get(b).name));

function section(title,description){
 const el=element('section',null,'supply-section');
 el.append(element('h3',title));
 if(description)el.append(element('p',description,'supply-muted'));
 return el;
}
function field(form,label,control){
 const wrapper=element('label',null,'supply-field');
 wrapper.append(element('span',label),control);
 form.append(wrapper);
 return control;
}
function number(value,min,max,step=1,required=true){
 const input=element('input');
 Object.assign(input,{type:'number',value,min,max,step,required});
 return input;
}
function options(items){
 const select=element('select');
 for(const [id,title] of items)select.add(new Option(title,id));
 select.required=true;
 return select;
}
function submit(label){
 const action=element('button',label);
 action.type='submit';
 return action;
}

export function supplyPanel(state,town,{world,act,showTrail,previewTrail}){
 const root=element('div',null,'supply-panel');
 root.dataset.supplySettlement=town.id;
 const current=()=>state.settlements.find(candidate=>candidate.id===town.id)??town;
 const inhabited=()=>state.settlements.filter(other=>other.id!==town.id&&other.ownerId===town.ownerId&&cohortTotal(other.cohorts)>0);
 const forecast=section('Food outlook');
 const runway=element('p',null,'supply-runway'),note=element('p',null,'supply-muted');
 const hunger=element('p',null,'geographic-warning');
 forecast.append(runway,note,hunger);
 const routeSection=section('Supply routes','Routes carry surplus after local needs. Set a reserve to keep extra stock at home.');
 const routes=element('div',null,'supply-routes');
 const routeEditor=element('details',null,'supply-editor');
 const routeHeading=element('summary','Plan an outbound route'),routeForm=element('div');
 routeEditor.append(routeHeading,routeForm);
 routeSection.append(routes,routeEditor);
 const setup=element('div');
 root.append(forecast,setup,routeSection);

 let refreshFounding;
 function makeFounding(){
  refreshFounding=null;
  const block=section('Send a founding party','Move residents and carried provisions from an occupied settlement. Assigned crews stay behind.');
  const choices=inhabited();
  if(!choices.length){block.append(element('p','No populated settlement can send founders.'));return block;}
  const form=element('form',null,'supply-form');
  const origin=field(form,'Origin',options(choices.map(other=>[other.id,other.name])));
  const population=field(form,'Residents to move',number(12,1,1));
  const provisions=field(form,'Days of carried food',number(7,0,7));
  const sizes=element('p',null,'supply-muted');
  sizes.classList.add('supply-founding-workers');
  const base=element('p',null,'supply-muted');
  base.classList.add('supply-founding-origin');
  const warning=element('p',null,'geographic-warning');
  const shelter=element('p',null,'supply-founding-shelter');
  const send=submit('Send founders');
  const report=element('div',null,'supply-founding-report');
  report.setAttribute('role','status');
  report.append(sizes,base,shelter,warning);
  const plural=(value,label)=>numeric(value)+' '+label+(value===1?'':'s');
  const update=(clamp=false)=>{
   const other=inhabited().find(candidate=>candidate.id===origin.value);
   const max=other?Math.max(1,cohortTotal(other.cohorts)-1):1;
   population.max=max;
   if(clamp)population.value=Math.min(population.valueAsNumber||1,max);
   const residents=population.valueAsNumber;
   const plan=population.validity.valid?foundingPartyPlan(state,other,residents):null;
   if(!plan){
    report.hidden=true;
    send.disabled=true;
    return;
   }
   report.hidden=false;
   const capacity=foundingShelterCapacity(current());
   const shortage=Math.max(0,residents-capacity);
   const originBeds=other.housing-plan.residentsRemaining;
   const remainingJobs=plan.workersRemaining-plan.assigned;
   sizes.textContent=plural(plan.workersMoving,'eligible worker')+' move'+(plan.workersMoving===1?'s':'')+
    ' · '+plural(Math.max(0,remainingJobs),'worker')+' free at '+other.name+' afterward.';
   base.textContent=other.name+' after departure: '+plural(plan.residentsRemaining,'resident')+' · '+
    (originBeds<0?numeric(-originBeds)+' without shelter':plural(originBeds,'place')+' free')+'.';
   shelter.classList.toggle('is-short',shortage>0);
   shelter.textContent='Shelter on arrival: '+numeric(Math.min(residents,capacity))+' of '+numeric(residents)+
    ' covered · '+(shortage?numeric(shortage)+' without shelter':plural(capacity-residents,'place')+' free')+'.';
   const blocker=remainingJobs<0?'Too few workers would remain for current jobs. Send fewer people or free workers first.':
    !plan.workersMoving?'This party needs at least one eligible worker.':'';
   warning.hidden=!blocker;
   warning.textContent=blocker;
   send.disabled=Boolean(blocker);
  };
  origin.onchange=()=>update(true);
  population.oninput=()=>update();
  refreshFounding=update;
  update(true);
  form.append(report,send);
  form.onsubmit=event=>{
   event.preventDefault();
   act({type:'send-founders',originId:origin.value,destinationId:town.id,population:population.valueAsNumber,foodDays:provisions.valueAsNumber});
  };
  block.append(form);
  return block;
 }

 let refreshEditor;
 function editRoute(route){
  refreshEditor=null;
  routeHeading.textContent=route?'Edit outbound route':'Plan an outbound route';
  if(route)routeEditor.open=true;
  const targets=inhabited();
  if(!targets.length){
   routeForm.replaceChildren(element('p','Populate another settlement before creating a route.','supply-muted'));
   return;
  }
  const commandSnapshot=state;let pending=false;
  const form=element('form',null,'supply-form');
  const destination=field(form,'Destination',options(targets.map(other=>[other.id,other.name])));
  const stock=localInventories(state,town.id,world.radius);
  const available=id=>stock.reduce((sum,inventory)=>sum+availableQuantity(inventory,id),0);
  const sorted=[...listableGoods.filter(id=>available(id)>0),...listableGoods.filter(id=>!available(id))];
  const resource=field(form,'Goods',options(sorted.map(id=>[id,registry.definitions.get(id).name])));
  const load=field(form,'Maximum load',number(route?.targetLoad??10,1,1e8));
  const workers=field(form,'Carriers',number(route?.workers??1,route?.trip?1:0,Math.max(0,workforceSummary(state,town).unassigned+(route?.workers??0))));
  const rules=element('details',null,'supply-waypoint');
  rules.append(element('summary','Optional load rules'));
  rules.open=Boolean(route?.minLoad||route?.stockTarget!=null||route?.originReserve||route?.priority&&route.priority!=='normal');
  const minimum=field(rules,'Minimum load',number(route?.minLoad||'',0,1e8,1,false));
  const target=field(rules,'Destination stock target',number(route?.stockTarget??'',0,1e8,1,false));
  const reserve=field(rules,'Origin reserve',number(route?.originReserve||'',0,1e8,1,false));
  reserve.placeholder='Keep no extra stock';
  const priority=field(rules,'Shipment priority',options([['high','High'],['normal','Normal'],['low','Low']]));
  priority.value=route?.priority??'normal';
  minimum.placeholder='No minimum';target.placeholder='No target';
  const help=element('p','The destination target counts incoming shipments. The origin keeps the highest reserve of this good set by any unpaused route, in addition to protecting local needs. Higher priority ships first; equal routes share stock.','supply-muted');
  help.id='supply-load-rules-help';
  minimum.setAttribute('aria-describedby',help.id);target.setAttribute('aria-describedby',help.id);
  reserve.setAttribute('aria-describedby',help.id);priority.setAttribute('aria-describedby',help.id);
  rules.append(help);
  const waypoint=element('details',null,'supply-waypoint');
  waypoint.append(element('summary','Optional waypoint'));
  const lon=field(waypoint,'Longitude °',number(route?.waypoint?.[0]??'',-180,180,'any',false));
  const lat=field(waypoint,'Latitude °',number(route?.waypoint?.[1]??'',-90,90,'any',false));
  const hint=element('p',null,'supply-muted');
  hint.classList.add('supply-trail-status');
  hint.setAttribute('role','status');
  const capacityNote=element('p',null,'supply-muted');
  capacityNote.setAttribute('role','status');
  const capacityHint=()=>{
   const crew=workers.valueAsNumber;
   if(!Number.isInteger(crew)||crew<1){capacityNote.textContent='';capacityNote.hidden=true;return;}
   const capacity=transportCapacity(resource.value,crew);
   const min=minimum.valueAsNumber;
   const warning=capacity>0&&min>capacity;
   capacityNote.hidden=false;
   capacityNote.classList.toggle('geographic-warning',warning||!capacity);
   const limit=formatScaledQuantity(resource.value,capacity);
   capacityNote.textContent=warning?'Minimum load exceeds this crew’s '+limit+' limit. Lower the minimum or add carriers.':
    !capacity?'This crew cannot carry one unit. Assign more carriers.':
    'Crew limit: '+limit+' per trip'+(load.valueAsNumber>capacity?' · loads will be capped':'')+'.';
  };
  const actions=element('div',null,'geographic-actions');
  const readWaypoint=()=>{
   if(Boolean(lon.value)!==Boolean(lat.value))throw Error('Enter both waypoint coordinates.');
   return lon.value?[lon.valueAsNumber,lat.valueAsNumber]:null;
  };
  if(route){destination.value=route.destinationId;resource.value=route.resourceId;waypoint.open=Boolean(route.waypoint);}
  const syncLoad=()=>{
   const {unit,precision}=measurement(resource.value),step=10**(-precision);
   load.step=step;load.min=step;minimum.step=target.step=reserve.step=step;
   minimum.closest('label').firstChild.textContent='Minimum load ('+unit+')';
   target.closest('label').firstChild.textContent='Destination stock target ('+unit+')';
   reserve.closest('label').firstChild.textContent='Origin reserve ('+unit+')';
   load.closest('label').firstChild.textContent='Maximum load ('+unit+')';
   hint.textContent=formatScaledQuantity(resource.value,available(resource.value))+' currently available at the origin';
  };
  syncLoad();
  resource.onchange=()=>{syncLoad();capacityHint();};
  workers.oninput=minimum.oninput=load.oninput=capacityHint;
  capacityHint();
  const crewNote=element('p','Carriers stay assigned until they return and unload.','supply-muted');
  refreshEditor=()=>{
   if(pending)return;
   const live=route&&state.transportRoutes.find(other=>other.id===route.id);
   const busy=Boolean(live?.trip);
   if(busy&&!workers.disabled){
    destination.value=live.destinationId;resource.value=live.resourceId;
    load.value=live.targetLoad;workers.value=live.workers;
    lon.value=live.waypoint?.[0]??'';lat.value=live.waypoint?.[1]??'';
    syncLoad();capacityHint();
   }
   destination.disabled=resource.disabled=load.disabled=lon.disabled=lat.disabled=workers.disabled=busy;
   crewNote.hidden=!busy;
   workers.min=0;
   workers.max=workforceSummary(state,town).unassigned+(live?.workers??0);
  };
  refreshEditor();
  actions.append(button('Preview trail',()=>{
   if(!form.reportValidity())return;
   try {
    const trail=previewTrail?.(town.id,destination.value,readWaypoint());
    showTrail?.(trail??null);
    hint.textContent=trail?numeric(trail.distanceM/1000)+' km trail · '+dayText(transportTrailDays(trail))+' one way, including terrain costs'+crossingText(trail):'No usable land trail found.';
   }catch(error){hint.textContent=error.message;}
  }));
  const save=submit(route?'Save route':'Create route');
  actions.append(save);
  if(route)actions.append(button('Cancel',()=>editRoute(null)));
  form.append(crewNote,rules,waypoint,capacityNote,hint,actions);
  form.onsubmit=async event=>{
   event.preventDefault();
   if(pending)return;
   pending=true;save.disabled=true;save.setAttribute('aria-busy','true');
   try {
    const waypoint=readWaypoint();
    const minLoad=minimum.valueAsNumber||0,stockTarget=target.valueAsNumber||null;
    if(minLoad>load.valueAsNumber)throw Error('Minimum load can’t exceed the maximum load.');
    if(stockTarget!=null&&minLoad>stockTarget)throw Error('Minimum load can’t exceed the destination stock target.');
    const input={type:'configure-route',...(route?{id:route.id}:{}),originId:town.id,
     destinationId:destination.value,resourceId:resource.value,targetLoad:load.valueAsNumber,workers:workers.valueAsNumber,minLoad,stockTarget,originReserve:reserve.valueAsNumber||0,priority:priority.value,waypoint};
    const result=await act(input,{expectedTarget:captureCommandTarget(commandSnapshot,input)});
    if(result!==false&&form.isConnected){editRoute(null);routeEditor.open=false;}
   }catch(error){hint.textContent=error.message;}
   finally{pending=false;save.disabled=false;save.removeAttribute('aria-busy');}
  };
  routeForm.replaceChildren(form);
 }

 function card(report){
  const commandSnapshot=state;
  const routeAction=(label,input)=>{
   const control=button(label,async()=>{
    if(control.disabled)return;
    control.disabled=true;control.setAttribute('aria-busy','true');
    try{await act(input,{expectedTarget:captureCommandTarget(commandSnapshot,input)});}
    finally{control.disabled=false;control.removeAttribute('aria-busy');}
   });return control;
  };
  const inbound=report.destinationId===town.id;
  const article=element('article',null,'supply-route');
  const title=element('h4',(inbound?'From ':'To ')+name(state,inbound?report.originId:report.destinationId));
  const goods=element('p');
  goods.append(catalogueLink(report.resourceId,null,'good'),
   ' · '+formatScaledQuantity(report.resourceId,report.targetLoad)+' per trip · '+report.workers+(report.workers===1?' carrier':' carriers'));
  const status=report.status==='minimum-over-capacity'&&Number.isFinite(report.capacity)?
   'Minimum load exceeds this crew’s '+formatScaledQuantity(report.resourceId,report.capacity)+' limit. Lower the minimum or add carriers.':
   report.status==='target-below-minimum'&&report.waitingQuantity!=null?
    'Destination needs '+formatScaledQuantity(report.resourceId,report.waitingQuantity)+' · minimum '+formatScaledQuantity(report.resourceId,report.minLoad):
   report.status==='below-minimum'&&report.waitingQuantity!=null?
    'Can ship '+formatScaledQuantity(report.resourceId,report.waitingQuantity)+' · minimum '+formatScaledQuantity(report.resourceId,report.minLoad):
   descriptions[report.status]??report.status;
  const leg=report.etaDays!=null?' · arrives in '+dayText(report.etaDays):
   report.recallDays!=null?' · back at origin in '+dayText(report.recallDays):
   report.returnDays!=null?' · back in '+dayText(report.returnDays):
   ['blocked','recall-blocked'].includes(report.status)?'':' · '+dayText(report.oneWayDays)+' one way';
  const cargo=report.trip?.cargo?(' · '+formatScaledQuantity(report.resourceId,report.trip.cargo)+' in transit'):'';
  const line=element('p',status+leg+cargo+crossingText(report.trail),
   ['blocked','recall-blocked','below-minimum','minimum-over-capacity','construction-reserve','seed-reserve','origin-reserve','food-reserve','target-below-minimum','no-stock','no-crew','no-capacity','no-route','disconnected'].includes(report.status)?'geographic-warning':'supply-muted');
  const actions=element('div',null,'geographic-actions');
  actions.append(button('Show trail',()=>{
   const current=transportReport(state,report.id);
   showTrail?.(current?.trail,current?.id);
  }));
  if(!inbound){
   actions.append(button('Edit route',()=>editRoute(report)));
   if(!['recalling','recall-blocked'].includes(report.trip?.phase))
    actions.append(routeAction(report.paused?'Resume route':'Pause route',{type:'pause-route',id:report.id,paused:!report.paused}));
   if(['outbound','blocked'].includes(report.trip?.phase)){
    const recall=routeAction('Recall cargo',{type:'recall-route',id:report.id});
    recall.title='Turn the carriers back with their cargo and pause new departures.';
    actions.append(recall);
   }
   if(!report.trip)actions.append(routeAction('Remove route',{type:'remove-route',id:report.id}));
  }
  const rules=[];
  if(report.minLoad)rules.push('Minimum '+formatScaledQuantity(report.resourceId,report.minLoad));
  if(report.stockTarget!=null)rules.push('Stock target '+formatScaledQuantity(report.resourceId,report.stockTarget));
  if(report.originReserve)rules.push('Origin reserve '+formatScaledQuantity(report.resourceId,report.originReserve));
  if(report.priority&&report.priority!=='normal')rules.push((report.priority==='high'?'High':'Low')+' priority');
  article.append(title,goods,line);
  if(rules.length)article.append(element('p',rules.join(' · '),'supply-muted'));
  article.append(actions);
  return article;
 }

 let arrangement,routeSignature;
 root.updateSupply=(next,settlement)=>{
  state=next;
  town=settlement??current();
  const {days,workLoss}=settlementFood(state,town,world.radius);
  const reports=(state.transportRoutes??[]).filter(route=>route.originId===town.id||route.destinationId===town.id)
   .map(route=>transportReport(state,route)??route);
  const arrivals=reports.filter(route=>route.destinationId===town.id&&route.etaDays!=null&&registry.definitions.get(route.resourceId)?.components.food)
   .map(route=>route.etaDays);
  const soonest=arrivals.length?Math.min(...arrivals):null;
  runway.textContent=days==null?'No residents yet':days===0?'Out of food':dayText(days)+' of food on hand';
  const inboundFood=reports.filter(route=>route.destinationId===town.id&&registry.definitions.get(route.resourceId)?.components.food);
  const inboundStates=[...new Set(inboundFood.map(route=>descriptions[route.status]).filter(Boolean))];
  note.textContent=soonest!=null?'Next food delivery in '+dayText(soonest):
   inboundStates.length?'No food arrival estimated · '+inboundStates.join('; '):'No inbound food route';
  hunger.hidden=!(workLoss>0);
  hunger.textContent=workLoss>0?'Hunger: '+numeric(workLoss*100)+'% fewer non-food workshop hours':'';
  forecast.classList.toggle('supply-shortfall',days===0||days!=null&&soonest!=null&&soonest>days);
  const layoutKey=String(days!=null)+'/'+inhabited().map(other=>other.id+':'+other.name).join(',');
  if(layoutKey!==arrangement){
   arrangement=layoutKey;
   refreshFounding=null;
   setup.replaceChildren(...(days==null?[makeFounding()]:[]));
   routeSection.hidden=days==null;
   if(days!=null){editRoute(null);routeEditor.open=!reports.length&&inhabited().length>0;}
  }
  refreshFounding?.();
  refreshEditor?.();
  const signature=JSON.stringify(reports.map(report=>[report.id,report.status,report.paused,report.targetLoad,report.workers,report.resourceId,report.destinationId,report.originId,report.trip,report.etaDays,report.oneWayDays,report.returnDays,report.recallDays,report.capacity,report.minLoad,report.stockTarget,report.originReserve,report.priority,report.waitingQuantity,crossingText(report.trail),report.travelHours,report.waypoint, name(state,report.originId),name(state,report.destinationId)]));
  if(signature!==routeSignature){
   routeSignature=signature;
   const focused=document.activeElement;
   const cardIndex=[...routes.children].findIndex(item=>item.contains(focused));
   const buttons=cardIndex>=0?[...routes.children[cardIndex].querySelectorAll('button')]:[];
   const buttonText=buttons.includes(focused)?focused.textContent:null;
   routes.replaceChildren(...(reports.length?reports.map(card):[element('p','No active supply routes.','supply-muted')]));
   if(buttonText)[...routes.children[cardIndex]?.querySelectorAll('button')??[]].find(item=>item.textContent===buttonText)?.focus({preventScroll:true});
  }
 };
 root.updateSupply(state,town);
 return root;
}
