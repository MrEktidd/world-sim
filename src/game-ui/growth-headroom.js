import {provisioningAction} from './provisioning-outlook.js';
import {button,element} from './ui.js';

const fmt=new Intl.NumberFormat(undefined,{maximumFractionDigits:0});
const count=n=>fmt.format(n);
const people=(n,qualifier='')=>count(n)+' '+qualifier+(n===1?'resident':'residents');

function metric(list,label){
 const row=element('div',undefined,'growth-headroom-metric'),dd=element('dd');
 const value=element('strong'),note=element('span');
 dd.append(value,note);
 row.append(element('dt',label),dd);
 list.append(row);
 return {update(main,detail='',warning=false){
  value.textContent=main;
  note.textContent=detail;
  note.hidden=!detail;
  row.classList.toggle('is-limited',warning);
 }};
}

export function growthHeadroomCard(open){
 const root=element('section',undefined,'growth-headroom');
 const list=element('dl');
 const shelter=metric(list,'Shelter'),food=metric(list,'Food'),population=metric(list,'Population');
 let action;
 const next=button('',()=>{if(action)open(action);},'entity-action');
 root.append(element('h4','Growth & headroom'),list,next);
 return {root,update(report,{provisioning,change}={}){
  root.hidden=!report;
  if(!report)return;
  const {residents,eligible,limiter}=report;
  const {completed,pending,net:space}=report.shelter;
  const {net:foodRoom,reason}=report.food;
  const occupancy=count(completed)+' completed '+(completed===1?'place':'places');
  const gap=space<0?people(-space)+' without shelter':space>0?
   count(space)+(space===1?' place free':' places free'):'No places free';
  shelter.update(occupancy+' · '+gap,pending?'+'+count(pending)+' pending; usable on completion':'',space<0);

  if(foodRoom==null)food.update('Headroom not confirmed',unknownFoodReason(report.food),limiter==='food');
  else{
   const headline=foodRoom<0?'Food short for about '+people(-foodRoom):
    foodRoom>0?'Room for about '+people(foodRoom,'more '):'About enough for current residents';
   food.update(headline,'Settled wild-food estimate only',foodRoom<0);
  }
  const trend=change?.residentTrend;
  const changeText=trend==null?'Monthly change not recorded yet':
   trend===0?'No change between the last two monthly records':
   (trend>0?'+':'−')+people(Math.abs(trend))+' between the last two monthly records';
  population.update(people(residents)+' · '+count(eligible)+' eligible '+(eligible===1?'worker':'workers'),changeText);

  const housingAction={type:'housing',label:pending?'View housing project':'View housing'};
  action=limiter==='food'?(provisioningAction(provisioning)?.action??{type:'inventory',label:'Open food stores'}):
   limiter==='shelter'||pending>0?housingAction:null;
  next.hidden=!action;
  if(action&&next.textContent!==action.label)next.textContent=action.label;
 }};
}

function unknownFoodReason({reason,minimumPantryDays}){
 const copy={
  'no-residents':'There is no local meal demand.',
  'meal-risk':'Meals are short or food may arrive too late.',
  'low-reserve':'The pantry is below the '+count(minimumPantryDays)+'-day food buffer.',
  'no-delivery-yet':'No local food deliveries recorded yet.',
  'limited-estimates':'Inspect individual grounds for larger portfolios.',
  'pending-estimates':'Waiting for worksite estimates.',
  'no-estimate':'No supported settled wild-food estimate.',
  'falling-pantry':'Recent pantry readings are falling.',
  'coverage-mismatch':'Recent deliveries do not support the estimate.'
 };
 return copy[reason]??copy['no-estimate'];
}
