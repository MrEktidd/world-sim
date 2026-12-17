import {economicIndex} from '../simulation/economy.js';
import {worksiteFoodForecast} from '../simulation/extraction.js';
import {foodOutlook} from '../simulation/food-outlook.js';
import {provisioningPlan} from '../simulation/provisioning.js';
import {selectsFoodWorksite} from './worksite-food.js';
import {foodDays,rationCount} from './food-alert.js';
import {button,element} from './ui.js';

// Outlook is a live dashboard, not a national background simulation. Keep
// projections to a small early-game portfolio. Beyond it the ordinary Outlook
// still reports local stocks and deliveries, and each site can be inspected.
const outlookSiteLimit=8;
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const percent=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:0});
const fmt=value=>number.format(value);
const ratio=value=>value>0&&value<.005?'less than 1%':percent.format(value);

export function createProvisioningOutlook(refresh){
 let subscriptions=new Map(),context=null;
 return function read(state,world,town){
  const identity=JSON.stringify([state.id,town.id]);
  if(context!==identity){subscriptions=new Map();context=identity;}
  const sites=(economicIndex(state).bySettlement.get(town.id)??[]).flatMap(site=>{
   if(site.lifecycle!=='established'||!selectsFoodWorksite(site))return [];
   const workers=state.assignments[site.id]?.workers??0;
   return [{site,workers,forecast:null}];
  });
  const staffed=sites.filter(row=>row.workers>0);
  const limited=staffed.length>outlookSiteLimit;
  const live=new Set(staffed.map(row=>row.site.id));
  for(const id of subscriptions.keys())if(!live.has(id))subscriptions.delete(id);
  const localOutlook=foodOutlook(state,town,world.radius);
  if(!limited)for(const row of staffed){
   const id=row.site.id;
   if(!subscriptions.has(id)){
    const request=()=>{if(subscriptions.get(id)===request)refresh();};
    subscriptions.set(id,request);
   }
   row.forecast=worksiteFoodForecast(state,world,row.site,row.workers,{
    onUpdate:subscriptions.get(id),compareStaffing:false,localOutlook
   });
  }
  return {...provisioningPlan(state,town,world.radius,sites,localOutlook),limited};
 };
}

const action=(type,label,id)=>({type,label,id});
export function provisioningAction(report){
 if(!report||report.limited)return null;
 const row=report.advice;
 switch(row?.kind){
  case 'staff-site':return {title:'Staff a food ground',detail:'Assign a crew, then check when their first haul can reach town.',
   action:action('site','Inspect food ground',row.site?.id)};
  case 'resolve-hauling':return {title:'Get the food home',detail:'Check the route and storage. Food in the field does not feed the settlement.',
   action:row.site?action('site','Inspect food ground',row.site.id):action('inventory','Open food stores')};
  case 'find-ground':return {title:'Find a usable food ground',detail:'Compare the operating area and a route back to town before committing workers.',
   action:action('build-worksites','Find food worksites')};
  case 'add-source':return {title:report.siteCount?'Add a complementary food ground':'Find your first food ground',
   detail:report.siteCount?
    'Look for a nearby source with a different harvest pattern. If the first hunt is weeks away, try gathering food that can reach town sooner.':
    'Start with a nearby hunting or gathering ground. Compare the first delivery to the food already at town.',
   action:action('build-worksites','Find food worksites')};
  default:return null;
 }
}

function metric(label,value){
 const row=element('div',undefined,'settlement-outlook-metric');
 row.append(element('dt',label),element('dd',value));
 return row;
}

export function provisioningCard(open){
 const root=element('section',undefined,'provisioning-plan');
 const summary=element('dl',undefined,'settlement-outlook-metrics');
 const alert=element('p',undefined,'geographic-warning');
 const foot=element('p',undefined,'muted');
 const link=element('div',undefined,'provisioning-action');
 root.append(element('h4','Food plan'),summary,alert,foot,link);
 let key;
 function update(report){
  root.hidden=!report||!report.demand;
  if(root.hidden)return;
  const stable=JSON.stringify(report);
  if(key===stable)return;
  key=stable;
  const {limited,pending,knownSettled,settled,coverage,timingPending,largest,nextDelivery,firstConfirmed,warning}=report;
  const amount=limited?'Inspect individual grounds for estimates':pending?
   (knownSettled>0?fmt(knownSettled)+' rations/day so far · still estimating' : report.calculating?'Calculating…':'Some grounds have no estimate'):
   Number.isFinite(settled)&&Number.isFinite(coverage)?fmt(settled)+' rations/day · '+ratio(coverage)+' of need':'Not enough information';
  const arrival=item=>item?.confirmed?
   rationCount(item.rations)+' in ~'+foodDays(item.days):
   '~'+foodDays(item.days)+(item.site?.name?' · '+item.site.name:'');
  summary.replaceChildren(
   metric('Sustained worksite supply',amount),
   metric('Wild food crews',fmt(report.workers)+' workers · '+fmt(report.forecastSiteCount)+' staffed '+(report.forecastSiteCount===1?'ground':'grounds')),
   metric('Next food at town',nextDelivery?arrival(nextDelivery)+(nextDelivery.confirmed?' · in transit':' · estimate'):
    timingPending&&!limited?'Calculating…':'No arrival forecast'),
   ...(report.knownRunway>report.pantryDays+.1?
    [metric('With confirmed loads',foodDays(report.knownRunway)+' of meals · excludes future harvests')]:[]),
   ...(!nextDelivery?.confirmed&&firstConfirmed?[metric('Confirmed inbound',arrival(firstConfirmed))]:[]),
   ...(largest&&largest.rations>0?[metric('Largest source',largest.site.name+' · '+ratio(largest.share)+' of worksite supply')]:[])
  );
  alert.textContent=warning?.kind==='meal-gap'?
   'Food may run out before the delivery due in ~'+foodDays(warning.deliveryDays)+'. The pantry alone holds '+foodDays(report.pantryDays)+' of meals.':
   warning?.kind==='no-delivery'?'Food is low and there is no delivery forecast. Look for a faster source.':'';
  alert.hidden=!alert.textContent;
  foot.textContent=limited?'Long-run estimates are shown per site for larger portfolios.':
   'The long-run total covers staffed gathering, hunting and fishing grounds. It assumes room to unload and does not include crops, cooking or imports. Overlapping grounds can draw from the same stock.';
  const next=provisioningAction(report);
  const nextKey=JSON.stringify(next);
  if(link.dataset.advice!==nextKey){
   link.dataset.advice=nextKey;
   link.replaceChildren(...(next?[element('p',next.detail,'muted'),button(next.action.label,()=>open(next.action),'entity-action')]:[]));
  }
 }
 return {root,update};
}
