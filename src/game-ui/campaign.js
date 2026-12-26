import {commerceWorkspace,commercePages} from './commerce.js';
import {industryPanel} from "./industry.js";
import {campaignGamebar} from './gamebar.js';
import {nationalEconomyPanel} from './national-economy.js';
import {syncButtonSelect} from './button-select.js';
import {rivalCount} from '../simulation/rivals.js';
import {visibleCampaign} from './contacts.js';
import {bindCouncil} from "./council.js";
import {settlementTrendsPanel} from './settlement-trends.js';
import {foodCrisisMonitor} from '../simulation/food-security.js';
import {foodAlertPanel} from './food-alert.js';
import {capitalOutlookSummary,settlementOutlook,settlementOutlookPanel} from './settlement-outlook.js';
import {createProvisioningOutlook} from './provisioning-outlook.js';
import {nationalEconomy} from '../simulation/economy.js';
import {nationalPanels} from './economy.js';
import {cargoByGood,logisticsPanel} from './logistics.js';
import {stats as renderStats,readPreference,savePreference} from './ui.js';
import {addHelpTip} from './help-tooltip.js';
import {lakeAt} from '../world/hydrology.js';
import {advanceCampaign,command,totals} from '../simulation/engine.js';
import {Clock,calendar,daysPerMonth,preferredDayDuration} from '../simulation/clock.js';
import {SimulationWorker} from '../simulation/worker-host.js';
import {workerWorldInput} from '../projects/worker-world.js';
import {claim,settlementPosition} from '../simulation/foundation.js';

const $=id=>document.getElementById(id);
const format=value=>value.toLocaleString(undefined,{maximumFractionDigits:2});
const populationMonth=day=>Math.floor(day/daysPerMonth);
const pacingPreferenceKey='world-sim-day-pacing';
const savedPacing=()=>preferredDayDuration(readPreference(pacingPreferenceKey)?.millisecondsPerDay,null);
function date(day){
 const d=calendar(day);
 return 'Day '+d.day+' · Month '+d.month+' · Year '+d.year;
}
export class Campaign {
 constructor(api){
  this.api=api;
  this.gamebar=campaignGamebar($('gamebar-stats'),$('gamebar-tooltip'),id=>api.layout.openPage(id),town=>{if(api.layout.mobile())api.layout.collapse();api.selectSettlement(town,'storage');});
  const trendsHost=$('settlement-trends-page');
  this.updateTrends=settlementTrendsPanel(trendsHost);
  new MutationObserver(()=>{if(!trendsHost.hidden)this.updateTrends(this.state);})
   .observe(trendsHost,{attributes:true,attributeFilter:['hidden']});
  const logisticsHost=$('national-logistics');
  const openSettlement=(town,tab)=>{
   if(api.layout.mobile())api.layout.collapse();
   api.selectSettlement(town,tab);
  };
  this.foodAlert=foodAlertPanel(openSettlement);
  this.industry=industryPanel($('industry-page'),input=>this.economic(input),site=>api.selectFacility(site),id=>api.layout.openPage(id));
  new MutationObserver(()=>this.refreshNationalPlanning()).observe($('industry-page'),{attributes:true,attributeFilter:['hidden']});
  const economyHost=$('national-economy-page');
  this.nationalPlanning=nationalEconomyPanel({
   openTown:openSettlement,
   openSite:site=>{if(api.layout.mobile())api.layout.collapse();api.selectFacility(site);},
   openRoute:route=>{api.layout.openPage('logistics');this.refreshLogistics();this.logistics.focusRoute(route.id);},
   openProduction:(town,recipe,site)=>{if(api.layout.openPage('industry')!==false)this.industry.focusRecipe(this.state,this.record.world.radius,town.id,recipe.id,site.id);},
   openPage:id=>api.layout.openPage(id),
   submit:input=>this.economic(input)
  });
  economyHost.append(this.nationalPlanning);
  new MutationObserver(()=>this.refreshNationalPlanning()).observe(economyHost,{attributes:true,attributeFilter:['hidden']});
  const openOutlookAction=(action,town)=>{
   if(action.type==='site'){
    const site=this.state.facilities.find(site=>site.id===action.id);
    if(site){if(api.layout.mobile())api.layout.collapse();api.selectFacility(site);}
   }else if(action.type==='inventory'||action.type==='workforce'||action.type==='population'||action.type==='housing'){
    openSettlement(town,action.type==='inventory'?'storage':action.type);
   }else if(action.type==='research'&&action.id&&api.openResearch?.(action.id))return;
   else api.layout.openPage(action.type==='build'?'development':action.type);
  };
  this.outlook=settlementOutlookPanel(openOutlookAction);
  this.outlookSummary=capitalOutlookSummary(openOutlookAction,()=>api.layout.openPage('capital-outlook'));
  $('capital-outlook').append(this.outlook.root);
  $('capital-summary').append(this.outlookSummary.root);
  this.provisioning=createProvisioningOutlook(()=>{
   this.provisioningTimer??=setTimeout(()=>{
    this.provisioningTimer=null;
    this.refreshOutlook();
   },25);
  });
  this.refreshCouncil=bindCouncil(this);
  this.commerce=commerceWorkspace({
   host:id=>$(id+'-page'),
   open:id=>api.layout.openPage(id),
   negotiate:(key,from,to)=>{
    api.layout.openPage('barter');
    this.refreshCouncil.openPartner(key,from,to);
   },
   submit:input=>this.economic(input)
  });
  const commerceObserver=new MutationObserver(()=>this.refreshCommerce());
  for(const id of commercePages)commerceObserver.observe($(id+'-page'),{attributes:true,attributeFilter:['hidden']});
  const refresh=()=>this.refreshOutlook();
  const outlookObserver=new MutationObserver(refresh);
  for(const id of ['nation-page','capital-outlook-page'])
   outlookObserver.observe($(id),{attributes:true,attributeFilter:['hidden']});
  this.logistics=logisticsPanel({
   openOrigin:town=>openSettlement(town,'supply'),
   openFood:town=>openSettlement(town,'storage'),
   openCaravans:()=>api.layout.openPage('caravans'),
   submit:input=>this.economic(input),
   showTrail:(trail,routeId)=>{
    if(api.layout.mobile())api.layout.collapse();
    api.showSupplyTrail(trail,routeId);
   },
  });
  logisticsHost.append(this.logistics);
  new MutationObserver(()=>this.refreshLogistics()).observe($('logistics-page'),{attributes:true,attributeFilter:['hidden']});
  $('rivals').oninput=$('rival-area').onchange=()=>this.refreshRivals();
  $('founding').onsubmit=e=>{e.preventDefault();this.found();};
  $('capital-focus').onclick=()=>api.focus(this.state);
  $('stockpile-capital').onclick=()=>api.focus(this.state);
  $('founding-open').onclick=()=>{api.layout.openPage('overview');$('nation').focus();};
  $('found-suggest').onclick=()=>this.suggest();
  $('developer').onchange=()=>this.debug();
  $('pause-food-crisis').addEventListener('change',()=>{this.checkFoodCrisis=foodCrisisMonitor();});
  const pacing=$('simulation-day-duration');
  addHelpTip($('simulation-pacing-help'),{
   title:'Base day length',control:pacing,
   text:'Choose how many real seconds one simulated day takes at 1×. Longer days give the CPU more time between simulation ticks, but do not change production rates, growth, research or travel measured in game days. Your existing 1×, 2×, 5× and 10× controls still multiply the chosen pace. This setting follows you between campaigns; Campaign default retains the duration recorded in the current save.'
  });
  pacing.onchange=()=>{
   const choice=preferredDayDuration(Number(pacing.value),null);
   savePreference(pacingPreferenceKey,{millisecondsPerDay:choice});
   if(!this.clock||!this.state)return;
   this.tick(); // Account for elapsed time at the old pacing first.
   this.clock.setDuration(choice??this.state.rules.millisecondsPerDay);
   this.syncPacingControl(choice);
  };
  $('speed').onchange=()=>{
   this.tick();
   this.clock.setSpeed(Number($('speed').value));
  };
  $('simulation-worker-enabled').onchange=()=>this.workerControls($('simulation-worker-enabled').checked?'ready':'disabled');
  $('pause').onclick=async()=>{
   if(!this.clock||this.workerStopping||this.persistenceLock)return;
   if(this.clock.last!==null||this.worker){
    if(!this.worker)this.tick();
    try{await this.persist(()=>this.api.projects.flush(),{pause:true});}
    catch(error){this.api.toast(error.message);}
    return;
   }
   if($('simulation-worker-enabled').checked){this.startWorker();return;}
   this.resumeClock();
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.pause();});
 }
 syncPacingControl(choice){
  const control=$('simulation-day-duration');
  control.options[0].textContent='Default ('+this.state.rules.millisecondsPerDay/1000+' s)';
  control.value=choice===null?'':String(choice);
  $('simulation-pacing-current').textContent=this.clock.duration/1000+' s/day at 1× · '+this.clock.duration/10000+' s/day at 10×';
 }
 mount(record){
  this.economicPaint=null;
  this.commerce.reset();
  this.gamebar.reset();
  this.nationalPlanning.reset();
  this.foodAlert.close();
  this.checkFoodCrisis=foodCrisisMonitor();
  this.logistics.resetLogistics();
  $('inventory').replaceChildren();
  this.record=record;
  this.state=record.edits.simulation;
  const choice=savedPacing();
  this.clock=new Clock(choice??this.state.rules.millisecondsPerDay);
  this.syncPacingControl(choice);
  $('simulation-worker-enabled').checked=false;
  $('pause').disabled=false;$('pause').textContent='Resume';
  this.workerControls('disabled');
  $('speed').value='1';
  syncButtonSelect($('speed'));
  $('founding').reset();
  $('developer').checked=false;
  this.cell=this.sitePosition=null;
  $('site').textContent='Select an unoccupied land cell on the globe.';
  $('founding-guide-status').textContent=$('site').textContent;
  $('found').disabled=true;
  const context=this.navigationContext();
  this.navigationKnowledge=context.nation?.knowledge;
  this.api.layout.mount(context);
  this.render();
  if(!this.state.playerId) this.api.toast('Select land or use Nation setup to find a starting cell.');
 }
 // Worker mode is opt-in per campaign. The worker owns advancement until
 // pause acknowledges its last request; only then may synchronous commands
 // mutate the acknowledged mirror. Never run both authorities concurrently.
 get mapView(){return this.pendingMapView??this.state?.mapView;}
 get workerBusy(){return Boolean(this.workerPending||this.workerStopping);}
 workerControls(phase){
  this.workerPhase=phase;
  const enabled=$('simulation-worker-enabled'),status=$('simulation-worker-status');
  enabled.disabled=Boolean(this.worker||this.workerStopping||this.persistenceLock||this.clock?.last!=null);
  status.dataset.state=phase;
  const messages={disabled:'Main-thread clock · default',ready:'Worker clock ready. Pause to edit.',
   starting:'Starting simulation worker…',running:'Worker clock running · pause to edit',
   advancing:'Worker clock running · pause to edit',pausing:'Waiting for the last committed day…',
   error:'Worker stopped. Last acknowledged day retained; retry or switch off worker mode.'};
  const text=messages[phase]??'';
  if(status.textContent!==text)status.textContent=text;
 }
 resumeClock(){
  this.clock.resume(performance.now());
  $('pause').textContent='Pause';
  this.workerControls(this.worker?'running':'disabled');
  this.timer=setInterval(()=>this.tick(),100);
 }
 startWorker(){
  if(!this.state?.playerId||this.worker||this.workerStopping||this.persistenceLock)return;
  if(this.persistenceTask){this.api.toast('Wait for the current save or export before starting the worker.');return;}
  let host;
  try{
   host=new SimulationWorker();this.worker=host;this.workerDebt=0;
   this.workerControls('starting');$('pause').textContent='Pause';
   const input=workerWorldInput(this.record);
   const task=host.init({state:this.state,worldInput:input}).then(result=>{
    if(this.worker!==host)return;
    // The worker has validated/restored this state. Adopt that acknowledged
    // snapshot before advancing or allowing the pause barrier to complete.
    this.state=result.state;
    this.api.projects.update({simulation:this.state},{background:true});
    this.render();
    if(!this.workerStopping&&!document.hidden)this.resumeClock();
    else if(this.worker===host&&!this.workerStopping)this.pause();
   }).catch(error=>this.workerFailed(host,error)).finally(()=>{
    if(this.workerPending===task)this.workerPending=null;
   });
   this.workerPending=task;
  }catch(error){this.workerFailed(host,error);}
 }
 workerFailed(host,error){
  if(host&&host!==this.worker)return;
  clearInterval(this.timer);this.clock?.pause();
  host?.close();this.worker=null;this.workerDebt=0;
  $('pause').textContent='Resume';
  this.workerControls('error');
  this.api.toast('Simulation worker stopped: '+error.message+' Last acknowledged day retained.');
  this.commitMapPreferences();
 }
 close(){
  // All ordinary project switches await pause before reaching here.
  // A failed mount may dispose its session without an outstanding advance.
  clearInterval(this.timer);this.clock?.pause();
  this.worker?.close();this.worker=null;this.workerDebt=0;
  this.workerPending=this.workerStopping=this.pendingMapView=null;
  this.gamebar.reset();this.foodAlert.close();this.record=this.state=this.clock=this.economicPaint=null;
 }
 pause(){
  clearInterval(this.timer);this.clock?.pause();this.workerDebt=0;
  if(this.workerStopping)return this.workerStopping;
  const host=this.worker;
  if(!host){
   $('pause').textContent='Resume';$('pause').disabled=Boolean(this.persistenceLock);
   if(this.workerPhase!=='error')this.workerControls($('simulation-worker-enabled').checked?'ready':'disabled');
   this.refreshNationalPlanning();return Promise.resolve();
  }
  $('pause').textContent='Pausing…';$('pause').disabled=true;this.workerControls('pausing');
  const task=Promise.resolve(this.workerPending).then(()=>{
   if(this.worker===host){host.close();this.worker=null;}
   this.commitMapPreferences();
  }).finally(()=>{
   if(this.workerStopping!==task)return;
   this.workerStopping=null;
   $('pause').disabled=Boolean(this.persistenceLock);$('pause').textContent='Resume';
   this.workerControls(this.workerPhase==='error'?'error':$('simulation-worker-enabled').checked?'ready':'disabled');
   this.refreshNationalPlanning();
  });
  this.workerStopping=task;return task;
 }
 async persist(action,{pause=false,close=false}={}){
  // Serialize explicit persistence/close operations. A worker save or any
  // campaign close also keeps the clock and gameplay editing locked until
  // persistence finishes, not merely until its final worker ACK arrives.
  if(this.persistenceTask)throw Error('A save, export or campaign transition is already in progress.');
  const token={};
  this.persistenceTask=token;
  this.persistenceLock=Boolean(close||this.worker||this.workerStopping);
  if(this.persistenceLock){$('pause').disabled=true;this.workerControls(this.workerPhase);}
  try{
   if(pause||this.persistenceLock)await this.pause();
   return await action();
  }finally{
   if(this.persistenceTask===token){
    const locked=this.persistenceLock;
    this.persistenceTask=null;this.persistenceLock=false;
    if(locked){$('pause').disabled=false;this.workerControls(this.workerPhase);}
   }
  }
 }
 editAllowed(){
  if(this.persistenceLock){this.api.toast('Wait for the current save, export or campaign transition before editing.');return false;}
  if(!this.worker&&!this.workerStopping)return true;
  this.api.toast('Pause the worker clock and wait for synchronization before editing.');
  return false;
 }
 commitMapPreferences(){
  if(!this.pendingMapView||!this.state)return;
  const view=this.pendingMapView;this.pendingMapView=null;
  this.preferences(view);
 }
 tick(){
  if(!this.clock)return;
  if(document.hidden)return this.pause();
  if(this.worker||this.workerStopping){
   if(!this.worker||this.workerStopping||this.clock.last===null)return;
   // Bound elapsed clock debt; process one day at a time
   // so food warnings and pause cannot skip a committed day. Pausing drops
   // unsubmitted wall-clock debt, never simulation days.
   this.workerDebt=Math.min(2,this.workerDebt+this.clock.poll(performance.now()));
   if(this.workerPending||this.workerDebt<=0)return;
   this.workerDebt--;
   const host=this.worker;
   this.workerControls('advancing');
   const task=host.advance(1).then(result=>{
    if(this.worker!==host)return;
    const previous=this.state;this.state=result.state;
    const alerts=this.foodAlert.enabled()?this.checkFoodCrisis(this.state,this.record.world.radius):[];
    this.applyAdvance(previous,alerts);
   }).catch(error=>this.workerFailed(host,error)).finally(()=>{
    if(this.workerPending!==task)return;
    this.workerPending=null;
    if(this.worker===host&&!this.workerStopping){
     this.workerControls('running');
     if(this.workerDebt>0)this.tick();
    }
   });
   this.workerPending=task;return;
  }
  const days=this.clock.poll(performance.now());
  if(!days)return;
  const previous=this.state;
  let alerts;
  const stopAfterDay=this.foodAlert.enabled()?next=>(alerts=this.checkFoodCrisis(next,this.record.world.radius)).length>0:undefined;
  this.state=advanceCampaign(this.state,days,this.record.world,{stopAfterDay});
  this.applyAdvance(previous,alerts);
 }
 applyAdvance(previous,alerts){
  if(alerts?.length){
   this.pause();
   this.foodAlert.show(alerts);
  }
  this.api.projects.update({simulation:this.state},{background:!alerts?.length});
  this.refreshNavigation(true);
  this.api.project(this.record);
  $('date').textContent=date(this.state.day);
  this.refreshOutlook();
  this.refreshNationalPlanning(true);
  this.refreshCouncil();
  const demographicsChanged=previous.settlements!==this.state.settlements;
  const monthChanged=populationMonth(previous.day)!==populationMonth(this.state.day);
  if(previous.inventories!==this.state.inventories||previous.meals!==this.state.meals||demographicsChanged||
    previous.transportRoutes!==this.state.transportRoutes||monthChanged){
   const report=this.refreshEconomy();
   if(demographicsChanged||previous.council?.duty!==this.state.council?.duty)this.refreshPeopleSummary(this.state,report);
  }
  this.gamebar.update(this.state,this.record.world,this.economicPaint?.report??nationalEconomy(this.state),true,this.record.project.id);
  this.debug();
  if(!$('settlement-trends-page').hidden)this.updateTrends(this.state);
  if(previous.events!==this.state.events)$('chronicle').textContent=visibleCampaign(this.state).events.map(e=>date(e.day)+'\n'+e.text).join('\n\n');
  if(previous.facilities!==this.state.facilities||previous.worksiteActivity!==this.state.worksiteActivity||previous.inventories!==this.state.inventories||previous.meals!==this.state.meals||previous.settlements!==this.state.settlements)this.api.productionChanged?.();
 }
 debug(){
  $('snapshot').hidden=!$('developer').checked;
  $('snapshot').textContent=$('developer').checked?JSON.stringify(this.state,null,2):'';
 }
 radius(radius){
  this.record.world.radius=radius;
  this.record.world.cells.radius=radius;
  if(this.cell!=null)this.preview();
 }
 pick(location){
  if(!this.state||this.state.playerId)return;
  const {cells}=this.record.world;
  if(location&&lakeAt(cells.hydrology,location.lon,location.lat)){
   this.cell=this.sitePosition=null;
   $('found').disabled=true;
   $('founding-guide-status').textContent=$('site').textContent='Select dry land to found a settlement.';
   return;
  }
  const row=location?cells.pick(location.lon,location.lat):-1;
  this.cell=row>=0?cells.data.ids[row]:null;
  this.sitePosition=location?[location.lon,location.lat]:null;
  this.preview();
 }
 suggest(){
  if(!this.state||this.state.playerId)return;
  const {cells}=this.record.world,{data}=cells;
  let best=-1,score=-Infinity;
  for(let row=0;row<data.ids.length;row++){
   if(data.kinds[row]!==1||Object.hasOwn(this.state.owners,data.ids[row]))continue;
   const suitability=cells.value(row,'suitability')??0;
   const lat=data.centers[row*2+1];
   const value=suitability-(Number.isFinite(lat)?Math.abs(lat)/90:1);
   if(value<=score)continue;
   try{settlementPosition(cells,data.ids[row]);best=row;score=value;}catch{}
  }
  if(best<0){this.api.toast('No eligible settlement site was found.');return;}
  this.cell=data.ids[best];this.sitePosition=null;this.preview();
  this.api.focusSite(settlementPosition(cells,this.cell));
 }
 preview(){
  try{
   const {ids,area}=claim(this.record.world,this.cell,this.state.rules,this.state.owners);
   const position=settlementPosition(this.record.world.cells,this.cell,this.sitePosition);
   this.resolvedPosition=position;
   $('site').textContent='Cell '+this.cell+' · '+ids.length+(ids.length===1?' cell':' cells')+' · '+format(area)+' km²'+(this.sitePosition?.some((value,i)=>Math.abs(value-position[i])>1e-8)?
    ' · Capital moved to suitable land':'');
   $('found').disabled=false;
  }catch(error){
   this.resolvedPosition=null;
   $('site').textContent=error.message;
   $('found').disabled=true;
  }
  $('founding-guide-status').textContent=$('site').textContent;
 }
 refreshRivals(){
  const amount=$('rivals').valueAsNumber;
  $('rival-limit').textContent=$('rivals').validity.valid&&Number.isInteger(amount)?
   'Up to '+rivalCount(this.record.world,amount,Number($('rival-area').value))+' rival nations on dry, unoccupied land. Choose 0 for solitude.':
   'Choose a whole number from 0 to 200.';
 }
 found(){
  if(!this.editAllowed())return;
  try{
   this.state=command(this.state,{type:'found',rivalArea:Number($('rival-area').value),rivals:Number($('rivals').value),cell:this.cell,nation:$('nation').value,
    capital:$('capital').value,color:$('color').value,position:this.sitePosition??undefined},this.record.world);
  }catch(error){this.api.toast(error.message);return;}
  this.api.projects.update({simulation:this.state});
  this.render();
  this.api.founded();
  this.api.toast(this.state.events[0].text);
 }
 economic(input){
  if(!this.editAllowed())return false;
  try{
   this.state=command(this.state,input,this.record.world);
   this.api.projects.update({simulation:this.state});
   // Retention changes no counts, cargo or map state. Keep the active job form, filters and groups intact.
   if(input.type==='set-retention'){this.debug();return true;}
   this.render();
   this.api.productionChanged?.();
   return true;
  }catch(error){this.api.toast(error.message);return false;}
 }
 preferences(view){
  if(!this.state)return;
  if(this.worker){this.pendingMapView=view;return;}
  this.state=command(this.state,{type:'set-map-view',view},this.record.world);
  this.api.projects.update({simulation:this.state});
 }
 geographic(input){
  if(this.persistenceLock)throw Error('Wait for the current save, export or campaign transition before editing.');
  if(this.worker||this.workerStopping)throw Error('Pause and wait for worker synchronization before placing or removing sites.');
  this.state=command(this.state,input,this.record.world);
  this.api.projects.update({simulation:this.state});
  this.render();
  this.api.toast(this.state.events.at(-1).text);
  return this.state.events.at(-1).entityId;
 }
 render(){
  const state=this.state,active=Boolean(state.playerId);
  this.refreshNavigation();
  this.api.project(this.record);
  $('hud').hidden=$('overview').hidden=!active;
  $('founding').hidden=active;
  $('founding-guide').hidden=active;
  $('planet-open').hidden=$('resource-rules-open').hidden=true;
  $('planet-panel').hidden=true;
  $('planet-open').setAttribute('aria-expanded','false');
  for(const id of ['planet-apply','planet-restore','planet-units','planet-radius','planet-relief'])
   $(id).disabled=active;
  $('chronicle').textContent=visibleCampaign(state).events.map(e=>date(e.day)+'\n'+e.text).join('\n\n')||'Found your nation to begin its chronicle.';
  this.debug();
  if(!active){this.gamebar.hide();this.refreshRivals();return;}
  const nation=state.nations[0],capital=state.settlements[0];
  const report=this.refreshEconomy();
  $('date').textContent=date(state.day);
  $('nation-title').style.borderLeft='6px solid '+nation.color;
  $('nation-title').textContent=nation.name;
  $('capital-focus').textContent='Capital · '+capital.name;
  this.refreshOutlook();
  this.refreshNationalPlanning();
  this.refreshCouncil();
  this.refreshPeopleSummary(state,report);
  this.gamebar.update(state,this.record.world,report,false,this.record.project.id);
  if(!$('settlement-trends-page').hidden)this.updateTrends(state);
 }
 navigationContext(){
  const state=this.state;
  return {founded:Boolean(state.playerId),nation:state.nations.find(n=>n.id===state.playerId)};
 }
 refreshNavigation(announce=false){
  const context=this.navigationContext();
  if(this.navigationKnowledge===context.nation?.knowledge)return;
  this.navigationKnowledge=context.nation?.knowledge;
  const unlocked=this.api.layout.setContext(context);
  if(announce&&unlocked.length){
   const [first]=unlocked;
   this.api.toast('Unlocked: '+unlocked.map(page=>page.label).join(', ')+'.',{
    label:'Open '+first.label,open:()=>{
     if(this.api.layout.openPage(first.id))$('studio-section-title').focus();
    }
   });
  }
 }
 refreshPeopleSummary(state,report){
  const nation=state.nations.find(n=>n.id===state.playerId);
  const stats=totals(state,this.record.world,state.playerId,report);
  $('nation-summary').textContent=nation.name;
  $('nation-summary').title=nation.name;
  $('nation-summary').style.setProperty('--nation-color',nation.color);
  renderStats($('statistics'),[['Population',stats.population],['Workforce',stats.available],
   ['Territory (km²)',stats.area],['Settlements',stats.count]]);
  renderStats($('holding-stats'),[['Territory (km²)',stats.area],['Settlements',stats.count]]);
 }
 refreshOutlook(){
  const state=this.state;
  const onOverview=!$('nation-page').hidden;
  const onOutlook=!$('capital-outlook-page').hidden;
  if(!state?.playerId||(!onOverview&&!onOutlook))return;
  const owner=state.nations.find(n=>n.id===state.playerId);
  const capital=state.settlements.find(town=>town.id===owner?.capitalId);
  if(capital){
   const world=this.record.world;
   const provisioning=onOutlook?this.provisioning(state,world,capital):null;
   const report=settlementOutlook(state,world,capital,provisioning);
   if(onOverview)this.outlookSummary.update(report,capital);
   if(onOutlook){
    const title=$('outlook-capital-name');
    if(title.textContent!==capital.name)title.textContent=capital.name;
    this.outlook.update(report,state.id,capital);
   }
  }
 }
 refreshEconomy(){
  const state=this.state;
  const prior=this.economicPaint;
  const demographics=!prior||prior.state.settlements!==state.settlements;
  const routeChange=!prior||prior.state.transportRoutes!==state.transportRoutes||demographics;
  // Trips tick independently of staffing. Redraw the workforce only when the
  // crew roster changes, not when the same carriers move or unload.
  const oldRoutes=prior?.state.transportRoutes??[],newRoutes=state.transportRoutes??[];
  const newRoster=routeChange&&(oldRoutes.length!==newRoutes.length||
   newRoutes.some((r,i)=>r.id!==oldRoutes[i].id||r.workers!==oldRoutes[i].workers||r.originId!==oldRoutes[i].originId||Boolean(r.trip)!==Boolean(oldRoutes[i].trip)));
  const workforce=demographics||prior.state.council?.duty!==state.council?.duty||newRoster||prior.state.assignments!==state.assignments||
   prior.state.laborPolicy!==state.laborPolicy;
  const inventory=!prior||prior.state.inventories!==state.inventories;
  const transit=routeChange||prior.state.council?.missions!==state.council?.missions?cargoByGood(state.transportRoutes??[],new Set(state.settlements
   .filter(town=>town.ownerId===state.playerId).map(town=>town.id)),state.council?.missions):prior.transit;
  const transitChange=!prior||prior.transit.size!==transit.size||[...transit].some(([id,value])=>prior.transit.get(id)!==value);
  const report=workforce||inventory?nationalEconomy(state):prior.report;
  const demographicsHost=$('national-demographics');
  const demographicsPanel=demographicsHost.firstElementChild;
  const keepDemographics=Boolean(prior&&demographicsPanel?.updateDemographics);
  const monthChanged=populationMonth(prior?.state.day??-1)!==populationMonth(state.day);
  if(keepDemographics&&(demographics||monthChanged||newRoster))demographicsPanel.updateDemographics(state,report,demographics);
  this.economicPaint={state,report,transit};
  this.refreshLogistics();
  if(demographics||workforce||inventory||transitChange){
   const panels=nationalPanels(state,{
    select:this.api.selectSettlement
   },{demographics:demographics&&!keepDemographics,workforce,inventory:inventory&&!$('inventory').firstChild?.updateInventories},report,transit);
   if(panels.workforce)$('workforce-stats').replaceChildren(panels.workforce);
   if(panels.demographics)$('national-demographics').replaceChildren(panels.demographics);
   if((inventory||transitChange)&&$('inventory').firstChild?.updateInventories)$('inventory').firstChild.updateInventories(report.inventories,transit);
   else if(panels.inventory)$('inventory').replaceChildren(panels.inventory);
  }
  return report;
 }
 refreshCommerce(fromClock=false){
  if(this.state?.playerId&&this.api.layout.expanded?.()!==false)
   this.commerce.update(this.state,this.record.world,this.record.project.id,fromClock);
 }
 refreshNationalPlanning(fromClock=false){
  this.refreshCommerce(fromClock);
  if(this.state?.playerId&&!$("industry-page").hidden)this.industry(this.state,this.record.world.radius,fromClock);
  if(!this.state?.playerId||$('national-economy-page').hidden)return;
  const now=performance.now();
  if(fromClock&&now-(this.planningPaintAt??0)<350)return;
  this.planningPaintAt=now;
  this.nationalPlanning.update(this.state,this.record.world);
 }
 refreshLogistics(){
  if(this.state?.playerId&&!$('logistics-page').hidden)this.logistics.updateLogistics(this.state);
 }
}
