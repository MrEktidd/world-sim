import {captureCommandTarget} from '../simulation/worker-command-guard.js';
import {housingId,workforceSummary} from '../simulation/economy.js';
import {housingPressure} from '../simulation/population.js';
import {housingReport} from '../simulation/production.js';
import {catalogueMaterials} from './catalogue.js';
import {button,element,progress} from './ui.js';

const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const count=n=>number.format(n);
const plural=(value,word)=>count(value)+' '+word+(value===1?'':'s');
const sheltered=({capacity,residents})=>Math.min(capacity,residents);

export function shelterCoverage(report){
 return count(sheltered(report))+' / '+count(report.residents)+' sheltered';
}
function spareText({unhoused,available}){
 return unhoused?plural(unhoused,'resident')+' without shelter':
  available?plural(available,'place')+' free':'No places free';
}

export function housingPanel(state,town,radius,command){
 const root=element('section',undefined,'entity-section settlement-housing');
 root.dataset.settlementHousing=town.id;
 const coverage=element('div',undefined,'housing-overview');
 const head=element('header',undefined,'housing-heading');
 const readout=element('strong',undefined,'housing-capacity');
 head.append(element('h3','Shelter'),readout);
 const meter=element('div',undefined,'housing-meter');
 meter.setAttribute('aria-hidden','true');
 const spaces=element('p',undefined,'housing-space-status');
 const places=element('span');
 const effect=element('p',undefined,'housing-effect');
 coverage.append(head,meter,spaces,places,effect);

 const work=element('div',undefined,'housing-project');
 const title=element('h4','Add shelter');
 title.tabIndex=-1;
 const pending=element('strong',undefined,'housing-pending');
 const projectHead=element('header',undefined,'housing-heading');
 projectHead.append(title,pending);
 const planDetail=element('p',undefined,'housing-plan-detail');
 const materials=element('p',undefined,'housing-materials');
 const materialStock=element('p',undefined,'housing-material-stock');
 const status=element('strong',undefined,'housing-project-status');
 const timing=element('p',undefined,'housing-project-hours');
 const completion=progress('Shelter construction progress');
 completion.classList.add('housing-project-progress');

 const assign=element('form',undefined,'housing-builders');
 const label=element('label','Shelter builders');
 const builders=element('input');
 builders.type='number';builders.min='0';builders.step='1';builders.required=true;
 label.append(builders);
 const apply=element('button','Assign builders','entity-action');
 apply.type='submit';
 assign.append(label,apply);
 const workforce=element('p',undefined,'housing-free-workers');
 assign.onsubmit=event=>{
  event.preventDefault();
  if(!builders.validity.valid)return;
  command({type:'assign-workers',holderId:housingId(town.id),workers:builders.valueAsNumber});
 };

 let commandPending=false,commandSnapshot=state;
 const queue=button('Queue shelter',async()=>{
  const wasFocused=document.activeElement===queue;
  if(commandPending)return;
  const input={type:'queue-housing',settlementId:town.id};
  commandPending=true;queue.disabled=true;queue.setAttribute('aria-busy','true');
  try{if(await command(input,{expectedTarget:captureCommandTarget(commandSnapshot,input)})&&wasFocused&&title.isConnected)
   title.focus({preventScroll:true});}
  finally{commandPending=false;queue.removeAttribute('aria-busy');queue.disabled=queue.hidden||!housingReport(commandSnapshot,commandSnapshot.settlements.find(row=>row.id===town.id)??town,radius).canQueue;}
 },'entity-action');
 const cancel=button('Cancel plan',async()=>{
  const wasFocused=document.activeElement===cancel;
  if(commandPending)return;
  const input={type:'cancel-housing',settlementId:town.id};
  commandPending=true;cancel.disabled=true;cancel.setAttribute('aria-busy','true');
  try{if(await command(input,{expectedTarget:captureCommandTarget(commandSnapshot,input)})&&wasFocused&&queue.isConnected&&!queue.hidden){
   queue.disabled=false;queue.focus({preventScroll:true});
  }}finally{commandPending=false;cancel.disabled=false;cancel.removeAttribute('aria-busy');}
 },'entity-action');
 const actions=element('div',undefined,'housing-actions');
 actions.append(queue,cancel);
 work.append(projectHead,planDetail,materials,materialStock,status,timing,completion,assign,workforce,actions);
 root.append(coverage,work);

 let previous,lastMaterials,lastWorkers;
 root.updateHousing=(current,live=town)=>{
  if(previous===current)return;
  previous=current;commandSnapshot=current;
  const report=housingReport(current,live,radius);
  const {capacity,residents,unhoused,project,plan}=report;
  const pressure=housingPressure(current,live);
  readout.textContent=shelterCoverage(report);
  spaces.textContent=spareText(report);
  places.textContent=plural(capacity,'shelter place')+' completed';
  coverage.classList.toggle('is-crowded',unhoused>0);
  const maximum=Math.max(capacity,residents,1);
  meter.style.setProperty('--shelter-used',100*sheltered(report)/maximum+'%');
  meter.style.setProperty('--shelter-uncovered',100*unhoused/maximum+'%');
  effect.hidden=!unhoused;
  if(unhoused)effect.textContent=pressure.fertilityLoss>0?
   'Sustained crowding: '+count(100*pressure.fertilityLoss)+'% fewer expected births.':
   'Crowding for '+count(pressure.days)+' of '+plural(pressure.thresholdDays,'consecutive day')+
    ' before it slows growth.';

  title.textContent=project?'Shelter extension':'Add shelter';
  pending.hidden=!project;
  if(project)pending.textContent='+'+plural(project.addedCapacity,'place')+' pending';
  planDetail.hidden=Boolean(project);
  planDetail.textContent='+'+plural(plan.capacity,'place')+' · '+plural(plan.hours,'builder-hour');
  queue.hidden=Boolean(project);
  queue.disabled=commandPending||!report.canQueue;
  const waiting=project?.phase==='waiting';
  cancel.hidden=!waiting;
  const showMaterials=!project||waiting;
  materials.hidden=!showMaterials;
  if(showMaterials&&lastMaterials!==plan.materials){
   lastMaterials=plan.materials;
   materials.replaceChildren('Materials: ',catalogueMaterials(plan.materials));
  }
  const free=workforceSummary(current,live).unassigned;
  for(const node of [status,timing,completion,assign,workforce])node.hidden=!project;
  const needed=project?.missing?.length>0;
  materialStock.hidden=!waiting||!project?.localMaterials?.length;
  if(!materialStock.hidden)materialStock.textContent=plan.materials.map((row,index)=>
   (row.label??'Local materials')+': '+count(Math.min(row.amount,project.localMaterials[index]))+' / '+count(row.amount)+' ready'
  ).join(' · ');
  if(!project){
   lastWorkers=null;
   status.hidden=report.canQueue;
   if(!status.hidden)status.textContent='Shelter projects are available once the settlement is established.';
   return;
  }
  status.textContent=needed?'Waiting for local materials':!project.workers?'Waiting for builders':
   waiting?'Ready for the next shift':'Under construction';
  timing.textContent=count(project.hours)+' / '+plural(project.targetHours,'builder-hour')+' completed';
  completion.max=project.targetHours;
  completion.value=project.hours;
  if(!commandPending&&(lastWorkers!==project.workers||document.activeElement!==builders))builders.value=String(project.workers);
  lastWorkers=project.workers;
  builders.max=String(Math.min(project.maxWorkers,project.workers+free));
  apply.disabled=!project.workers&&!free;
  workforce.textContent=plural(free,'unassigned worker')+' in this settlement';
 };
 root.updateHousing(state,town);
 return root;
}
