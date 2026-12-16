import {cohortTotal} from '../simulation/demographics.js';
import {settlementFood} from '../simulation/food.js';
import {localInventories,workforceSummary} from '../simulation/economy.js';
import {availableQuantity} from '../simulation/inventory.js';
import {formatScaledQuantity,measurement} from '../simulation/quantity.js';
import {transportReport,transportTrailDays} from '../simulation/transport.js';
import {goods} from '../definitions/dawn.js';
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
 outbound:'Cargo on the trail',blocked:'Waiting for space to unload',returning:'Carriers returning empty',
 'no-route':'No valid land route',disconnected:'No valid land route'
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
 forecast.append(runway,note);
 const routeSection=section('Supply routes','Food shipments keep a one-day reserve at the origin. Carriers return empty.');
 const routes=element('div',null,'supply-routes');
 const routeEditor=element('details',null,'supply-editor');
 const routeHeading=element('summary','Plan an outbound route'),routeForm=element('div');
 routeEditor.append(routeHeading,routeForm);
 routeSection.append(routes,routeEditor);
 const setup=element('div');
 root.append(forecast,setup,routeSection);

 function makeFounding(){
  const block=section('Send a founding party','Move residents and carried provisions from an occupied settlement. Assigned crews stay behind.');
  const choices=inhabited();
  if(!choices.length){block.append(element('p','No populated settlement can send founders.'));return block;}
  const form=element('form',null,'supply-form');
  const origin=field(form,'Origin',options(choices.map(other=>[other.id,other.name])));
  const population=field(form,'Residents to move',number(12,1,1));
  const provisions=field(form,'Days of carried food',number(7,0,7));
  const feedback=element('p',null,'supply-muted');
  const update=()=>{
   const other=inhabited().find(candidate=>candidate.id===origin.value);
   const max=other?Math.max(1,cohortTotal(other.cohorts)-1):1;
   population.max=max;
   population.value=Math.min(population.valueAsNumber||1,max);
   if(other)feedback.textContent=workforceSummary(state,other).unassigned+' unassigned workers at origin';
  };
  origin.onchange=update;
  update();
  feedback.setAttribute('role','status');
  form.append(feedback,submit('Send founders'));
  form.onsubmit=event=>{
   event.preventDefault();
   act({type:'send-founders',originId:origin.value,destinationId:town.id,population:population.valueAsNumber,foodDays:provisions.valueAsNumber});
  };
  block.append(form);
  return block;
 }

 function editRoute(route){
  routeHeading.textContent=route?'Edit outbound route':'Plan an outbound route';
  if(route)routeEditor.open=true;
  const targets=inhabited();
  if(!targets.length){
   routeForm.replaceChildren(element('p','Populate another settlement before creating a route.','supply-muted'));
   return;
  }
  const form=element('form',null,'supply-form');
  const destination=field(form,'Destination',options(targets.map(other=>[other.id,other.name])));
  const stock=localInventories(state,town.id,world.radius);
  const available=id=>stock.reduce((sum,inventory)=>sum+availableQuantity(inventory,id),0);
  const sorted=[...listableGoods.filter(id=>available(id)>0),...listableGoods.filter(id=>!available(id))];
  const resource=field(form,'Goods',options(sorted.map(id=>[id,registry.definitions.get(id).name])));
  const load=field(form,'Target load',number(route?.targetLoad??10,1,1e8));
  const workers=field(form,'Carriers',number(route?.workers??1,route?.trip?1:0,Math.max(0,workforceSummary(state,town).unassigned+(route?.workers??0))));
  const waypoint=element('details',null,'supply-waypoint');
  waypoint.append(element('summary','Optional waypoint'));
  const lon=field(waypoint,'Longitude °',number(route?.waypoint?.[0]??'',-180,180,'any',false));
  const lat=field(waypoint,'Latitude °',number(route?.waypoint?.[1]??'',-90,90,'any',false));
  const hint=element('p',null,'supply-muted');
  hint.setAttribute('role','status');
  const actions=element('div',null,'geographic-actions');
  const readWaypoint=()=>{
   if(Boolean(lon.value)!==Boolean(lat.value))throw Error('Enter both waypoint coordinates.');
   return lon.value?[lon.valueAsNumber,lat.valueAsNumber]:null;
  };
  if(route){destination.value=route.destinationId;resource.value=route.resourceId;waypoint.open=Boolean(route.waypoint);}
  const syncLoad=()=>{
   const {unit,precision}=measurement(resource.value),step=10**(-precision);
   load.step=step;load.min=step;
   load.closest('label').firstChild.textContent='Target load ('+unit+')';
   hint.textContent=formatScaledQuantity(resource.value,available(resource.value))+' currently available at the origin';
  };
  syncLoad();
  resource.onchange=syncLoad;
  const busy=Boolean(route?.trip);
  if(busy)destination.disabled=resource.disabled=load.disabled=lon.disabled=lat.disabled=true;
  actions.append(button('Preview trail',()=>{
   if(!form.reportValidity())return;
   try {
    const trail=previewTrail?.(town.id,destination.value,readWaypoint());
    showTrail?.(trail??null);
    hint.textContent=trail?numeric(trail.distanceM/1000)+' km trail · '+dayText(transportTrailDays(trail))+' one way, including terrain costs':'No dry land route found.';
   }catch(error){hint.textContent=error.message;}
  }),submit(route?'Save route':'Create route'));
  if(route)actions.append(button('Cancel',()=>editRoute(null)));
  form.append(waypoint,hint,actions);
  form.onsubmit=event=>{
   event.preventDefault();
   try {
    const waypoint=readWaypoint();
    const result=act({type:'configure-route',...(route?{id:route.id}:{}),originId:town.id,
     destinationId:destination.value,resourceId:resource.value,targetLoad:load.valueAsNumber,workers:workers.valueAsNumber,waypoint});
    if(result!==false){editRoute(null);routeEditor.open=false;}
   }catch(error){hint.textContent=error.message;}
  };
  routeForm.replaceChildren(form);
 }

 function card(report){
  const inbound=report.destinationId===town.id;
  const article=element('article',null,'supply-route');
  const title=element('h4',(inbound?'From ':'To ')+name(state,inbound?report.originId:report.destinationId));
  const goods=element('p');
  goods.append(catalogueLink(report.resourceId,null,'good'),
   ' · '+formatScaledQuantity(report.resourceId,report.targetLoad)+' target · '+report.workers+(report.workers===1?' carrier':' carriers'));
  const status=descriptions[report.status]??report.status;
  const leg=report.etaDays!=null?' · arrives in '+dayText(report.etaDays):
   report.returnDays!=null?' · back in '+dayText(report.returnDays):' · '+dayText(report.oneWayDays)+' one way';
  const cargo=report.trip?.cargo?(' · '+formatScaledQuantity(report.resourceId,report.trip.cargo)+' in transit'):'';
  const line=element('p',status+leg+cargo,
   ['blocked','no-stock','no-crew','no-capacity','no-route','disconnected'].includes(report.status)?'geographic-warning':'supply-muted');
  const actions=element('div',null,'geographic-actions');
  actions.append(button('Show trail',()=>showTrail?.(report.trail)));
  if(!inbound){
   actions.append(button('Edit route',()=>editRoute(report)),
    button(report.paused?'Resume':'Pause',()=>act({type:'pause-route',id:report.id,paused:!report.paused})));
   if(!report.trip)actions.append(button('Remove route',()=>act({type:'remove-route',id:report.id})));
  }
  article.append(title,goods,line,actions);
  return article;
 }

 let arrangement,routeSignature;
 root.updateSupply=(next,settlement)=>{
  state=next;
  town=settlement??current();
  const {days}=settlementFood(state,town,world.radius);
  const reports=(state.transportRoutes??[]).filter(route=>route.originId===town.id||route.destinationId===town.id)
   .map(route=>transportReport(state,route.id)??route);
  const arrivals=reports.filter(route=>route.destinationId===town.id&&route.etaDays!=null&&registry.definitions.get(route.resourceId)?.components.food)
   .map(route=>route.etaDays);
  const soonest=arrivals.length?Math.min(...arrivals):null;
  runway.textContent=days==null?'No residents yet':days===0?'Out of food':dayText(days)+' of food on hand';
  note.textContent=soonest==null?'No food delivery currently scheduled':'Next food delivery in '+dayText(soonest);
  forecast.classList.toggle('supply-shortfall',days===0||days!=null&&soonest!=null&&soonest>days);
  const layoutKey=String(days!=null)+'/'+inhabited().map(other=>other.id+':'+other.name).join(',');
  if(layoutKey!==arrangement){
   arrangement=layoutKey;
   setup.replaceChildren(...(days==null?[makeFounding()]:[]));
   routeSection.hidden=days==null;
   if(days!=null){editRoute(null);routeEditor.open=!reports.length&&inhabited().length>0;}
  }
  const signature=JSON.stringify(reports.map(report=>[report.id,report.status,report.paused,report.targetLoad,report.workers,report.resourceId,report.destinationId,report.originId,report.trip,report.etaDays,report.oneWayDays,report.returnDays,report.travelHours,report.waypoint, name(state,report.originId),name(state,report.destinationId)]));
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
