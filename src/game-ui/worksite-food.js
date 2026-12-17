import {extractionRecipes} from '../definitions/extraction.js';
import {registry} from '../resources/registry.js';
import {element} from './ui.js';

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

export function foodForecastCard({title='Food contribution',compact=false,showActual=true}={}){
 const root=element('section',undefined,'worksite-food-forecast'+(compact?' is-compact':''));
 root.hidden=true;
 const caption=element(compact?'strong':'h3',title), rows=element('dl'), note=element('p',undefined,'muted');
 if(compact||!showActual){rows.setAttribute('aria-live','polite');note.setAttribute('aria-live','polite');}
 root.append(caption,rows,note);
 let prior;
 function update(report,{message,settlement}={}){
  const expected=report?.expected,demand=report?.demand,actual=report?.actual;
  const readings=report?.readings;
  const falling=showActual&&(report?.falling===true||report?.trend==='falling');
  const details=message??[blockers[report?.reason],falling?
   'The estimated food contribution is below this worksite’s earlier level. Check local reserves, haulers and storage.':
   Number.isFinite(expected)?'Current stock and crew, including hauling. Output can fall as grounds are harvested. Assumes room to unload.':null].filter(Boolean).join(' ');
  const key=JSON.stringify([expected,demand,actual,readings,report?.workers,details,falling,settlement]);
  root.hidden=!report&&!message;
  if(root.hidden||key===prior)return;
  prior=key;
  root.classList.toggle('is-falling',Boolean(falling));
  rows.replaceChildren(...(report?[
   metric(compact?'Estimated at this staffing':'Estimated deliveries',Number.isFinite(expected)?
    units(expected)+relation(expected,demand):'Not available'),
   ...(showActual?[metric('Observed deliveries',Number.isFinite(actual)?
    units(actual)+relation(actual,demand)+(readings>0?' · '+readings+(readings===1?' day':' days')+' observed':''):'Not enough delivery history yet')]:[]),
   ...(Number.isFinite(demand)?[metric(settlement?settlement+' needs':'Settlement needs',units(demand))]:[]),
  ]:[]));
  rows.hidden=!report;
  note.textContent=details;
  note.hidden=!details;
 }
 return {root,update};
}
