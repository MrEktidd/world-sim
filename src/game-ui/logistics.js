import {roadLevels} from '../definitions/exchange.js';
import {workforceSummary} from '../simulation/economy.js';
import {corridorFor} from '../simulation/corridors.js';
import {registry} from '../resources/registry.js';
import {formatScaledQuantity,quantityTicks,measurement} from '../simulation/quantity.js';
import {routeCrews,transportReport} from '../simulation/transport.js';
import {catalogueLink} from './catalogue.js';
import {button,element,metricTiles} from './ui.js';

export const transportStatusLabels={
 ready:'Ready to dispatch',paused:'Paused',outbound:'On the trail',returning:'Returning empty',
 recalling:'Returning with cargo',blocked:'Waiting to unload','recall-blocked':'Waiting to unload at origin',
 'target-met':'Destination stock target covered','target-below-minimum':'Destination needs less than the minimum load',
 'no-stock':'Waiting for stock','no-crew':'No carriers assigned','no-capacity':'Crew cannot carry one unit',
 'minimum-over-capacity':'Minimum exceeds crew capacity','below-minimum':'Waiting for minimum load',
 'seed-reserve':'Stock held back for sowing',
 'construction-reserve':'Materials held for construction','origin-reserve':'Stock held at origin',
 'food-reserve':'Food held for residents',
 'program-paused':'Regional program paused','program-authority':'Waiting for staffed regional authority',
 'program-storage':'Waiting for compatible destination storage',
 'no-route':'No usable land trail',disconnected:'No usable land trail',
};
const travel=new Set(['outbound','returning','recalling']);
const idle=new Set(['ready','paused','target-met']);
const countFormat=new Intl.NumberFormat();
const count=n=>countFormat.format(n);
const days=n=>count(n)+(n===1?' day':' days');
const pageSize=20;

// Sum separately from stored and reserved stock. Cargo contains goods only
// until unloading; a paused or blocked journey can still hold its cargo.
export function cargoByGood(routes,towns,missions=[]){
 const ticks=new Map();
 for(const {originId,resourceId,trip} of routes){
  if(trip?.cargo>0&&towns.has(originId))
   ticks.set(resourceId,(ticks.get(resourceId)??0)+quantityTicks(resourceId,trip.cargo));
 }
 // Barter changes hands on delivery. Count outgoing consignments until
 // the exchange succeeds, leaving promised imports out of national stock.
 for(const mission of missions)for(const {from,id,amount} of mission.cargo??[]){
  if(towns.has(from))ticks.set(id,(ticks.get(id)??0)+quantityTicks(id,amount));
 }
 return new Map([...ticks].map(([id,total])=>[id,total/10**measurement(id).precision]));
}

export function logisticsPanel({openOrigin,openFood,openCaravans,showTrail,submit}){
 const root=element('div',null,'logistics-panel');
 const overview=element('dl',null,'logistics-overview');
 const routesTitle=element('h3','Supply network');
 const shortages=element('details',null,'logistics-shortages');
 const shortageTitle=element('summary');
 const shortageList=element('ul');
 shortages.append(shortageTitle,shortageList);
 const filters=element('div',null,'logistics-filters');
 const search=element('input');
 search.type='search';search.placeholder='Find a settlement or good…';search.setAttribute('aria-label','Search supply routes');
 const filter=element('select');
 filter.setAttribute('aria-label','Filter supply routes');
 filter.append(new Option('All routes',''),new Option('Needs attention','attention'),new Option('On the move','moving'),new Option('Idle or supplied','idle'));
 const clearFocus=button('Show all routes',()=>applyFilters());
 filters.append(search,filter,clearFocus);
 const progress=element('p',null,'logistics-note');
 const cards=element('div',null,'logistics-cards');
 const pages=element('div',null,'geographic-actions logistics-pagination');
 const previous=button('Previous',()=>{page--;render();});
 const next=button('Next',()=>{page++;render();});
 pages.append(previous,next);
 root.append(overview,shortages);
 if(openCaravans){
  const link=element('div',null,'logistics-cross-link');
  link.append(element('span','Foreign barter and gifts are tracked separately.','logistics-note'),button('Open Caravans',openCaravans));
  root.append(link);
 }
 root.append(routesTitle,filters,progress,cards,pages);
 let routeFocus=null,page=0,state,models=[],previousRoutes,previousTowns,previousMeals,previousCorridors,previousFacilities,signature='',shortfalls=[];

 function render(){
  clearFocus.hidden=!routeFocus;
  const query=search.value.trim().toLocaleLowerCase();
  const matched=models.filter(model=>(!routeFocus||routeFocus===model.route.id)&&(!filter.value||filter.value===model.group)&&model.search.includes(query));
  page=Math.min(page,Math.max(0,Math.ceil(matched.length/pageSize)-1));
  const start=page*pageSize,visible=matched.slice(start,start+pageSize);
  const metrics=[
   ['Supply routes',models.length],
   ['Carriers away',models.reduce((n,{route})=>n+(route.trip?route.workers:0),0)],
   ['Carriers at origin',models.reduce((n,{route})=>n+(!route.trip?route.workers:0),0)],
   ['Loaded shipments',models.filter(({route})=>route.trip?.cargo>0).length]
  ];
  const key=JSON.stringify([metrics,matched.length,start,...visible.map(({route,origin,destination})=>[
   route.id,route.status,route.regionalProgram,route.resourceId,route.minLoad,route.waitingQuantity,route.workers,route.trip?.cargo,route.priority,
   route.etaDays,route.recallDays,route.returnDays,route.oneWayDays,route.trip?.phase,route.trip?.remainingHours,
   route.travelHours,route.lastDelivery,origin.name,destination.name,route.roadLevel,route.frames,route.frameHold,
   corridorFor(state,route)?.project,workforceSummary(state,origin).unassigned,
   state.nations.find(n=>n.id===state.playerId)?.knowledge
  ])]);
  if(signature===key)return;
  signature=key;
  metricTiles(overview,metrics);
  progress.textContent=matched.length?(matched.length>pageSize?count(start+1)+'–'+count(start+visible.length)+' of '+count(matched.length)+' routes':count(matched.length)+' '+(matched.length===1?'route':'routes')):'';
  progress.hidden=!matched.length;
  const active=document.activeElement;
  const activeRoute=active?.closest('[data-logistics-route]')?.dataset.logisticsRoute;
  const activeAction=active?.dataset.logisticsAction;
  cards.replaceChildren(...(visible.length?visible.map(makeCard):[element('p',models.length?
   'No routes match these filters.':'No supply routes yet. Open a settlement’s Supply routes tab to plan a route between two populated settlements.', 'logistics-empty')]));
  if(activeRoute&&activeAction){
   const restored=[...cards.children].find(node=>node.dataset.logisticsRoute===activeRoute);
   [...(restored?.querySelectorAll('button')??[])].find(node=>node.dataset.logisticsAction===activeAction)?.focus({preventScroll:true});
  }
  previous.disabled=!page;next.disabled=start+pageSize>=matched.length;
  pages.hidden=matched.length<=pageSize;
 }
 function makeCard({route,origin,destination,group}){
  const card=element('article',null,'logistics-card');
  card.dataset.logisticsRoute=route.id;
  card.dataset.tone=group;
  const heading=element('div',null,'logistics-card-title');
  const title=element('h4');
  title.append(origin.name,element('span',' → '),destination.name);
  const stateText=route.status==='target-below-minimum'&&Number.isFinite(route.waitingQuantity)?
   'Destination needs '+formatScaledQuantity(route.resourceId,route.waitingQuantity)+'; minimum '+formatScaledQuantity(route.resourceId,route.minLoad):
   transportStatusLabels[route.status]??route.status;
  heading.append(title,element('span',stateText,'logistics-status'));
  const load=element('p',null,'logistics-load');
  load.append(catalogueLink(route.resourceId,null,'good'),' · '+count(route.workers)+(route.workers===1?' carrier':' carriers'));
  if(route.regionalProgram==='food')load.append(' · Food Security');
  if(route.trip?.cargo>0)load.append(' · '+formatScaledQuantity(route.resourceId,route.trip.cargo)+' aboard');
  if(route.priority==='high'||route.priority==='low')load.append(' · '+(route.priority==='high'?'High':'Low')+' priority');
  const eta=route.etaDays!=null?'Arrival in '+days(route.etaDays):route.recallDays!=null?'Back at origin in '+days(route.recallDays):
   route.returnDays!=null?'Crew home in '+days(route.returnDays):null;
  const history=route.lastDelivery?
   'Last delivered '+formatScaledQuantity(route.resourceId,route.lastDelivery.amount)+' on day '+count(route.lastDelivery.day+1):'No deliveries yet';
  const travelDetail=element('p',route.trip?history:days(route.oneWayDays)+' one way · '+history,'logistics-note');
  const journey=route.trip?element('div',null,'logistics-journey'):null;
  if(journey){
   const {phase,remainingHours}=route.trip;
   journey.dataset.phase=phase;
   const detail=phase==='blocked'?'Destination storage is full. Cargo still aboard.':phase==='recall-blocked'?
    'Origin storage is full. Cargo still aboard.':eta;
   if(detail)journey.append(element('p',detail,'logistics-note'));
   // Returns can start partway down the trail, so only show outbound progress.
   if(phase==='outbound'&&route.travelHours>0){
    const progress=element('progress',null,'logistics-leg-progress');
    progress.max=route.travelHours;
    progress.value=route.travelHours-remainingHours;
    progress.setAttribute('aria-label','Outbound leg progress');
    journey.append(progress);
   }
  }
  const actions=element('div',null,'geographic-actions');
  const trail=button('Show trail',()=>showTrail(models.find(model=>model.route.id===route.id)?.route.trail,route.id));
  trail.dataset.logisticsAction='trail';
  const manage=button('Manage at origin',()=>openOrigin(origin));
  manage.dataset.logisticsAction='manage';
  actions.append(trail,manage);
  const nextRoad=roadLevels[route.roadLevel],nation=state.nations.find(n=>n.id===state.playerId);
  const corridor=corridorFor(state,route),roadProject=corridor?.project&&corridor.upgrade>route.roadLevel;
  if(roadProject)travelDetail.append(' · Road works queued');
  if(nextRoad&&nation.knowledge.includes(nextRoad.knowledge)&&submit&&!roadProject){
   const raw=routeCrews(state).byId.get(route.id),crew=2,free=workforceSummary(state,origin).unassigned;
   const currentPace=roadLevels[route.roadLevel-1]?.pace??1;
   const before=Math.max(1,Math.ceil(raw.travelHours/currentPace)),after=Math.max(1,Math.ceil(raw.travelHours/nextRoad.pace));
   const improvement=before===after?'No travel-time change at this distance':before+' → '+after+' travel hours one way';
   travelDetail.append(element('span',' · '+nextRoad.name+': '+nextRoad.logs+' logs, '+nextRoad.stone+
    ' stone, '+nextRoad.hours+' builder-hours · '+improvement+' on future trips.'));
   const order=button('Queue '+nextRoad.name.toLowerCase()+' works',()=>submit({type:'order-road',routeId:route.id,workers:crew}));
   order.disabled=free<crew;order.dataset.logisticsAction='road';
   if(order.disabled)travelDetail.append(' Needs '+crew+' free builders at '+origin.name+'.');
   actions.append(order);
  }
  if((route.frameHold||nation.knowledge.includes('pack-trains'))&&submit){
   const equip=button(route.frameHold?'Release pack frames':'Fit available pack frames',()=>submit({
    type:'equip-route-frames',id:route.id,equipped:!route.frameHold}));
   equip.disabled=Boolean(route.trip);
   actions.append(equip);
  }
  const road=roadLevels[route.roadLevel-1];
  load.append(' · '+(road?.name??'Footpath')+(route.frames?' · '+route.frames+' fitted frames':''));
  if(route.trip?.phase==='blocked'||route.trip?.phase==='recall-blocked'){
   const recalling=route.trip.phase==='recall-blocked';
   const storage=button(recalling?'Open origin storage':'Open receiving storage',()=>openFood(recalling?origin:destination));
   storage.dataset.logisticsAction='storage';
   actions.append(storage);
  }
  card.append(heading,load);
  if(route.regionalProgram==='food')card.append(element('p',
   'Managed by Food Security. Saving a manual edit at the origin takes this route out of the program; it does not remove the route or its cargo.',
   'logistics-note'));
  if(journey)card.append(journey);
  card.append(travelDetail,actions);
  return card;
 }
 function applyFilters(){routeFocus=null;page=0;render();}
 search.oninput=applyFilters;filter.onchange=applyFilters;
 root.resetLogistics=()=>{
  routeFocus=null;search.value=filter.value='';page=0;signature='';};
 root.focusRoute=id=>{
  routeFocus=id;search.value='';filter.value='';page=0;render();
  cards.querySelector('button')?.focus();
 };
 root.updateLogistics=current=>{
  state=current;
  if(previousRoutes===state.transportRoutes&&previousTowns===state.settlements&&previousMeals===state.meals&&previousCorridors===state.corridors&&previousFacilities===state.facilities)return;
  if(previousRoutes!==state.transportRoutes||previousTowns!==state.settlements||previousCorridors!==state.corridors||previousFacilities!==state.facilities){
   const towns=new Map(state.settlements.filter(town=>town.ownerId===state.playerId).map(town=>[town.id,town]));
   models=(state.transportRoutes??[]).flatMap(raw=>{
    const origin=towns.get(raw.originId),destination=towns.get(raw.destinationId);
    if(!origin||!destination)return [];
    const route=transportReport(state,raw);
    const group=travel.has(route.status)?'moving':idle.has(route.status)?'idle':'attention';
    const search=[origin.name,destination.name,registry.definitions.get(route.resourceId)?.name,route.resourceId].join(' ').toLocaleLowerCase();
    return [{route,origin,destination,group,search}];
   }).sort((a,b)=>Number(b.group==='attention')-Number(a.group==='attention')||
    a.origin.name.localeCompare(b.origin.name)||a.destination.name.localeCompare(b.destination.name)||a.route.id.localeCompare(b.route.id));
  }
  if(previousTowns!==state.settlements||previousMeals!==state.meals){
   const next=state.settlements.flatMap(town=>{
    const missing=state.meals?.[town.id]?.shortfall??0;
    return town.ownerId===state.playerId&&missing>0?[{town,missing}]:[];
   }).sort((a,b)=>b.missing-a.missing||a.town.name.localeCompare(b.town.name));
   if(next.length!==shortfalls.length||next.some(({town,missing},i)=>town.id!==shortfalls[i].town.id||
     town.name!==shortfalls[i].town.name||missing!==shortfalls[i].missing)){
    shortageTitle.textContent=count(next.length)+(next.length===1?' settlement':' settlements')+' short on food at the last meal';
    shortageList.replaceChildren(...next.slice(0,10).map(({town,missing})=>{
     const row=element('li');
     row.append(button(town.name,()=>openFood(town)),element('span',count(missing)+' rations short'));
     return row;
    }));
    if(next.length>10)shortageList.append(element('li','Showing the 10 largest shortfalls.','logistics-note'));
    shortfalls=next;
   }
   shortages.hidden=!next.length;
  }
  previousRoutes=state.transportRoutes;previousTowns=state.settlements;previousMeals=state.meals;previousCorridors=state.corridors;previousFacilities=state.facilities;
  render();
 };
 return root;
}
