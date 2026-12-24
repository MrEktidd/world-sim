import {extractionRecipes} from '../definitions/extraction.js';
import {registry} from '../resources/registry.js';
import {element} from './ui.js';
import {foodDays,rationCount} from './food-alert.js';

const local=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const percent=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:0});
const units=value=>local.format(value)+' rations/day';
const foodRecipes=new Map([...extractionRecipes].flatMap(([site,recipes])=>{
 const chosen=[...recipes.values()].filter(recipe=>Object.keys(recipe.outputs)
  .some(id=>registry.definitions.get(id)?.components.food?.hunger));
 return chosen.length?[[site,new Set(chosen.map(recipe=>recipe.resourceId))]]:[];
}));

export const hasFoodWorksite=site=>foodRecipes.has(site?.definitionId);
export const selectsFoodWorksite=site=>site?.resourceTargets?.some(id=>foodRecipes.get(site.definitionId)?.has(id))??false;
const blockers={
 unavailable:'There isn’t enough information to estimate deliveries here.',
 'no-route':'No usable delivery route to town. Field goods do not feed residents until delivered.',
 'no-stock':'There isn’t enough accessible stock for a harvest with these targets.',
 'no-crew':'This crew is too small to begin harvesting.',
};

function metric(label,copy){
 const row=element('div');
 row.append(element('dt',label),element('dd',copy));
 return row;
}
function relation(amount,demand){
 if(!(demand>0)||!Number.isFinite(amount))return '';
 if(amount>0&&amount/demand<.005)return ' · less than 1% of local need';
 return ' · '+percent.format(amount/demand)+' of local need';
}

export function firstDeliveryAssumption(report){
 if(!report?.firstDeliveryHorizon)return null;
 const sharing=report.sharedReserves?' Nearby crews can change shared reserves before harvest.':'';
 const limits=report.firstShiftCoverage==='isolated'?' This estimate treats the site as working alone.':
  report.firstShiftCoverage==='prior-crews'?' The first shift accounts for earlier crews where their work can be resolved. Later shifts assume no competing withdrawals.':'';
 return 'Harvest and arrival estimates depend on crew, reserves and room to unload.'+sharing+limits;
}

export function foodForecastCard({title='Food contribution',compact=false,showActual=true}={}){
 const root=element('section',undefined,'worksite-food-forecast'+(compact?' is-compact':''));
 root.hidden=true;
 const caption=element(compact?'strong':'h3',title), rows=element('dl'), note=element('p',undefined,'muted');
 if(compact||!showActual){rows.setAttribute('aria-live','polite');note.setAttribute('aria-live','polite');}
 root.append(caption,rows,note);
 let prior;
 function update(report,{message,settlement,day}={}){
  const {expected,demand,actual,settled,readings,firstDeliveryDays,lastDelivery,diminishingReturns,shortfallBeforeDelivery}=report??{};
  const falling=showActual&&(report?.falling===true||report?.trend==='falling');
  const blocker=report?.reason==='no-stock'&&Number.isFinite(report.firstCatchDays)
   ?'There is not enough accessible stock to harvest today. The estimate allows time for recovery.':blockers[report?.reason];
  const details=[message??blocker,firstDeliveryAssumption(report),
   falling?'Observed deliveries may fall below this worksite’s earlier estimate. Check reserves, crew and storage.':null,
   Number.isFinite(settled)?'The long-run estimate allows for regrowth and assumes this site works those reserves alone.':null,
   diminishingReturns?diminishingReturns.workers+' workers would deliver about the same in the long run. Look for a genuinely separate reserve, beyond the pools this site can reach.':null,
   shortfallBeforeDelivery?'The pantry could run out before the estimated first delivery.':null,
  ].filter(Boolean).join(' ');
  const daysAgo=lastDelivery&&Number.isFinite(day)?Math.max(0,day-lastDelivery.day):null;
  const last=lastDelivery&&daysAgo!==null
   ?rationCount(lastDelivery.rations)+' · '+(daysAgo===0?'Today':foodDays(daysAgo)+' ago'):null;
  const key=JSON.stringify([expected,demand,settled,actual,readings,report?.pantryDays,report?.firstCatchDays,firstDeliveryDays,last,details,falling,settlement,report?.settledPending,report?.timingPending]);
  root.hidden=!report&&!message;
  if(root.hidden||key===prior)return;
  prior=key;
  root.classList.toggle('is-falling',Boolean(falling||(!showActual&&shortfallBeforeDelivery)));
  rows.replaceChildren(...(report?[
   metric('Estimated worksite supply',Number.isFinite(expected)?
    units(expected)+relation(expected,demand):'Not available'),
   metric('Long-run estimate',Number.isFinite(settled)?units(settled)+relation(settled,demand):report.settledPending?'Calculating…':'Not available'),
   ...(Number.isFinite(demand)?[metric(settlement?settlement+' needs':'Settlement needs',units(demand))]:[]),
   ...(Number.isFinite(report.pantryDays)?[metric('Current pantry outlook',foodDays(report.pantryDays)+' at current demand')]:[]),
   ...(!showActual&&report.timingPending?[metric('Estimated first delivery','Calculating…')]:[]),
   ...(!showActual&&Number.isFinite(firstDeliveryDays)?[
    ...(Number.isFinite(report.firstCatchDays)?[metric('Estimated first harvest','~'+foodDays(report.firstCatchDays))]:[]),
    metric('Estimated first delivery','~'+foodDays(firstDeliveryDays)),
   ]:[]),
   ...(!showActual&&!report.timingPending&&!Number.isFinite(firstDeliveryDays)&&report.firstDeliveryHorizon?
    [metric('Estimated first delivery','None forecast within '+foodDays(report.firstDeliveryHorizon))]:[]),
   ...(showActual?[metric('Observed deliveries',Number.isFinite(actual)?
    units(actual)+relation(actual,demand)+(readings>0?' · '+foodDays(readings)+' observed':''):'Not enough delivery history yet')]:[]),
   ...(showActual&&last?[metric('Last delivery',last)]:[]),
  ]:[]));
  rows.hidden=!report;
  note.textContent=details;
  note.hidden=!details;
 }
 return {root,update};
}

export function deliveryProgressCard(){
 const root=element('section',undefined,'worksite-delivery-progress');
 const title=element('h3','Next delivery'),stages=element('ol'),notice=element('p',undefined,'muted');
 root.hidden=true;
 root.append(title,stages,notice);
 let prior;
 function update(report){
  root.hidden=!report;
  if(!report)return;
  const key=JSON.stringify(report);
  if(key===prior)return;
  prior=key;
  root.classList.toggle('has-warning',Boolean(report.warning));
  stages.replaceChildren(...report.stages.map(({label,detail,status='pending',progress})=>{
   const stage=element('li',undefined,'is-'+status);
   stage.append(element('strong',label),element('span',detail,'delivery-stage-detail'));
   if(Number.isFinite(progress)){
    const bar=element('progress');
    bar.max=1;
    bar.value=Math.max(0,Math.min(1,progress));
    bar.setAttribute('aria-label',label+' progress');
    stage.append(bar);
   }
   return stage;
  }));
  notice.textContent=[report.warning,report.note].filter(Boolean).join(' ');
  notice.hidden=!notice.textContent;
 }
 return {root,update};
}
