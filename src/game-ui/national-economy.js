import {publicWorksAuthority,responsibilities} from '../simulation/administration.js';
import {foodDays as displayFoodDays} from './food-alert.js';
import {button,dataTable,element,metricTiles,stats,status} from './ui.js';
import {contentIcon} from './content-icons.js';
import {economicDays} from '../simulation/economic-history.js';
import {routeCrews} from '../simulation/transport.js';
import {facilityReport,orderReport} from '../simulation/production.js';
import {regionalAuthorityBlocker} from '../simulation/development.js';
import {industrialOrderBlocker} from '../simulation/regional-industry.js';
import {catalogueMaterials,catalogueLink} from './catalogue.js';
import {registry} from '../resources/registry.js';
import {processingRecipes,recipeInputGoods} from '../definitions/production.js';
import {economicIndex} from '../simulation/economy.js';
import {foodObjective,planningDays,specializations,stockObjectives} from '../definitions/national-economy.js';
import {assessNation} from '../simulation/economic-assessment.js';
import {distributionPlans} from '../simulation/distribution-plans.js';
import {immigrationOutlook} from '../simulation/immigration.js';
import {formatScaledQuantity,measurement} from '../simulation/quantity.js';

const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
const format=value=>value==null?'—':number.format(value);
const name=id=>registry.definitions.get(id)?.name??id;
const goodOptions=[...registry.definitions.values()].filter(def=>def.components.storage&&
 !['deposit','wild','legacy'].includes(def.kind)).sort((a,b)=>a.name.localeCompare(b.name));
const pageSize=16;
const qty=(id,value)=>value==null?'—':formatScaledQuantity(id,value);
const daily=(id,value)=>value==null?'—':qty(id,value)+' / day';
const title=(text,node)=>{
 const heading=element('h3',text);
 return [heading,node];
};
function field(label,input){
 const root=element('label',null,'national-economy-field');
 root.append(element('span',label),input);
 return root;
}
function grid(label){
 const wrap=element('div',null,'national-economy-table');
 const table=element('table',null,'ui-table');
 table.setAttribute('aria-label',label);
 wrap.append(table);
 return {wrap,table};
}
function actions(...children){
 const row=element('div',null,'geographic-actions');
 row.append(...children);
 return row;
}

// Draft comparison deliberately ignores object identity and role ordering:
// a refreshed immutable snapshot with the same authorization is not stale.
function authorityFingerprint(policy){
 return JSON.stringify(policy?{roles:[...policy.roles].sort(),keepFree:policy.keepFree,
  carriers:policy.carriers,priority:policy.priority,housingTarget:policy.housingTarget}:null);
}
export function delegationDraftReview(current,draft,canHouse){
 const changed=authorityFingerprint(current)!==draft.baseline;
 const housingBlocked=draft.policy.roles.includes('housing')&&!canHouse&&
  (!current?.roles.includes('housing')||draft.policy.housingTarget>current.housingTarget);
 return {changed,housingBlocked,blocked:changed||housingBlocked};
}

const knownProducers=new Map();
for(const recipe of processingRecipes.values())for(const id of Object.keys(recipe.outputs)){
 const rows=knownProducers.get(id)??[];rows.push(recipe);knownProducers.set(id,rows);
}

// Use the assessment already computed for this panel. These signals are
// reasons to review a real option, not new forecasts or automatic orders.
// A modeled no-new-production gap is advisory, not a missed meal.
export function foodReview(food){
 if(food.meal?.shortfall>0)return {priority:3,detail:format(food.meal.shortfall)+' rations short at last meal.'};
 const target=Math.max(7,food.targetDays??0);
 if(Number.isFinite(food.days)&&food.days<target)return {priority:2,detail:'Current food runway '+displayFoodDays(food.days)+' is below the '+target+'-day reserve review level.'};
 if(Number.isFinite(food.forecast?.firstShortage))return {priority:1,detail:'Modeled meal gap in '+food.forecast.firstShortage+' days with committed arrivals and no new production. Review outlook.'};
 return null;
}
const foodPressure=row=>Boolean(foodReview(row.food));
const missingMaterials=row=>row.jobs?.find(job=>job.kind==='materials');
function enabledRoute(route,state){
 if(route.paused||route.trip)return false;
 if(route.regionalProgram!=='food')return true;
 const program=state.regionalPrograms?.food;
 return Boolean(program&&!program.paused&&!regionalAuthorityBlocker(state,'food',program.ownerId));
}
const noStorage=(routes,state)=>routes?.find(route=>enabledRoute(route,state)&&route.status==='program-storage');
const noCarriers=(routes,state)=>routes?.find(route=>enabledRoute(route,state)&&route.status==='no-crew'&&!route.workers);

export function nextEconomicDecisions(report,state,radius){
 const towns=report.towns,decisions=[];
 const food=towns.filter(foodPressure)
  .sort((a,b)=>foodReview(b.food).priority-foodReview(a.food).priority||
   (a.food.forecast?.firstShortage??Infinity)-(b.food.forecast?.firstShortage??Infinity))[0];
 if(food){
  const {town,food:pantry}=food;
  decisions.push({kind:'food',town,
   title:'Food · '+town.name,
   detail:foodReview(pantry).detail,tone:foodReview(pantry).priority===3?'urgent':'review',
   action:'Find food supply options'});
 }
 const blocked=towns.find(row=>row.blocked.some(route=>route.trip?.phase==='blocked'));
 if(blocked){
  const route=blocked.blocked.find(route=>route.trip?.phase==='blocked');
  const town=report.byId?.get(route.destinationId)?.town??towns.find(t=>t.town.id===route.destinationId)?.town??blocked.town;
  decisions.push({kind:'blocked',town,route,title:'Blocked delivery · '+town.name,
   detail:qty(route.resourceId,route.trip.cargo)+' '+name(route.resourceId)+' waiting to unload. Check receiving capacity.',
   action:'Inspect route'});
 }
 const routes=routeCrews(state);
 const receiver=towns.find(({town})=>noStorage(routes.byDestination.get(town.id),state));
 if(receiver&&!blocked){
  const {town}=receiver,route=noStorage(routes.byDestination.get(town.id),state);
  decisions.push({kind:'storage',town,route,title:'Receiving storage · '+town.name,
   detail:'No compatible space for '+name(route.resourceId)+' at last dispatch.',action:'Inspect route'});
 }
 const carrierTown=towns.find(({town})=>noCarriers(routes.byOrigin.get(town.id),state));
 if(carrierTown&&!blocked&&!receiver){
  const {town}=carrierTown,route=noCarriers(routes.byOrigin.get(town.id),state);
  decisions.push({kind:'carriers',town,route,title:'No carriers · '+town.name,
   detail:name(route.resourceId)+' route has no assigned crew.',action:'Inspect route'});
 }
 const build=towns.find(missingMaterials);
 if(build){
  const {id,site,amount,alternates}=missingMaterials(build);
  decisions.push({kind:'materials',town:build.town,id,site,title:'Construction · '+build.town.name,
   detail:site.name+' needs '+qty(id,amount)+' more '+name(id)+(alternates?.some(option=>option.id!==id)?' or compatible materials.':'.'),action:'Inspect supply'});
 }
 const staff=towns.filter(row=>row.workforce.unassigned>0&&row.vacantJobs>0)
  .sort((a,b)=>Math.min(b.workforce.unassigned,b.vacantJobs)-Math.min(a.workforce.unassigned,a.vacantJobs))[0];
 if(staff)decisions.push({kind:'staff',town:staff.town,title:'Staffing · '+staff.town.name,
  detail:staff.workforce.unassigned+' unassigned workers · '+staff.vacantJobs+' required workplace vacancies.',
  action:'Assign workers'});
 const knowledge=state.nations.find(n=>n.id===state.playerId)?.knowledge??[];
 // Cheaply collect candidate producers using existing local site indexes. A
 // paused or fulfilled first match must not hide a lower-ranked actual gap.
 const {bySettlement}=economicIndex(state);
 const candidates=[],candidateLimit=12;
 const compareCandidate=(a,b)=>(a.row.forecast?.firstShortage??Infinity)-(b.row.forecast?.firstShortage??Infinity)||b.crew-a.crew;
 const offer=candidate=>{
  if(candidates.length===candidateLimit&&compareCandidate(candidate,candidates.at(-1))>=0)return;
  candidates.push(candidate);candidates.sort(compareCandidate);
  if(candidates.length>candidateLimit)candidates.pop();
 };
 for(const {town,goods,workforce} of towns){
  const local=new Map();
  for(const site of bySettlement.get(town.id)??[]){
   if(site.lifecycle!=='established')continue;
   if(!local.has(site.definitionId))local.set(site.definitionId,[]);
   local.get(site.definitionId).push(site);
  }
  for(const row of goods.values()){
   if(!(row.shortage>0&&(row.domestic>0||row.objective>0||row.orderReserve>0))||
      (row.outputCapacity??0)*planningDays>=row.shortage)continue;
   for(const recipe of knownProducers.get(row.id)??[]){
    if(!knowledge.includes(recipe.knowledge))continue;
    for(const site of local.get(recipe.site)??[]){
     const crew=state.assignments[site.id]?.workers??0;
     if(!workforce.unassigned&&!crew)continue;
     const orders=(site.orders??[]).map((order,index)=>({order,index})).filter(({order})=>order.recipeId===recipe.id);
     if(orders.length){
      for(const {order,index} of orders){
       if(order.paused||order.regionalProgram&&industrialOrderBlocker(state,site))continue;
       if(site.batch?.orderIndex===index||site.batch)continue;
       offer({town,site,recipe,row,index,crew});
      }
     }else if(!site.batch&&!site.orders?.length&&(!site.recipeId||site.recipeId===recipe.id))offer({town,site,recipe,row,index:-1,crew});
    }
   }
  }
 }
 // Cap expensive inventory/storage checks after cheap eligibility filtering.
 // The shortlist is ordered by modeled urgency; this is advice, not exhaustive.
 for(const {site,recipe,row,town,index,crew} of candidates){
  const current=radius===undefined?null:index>=0?orderReport(state,site,index,radius):
   facilityReport(state,{...site,orders:undefined,recipeId:recipe.id},radius);
  if(['Paused','Complete','Stock target met','Waiting for current batch','Batch in progress'].includes(current?.status))continue;
  const reason=current?(index>=0?'Order check · ':'Recipe check · ')+current.status+
   (current.missing.length?' · '+current.missing.map(req=>req.label??req.goods.slice(0,2).map(name).join(' or ')).join(', '):''):
   !crew?'No crew assigned':'Known recipe · check local inputs and storage';
  decisions.push({kind:'production',town,site,recipe,id:row.id,day:row.forecast?.firstShortage??Infinity,
   title:'Production gap · '+town.name,detail:qty(row.id,row.shortage)+' '+name(row.id)+' still needed for recorded demand and stock targets. '+reason+'.',action:'Review recipe'});
  break;
 }
 if(!decisions.length){
  const free=towns.filter(row=>row.workforce.unassigned>0).sort((a,b)=>b.workforce.unassigned-a.workforce.unassigned)[0];
  if(free)decisions.push({kind:'free',town:free.town,title:'Available labour · '+free.town.name,
   detail:free.workforce.unassigned+' workers unassigned. Review local staffing if needed.',
   action:'Review workforce'});
 }
 return decisions;
}

export function supplyTown(rows){
 const priority=row=>row.constructionMissing>0?5:row.processingNext>row.available?4:
  row.blocked>0?3:row.shortage>0?2:row.stored>0?1:0;
 return rows.reduce((best,entry)=>!best||priority(entry.row)>priority(best.row)?entry:best,null)?.town.town.id;
}

export function nationalEconomyPanel({openTown,openSite,openRoute,openPage,openProduction,openIndustry=()=>openPage('industry'),submit}){
 const root=element('div',null,'logistics-panel national-economy-panel');
 const townSelect=element('select'),resourceSelect=element('select'),objectiveSelect=element('select');
 const filter=element('select');
 filter.append(new Option('All settlements','all'),new Option('Food outlook review','food'),new Option('Missing materials','materials'),new Option('Blocked unloads','blocked'),new Option('No receiving space','storage'),new Option('No carriers','carriers'),new Option('Understaffed','workers'),new Option('Sort by population','population'),new Option('Sort by food runway','runway'));
 const townsGrid=grid('Settlement comparison'),goodsGrid=grid('Resource balances'),detailGrid=grid('Resource activity by settlement');
 const compare=element('section',null,'logistics-card');
 const summary=element('dl',null,'logistics-overview');
 const detail=element('section',null,'logistics-card');
 const resource=element('section',null,'logistics-card');
 const advisories=element('section',null,'logistics-card');
 const decisionPanel=element('section',null,'national-decisions');
 const decisionRows=element('div',null,'national-decision-rows');
 decisionPanel.append(element('h3','Next decisions'),element('p','A short review of current records and forecasts. Nothing is changed automatically.','logistics-note'),decisionRows);
 let decisionSignature='';
 const controls=element('form',null,'logistics-card');
 const administration=element('details',null,'catalogue-group');
 administration.append(element('summary','Local administration'));
 const delegation=element('div',null,'logistics-panel');administration.append(delegation);
 let lastDelegation;
 const delegationDrafts=new Map();
 const workforce=element('dl',null,'national-economy-stats');
 const localWarnings=element('div',null,'logistics-cards');
 const evidence=element('details',null,'catalogue-group');
 const localGoods=element('details',null,'catalogue-group');
 const jobs=element('div',null,'national-economy-jobs');
 const options=element('div',null,'logistics-cards');
 const feedback=status('');
 const detailsLink=element('div',null,'geographic-actions');
 const recommendationList=element('div',null,'logistics-cards');
 const specialization=element('select');
 for(const profile of specializations.values())specialization.add(new Option(profile.name,profile.id));
 const foodDays=element('input');foodDays.type='number';foodDays.min=0;foodDays.max=foodObjective.max;foodDays.step=1;
 const goal=element('input');goal.type='number';goal.min=0;
 for(const def of goodOptions)objectiveSelect.add(new Option(def.name,def.id));
 const townPrevious=button('Previous',()=>{page--;paintComparison();});
 const townNext=button('Next',()=>{page++;paintComparison();});
 const townPage=status('');
 const itemPrevious=button('Previous',()=>{goodsPage--;paintGoods();});
 const itemNext=button('Next',()=>{goodsPage++;paintGoods();});
 const itemPage=status('');
 const resourcePrevious=button('Previous',()=>{resourcePage--;paintResource();});
 const resourceNext=button('Next',()=>{resourcePage++;paintResource();});
 const resourcePageLabel=status('');
 let state,world,report,lastPaint,selectedId,goodId='',page=0,goodsPage=0,resourcePage=0,snapshot=null;
 let activePlan,goalTown,resourceKey='',settlementKey='';
 const selected=()=>report?.byId.get(selectedId);

 function reviewPlans(resourceId){
  const plans=distributionPlans(state,world,{townId:selectedId,resourceId});
  snapshot={day:state.day,resourceId,plans:resourceId?plans.filter(plan=>(plan.id??plan.route?.resourceId)===resourceId):plans};
  paintAdvice();
 }
 const runPlans=button('Find supply options',()=>reviewPlans());
 const save=element('button','Save objectives','primary');save.type='submit';
 controls.append(element('h3','Settlement objectives'),element('p',
  'The designated role guides planning. Routes retain these reserves alongside seed and construction needs. Enter zero to clear a target.','logistics-note'),
  field('Designated specialization',specialization),field('Food reserve in days',foodDays),
  field('Stock objective good',objectiveSelect),field('Target quantity',goal),save,feedback);
 compare.append(summary,field('Filter settlements',filter),townsGrid.wrap,actions(townPrevious,townPage,townNext));
 localGoods.append(element('summary','Goods in this settlement'),goodsGrid.wrap,actions(itemPrevious,itemPage,itemNext));
 detail.append(field('Inspect settlement',townSelect),workforce,detailsLink,localWarnings,evidence,localGoods,jobs);
 resource.append(...title('Resource breakdown',field('Compare a resource',resourceSelect)),options,detailGrid.wrap,
  actions(resourcePrevious,resourcePageLabel,resourceNext));
 advisories.append(element('h3','Supply options'),runPlans,recommendationList);
 const navigate=element('nav',null,'geographic-actions');
 navigate.setAttribute('aria-label','National economy sections');
 for(const [label,section] of [['Settlements',detail],['Objectives',controls],['Supply options',advisories],['Resources',resource]]){
  const jump=button(label,()=>{
   section.scrollIntoView({block:'start'});
   section.querySelector('select,button')?.focus({preventScroll:true});
  });
  navigate.append(jump);
 }
 root.append(navigate,decisionPanel,compare,detail,controls,administration,advisories,resource);

 const selectTown=id=>{
  selectedId=id;townSelect.value=id;goodsPage=0;snapshot=null;recommendationList.replaceChildren();goalTown=null;paint();
 };
 const selectGood=id=>{
  if(goodId!==id&&snapshot?.resourceId){snapshot=null;paintAdvice();}
  goodId=id;resourceSelect.value=id;resourcePage=0;paintResource();
  resource.scrollIntoView({block:'nearest'});
 };
 townSelect.onchange=()=>selectTown(townSelect.value);
 filter.onchange=()=>{page=0;paintComparison();};
 resourceSelect.onchange=()=>selectGood(resourceSelect.value);
 objectiveSelect.onchange=()=>loadGoal();
 controls.onsubmit=event=>{
  event.preventDefault();
  if(submit({type:'set-economic-plan',townId:selectedId,specialization:specialization.value,
   foodDays:Number(foodDays.value),resourceId:objectiveSelect.value,amount:Number(goal.value)})){
   feedback.textContent='Objectives saved.';
   snapshot=null;
   paintAdvice();
  }
 };
 function loadGoal(){
  const id=objectiveSelect.value,unit=measurement(id);
  goal.step=10**-unit.precision;
  goal.value=selected()?.town.economicPlan?.goods[id]??0;
  goal.parentElement.firstChild.textContent='Target quantity in '+unit.unit;
 }
 function syncControls(town){
  if(goalTown===town.id&&activePlan===town.economicPlan)return;
  if(goalTown!==town.id){
   goalTown=town.id;
   objectiveSelect.value=stockObjectives[1].id;
   feedback.textContent='';
  }
  activePlan=town.economicPlan;
  specialization.value=town.economicPlan?.specialization??'generalist';
  foodDays.value=town.economicPlan?.foodDays??0;
  loadGoal();
 }
 function paintComparison(){
  const routes=routeCrews(state);
  const towns=report.towns.filter(t=>{
   switch(filter.value){
    case 'food':return foodPressure(t);
    case 'workers':return t.vacantJobs>0;
    case 'materials':return missingMaterials(t);
    case 'storage':return noStorage(routes.byDestination.get(t.town.id),state);
    case 'blocked':return routes.byDestination.get(t.town.id)?.some(r=>r.trip?.phase==='blocked');
    case 'carriers':return noCarriers(routes.byOrigin.get(t.town.id),state);
    default:return true;
   }
  });
  if(filter.value==='population')towns.sort((a,b)=>b.workforce.population-a.workforce.population);
  if(filter.value==='runway')towns.sort((a,b)=>(a.food.days??Infinity)-(b.food.days??Infinity));
  page=Math.min(page,Math.max(0,Math.ceil(towns.length/pageSize)-1));
  const start=page*pageSize;
  dataTable(townsGrid.table,['Settlement','Residents','Free / eligible','Actual role','Food days','Review'],towns.slice(start,start+pageSize)
   .map(({town,workforce,specialization,food,vacantJobs,jobs})=>[
    button(town.name,()=>selectTown(town.id)),workforce.population,workforce.unassigned+' / '+workforce.eligible,
    specialization.definition.name,format(food.days),
    filter.value==='materials'?name(missingMaterials({jobs}).id):
    filter.value==='storage'?'No space at dispatch':filter.value==='blocked'?'Unload blocked':filter.value==='carriers'?'No carriers':
    filter.value==='workers'?vacantJobs+' vacancies':
    food.meal?.shortfall?format(food.meal.shortfall)+' rations short':
    foodReview(food)?.priority===2?'Below reserve review level':
    Number.isFinite(food.forecast.firstShortage)?'Modeled gap · no new production':'—'
   ]));
  updatePages(townPrevious,townNext,townPage,page,towns.length);
 }
 function updatePages(previous,next,label,current,count){
  const start=current*pageSize;
  previous.disabled=!current;next.disabled=start+pageSize>=count;
  label.textContent=count?(start+1)+'–'+Math.min(start+pageSize,count)+' of '+count:'No matching entries';
  label.parentElement.hidden=count>0&&count<=pageSize;
 }
 function paintGoods(){
  const rows=[...selected().goods.values()].sort((a,b)=>Number(b.shortage>0)-Number(a.shortage>0)||name(a.id).localeCompare(name(b.id)));
  goodsPage=Math.min(goodsPage,Math.max(0,Math.ceil(rows.length/pageSize)-1));
  dataTable(goodsGrid.table,['Good','Local unreserved','Reserved','Inbound','Projected gap'],rows.slice(goodsPage*pageSize,(goodsPage+1)*pageSize)
   .map(row=>[button(name(row.id),()=>selectGood(row.id)),qty(row.id,row.available),qty(row.id,row.reserved),
    qty(row.id,row.inbound),row.shortage>0?qty(row.id,row.shortage):'—']));
  updatePages(itemPrevious,itemNext,itemPage,goodsPage,rows.length);
 }
 function paintWorkshopNeeds(id,town,add){
  // A short diagnostic sample; fundable/active orders get the first checks.
  const reviewLimit=12,candidates=[];
  let matching=0;
  for(const site of economicIndex(state).jobs.get(town.id)??[]){
   if(site.lifecycle!=='established')continue;
   const orders=site.orders??(site.recipeId?[site]:[]);
   for(const [index,order] of orders.entries()){
    const recipe=processingRecipes.get(order.recipeId);
    if(!recipe||!recipeInputGoods(recipe).includes(id))continue;
    matching++;
    const funded=Boolean(site.batch&&(!site.orders||site.batch.orderIndex===index));
    const rank=funded?0:order.paused?2:1;
    if(candidates.length===reviewLimit&&rank>=candidates.at(-1).rank)continue;
    candidates.push({site,index,recipe,funded,rank});
    candidates.sort((a,b)=>a.rank-b.rank);
    if(candidates.length>reviewLimit)candidates.pop();
   }
  }
  const diagnostics=[];
  for(const {site,index,recipe,funded} of candidates){
   const result=site.orders?orderReport(state,site,index,world.radius):facilityReport(state,site,world.radius);
   const missing=result.missing.filter(req=>req.goods.includes(id)||req.alternative?.goods.includes(id));
   const covered=['Ready for the next day','Complete','Stock target met','Waiting for current batch'].includes(result.status);
   const paused=result.status==='Paused'||result.status==='Industrial Development is paused';
   const rank=missing.length||!covered&&!paused&&!funded?0:funded?1:2;
   diagnostics.push({site,index,recipe,result,missing,funded,rank});
  }
  diagnostics.sort((a,b)=>a.rank-b.rank);
  for(const {site,index,recipe,result,missing,funded} of diagnostics.slice(0,3)){
   const line=actions(control('workshop:'+site.id,site.name,()=>openSite(economicIndex(state).holders.get(site.id)??site)),
    element('span',recipe.name+' · '+(funded?'Inputs already paid · ':'')+result.status,'logistics-note'));
   if(missing.length)line.append(catalogueMaterials(missing));
   add('workshop:'+site.id+':'+index,line);
  }
  if(matching>3)add('workshop-more',element('p','Showing a bounded workshop review. Open Industry for all orders.','logistics-note'));
 }
 let trendOpen=false,ledgerOpen=false,resourceIdentity='',resourcePointer=false;
 // Keep the same action and summary nodes while their meaning is unchanged.
 // If a quantity changes elsewhere, the player can still finish a click or
 // tab through the controls on a running campaign.
 function syncResourceSections(sections,identity){
  if(resourceIdentity!==identity){options.replaceChildren();resourceIdentity=identity;}
  const active=options.contains(document.activeElement)?document.activeElement:null;
  const activeSection=active?.closest('[data-resource-section]')?.dataset.resourceSection;
  const activeKey=active?.dataset.resourceControl??active?.dataset.catalogueRef;
  const old=new Map([...options.children].map(node=>[node.dataset.resourceSection,node]));
  const desired=new Set(sections.map(([key])=>key));
  for(const [key,node] of old)if(!desired.has(key)){node.remove();old.delete(key);}
  let previous=null;
  for(const [key,fresh] of sections){
   fresh.dataset.resourceSection=key;
   const existing=old.get(key);
   let node=fresh;
   if(existing){
    old.delete(key);
    if(existing.tagName==='DETAILS'&&fresh.tagName==='DETAILS'){
     // Summary remains the same real focusable element across live updates.
     existing.hidden=fresh.hidden;existing.ontoggle=fresh.ontoggle;
     const body=[...existing.children].slice(1),nextBody=[...fresh.children].slice(1);
     if(body.length!==nextBody.length||body.some((part,i)=>!part.isEqualNode(nextBody[i]))){
      for(const part of body)part.remove();existing.append(...nextBody);
     }
     node=existing;
    }else if(existing.isEqualNode(fresh)||key==='heading'&&existing.textContent===fresh.textContent){
     node=existing;
     const oldButtons=existing.querySelectorAll('button'),newButtons=fresh.querySelectorAll('button');
     oldButtons.forEach((control,i)=>{if(newButtons[i]?.onclick)control.onclick=newButtons[i].onclick;});
    }else existing.remove();
   }
   const before=previous?previous.nextElementSibling:options.firstElementChild;
   if(node!==before)options.insertBefore(node,before);
   previous=node;
  }
  for(const node of old.values())node.remove();
  if(active&&document.activeElement!==active&&activeSection){
   const section=[...options.children].find(node=>node.dataset.resourceSection===activeSection);
   const controls=[...(section?.querySelectorAll('button,summary,[tabindex]')??[])];
   if(section?.matches('button,summary,[tabindex]'))controls.unshift(section);
   const replacement=controls.find(control=>activeKey&&(control.dataset.resourceControl??control.dataset.catalogueRef)===activeKey);
   (replacement??controls[0]??resourceSelect).focus({preventScroll:true});
  }
 }
 options.addEventListener('pointerdown',()=>{
  resourcePointer=true;
  const release=()=>{
   window.removeEventListener('pointerup',release,true);window.removeEventListener('pointercancel',release,true);
   resourcePointer=false;
   setTimeout(()=>{if(root.isConnected&&selected())paintResource();},0);
  };
  window.addEventListener('pointerup',release,true);window.addEventListener('pointercancel',release,true);
 });
 const control=(key,label,callback)=>{const node=button(label,callback);node.dataset.resourceControl=key;return node;};
 function paintResource(){
  const id=goodId,rows=report.resources.get(id)??[];
  detailGrid.wrap.hidden=!rows.length;
  resourcePage=Math.min(resourcePage,Math.max(0,Math.ceil(rows.length/pageSize)-1));
  const compactNumber=new Intl.NumberFormat(undefined,{maximumSignificantDigits:5});
  const tableNumber=value=>value==null?'—':compactNumber.format(value);
  dataTable(detailGrid.table,['Settlement','Produced','Used','Received','Sent','Local unreserved'],rows.slice(resourcePage*pageSize,(resourcePage+1)*pageSize)
   .map(({town,row})=>[button(town.town.name,()=>selectTown(town.town.id)),tableNumber(row.history.production),tableNumber(row.history.consumption),
    tableNumber(row.history.imported),tableNumber(row.history.exported),tableNumber(row.available)]));
  if(id)detailGrid.table.prepend(element('caption','Quantities in '+measurement(id).unit+' · flows per observed day (up to 30)'));
  updatePages(resourcePrevious,resourceNext,resourcePageLabel,resourcePage,rows.length);
  const item=selected().goods.get(id),{town,observedDays}=selected();
  const identity=town.id+'|'+id;
  if(resourcePointer&&identity===resourceIdentity)return;
  if(!id){syncResourceSections([],identity);return;}
  if(identity===resourceIdentity){
   trendOpen=options.querySelector('[data-resource-section=trend]')?.open??trendOpen;
   ledgerOpen=options.querySelector('[data-resource-section=technical]')?.open??ledgerOpen;
  }
  const sections=[],add=(key,node)=>sections.push([key,node]);
  const unreserved=rows.reduce((total,{row})=>total+row.available,0);
  const loaded=rows.reduce((total,{row})=>total+row.outbound,0);
  const heading=actions(catalogueLink(id,null,'good'),element('strong',town.name));
  if(identity===resourceIdentity){const previous=options.querySelector('[data-resource-section="heading"] .content-icon');if(previous)heading.prepend(previous.cloneNode(true));else heading.prepend(contentIcon(registry.definitions.get(id)??{id}));}
  else heading.prepend(contentIcon(registry.definitions.get(id)??{id}));
  add('heading',heading);
  add('national',element('p',qty(id,unreserved)+' unreserved across town stores · '+qty(id,loaded)+' loaded for domestic delivery','logistics-note'));
  add('actions',actions(control('proposals','Review supply proposals',()=>{
   reviewPlans(id);advisories.scrollIntoView({block:'start'});runPlans.focus({preventScroll:true});
  }),control('storage','Storage',()=>openTown(selected().town,'storage')),control('workforce','Workforce',()=>openTown(selected().town,'workforce')),
   control('industry','Industry',()=>openIndustry(selected().town)),control('routes','Routes',()=>openTown(selected().town,'supply'))));
  if(!item){
   add('empty',status('No local stock or recorded activity for this good.'));
  }else{
   const stock=element('dl',null,'logistics-overview resource-stock-metrics');
   metricTiles(stock,[['Stored',qty(id,item.stored)],['Inventory holds',qty(id,item.reserved)],['Local unreserved',qty(id,item.available)],['Candidate surplus',qty(id,item.exportable)]]);
   [...stock.children].forEach((tile,i)=>tile.dataset.stockTone=['stored','reserved','unreserved','surplus'][i]);
   add('stock',stock);
   const bar=element('progress',null,'resource-stock-bar');bar.max=item.stored||1;bar.value=item.available;
   bar.setAttribute('aria-label','Unreserved share of local stored stock');add('stock-bar',bar);
   add('stock-note',element('p','Unreserved stock may still be needed by local jobs, seed, households or reserve targets. Candidate surplus remains subject to loading and transport checks.','logistics-note'));
   if(item.objective>0){
    const missing=Math.max(0,item.objective-item.available);
    const target=element('p','Stock target · '+qty(id,item.objective)+' · '+(missing>0?qty(id,missing)+' below target now (incoming excluded)':'met by local unreserved stock'),'resource-objective');
    target.dataset.attention=String(missing>0);add('stock-target',target);
   }
  }
  const materialJobs=selected().jobs.filter(job=>job.kind==='materials'&&(job.id===id||job.alternates?.some(option=>option.id===id))).slice(0,3);
  for(const job of materialJobs){
   const required=job.alternates?.find(option=>option.id===id)?.amount??job.amount;
   const line=element('div',null,'resource-material-review');
   line.append(status('Construction · '+job.site.name+' · '+qty(id,required)+' '+name(id)+(job.id!==id?' as a compatible alternative.':' needed.')),
    control('site:'+job.site.id,job.site.name,()=>job.site.id.startsWith('housing:')?openTown(selected().town,'housing'):openSite(economicIndex(state).holders.get(job.site.id)??job.site)));
   const alternatives=(job.alternates??[]).filter(option=>option.id!==id);
   if(alternatives.length){
    const links=actions(element('span','Compatible choices:','logistics-note'));
    for(const option of alternatives)links.append(control('alternative:'+option.id,name(option.id)+' · '+qty(option.id,option.amount),()=>root.focusResource(option.id,town.id)));
    line.append(links);
   }
   add('material:'+job.site.id+':'+job.id,line);
  }
  paintWorkshopNeeds(id,town,add);
  if(!item){syncResourceSections(sections,identity);return;}
  add('cargo',element('p','Estimated usable inbound '+qty(id,item.inbound)+' · at risk '+qty(id,item.inboundAtRisk??0)+' · blocked '+qty(id,item.blocked)+' · recalled '+qty(id,item.recall),'logistics-note'));
  add('observed',element('p',observedDays?'Observed over '+observedDays+' days · made '+daily(id,item.history.production)+' · used '+daily(id,item.history.consumption):'Awaiting first completed day.','logistics-note'));
  for(const route of routeCrews(state).byDestination.get(town.id)??[]){
   if(route.resourceId===id&&route.trip?.phase==='blocked')
    add('route:'+route.id,control('route:'+route.id,'Inspect blocked delivery',()=>openRoute(routeCrews(state).byId.get(route.id)??route)));
  }
  if(Number.isFinite(item.forecast.firstShortage))
   add('forecast',status('Modeled gap in '+item.forecast.firstShortage+' days at estimated use of '+daily(id,item.projectedUse)+'. No new production included.'));
  const trend=element('details',null,'catalogue-group');
  trend.append(element('summary','Recent daily production and use'));
  const showTrend=node=>{
   if(!node.open||node.children.length>1)return;
   const span=Math.min(7,observedDays),first=state.day-span+1;
   const days=Array.from({length:span},()=>({production:0,consumption:0}));
   for(const row of economicDays(state.economicHistory,state.playerId,first,state.day))
    if(row.town===town.id&&row.id===id&&Object.hasOwn(days[row.day-first],row.category))days[row.day-first][row.category]+=row.amount;
   const peak=Math.max(1,...days.flatMap(day=>Object.values(day)));
   days.forEach(({production,consumption},i)=>{
    const line=actions(element('span','Day '+(first+i)));
    for(const [label,value,color] of [['Made',production,'var(--success,#79b59b)'],['Used',consumption,'var(--warning,#d6a463)']]){
     const meter=element('progress',null,'resource-trend-bar');meter.max=peak;meter.value=value;meter.style.accentColor=color;
     meter.setAttribute('aria-label',label);line.append(meter,element('span',label+' '+qty(id,value)));
    }
    node.append(line);
   });
  };
  trend.hidden=!observedDays;trend.open=trendOpen;showTrend(trend);
  trend.ontoggle=event=>{const node=event.currentTarget;if(node.isConnected){trendOpen=node.open;showTrend(node);}};
  const technical=element('details',null,'catalogue-group');
  technical.open=ledgerOpen;technical.append(element('summary','Technical ledger'));
  const showLedger=node=>{
   if(!node.open||node.children.length>1)return;
   const ledger=element('dl',null,'national-economy-stats');
   stats(ledger,[['Local stores · stored / unreserved',qty(id,item.stored)+' / '+qty(id,item.available)],
    ['Inventory holds',qty(id,item.reserved)],['Field stock awaiting delivery',qty(id,item.field)],['Of which committed to a field haul',qty(id,item.fieldCommitted)],
    ['Committed to queued construction',qty(id,item.constructionCommitted)],['Still needed for construction',qty(id,item.constructionMissing)],
    ['Already used by active batches · fixed inputs',qty(id,item.batchInputs)],
    ['Planned workshop input · 30-day average',daily(id,item.processingPerDay)],['Planned output / staffed capacity',daily(id,item.outputCapacity)],['Measured stock losses',daily(id,item.history.loss)],
    ...(item.domestic?[['Unequipped households · optional goods',qty(id,item.domestic)]]:[]),
    ...(item.orderReserve?[['Protected by production orders',qty(id,item.orderReserve)]]:[]),
    ...(item.routeReserve?[['Route reserve',qty(id,item.routeReserve)]]:[]),
    ['Seed reserve',qty(id,item.seed)],['Stock objective',qty(id,item.objective)],['Candidate exportable stock',qty(id,item.exportable)],
    ['Projected usable inbound',qty(id,item.inbound)],
    ...(item.inboundAtRisk>0?[['Likely to spoil before arrival',qty(id,item.inboundAtRisk)]]:[]),
    ['Waiting to unload here',qty(id,item.blocked)],
    ['Loaded toward other towns',qty(id,item.outbound)],['Recalled to this town',qty(id,item.recall)],
    ['Modeled gap within 30 days at current use',Number.isFinite(item.forecast.firstShortage)?'In '+item.forecast.firstShortage+' days':'No gap in this scenario']]);
   node.append(ledger);
  };
  showLedger(technical);
  technical.ontoggle=event=>{const node=event.currentTarget;if(node.isConnected){ledgerOpen=node.open;showLedger(node);}};
  add('trend',trend);add('technical',technical);
  add('scenario-note',element('p','30-day scenario uses local unreserved stock, estimated usable arrivals and estimated demand. Future production is excluded. Received and sent may include domestic or foreign transfers.','logistics-note'));
  syncResourceSections(sections,identity);
 }
 function paintAdvice(){
  recommendationList.replaceChildren();
  if(!snapshot)return;
  recommendationList.append(element('p',(snapshot.resourceId?name(snapshot.resourceId)+' · ':'')+'Options assessed on campaign day '+snapshot.day+'.','logistics-note'));
  if(!snapshot.plans.length)recommendationList.append(status('No proposal found for the current targets.'));
  for(const plan of snapshot.plans){
   const card=element('article',null,'logistics-card');
   if(plan.cargo){
    const label=plan.kind==='adjust-route'?'Approve route adjustment':'Approve supply route';
    card.append(element('h4',plan.origin.name+' → '+plan.destination.name+' · '+name(plan.id)),
     element('p',qty(plan.id,plan.load)+' per trip · '+plan.workers+' carriers · '+plan.days+' days one way'),
     element('p','At most '+daily(plan.id,plan.rate)+' round-trip average. Target '+qty(plan.id,plan.cargo.stockTarget)+
      ' at destination. First delivery in about '+plan.firstDeliveryDay+' days if dispatched on schedule.'+
      (plan.missedMeals?' This is after the first projected meal shortage.':''),'logistics-note'),
     actions(button(label,()=>{
      if(submit({type:'approve-distribution-plan',townId:plan.destination.id,resourceId:plan.id,
       originId:plan.origin.id,routeId:plan.cargo.id,expected:plan.cargo})){
       snapshot=null;paintAdvice();recommendationList.append(status('Supply route saved.'));
      }
     },'primary')));
   }else if(plan.route){
    card.append(element('h4',name(plan.route.resourceId)+' · '+plan.reason),actions(button('Inspect route',()=>openRoute(plan.route))));
   }else{
    const descriptions={crew:'Free carriers at '+plan.town.name,storage:'Make compatible storage space at '+plan.town.name,
     source:'Find a source or free export stock for '+name(plan.id),food:'Add another food source or arrange deliveries'};
    card.append(element('h4',descriptions[plan.kind]));
    if(plan.kind==='food'&&plan.shortage!==null)card.append(element('p',
     'A meal shortage is projected in '+plan.shortage+(plan.shortage===1?' day.':' days.')+
     ' Find food that can arrive before then or restore a nearby source.','logistics-note'));
    card.append(actions(button(plan.kind==='crew'?'Workforce':plan.kind==='storage'?'Storage':'Development',
     ()=>plan.kind==='crew'?openTown(plan.town,'workforce'):plan.kind==='storage'?openTown(plan.town,'storage'):openPage('development'))));
   }
   recommendationList.append(card);
  }
 }
 function paintDelegation(town){
  const canAdmin=state.nations.find(n=>n.id===state.playerId)?.knowledge.includes('charters');
  const current=town.administration,canHouse=canAdmin&&publicWorksAuthority(state,town);
  if(lastDelegation?.town===town.id&&lastDelegation.policy===current&&lastDelegation.canAdmin===canAdmin&&lastDelegation.canHouse===canHouse)return;
  lastDelegation={town:town.id,policy:current,canAdmin,canHouse};
  if(!canAdmin){
   delegation.replaceChildren(catalogueLink('charters','Research Town charters to delegate local decisions','knowledge'));
   return;
  }
  const draft=delegationDrafts.get(town.id)??{baseline:authorityFingerprint(current),policy:{
   roles:[...(current?.roles??[])],keepFree:current?.keepFree??4,carriers:current?.carriers??2,
   priority:current?.priority??'food',housingTarget:current?.housingTarget??Math.min(Number.MAX_SAFE_INTEGER,Math.max(1,town.housing+12))
  }};
  const form=element('form',null,'logistics-panel'),fields=new Map();
  for(const [id,title] of responsibilities){
   const box=element('input');box.type='checkbox';box.checked=draft.policy.roles.includes(id);
   box.disabled=id==='housing'&&!canHouse&&!box.checked;
   const label=element('label',id==='housing'&&!canHouse?title+' (requires staffed Public Works)':title);
   label.prepend(box);form.append(label);fields.set(id,box);
  }
  const capacity=(value,max)=>{
   const input=element('input');input.type='number';input.min=0;input.max=max;input.step=1;input.value=value;
   return input;
  };
  const free=capacity(draft.policy.keepFree,100),carriers=capacity(draft.policy.carriers,12);
  const beds=capacity(draft.policy.housingTarget,Number.MAX_SAFE_INTEGER);
  beds.min=1; beds.required=true;
  const housingField=field('Target shelter places',beds);
  const priority=element('select');
  for(const [id,label] of [['food','Food security'],['building','Construction'],['workforce','Existing workplaces']])
   priority.add(new Option(label,id,false,draft.policy.priority===id));
  const save=element('button','Save authority');save.type='submit';
  const note=status('');note.setAttribute('role','status');
  const retain=button('Keep draft with updated authority',()=>{
   draft.baseline=authorityFingerprint(current);delegationDrafts.set(town.id,draft);syncFeedback();
  });
  const redraw=()=>{lastDelegation=null;paintDelegation(selected()?.town??town);};
  const discard=button('Discard draft',()=>{delegationDrafts.delete(town.id);redraw();});
  const submitPolicy=policy=>{
   if(submit({type:'set-administration',townId:town.id,policy})===true){
    delegationDrafts.delete(town.id);redraw();
   }
  };
  const end=button('End delegation',()=>submitPolicy(null));
  const syncFeedback=()=>{
   const review=delegationDraftReview(current,draft,canHouse),dirty=delegationDrafts.has(town.id);
   housingField.hidden=!fields.get('housing').checked;
   beds.disabled=housingField.hidden;
   fields.get('housing').disabled=!canHouse&&!fields.get('housing').checked;
   retain.hidden=!review.changed;discard.hidden=!dirty;
   save.disabled=review.blocked;end.disabled=review.changed;
   const roleNames=new Map(responsibilities);
   const saved=current?((current.roles.map(role=>roleNames.get(role)??role).join(', ')||'No duties')+' · '+current.keepFree+' kept free · '+current.carriers+' carriers · '+current.priority+' priority'+(current.housingTarget?' · '+current.housingTarget+' shelter places':'')):'No saved local delegation';
   note.textContent=review.changed?
    'Saved authority changed since this draft began. Current authorization: '+saved+'. Keep the draft against these settings or discard it before saving.':
    review.housingBlocked?'Staff Public Works before enabling housing or raising its target. You can lower or remove an existing housing target now.':
    !canHouse&&current?.roles.includes('housing')?'Housing authority is unavailable. No new delegated housing can begin; existing paid work follows its normal obligations.':
    dirty?'Unsaved authority changes. Save applies these settings.':'Showing saved authority.';
  };
  const read=()=>{
   draft.policy={roles:[...fields].filter(([,box])=>box.checked).map(([id])=>id),
    keepFree:Number(free.value),carriers:Number(carriers.value),priority:priority.value,housingTarget:Number(beds.value)};
   delegationDrafts.set(town.id,draft);syncFeedback();
  };
  form.addEventListener('input',read);
  form.addEventListener('change',read);
  form.append(field('Keep workers unassigned',free),field('Carrier limit per approved route',carriers),
   field('First priority',priority),housingField,note,actions(save,retain,discard,end));
  form.onsubmit=event=>{
   event.preventDefault();
   read();
   if(delegationDraftReview(current,draft,canHouse).blocked)return;
   const {housingTarget,...policy}=draft.policy;
   submitPolicy({...policy,...(policy.roles.includes('housing')?{housingTarget}:{})});
  };
  syncFeedback();
  delegation.replaceChildren(element('p','Review every 12 days at ordinary scale. Supply needs permission at both towns, uses the lower carrier limit, and protects the shipping town’s free workers. Linked workshop orders follow local stock targets until unlinked; deleting a target stops future batches. Existing routes and equipment targets stay in place when authority ends.','logistics-note'),form);
 }
 function paintDecisions(){
  const rows=nextEconomicDecisions(report,state,world.radius);
  const signature=JSON.stringify(rows.map(row=>[row.kind,row.town.id,row.id,row.title,row.route?.id,row.site?.id,row.recipe?.id,row.detail]));
  if(signature===decisionSignature)return;
  decisionSignature=signature;
  const focus=decisionRows.contains(document.activeElement)?document.activeElement.dataset.decision:null;
  decisionRows.replaceChildren();
  if(!rows.length){decisionRows.append(status('No immediate action found in this review. Check settlement and market details for other needs.'));return;}
  for(const row of rows){
   const line=element('div',null,'national-decision');
   line.dataset.kind=row.kind;if(row.tone)line.dataset.tone=row.tone;
   const copy=element('div');copy.append(element('strong',row.title),element('p',row.detail,'logistics-note'));
   const control=button(row.action,()=>{
    if(row.kind==='food'){
     selectTown(row.town.id);runPlans.click();advisories.scrollIntoView({block:'start'});runPlans.focus({preventScroll:true});
    }else if(row.route)openRoute(row.route);
    else if(row.kind==='materials')root.focusResource(row.id,row.town.id);
    else if(row.kind==='production')openProduction(row.town,row.recipe,row.site);
    else openTown(row.town,'workforce');
   });
   control.dataset.decision=row.kind;
   line.append(copy,control);decisionRows.append(line);
   if(focus===row.kind)control.focus({preventScroll:true});
  }
 }
 function paint(){
  if(!selected())return;
  paintDecisions();
  const {town,workforce:people,housing,food,specialization:role,vacantJobs}=selected();
  const current=immigrationOutlook(state,world);
  metricTiles(summary,[['Settlements',report.towns.length],['Residents',report.towns.reduce((sum,t)=>sum+t.workforce.population,0)],
   ['Food needs',report.towns.filter(row=>(foodReview(row.food)?.priority??0)>=2).length],['Modeled gaps',report.towns.filter(row=>foodReview(row.food)?.priority===1).length]]);
  paintComparison();paintGoods();paintResource();syncControls(town);paintDelegation(town);
  stats(workforce,[['Recognized rank',town.rank],['Designated / actual role',specializations.get(role.designated).name+' / '+role.definition.name],
   ['Population / eligible workforce',people.population+' / '+people.eligible],['Free / assigned workers',people.unassigned+' / '+people.assigned],
   ['Workers needed at understaffed sites',vacantJobs],['Housing places open / unhoused',housing.available+' / '+housing.unhoused],
   ['Local food / daily demand',format(food.rations)+' / '+format(food.demand)+' rations'],
   ['Measured food deliveries',food.flow?format(food.flow.delivered)+' rations / day':'—'],
   ['Current food reserve',food.days===null?'—':displayFoodDays(food.days)],
   ['Measured pantry change',food.trend===null?'—':format(food.trend)+' rations / day'],
   ['Shortage with confirmed loads only',food.forecast.firstShortage?'In '+food.forecast.firstShortage+' days':'No gap in '+planningDays+' days'],
   ['Potential net farm and workshop food',format(food.capacity)+' rations / day'],
   ['Food headroom for arrivals',food.immigrationRoom+' people at the minimum pantry reserve'],
   ...(current?.policy.townId===town.id?[
    ['Next immigration review', current.canWelcomePeople+' people · '+current.canWelcomeWorkers+' eligible workers'],
    ['Immigration',current.status]]:[])]);
  detailsLink.replaceChildren(button('Storage',()=>openTown(town,'storage')),button('Housing',()=>openTown(town,'housing')),
   button('Workforce',()=>openTown(town,'workforce')),button('Supply routes',()=>openTown(town,'supply')));
  const {cropsUnderway,usages,blocked}=selected();
  const full=usages.filter(entry=>entry.massKg>=(entry.capacity.massKg??Infinity)*.95||entry.volumeM3>=(entry.capacity.volumeM3??Infinity)*.95);
  localWarnings.replaceChildren();
  if(food.meal?.shortfall>0)localWarnings.append(status(format(food.meal.shortfall)+' rations short at the last meal.'));
  if(housing.unhoused)localWarnings.append(actions(element('span',housing.unhoused+' residents need housing.','logistics-note'),
   button('Review housing',()=>openTown(town,'housing'))));
  let nearestExpiry=Infinity;
  for(const inventory of selected().network)for(const rows of Object.values(inventory.ages??{}))
   for(const row of rows)nearestExpiry=Math.min(nearestExpiry,row.expiry);
  if(nearestExpiry-state.day<=3)localWarnings.append(actions(
   element('span','Some local food reaches its storage limit within three days.','logistics-note'),
   catalogueLink('cellar','See Food Cellar','place'),button('Review workshops',()=>openPage('build-workshops'))
  ));
  if(full.length)localWarnings.append(actions(element('span',full.length+' local stores are nearly full.','logistics-note'),
   button('Inspect storage',()=>openTown(town,'storage'))));
  if(blocked.length)localWarnings.append(actions(element('span',blocked.length+' outbound shipments are waiting to unload. Check receiving capacity.','logistics-note'),
   button('Inspect shipment',()=>openRoute(blocked[0]))));
  for(const crop of cropsUnderway.slice(0,3)){
   localWarnings.append(actions(element('span',qty(crop.crop.harvestGood,crop.remaining)+' '+crop.crop.name+
    (crop.maturity===null?' · still sowing':crop.maturity?' · first harvest window in '+crop.maturity+' days':' · ready to harvest'),'logistics-note'),
    button(crop.site.name,()=>openSite(crop.site))));
  }
  const profile=specializations.get(role.designated==='generalist'?role.actual:role.designated);
  evidence.replaceChildren(element('summary','Role evidence and development'),element('p',profile.description,'logistics-note'),
   ...[...role.evidence].map(([id,row])=>element('p',specializations.get(id).name+' · '+row.workers+' workers · '+
    row.active+' recently active facilities or routes · '+row.infrastructure+' established facilities','logistics-note')),
   actions(...profile.sites.map(id=>catalogueLink(id,null,'place')),...profile.technology.map(id=>catalogueLink(id,null,'knowledge'))));
  const pending=selected().jobs.slice(0,5);
  jobs.replaceChildren(...pending.map(job=>actions(button(job.site.name,()=>job.site.id.startsWith('housing:')?
   openTown(town,'housing'):openSite(job.site)),element('span',job.kind==='staff'?
   job.shortage+' workers needed':qty(job.id,job.amount)+' '+name(job.id)+' needed','logistics-note'))));
 }
 root.update=(next,environment)=>{
  if(lastPaint===next)return;
  state=next;world=environment;lastPaint=next;report=assessNation(state,world);
  const settlements=report.towns.map(({town})=>town);
  if(!report.byId.has(selectedId))selectedId=settlements[0]?.id;
  const nextTowns=JSON.stringify(settlements.map(town=>[town.id,town.name]));
  if(nextTowns!==settlementKey){
   settlementKey=nextTowns;townSelect.replaceChildren(...settlements.map(town=>new Option(town.name,town.id)));
  }
  townSelect.value=selectedId;
  const ids=[...new Set([...report.resources.keys(),...(goodId?[goodId]:[])])].sort((a,b)=>name(a).localeCompare(name(b)));
  if(ids.join('|')!==resourceKey||!resourceSelect.options.length){
   resourceKey=ids.join('|');
   resourceSelect.replaceChildren(new Option('Choose a good',''),...ids.map(id=>new Option(name(id),id)));
   resourceSelect.value=goodId;
  }
  paint();
 };
 root.reset=()=>{
  trendOpen=ledgerOpen=resourcePointer=false;resourceIdentity='';options.replaceChildren();lastPaint=null;selectedId=null;goodId='';snapshot=null;goalTown=null;decisionSignature='';decisionRows.replaceChildren();
  page=goodsPage=resourcePage=0;filter.value='all';resourceSelect.value='';
  recommendationList.replaceChildren();
  delegationDrafts.clear();lastDelegation=null;delegation.replaceChildren();
 };
 root.focusObjectives=(townId,resourceId)=>{
  if(!report?.byId.has(townId))return;
  selectTown(townId);
  objectiveSelect.value=resourceId;
  if(!objectiveSelect.value)objectiveSelect.selectedIndex=0;
  loadGoal();
  controls.scrollIntoView({block:'start'});
  goal.focus({preventScroll:true});
 };
 root.focusResource=(id,townId)=>{
  if(!report?.towns.length)return;
  const target=townId??supplyTown(report.resources.get(id)??[]);
  if(report.byId.has(target)&&target!==selectedId)selectTown(target);
  if(![...resourceSelect.options].some(option=>option.value===id))resourceSelect.add(new Option(name(id),id));
  selectGood(id);
  resource.scrollIntoView({block:'start'});
  resourceSelect.focus({preventScroll:true});
 };
 root.focusSupply=townId=>{
  if(!report?.byId.has(townId))return;
  selectTown(townId);runPlans.click();
  advisories.scrollIntoView({block:'start'});
  runPlans.focus({preventScroll:true});
 };
 return root;
}
