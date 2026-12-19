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
  return {...provisioningPlan(state,town,world.radius,sites,localOutlook,{limited}),limited,sourceContext:identity};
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

const initialSources=3, extraSources=9;
let sourceListId=0;
const sourceRank=row=>row.delivery?.blocked||row.issue==='no-route'?0:row.issue==='no-crew'?1:
 row.late?2:row.delivery?.confirmed?3:row.delivery?4:5;
const bySource=(a,b)=>sourceRank(a)-sourceRank(b)||
 (a.delivery?.days??Infinity)-(b.delivery?.days??Infinity)||
 a.site.name.localeCompare(b.site.name)||a.site.id.localeCompare(b.site.id);

function sourceStatus(row,limited){
 const {delivery,issue,pending,late}=row;
 if(issue==='no-crew')return [row.workers?'Crew too small':'No crew','attention'];
 if(issue==='no-route'||['no-land-trail','disconnected'].includes(delivery?.reason))return ['No delivery trail','attention'];
 if(delivery?.blocked){
  // A blocked delivery can mean incompatible storage or reserved field goods.
  return [delivery.reason==='staffing'?'No hauling hours':'Delivery blocked','attention'];
 }
 if(delivery){
  const label=delivery.confirmed?'In transit':'Estimated';
  return [label+' · ~'+foodDays(delivery.days)+(late?' · Past current pantry':''),late?'attention':delivery.confirmed?'moving':''];
 }
 if(issue==='no-stock')return ['No accessible food','attention'];
 return [limited?'Inspect for estimate':pending?'Calculating…':'No arrival estimate',''];
}

function foodSources(open){
 const root=element('section',undefined,'provisioning-sources');
 const heading=element('h5','Food sources'),list=element('ul',undefined,'provisioning-source-list');
 const controls=element('div',undefined,'provisioning-source-controls');
 const more=button('',()=>{limit+=extraSources;paint();},'entity-action');
 const fewer=button('Show fewer',()=>{limit=initialSources;paint();more.focus({preventScroll:true});},'entity-action');
 controls.append(more,fewer);
 root.append(heading,list,controls);
 let limit=initialSources,sources=[],limited=false,townKey;
 const rows=new Map();
 const a11yPrefix='food-sources-'+(++sourceListId);
 let nextA11yRow=0;

 function paint(){
  root.hidden=!sources.length;
  const focus=document.activeElement;
  const focusedId=focus?.closest('[data-food-source]')?.dataset.foodSource;
  const visible=sources.slice(0,limit);
  const left=sources.length-visible.length;
  for(const [id,node] of rows)if(!visible.some(row=>row.site.id===id)){
   node.item.remove();rows.delete(id);
  }
  let cursor=list.firstChild;
  for(const row of visible){
   const {id,name}=row.site;
   let node=rows.get(id);
   if(!node){
    const item=element('li',undefined,'provisioning-source');
    item.dataset.foodSource=id;
    const inspect=button('',()=>open({type:'site',id}),'provisioning-source-inspect');
    const nameEl=element('strong'),crew=element('span',undefined,'provisioning-source-crew');
    const header=element('span',undefined,'provisioning-source-line');
    const footer=element('span',undefined,'provisioning-source-line');
    const status=element('span',undefined,'provisioning-source-status');
    const rate=element('span',undefined,'provisioning-source-rate');
    const a11yId=a11yPrefix+'-'+(++nextA11yRow);
    crew.id=a11yId+'-crew';status.id=a11yId+'-status';rate.id=a11yId+'-rate';
    inspect.setAttribute('aria-describedby',[crew.id,status.id,rate.id].join(' '));
    header.append(nameEl,crew);footer.append(status,rate);inspect.append(header,footer);item.append(inspect);
    node={item,inspect,nameEl,crew,status,rate};rows.set(id,node);
   }
   const [label,tone]=sourceStatus(row,limited);
   const set=(element,text)=>{if(element.textContent!==text)element.textContent=text;};
   if(node.inspect.getAttribute('aria-label')!=='Inspect '+name)node.inspect.setAttribute('aria-label','Inspect '+name);
   node.inspect.dataset.tone=tone;
   set(node.nameEl,name);
   set(node.crew,fmt(row.workers)+(row.workers===1?' worker':' workers'));
   set(node.status,label);
   set(node.rate,Number.isFinite(row.settled)?fmt(row.settled)+' rations/day':'');
   node.rate.hidden=!node.rate.textContent;
   if(node.item!==cursor)list.insertBefore(node.item,cursor);
   cursor=node.item.nextSibling;
  }
  more.hidden=left<=0;
  if(left>0)more.textContent='Show '+Math.min(extraSources,left)+' more';
  fewer.hidden=limit===initialSources;
  if(focusedId&&!list.contains(document.activeElement)){
   const next=rows.get(focusedId)?.inspect??(!more.hidden?more:list.querySelector('button'));
   next?.focus({preventScroll:true});
  }
  else if(focus===more&&more.hidden&&!fewer.hidden)fewer.focus({preventScroll:true});
 }
 return {root,update(report){
  const context=report.sourceContext;
  if(townKey!==context){townKey=context;limit=initialSources;}
  sources=[...(report.sources??[])].sort(bySource);
  limited=report.limited;
  paint();
 }};
}

export function provisioningCard(open){
 const root=element('section',undefined,'provisioning-plan');
 const summary=element('dl',undefined,'settlement-outlook-metrics');
 const sources=foodSources(open);
 const alert=element('p',undefined,'geographic-warning');
 const foot=element('p',undefined,'muted');
 const link=element('div',undefined,'provisioning-action');
 root.append(element('h4','Food plan'),summary,sources.root,alert,foot,link);
 let key;
 function update(report){
  root.hidden=!report||!report.demand;
  if(root.hidden)return;
  const stable=JSON.stringify(report);
  if(key===stable)return;
  key=stable;
  sources.update(report);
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
