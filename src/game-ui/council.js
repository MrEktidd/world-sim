import {developmentBuildingBlocker,developmentStage,developmentStages,settlementCharters} from '../definitions/development.js';
import {primitiveHousing} from '../definitions/housing.js';
import {housingReport} from '../simulation/production.js';
import {civicHousingPlan} from '../simulation/administration.js';
import {regionalFoodPlan,regionalFoodReport} from '../simulation/regional-programs.js';
import {regionalSeatPlan,regionalSeatRules} from '../simulation/regional-seats.js';
import {regionalLimits,regionalPrograms} from '../definitions/regional-programs.js';
import {transportStatusLabels} from './logistics.js';
import {routeCrews} from '../simulation/transport.js';
import {programSection,renderIndustryProgram,renderWorksProgram,programProgress,programNotice,reviewProgramConsent} from './regional-programs.js';
import {governmentProgramStatus} from './government-program-status.js';
import {charterBlocker} from '../simulation/settlement-charters.js';
import {developmentReport,regionalAuthorityBlocker} from '../simulation/development.js';
import {governancePlan,priorityBlocker} from '../simulation/governance-plan.js';
import {formationTypes,militaryRules} from '../definitions/military.js';
import {formations,wars,warBetween,atWar} from '../simulation/military-state.js';
import {recruitmentPlan,deploymentPlan,formationStrength,warDeclarationBlocker} from '../simulation/military.js';
import {formationPosition} from './military-overlay.js';
import {exchangePanel,exchangeTerms,invitationPreview} from './exchange.js';
import {exchangeRules} from '../definitions/exchange.js';
import {strategicIssues} from '../simulation/advisories.js';
import {element,button,stats,progress,revealWorkspace} from './ui.js';
import {catalogueLink,catalogueMaterials,illustratedLabel} from './catalogue.js';
import {council,completed,territorialAdministration,townReport,explorationFrontier,frontier,borderStrength,market,reach,frontierPlan,caravanDays,caravanBlocker,caravanOutcomeText} from '../simulation/council.js';
import {policies,agreements,priorities,nationalMandates,militia,parties} from '../definitions/civilization.js';
import {graph} from '../definitions/technologies.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {inventoryId,availableQuantity} from '../simulation/inventory.js';
import {economicIndex,workforceSummary,localInventories} from '../simulation/economy.js';
import {cohortTotal} from '../simulation/demographics.js';
import {settlementFood} from '../simulation/food.js';
import {formatQuantity} from '../simulation/quantity.js';
import {registry} from '../resources/registry.js';
import {immigrationRules} from '../definitions/immigration.js';
import {annualImmigrationLimit,immigrationOutlook} from '../simulation/immigration.js';

export const civicPages=Object.freeze({
 council:'Council',policies:'Policies','civic-settlements':'Settlements','government-institutions':'Institutions',
 'government-development':'Development','government-programs':'Programs',
 frontier:'Frontier',expeditions:'Expeditions',relations:'Contacts',treaties:'Treaties',
 barter:'Barter',caravans:'Caravans',forces:'Military forces'
});
const days=n=>n+' '+(n===1?'day':'days');
const pretty=id=>id.replaceAll('-',' ');
const techName=id=>graph.get(id)?.name??pretty(id);
const goodName=id=>registry.definitions.get(id)?.name??pretty(id);
const caravanOutcomes=new Map([
 [caravanOutcomeText.trade,['Barter delivered','Both loads reached their receiving stores.']],
 [caravanOutcomeText.gift,['Gift delivered','The gift reached the receiving store.']],
 [caravanOutcomeText.recall,['Cargo returned','Each load went back to its original owner.']]
]);
function lastCaravanOutcome(context,events){
 const prior=context.caravanHistory;
 if(prior?.events===events)return prior.outcome;
 // Live events are append-only. On opening restored state, look back only
 // through recent events; the chronicle remains the full record.
 const continued=prior?.count>0&&events[prior.count-1]===prior.last;
 const start=continued?prior.count:Math.max(0,events.length-128);
 let outcome=continued?prior.outcome:null;
 for(let i=events.length-1;i>=start;i--){
  const event=events[i];
  if(event.type!=='council')continue;
  const result=caravanOutcomes.get(event.text);
  if(result){outcome={day:event.day,result};break;}
 }
 context.caravanHistory={events,count:events.length,last:events.at(-1),outcome};
 return outcome;
}

const keyNode=(node,key)=>{node.dataset.councilKey=key;return node;};

// Keep controls and their focus when the simulation refreshes the panel.
// Action keys distinguish offers even when their order changes.
function reconcileCouncil(parent,next){
 const prior=[...parent.childNodes],key=node=>node.dataset?.councilKey;
 const keyed=new Map(prior.filter(key).map(node=>[key(node),node]));
 const plain=prior.filter(node=>!key(node));
 const keep=new Set();
 let cursor=parent.firstChild;
 for(const desired of [...next.childNodes]){
  let node=key(desired)?keyed.get(key(desired)):plain.shift();
  // These controls capture semantic catalogue/help handlers, not just
  // onclick. Replace if their reference changes rather than reusing stale listeners.
  const semantic=['catalogueRef','compatibleMaterial','contentIcon'];
  if(node?.nodeName!==desired.nodeName||semantic.some(field=>node?.dataset?.[field]!==desired.dataset?.[field]))node=desired;
  else if(desired.dataset?.contentIcon!==undefined){/* Keep the first icon and its in-flight image handler. */}
  else if(node.nodeType===Node.TEXT_NODE){
   if(node.data!==desired.data)node.data=desired.data;
  }else{
   for(const name of node.getAttributeNames())if(!desired.hasAttribute(name))node.removeAttribute(name);
   for(const {name,value} of desired.attributes)if(node.getAttribute(name)!==value)node.setAttribute(name,value);
   if(node.tagName==='BUTTON')node.onclick=desired.onclick;
   if(node.tagName==='SELECT'||node.tagName==='INPUT'){node.onchange=desired.onchange;node.oninput=desired.oninput;}
   if(node.tagName==='DETAILS')node.ontoggle=desired.ontoggle;
   if(node.tagName==='FORM'){
    node.oninput=desired.oninput;node.onchange=desired.onchange;node.onsubmit=desired.onsubmit;
   }
   reconcileCouncil(node,desired);
   if((node.tagName==='SELECT'||node.tagName==='INPUT')&&node.value!==desired.value)node.value=desired.value;
   if(node.tagName==='INPUT'&&node.type==='checkbox')node.checked=desired.checked;
  }
  if(node!==cursor)parent.insertBefore(node,cursor);
  keep.add(node);
  cursor=node.nextSibling;
 }
 for(const node of prior)if(!keep.has(node))node.remove();
}

let programFocusListener;
export function bindCouncil(app){
 const panels=Object.entries(civicPages).map(([id,title])=>({id,title,node:document.getElementById(id+'-page')}));
 const context={partner:null,world:null,showUnavailable:new Set(),dispatch:null,caravanHistory:null,immigrationDraft:null,immigrationNotice:''};
 const shell=document.getElementById('atlas-app');
 let wasExpanded;
 const refresh=()=>{
  if(!app.state?.playerId||app.api.layout.expanded?.()===false)return;
  const current=panels.find(({node})=>node&&!node.hidden);
  if(!current)return;
  if(context.world!==app.record.world){
   context.world=app.record.world;context.partner=null;context.exchanges={};context.fixedBarter=undefined;context.showUnavailable.clear();context.dispatch=null;context.caravanHistory=null;context.immigrationDraft=null;context.immigrationNotice='';context.mandateId='stability';context.mandateScope='national';context.mandateNotice='';context.mandateCharters=false;context.charterDrafts={};context.housingScope='all';context.housingBuffer='12';context.housingNotice='';context.recruitTown=null;context.formationTargets={};context.formationPlanner=null;context.formationQuery='';context.militaryOptions=null;
   for(const {node} of panels)if(node)delete node.dataset.offset;
   context.regionalFood={target:regionalPrograms.food.defaultDays,scope:new Map(),preview:null};
   context.regionalIndustry={scope:new Map(),preview:null};
   context.regionalWorks={scope:new Map(),preview:null};
   context.openRegionalProgram=null;
   context.regionalSeatQuotes=new Map();context.settlementQuery='';context.settlementSort='name';context.settlementFilter='all';context.settlementPage=0;context.selectedTown=null;context.showHousingInvestment=false;
  }
  render(app,current,context,refresh);
 };
 const observer=new MutationObserver(records=>{
  const expanded=app.api.layout.expanded?.()!==false;
  if(expanded&&(expanded!==wasExpanded||records.some(r=>r.attributeName==='hidden')))refresh();
  wasExpanded=expanded;
 });
 for(const {node} of panels)if(node)observer.observe(node,{attributes:true,attributeFilter:['hidden']});
 if(shell)observer.observe(shell,{attributes:true,attributeFilter:['class']});
 if(programFocusListener)document.removeEventListener('government-program-focus',programFocusListener);
 programFocusListener=event=>{
  if(!Object.hasOwn(regionalPrograms,event.detail?.id??''))return;
  refresh();
  context.openRegionalProgram=event.detail.id;
  refresh();
 };
 document.addEventListener('government-program-focus',programFocusListener);
 refresh.openPartner=(key,from,to)=>{
  refresh(); // Bind the current campaign before writing its draft.
  context.partner=key;
  context.exchanges??={};
  context.exchanges[key]={...context.exchanges[key],from,to};
  refresh();
 };
 return refresh;
}

// A policy edit belongs to this campaign and stays separate from the saved
// policy whilst the clock refreshes available households and local supplies.
function immigrationSettings({box,report,context,refresh,save,research}){
 const rules=immigrationRules;
 box.note('Welcome households into one settlement. The yearly limit is a ceiling, not a promise.');
 if(!report.unlocked){
  box.actions().addControl('tech:'+rules.technologyId,'Research '+techName(rules.technologyId),()=>research(rules.technologyId));
  return;
 }
 const {policy}=report;
 const destination=report.townOptions.find(town=>town.id===policy.townId);
 box.note('Saved policy · Year '+report.year+' · '+(destination?.name??'No receiving settlement'),'civic-kicker');
 box.row([['Annual allowance',report.annualLimit],['Admitted this year',report.admitted],['Places left',report.remaining]]);
 if(report.annualLimit>0){
  const bar=progress('Yearly immigration allowance used');
  bar.max=report.annualLimit;bar.value=Math.min(report.admitted,report.annualLimit);
  box.host.append(bar);
 }
 if(destination){
  box.row([['Open shelter places',report.freeBeds],['Local food reserves',report.foodDays===null?Math.floor(report.foodRations)+' rations stocked':report.foodDays.toLocaleString(undefined,{maximumFractionDigits:1})+' days']]);
 }
 if(policy.percentage>0){
  if(report.availableHouseholds){
   box.note(report.eligibleHouseholds+' nearby households match your age rules · '+report.eligiblePeople+' people · '+report.eligibleWorkers+' eligible to work.');
  }
  if(report.canWelcomePeople>0)
   box.note('Could welcome '+report.canWelcomePeople+' on the next review with today’s supplies · '+report.canWelcomeWorkers+' eligible to work.');
  if(report.recentPantryChange<-.5&&destination)
   box.note('Local food stocks have been falling by about '+Math.abs(report.recentPantryChange).toFixed(1)+
    ' rations per day, before adding more households. Check ongoing food deliveries before growing intake.','civic-warning');
  if(Number.isInteger(report.nextReviewDay))box.note('Next review: day '+report.nextReviewDay+'.');
 }
 if(report.status)box.note(report.status);
 const form=keyNode(element('form',null,'civic-immigration-form'),'immigration-form');
 const saved={
  percentage:String(policy.percentage),
  minAge:policy.minAge==null?'':String(policy.minAge),
  maxAge:policy.maxAge==null?'':String(policy.maxAge),
  townId:destination?.id??'',foreign:Boolean(policy.foreign)
 };
 const draft={...saved,...context.immigrationDraft};
 if(!report.townOptions.some(town=>town.id===draft.townId))draft.townId=saved.townId;
 function input(name,labelText,min,max,placeholder){
  const label=element('label',labelText,'civic-picker');
  const field=element('input');
  field.type='number';field.name=name;field.min=min;field.max=max;field.step=1;
  field.placeholder=placeholder;field.value=draft[name];
  label.append(field);
  return {label,field};
 }
 const percent=input('percentage','Annual intake limit (%)',0,rules.maximumPercentage);
 percent.field.required=true;
 const receiving=element('label','Receiving settlement','civic-picker');
 const select=element('select');select.name='townId';select.required=true;
 if(!destination)select.append(new Option('Choose a settlement','',false,!draft.townId));
 for(const {id,name} of report.townOptions)select.append(new Option(name,id,false,id===draft.townId));
 receiving.append(select);
 const intake=element('div',null,'civic-immigration-fields');
 intake.append(percent.label,receiving);form.append(intake);
 const draftAllowance=value=>{
  const percentage=Number(value);
  if(value===''||!Number.isInteger(percentage)||percentage<0||percentage>rules.maximumPercentage)
   return 'Enter an annual limit from 0% to '+rules.maximumPercentage+'%.';
  const people=annualImmigrationLimit(report.openingPopulation,percentage);
  return 'At '+percentage+'% the yearly ceiling is '+people+' '+(people===1?'person':'people')+'. Set 0% to pause intake.';
 };
 const quotaHelp=element('p',draftAllowance(draft.percentage),'civic-copy');
 quotaHelp.id='immigration-quota-help';
 percent.field.setAttribute('aria-describedby',quotaHelp.id);form.append(quotaHelp);
 const ages=element('fieldset',null,'civic-immigration-ages');
 ages.append(element('legend','Lead applicant age'));
 const ageFields=element('div',null,'civic-immigration-fields');
 const min=input('minAge','Minimum age',rules.minimumLeadAge,rules.maximumLeadAge,'No minimum');
 const max=input('maxAge','Maximum age',rules.minimumLeadAge,rules.maximumLeadAge,'No maximum');
 const ageHelp=element('p','Leave either limit blank for no restriction on that end. Dependents can come regardless of age; everyone counts toward the limit.','civic-copy');
 ageHelp.id='immigration-age-help';
 for(const entry of [min,max]){
  entry.field.setAttribute('aria-describedby',ageHelp.id);ageFields.append(entry.label);
 }
 ages.append(ageFields,ageHelp);form.append(ages);
 const foreignLabel=element('label',null,'civic-foreign-toggle');
 const foreign=element('input');foreign.type='checkbox';foreign.name='foreign';foreign.checked=Boolean(draft.foreign);
 foreignLabel.append(foreign,document.createTextNode(' Welcome migrants from known nations with passage'));form.append(foreignLabel);
 box.row([['Foreign admissions this year',report.foreignAdmitted]]);
 if(policy.foreign)box.note(report.foreignStatus??'Foreign admissions share the annual ceiling. Peaceful partners with passage, a viable land trail and available residents may contribute.');
 const actions=element('div',null,'civic-actions');
 const apply=element('button','Apply immigration policy','primary');
 apply.type='submit';actions.append(apply);form.append(actions);
 const feedback=element('p',context.immigrationNotice,'civic-copy');
 feedback.setAttribute('role','status');feedback.hidden=!context.immigrationNotice;form.append(feedback);
 const remember=event=>{
  const {name,value}=event.target;
  if(!Object.hasOwn(saved,name))return;
  context.immigrationDraft={...context.immigrationDraft,[name]:name==='foreign'?event.target.checked:value};
  if(name==='percentage')event.currentTarget.querySelector('#immigration-quota-help').textContent=draftAllowance(value);
  context.immigrationNotice='';
  const status=event.currentTarget.querySelector('[role=status]');
  status.hidden=true;status.textContent='';
 };
 form.oninput=remember;form.onchange=remember;
 form.onsubmit=event=>{
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  const age=name=>fields.get(name)===''?null:Number(fields.get(name));
  const minAge=age('minAge'),maxAge=age('maxAge');
  if(minAge!=null&&maxAge!=null&&minAge>maxAge){
   context.immigrationNotice='Minimum age must be at or below maximum age.';
   refresh();
   event.currentTarget.elements.namedItem('maxAge').focus({preventScroll:true});
   return;
  }
  if(!save({type:'immigration',percentage:Number(fields.get('percentage')),minAge,maxAge,townId:fields.get('townId'),foreign:fields.has('foreign')}))return;
  context.immigrationDraft=null;context.immigrationNotice='Immigration policy saved.';
  refresh();
 };
 box.host.append(form);
}

function render(app,{id:page,title,node:panel},context,refresh){
 const s=app.state,w=app.record.world,c=council(s);
 const me=s.nations.find(n=>n.id===s.playerId),t=s.settlements.find(town=>town.id===me.capitalId);
 const contacts=s.nations.filter(n=>c.relations[n.id]);
 const own=s.settlements.filter(a=>a.ownerId===s.playerId);
 const crew=workforceSummary(s,t),claims=Object.keys(c.claims).length;
 const known=id=>!id||me.knowledge.includes(id);
 const cargo=c.missions.filter(m=>m.cargo&&!m.actorId);
 const missions=c.missions.filter(m=>!m.cargo);
 const rations=settlementFood(s,t,w.radius).rations;
 const content=document.createDocumentFragment();
 const open=(id,partner)=>{
  if(partner)context.partner=partner;
  if(app.api.layout.openPage(id)!==false){
   refresh();
   const other=document.getElementById(id+'-page');
   if(other&&!other.hidden)other.querySelector('h2')?.focus({preventScroll:true});
  }
 };
 const act=(action,args)=>app.economic({type:'council',action,...args});
 // Only a committed command can issue a receipt. It records the dispatch,
 // not the mission's current state; the tracking pages own that information.
 const dispatch=(action,args)=>{
  const before=council(app.state).missions.length;
  if(act(action,args)!==true)return;
  const after=council(app.state).missions;
  const mission=after.at(-1);
  const missionAction=['exchange','charter-exchange'].includes(action)?'trade':action;
  if(after.length!==before+1||mission.action!==missionAction)return;
  context.dispatch={page,day:app.state.day,mission};
  refresh();
  const receipt=panel.querySelector('.dispatch-receipt');
  receipt?.querySelector('button')?.focus({preventScroll:true});
  if(receipt){
   const view=receipt.closest('#management-content');
   if(view&&receipt.getBoundingClientRect().top<view.getBoundingClientRect().top)receipt.scrollIntoView({block:'nearest'});
   revealWorkspace(receipt);
  }
 };
 const research=id=>app.api.openResearch?.(id)??open('research');
 const ui=host=>{
  const note=(text,cls='civic-copy')=>host.append(element('p',text,cls));
  const addControl=(key,label,run,disabled=false,primary=false)=>{
   const control=keyNode(button(label,run,primary?'primary':undefined),key);
   control.disabled=disabled;host.append(control);return control;
  };
  return {note,addControl,
   action:(label,action,args={},disabled=false,primary=false)=>addControl('action:'+action+':'+JSON.stringify(args),label,()=>act(action,args),disabled,primary),
   link:(label,id,partner,primary=false)=>addControl('nav:'+id+':'+(partner??''),label,()=>open(id,partner),false,primary),
   row:rows=>{const dl=element('dl',null,'civic-metrics');stats(dl,rows);host.append(dl);},
   actions:()=>{const box=element('div',null,'civic-actions');host.append(box);return ui(box);}
  };
 };
 const top=ui(content);
 const header=element('header',null,'civic-header');
 const h=element('h2',title);h.tabIndex=-1;
 const labels={council:'National overview',policies:'Governance','government-institutions':'Civic authority','government-development':'Rise of civilization','government-programs':'Regional coordination','civic-settlements':'Local development',frontier:'Exploration & borders',
  expeditions:'Scouting parties',relations:'Foreign relations',treaties:'Diplomatic agreements',barter:'Trade proposals',
  caravans:'Goods in transit',forces:'Workforce & defence'};
 header.append(element('p',labels[page],'civic-kicker'),h);
 content.append(header);
 function card(key,title,badge,tone){
  const shell=keyNode(element('section',null,'civic-card'),'card:'+key);
  if(tone)shell.dataset.state=tone;
  const head=element('header',null,'civic-card-head');head.append(element('h3',title));
  if(badge)head.append(element('span',badge,'civic-badge'));
  shell.append(head);content.append(shell);
  return {...ui(shell),host:shell};
 }
 function stageRibbon(host,current){
  const stageIds=Object.keys(developmentStages),index=stageIds.indexOf(current);
  const band=keyNode(element('section',null,'civic-stage-band'),'civilization-stage-band');
  band.append(element('p','Civilization stage','civic-kicker'),element('h3',developmentStages[current].name,'civic-stage-title'));
  const route=element('ol',null,'civic-stage-route');
  const iconIds=['settlement','council-hall','capital'];
  for(const [i,id] of stageIds.entries()){
   const item=element('li',null,'civic-stage-point');
   item.dataset.state=i===index?'current':i<index?'earned':'locked';
   const symbol=element('img');symbol.src=new URL('../../assets/icons/map-nodes/'+iconIds[i]+'.svg',import.meta.url).href;symbol.alt='';
   const marker=element('span',null,'civic-stage-marker');marker.append(symbol);
   item.append(marker,element('strong',developmentStages[id].name),element('small',i===index?'You are here':i<index?'✓ Earned':'Locked'));
   if(i===index)item.setAttribute('aria-current','step');
   route.append(item);
  }
  band.append(route,element('p',developmentStages[current].detail,'civic-copy'));host.append(band);
 }
 function empty(key,title,copy,label,id){
  const box=card(key,title);box.note(copy);
  if(id)box.actions().link(label,id);
 }
 function administrationRows(view,administration){
  view.row([['Districts administered',administration.used+' / '+administration.limit],
   ['Districts available',administration.available],['Regional seat capacity','+'+administration.bonus]]);
  if(administration.overCapacity)view.note(administration.overCapacity+' over capacity. Existing districts stay yours. Restore capacity before making new claims.','civic-warning');
 }
 function seatAction(action,townId,token,routeId){
  if(action==='commission'){const fresh=regionalSeatPlan(app.state,townId,routeId);if(!fresh.ready||fresh.token!==token){context.regionalSeatQuotes.set(townId,{...fresh,reviewChanged:true});refresh();return;}}
  if(app.economic({type:'regional-seat',action,townId,token,routeId})===true){
   context.regionalSeatQuotes.delete(townId);refresh();
  }
 }
 function routeLink(view,route){
  if(route)view.actions().addControl('seat-route:'+route.id,'Inspect capital supply route',()=>{
   if(app.api.layout.openPage('logistics')===false)return;
   app.refreshLogistics();app.logistics.focusRoute(route.id);
  });
  else view.actions().link('Manage supply routes','logistics');
 }
 function partnerPage(){
  if(!contacts.length){
   empty('no-contacts','No contacts yet','Send a scout to a neighboring civilization to open talks.','Survey the frontier','frontier');
   return null;
  }
  const n=contacts.find(n=>n.id===context.partner)??contacts[0];
  const r=c.relations[n.id];
  if(contacts.length>1){
   const label=element('label','Civilization','civic-picker');
   const select=element('select');
   for(const {id,name} of contacts)select.append(new Option(name,id,false,id===n.id));
   select.onchange=()=>{context.partner=select.value;refresh();};
   label.append(select);content.append(label);
  }
  const partner=card('partner:'+n.id,n.name,n.personality);
  partner.row([['Standing',r.standing],['Passage',r.access?'Granted':'None'],['Non-aggression',r.pact?'Agreed':'None']]);
  const war=warBetween(s,s.playerId,n.id);
  if(war?.status==='war'||war?.truceUntil>s.day){partner.note(war.status==='war'?'At war':'Truce · '+days(war.truceUntil-s.day),war.status==='war'?'civic-warning':'civic-copy');partner.actions().link('Review military relations','forces');}
  if(r.dispute!=null)partner.note('Border dispute · Cell '+r.dispute,'civic-warning');
  return {n,r,partner};
 }
 const listCargo=(box,m)=>{
  const grid=element('div',null,'civic-cargo');
  for(const p of m.cargo){
   const origin=m.originId??t.id;
   const sending=(m.returning?p.from===origin:p.to!==origin);
   const direction=m.returning?(sending?'Returning to us':'Returning to partner'):(sending?'Outbound':'Inbound');
   const packet=element('div',null,'civic-parcel');
   packet.append(element('span',direction,'civic-kicker'),illustratedLabel(p.id,goodName(p.id)),
    element('strong',formatQuantity(p.id,p.amount)));
   grid.append(packet);
  }
  box.host.append(grid);
 };

 const receipt=()=>{
  const d=context.dispatch;
  if(d?.page!==page||(page==='barter'&&d.mission.key!==context.partner))return;
  const m=d.mission,trade=m.action==='trade';
  const box=card('dispatch',trade?'Caravan dispatched':'Scout dispatched','Confirmed','active');
  box.host.classList.add('dispatch-receipt');
  const status=element('p',m.crew+' workers sent'+(trade?'':' to Cell '+m.cell)+' · Day '+d.day,'civic-copy');
  status.setAttribute('role','status');
  box.host.append(status);
  if(trade)listCargo(box,m);
  box.note('Return estimate at dispatch: day '+m.due+'.');
  box.actions().link(trade?'Track caravan':'Track scout',trade?'caravans':'expeditions');
 };

 if(page==='council'){
  stageRibbon(content,developmentStage(me));
  const development=ui(content);
  development.actions().link('Review national development','government-development',null,true);
  const navigation=development.actions();
  navigation.link('Review civic institutions','government-institutions');navigation.link('Manage development programs','government-programs');
  const priorities=card('briefing','What needs attention');
  const issues=strategicIssues(s,t,crew).slice(0,3);
  if(!issues.length)priorities.note('No urgent civic decisions. Check your settlements or choose a new milestone.');
  for(const {title,detail,action} of issues){
   const line=element('div',null,'civic-advice');line.append(element('strong',title),element('p',detail,'civic-copy'));
   priorities.host.append(line);ui(line).link(action.label,action.type);
  }
  const goals=[[contacts.length,'Make first contact'],[claims,'Extend your border'],[c.trades,'Complete a barter'],[own.length>1,'Found another settlement']];
  const done=goals.filter(([done])=>done).length;
  const milestones=card('milestones','Milestones',done+' / '+goals.length);
  const bar=progress('Optional milestones');bar.max=goals.length;bar.value=done;milestones.host.append(bar);
  const checks=element('ul',null,'civic-checks');
  for(const [ok,goal] of goals){
   const point=element('li',goal);point.dataset.done=Boolean(ok);
   const symbol=element('span',ok?'✓':'○');symbol.setAttribute('aria-label',ok?'Complete:':'Incomplete:');point.prepend(symbol);
   checks.append(point);
  }
  milestones.host.append(checks);
  const links=card('ways','Manage your civilization').actions();
  links.link('Survey the frontier','frontier',null,true);
  links.link('Review policies','policies');
  links.link('Manage settlements','civic-settlements');
  links.link('Plan public works','build-infrastructure');
 }else if(page==='government-development'){
  const report=developmentReport(s);
  stageRibbon(content,report.stage);
  const stageBox=card('stage',report.stage==='commonwealth'?'Commonwealth established':'Next stage · '+(report.stage==='tribe'?'Settled communities':'Commonwealth'),null,'active');
  const appendChecks=(host,checks)=>{
   const list=element('ul',null,'civic-rank-checks');
   for(const {label,value,target,met,study} of checks){
    const row=element('li');row.dataset.met=String(met);
    const name=study?catalogueLink(study,null,'knowledge'):element('span',label);
    row.append(name,element('strong',study?met?'Complete':'Required':value+' / '+target));
    if(!study){const bar=progress(label);bar.max=target;bar.value=Math.min(target,value);bar.classList.add('civic-check-progress');row.append(bar);}
    list.append(row);
   }
   host.append(list);
  };
  if(report.stage==='tribe'){
   stageBox.note('Settled communities requires both conditions below and any one development path. Recognition is reviewed monthly.');
   appendChecks(stageBox.host,report.settled);
   stageBox.actions().link('Manage settlements','civic-settlements');
  }else if(report.stage==='settled'){
   stageBox.note('For a Commonwealth, complete a Council hall and meet either of the last two requirements.');
   appendChecks(stageBox.host,report.commonwealth);
   stageBox.note('And either of these two requirements:');appendChecks(stageBox.host,report.scale);
   stageBox.actions().link('Review Council halls','government-institutions');
  }else {stageBox.note('All development paths remain optional. Govern your growing nation through regional programs and seats.');const actions=stageBox.actions();actions.link('Manage programs','government-programs',null,true);actions.link('Review regional seats','civic-settlements');}
  const paths=card('development-paths','Development paths');
  paths.note(report.stage==='tribe'?'Any one qualifying development path advances a Tribe with the required population and village recognition. You may earn several paths.':'Optional milestones for your civilization’s historical development.');
  const pathIcons={agriculture:'dried-apples',industry:'pine-planks',territory:'stone',commerce:'pack-frame'};
  for(const path of report.paths){
   const row=keyNode(element('section',null,'civic-rank-promotion'),'path:'+path.id);
   const earned=path.earnedDay!==undefined;
   row.dataset.developmentStatus=earned?'earned':path.met?'ready':'progress';
   const heading=element('div',null,'civic-development-heading');
   const headingName=element('h4');headingName.append(illustratedLabel(pathIcons[path.id],path.name));
   heading.append(headingName,element('span',earned?'✓ Day '+path.earnedDay:path.met?'Ready for review':path.checks.filter(check=>check.met).length+' / '+path.checks.length+' ready','civic-development-status'));
   row.append(heading);
   if(path.earnedDay===undefined){
    appendChecks(row,path.checks);
    const study=path.checks.find(check=>check.study&&!check.met);
    const actions=ui(row).actions();
    if(study)actions.addControl('study:'+path.id,'Research '+techName(study.study),()=>research(study.study));
    else if(!path.met)actions.link('Review '+path.name.toLowerCase(),({agriculture:'build-worksites',industry:'industry',territory:'frontier',commerce:'trade-markets'})[path.id]??'civic-settlements');
   }
   paths.host.append(row);
  }
 }else if(page==='government-institutions'){
  const report={stage:developmentStage(me)};
  stageRibbon(content,report.stage);
  top.actions().link('Review national development','government-development');
  top.actions().link('Manage development programs','government-programs');
  const effects={
   'council-hall':'The first completed hall adds six national districts. A local hall is required for a regional seat. No permanent workers required.',
   'records-office':'One permanent worker authorizes national charters and Industrial Development. A Learning charter and a regional seat need a staffed local office.',
   'public-works':'One permanent worker enables local housing delegation and Food Security; a Commonwealth can authorize regional Public Works projects.'
  };
  const buildings=card('institutions','Civic buildings');
  const {bySettlement}=economicIndex(s);
  const ownedSites=own.flatMap(town=>(bySettlement.get(town.id)??[]).filter(site=>site.ownerId===me.id&&Object.hasOwn(effects,site.definitionId)));
  const institutionsByType=Map.groupBy(ownedSites,site=>site.definitionId);
  const names=new Map(own.map(town=>[town.id,town.name]));
  for(const [id,effect] of Object.entries(effects)){
   const definition=geographicDefinitions.get(id),gate=definition.placementKnowledge;
   const row=keyNode(element('section',null,'civic-rank-promotion'),'institution:'+id);
   const heading=element('h4',null,'civic-institution-heading');
   const icon=element('img');icon.alt='';icon.src=new URL('../../assets/icons/map-nodes/'+id+'.svg',import.meta.url).href;
   heading.append(icon,catalogueLink(id,definition.name,'place'));row.append(heading);
   ui(row).note(effect);
   const cost=element('p',null,'civic-copy');
   cost.classList.add('civic-material-list');
   for(const requirement of definition.construction.materials)cost.append(catalogueMaterials([requirement]));
   cost.append(element('span',definition.construction.hours+' labour-hours'));
   row.append(cost);
   for(const site of institutionsByType.get(id)??[]){
    const status=site.placementWarning?'Inactive · placement issue':site.lifecycle!=='established'?site.construction?.phase==='plan'?'Planned':'Under construction':
     definition.staffing&&!s.assignments[site.id]?.workers?'Unstaffed':'Operational';
    const control=ui(row).addControl('site:'+site.id,(names.get(site.settlementId)??site.name)+' · '+status,()=>app.api.selectFacility(site));
    control.classList.add('civic-institution-site');
    control.dataset.operation=status==='Operational'?'active':site.placementWarning||status==='Unstaffed'?'blocked':'pending';
   }
   const lock=developmentBuildingBlocker(definition,me);
   if(lock)ui(row).note(lock+'.','civic-warning');
   const actions=ui(row).actions();
   if(!known(gate))actions.addControl('tech:'+gate,'Research '+techName(gate),()=>research(gate));
   if(!lock&&known(gate))actions.addControl('plan:'+id,'Place '+definition.name,()=>app.api.startBuild(id));
   buildings.host.append(row);
  }
  buildings.actions().link('Manage local delegation','national-economy');
  if(report.stage==='commonwealth'){
   const administration=territorialAdministration(s),seats=card('regional-seats','Regional seats');
   administrationRows(seats,administration);
   seats.note('Each operational seat adds '+regionalSeatRules.districts+' districts. Commission up to '+regionalSeatRules.maxSeats+' seats in Government → Settlements.');
   for(const row of administration.seats){
    seats.note(row.town.name+' · '+(row.active?'Operational':row.blocker.detail),row.active?'civic-copy':'civic-warning');
    if(row.town.ownerId!==me.id)seats.actions().addControl('revoke:'+row.town.id,'Revoke '+row.town.name+' seat',()=>seatAction('revoke',row.town.id,JSON.stringify(row.seat)));
   }
   seats.actions().link('Review regional settlements','civic-settlements');
  }
 }else if(page==='government-programs'){
  const report={stage:developmentStage(me)};
  stageRibbon(content,report.stage);
  top.note('Choose an objective, review exact commitments and authorize the program. Existing manual control stays available.');
  top.actions().link('Review institution authority','government-institutions');
  const foodHeading=programSection('food',{app,context,refresh,content,keyNode});
  if(foodHeading){
   const foodProgram=regionalFoodReport(s,w);
   const foodUi=ui(foodHeading),draft=context.regionalFood,projection=governmentProgramStatus(s,w,'food');
   const foodAction=(action,options={})=>{
    if(action==='authorize'&&!reviewProgramConsent(app,draft,options,regionalFoodPlan,refresh))return;
    if(app.economic({type:'regional-program',id:'food',action,...options})!==true)return;
    context.regionalFood.notice='';context.regionalFood.preview=null;
    refresh();
   };
   const reserveStatus=({food,reserve})=>(food.days??0).toFixed(1)+' / '+reserve+' days of food';
   if(foodProgram){
    const {program,rows,blocker}=foodProgram;
    foodUi.note(program.paused?'Paused · carriers finish their current trips':projection?.label??blocker??'Authorized · '+program.target+'-day reserve goal',program.paused||blocker?'civic-warning':'civic-copy');
    for(const entry of rows){
     const line=keyNode(element('div',null,'civic-direction-row civic-program-entry'),'food-status:'+entry.townId);
     line.append(element('h4',entry.town.name));
     ui(line).note(reserveStatus(entry)+' · '+entry.carriersUsed+' / '+entry.carriers+' program carriers · '+entry.keepFree+' workers kept free');
     programProgress(line,'Food reserve days',entry.food.days,entry.reserve);
     const status=projection?.rows.find(row=>row.townId===entry.townId);if(status)ui(line).note(status.label+' · '+status.detail,'civic-program-status');
     for(const route of entry.routes){
      const source=own.find(town=>town.id===route.originId);
      const detail=element('p',null,'civic-copy');
      detail.append(catalogueLink(route.resourceId,null,'good'),' from '+(source?.name??'Former settlement')+' · '+transportStatusLabels[route.status]);
      if(route.trip?.cargo)detail.append(' · '+formatQuantity(route.resourceId,route.trip.cargo)+' aboard');
      if(route.lastDelivery)detail.append(' · Last delivered '+formatQuantity(route.resourceId,route.lastDelivery.amount));
      line.append(detail);
      ui(line).actions().addControl('food-route:'+route.id,'Inspect shipment',()=>{
       app.api.layout.openPage('logistics');app.refreshLogistics();app.logistics.focusRoute(route.id);
      });
     }
     if(!entry.routes.length&&(entry.food.days??0)<entry.reserve)ui(line).note('No program shipment is assigned.','civic-warning');
     foodHeading.append(line);
    }
    const actions=foodUi.actions();
    actions.addControl('food-pause',program.paused?'Resume program':'Pause program',()=>foodAction(program.paused?'resume':'pause'),program.paused&&Boolean(blocker));
    actions.addControl('food-revoke','Revoke program',()=>foodAction('revoke'));
   }else{
    const blocker=regionalAuthorityBlocker(s,'food');
    if(blocker)foodUi.note(blocker,'civic-warning');
    else{
     const draft=context.regionalFood;
     foodUi.note('Choose settlements that can share food and review the carriers, supplies and travel time before authorizing.');
     const settings=element('div',null,'civic-direction-settings');
     const targetLabel=element('label','Target days of food','civic-picker'),target=element('select');
     for(const n of [7,14,21,30,45,60,90])target.append(new Option(String(n),String(n),false,draft.target===n));
     target.onchange=event=>{draft.target=Number(event.currentTarget.value);draft.notice='';draft.preview=null;refresh();};
     targetLabel.append(target);settings.append(targetLabel);foodHeading.append(settings);
     for(const town of own.filter(town=>!town.placementWarning&&workforceSummary(s,town).population)){
      const line=keyNode(element('div',null,'civic-direction-row civic-program-scope'),'food-scope:'+town.id);
      const selection=draft.scope.get(town.id);
      const scopeLabel=element('label',null,'civic-program-check'),include=element('input');include.type='checkbox';include.checked=Boolean(selection);
      include.onchange=event=>{
       if(event.currentTarget.checked)draft.scope.set(town.id,{townId:town.id,carriers:2,keepFree:4});
       else draft.scope.delete(town.id);
       draft.notice='';draft.preview=null;refresh();
      };
      include.disabled=!selection&&draft.scope.size>=regionalLimits.towns;
      scopeLabel.append(include,town.name);line.append(scopeLabel);
      if(selection){
       for(const [key,label,max] of [['carriers','Carrier cap',regionalLimits.carriers],['keepFree','Workers kept free',regionalLimits.keepFree]]){
        const controlLabel=element('label',label,'civic-picker'),control=element('input');control.type='number';control.min=0;control.max=max;
        control.setAttribute('aria-label',town.name+' '+label.toLowerCase());control.value=selection[key];
        control.onchange=event=>{
         selection[key]=Math.min(max,Math.max(0,Math.trunc(Number(event.currentTarget.value))));draft.notice='';draft.preview=null;refresh();
        };
        controlLabel.append(control);line.append(controlLabel);
       }
      }
      foodHeading.append(line);
     }
     const options={scope:[...draft.scope.values()],target:draft.target};
     foodUi.note(draft.target+'d target · '+draft.scope.size+' towns · '+options.scope.reduce((sum,row)=>sum+row.carriers,0)+' carrier caps','civic-program-status');
     foodUi.actions().addControl('food-preview','Review Food Security plan',()=>{
      draft.notice='';draft.preview=regionalFoodPlan(app.state,app.record.world,options);refresh();
     },draft.scope.size<2);
     programNotice(foodUi,draft);
     if(draft.preview){
      const {rows,token,shipments,blocker}=draft.preview;
      if(blocker)foodUi.note(blocker,'civic-warning');
      for(const row of rows){
       const line=keyNode(element('div',null,'civic-direction-row civic-program-entry'),'food-proposal:'+row.town.id);
       line.append(element('h4',row.town.name));ui(line).note(reserveStatus(row));programProgress(line,'Food reserve days',row.food.days,row.reserve);
       if(row.blocker)ui(line).note(row.blocker,'civic-warning');
       if(row.shipment){
        const {origin,id,load,workers,firstDeliveryDay,missedMeals}=row.shipment;
        const detail=element('p',null,missedMeals?'civic-warning':'civic-copy');
        detail.append(formatQuantity(id,load)+' ',catalogueLink(id,null,'good'),' from '+origin.name+' · '+workers+' carriers · first delivery in '+firstDeliveryDay+' days'+(missedMeals?' · projected shortage before arrival':''));
        line.append(detail);
       }
       foodHeading.append(line);
      }
      if(!blocker&&shipments.length)foodUi.actions().addControl('food-authorize','Authorize Food Security',()=>foodAction('authorize',{...options,token}),false,true);
     }
    }
   }
  }
  if(report.stage==='commonwealth')renderIndustryProgram({app,own,context,refresh,ui,content,keyNode});
  if(report.stage==='commonwealth'){
   renderWorksProgram({app,own,context,refresh,ui,content,keyNode});
   const shell=keyNode(element('details',null,'civic-program'),'housing-investment');
   shell.open=context.showHousingInvestment; shell.append(element('summary','Local housing targets'));
   shell.ontoggle=event=>{const open=event.currentTarget.open;if(open!==context.showHousingInvestment){context.showHousingInvestment=open;refresh();}};
   content.append(shell);
   if(shell.open){
   const host=element('div',null,'civic-program-body');shell.append(host);
   const investment={...ui(host),host};
   if(context.housingScope!=='all'&&!own.some(town=>town.id===context.housingScope))context.housingScope='all';
   const proposal=civicHousingPlan(s,context.housingScope,Number(context.housingBuffer));
   if(proposal.blocker)investment.note(proposal.blocker,'civic-warning');
   else{
    investment.note('Set a shelter target from current residents and spare places. Local crews review each project later; approval neither spends/reserves goods immediately nor removes existing shelter.');
    const scopes=element('label','Settlements','civic-picker'),scope=element('select');
    scope.append(new Option('All inhabited settlements','all',false,context.housingScope==='all'));
    for(const town of own)scope.append(new Option(town.name,town.id,false,context.housingScope===town.id));
    scope.onchange=event=>{context.housingScope=event.currentTarget.value;context.housingNotice='';refresh();};
    scopes.append(scope);
    const targets=element('label','Spare places per settlement','civic-picker'),buffer=element('select');
    for(const n of [0,6,12,24,36,48])buffer.append(new Option(String(n),String(n),false,context.housingBuffer===String(n)));
    buffer.onchange=event=>{context.housingBuffer=event.currentTarget.value;context.housingNotice='';refresh();};
    targets.append(buffer);
    const controls=element('div',null,'civic-direction-settings');
    controls.append(scopes,targets);investment.host.append(controls);
    const list=element('div',null,'civic-investment-list');
    for(const row of proposal.rows){
     const line=keyNode(element('section',null,'civic-rank-promotion'),'housing:'+row.id);
     const heading=element('div',null,'civic-development-heading');
     heading.append(element('h4',row.name),element('span',row.shelters?row.shelters+' more shelters':'Covered','civic-development-status'));
     line.dataset.developmentStatus=row.shelters?'progress':'earned';
     line.append(heading);
     const rowUi=ui(line);
     rowUi.row([['Existing capacity',row.capacity+' places'],['Authorized target',row.previousTarget===undefined?'Not set':row.previousTarget+' places'],['Proposed target',row.target+' places'],['Already queued',row.existing?row.existing+' places':'None']]);
     const town=own.find(t=>t.id===row.id);
     if(town&&(row.shelters||row.existing)){
      const crew=workforceSummary(s,town);
      const free=Math.max(0,crew.unassigned-row.policy.keepFree);
      const materials=primitiveHousing.construction.materials[0];
      const logs=localInventories(s,town.id,w.radius).reduce((sum,inv)=>sum+materials.goods.reduce((total,id)=>total+availableQuantity(inv,id),0),0);
      if(row.existing){
       const project=housingReport(s,town,w.radius).project;
       if(project)rowUi.note('Queued project · '+project.status);
      }
      if(row.shelters){
       rowUi.note('Free workers after reserve: '+free+' · Available local logs: '+logs,free<1||logs<materials.amount?'civic-warning':'civic-copy');
       if(free<1||logs<materials.amount)rowUi.note('Future construction currently waits for local labour or timber.','civic-warning');
      }
     }
     list.append(line);
    }
    investment.host.append(list);
    investment.row([['Additional shelters',proposal.jobs],['Deferred timber logs',proposal.logs],['Deferred labour-hours',proposal.hours]]);
    investment.actions().addControl('approve-housing','Authorize housing targets',()=>{
     if(app.economic({type:'apply-civic-housing',scope:context.housingScope,buffer:Number(context.housingBuffer),token:proposal.token})!==true)return;
     context.housingNotice='Housing targets authorized for '+proposal.changed+(proposal.changed===1?' settlement.':' settlements.');
     refresh();
    },!proposal.changed,true);
    if(context.housingNotice){
     const notice=element('p',context.housingNotice,'civic-copy');notice.setAttribute('role','status');investment.host.append(notice);
    }
   }
   }
  }
 }else if(page==='policies'){
  top.note('Policies change how your civilization operates.');
  // A national direction is an explicit proposal, not an automatic AI mode.
  // Preserve the draft selection across live simulation refreshes.
  context.mandateId=Object.hasOwn(nationalMandates,context.mandateId)?context.mandateId:'stability';
  if(!['national','all'].includes(context.mandateScope)&&!own.some(town=>town.id===context.mandateScope)){context.mandateScope='national';context.mandateCharters=false;}
  const includeCharters=context.mandateCharters===true&&context.mandateScope!=='national';
  const mandate=governancePlan(s,context.mandateId,context.mandateScope,{includeCharters});
  const direction=card('national-direction','National direction',mandate.changeCount?mandate.changeCount+' available changes':'No available changes');
  direction.host.classList.add('civic-direction');
  direction.note('Choose a strategy, compare its costs and enact the available laws. Nothing changes until you apply.');
  const settings=element('div',null,'civic-direction-settings');
  const directionLabel=element('label','Direction','civic-picker');
  const directionSelect=keyNode(element('select'),'mandate-select');
  directionSelect.setAttribute('aria-label','Direction');
  for(const [id,{label}] of Object.entries(nationalMandates))directionSelect.append(new Option(label,id,false,id===context.mandateId));
  directionSelect.onchange=event=>{context.mandateId=event.currentTarget.value;context.mandateCharters=false;context.mandateNotice='';refresh();};
  directionLabel.append(directionSelect);
  const scopeLabel=element('label','Settlement scope','civic-picker');
  const scopeSelect=keyNode(element('select'),'mandate-scope');
  scopeSelect.setAttribute('aria-label','Settlement scope');
  scopeSelect.append(new Option('National laws only','national',false,context.mandateScope==='national'));
  if(own.length)scopeSelect.append(new Option('All owned settlements ('+own.length+')','all',false,context.mandateScope==='all'));
  for(const town of own)scopeSelect.append(new Option(town.name+(town.id===me.capitalId?' · Capital':''),town.id,false,context.mandateScope===town.id));
  scopeSelect.onchange=event=>{context.mandateScope=event.currentTarget.value;context.mandateCharters=false;context.mandateNotice='';refresh();};
  scopeLabel.append(scopeSelect);settings.append(directionLabel,scopeLabel);direction.host.append(settings);
  if(mandate.mandate.charter&&context.mandateScope!=='national'){
   const label=element('label',null,'civic-charter-optin');
   const include=keyNode(element('input'),'mandate-charters');
   include.type='checkbox';include.checked=includeCharters;
   include.onchange=event=>{context.mandateCharters=event.currentTarget.checked;context.mandateNotice='';refresh();};
   label.append(include,document.createTextNode(' Include eligible '+settlementCharters[mandate.mandate.charter].name.toLowerCase()+' changes'));
   direction.host.append(label);
  }
  direction.note(mandate.mandate.summary,'civic-direction-summary');
  const currentSummary=element('div',null,'civic-direction-summarybar');
  const scopeDescription=mandate.focuses.length?mandate.focuses.length+' settlement'+(mandate.focuses.length===1?'':'s'):'National laws only';
  currentSummary.append(element('strong',scopeDescription),element('span',mandate.blockedCount?mandate.blockedCount+' unavailable · skipped':'All requested changes eligible'));
  direction.host.append(currentSummary);
  const blockerText=row=>row.blocker?.type==='research'?'Requires '+techName(row.blocker.id):'Stand down the militia first';
  const statusText=row=>row.status==='blocked'?blockerText(row):row.status==='unchanged'?'Already set':'Will change';
  const table=element('div',null,'civic-direction-table');
  table.append(element('h4','National laws'));
  for(const row of mandate.laws){
   const [name,,detail,brief]=policies[row.id];
   const line=keyNode(element('div',null,'civic-direction-row'),'law:'+row.id);
   line.dataset.planStatus=row.status;line.title=detail;
   const title=element('span',null,'civic-direction-title');
   title.append(element('strong',row.id==='migration'?'Internal resettlement':name),element('small',brief??detail));
   const effect=element('span',null,'civic-direction-effect');
   effect.append(element('strong',(row.from?'Active':'Inactive')+' → '+(row.to?'Active':'Inactive')),
    element('small',statusText(row)));
   line.append(title,effect);table.append(line);
  }
  if(mandate.focuses.length){
   table.append(element('h4','Settlement priorities'));
   const local=element('div',null,'civic-direction-towns');
   for(const row of mandate.focuses){
    const line=keyNode(element('div',null,'civic-direction-row'),'focus:'+row.id);
    line.dataset.planStatus=row.status;
    const title=element('span',null,'civic-direction-title');
    title.append(element('strong',row.name),element('small',priorities[row.to].detail));
    const effect=element('span',null,'civic-direction-effect');
    effect.append(element('strong',priorities[row.from].label+' → '+priorities[row.to].label),element('small',statusText(row)));
    line.append(title,effect);local.append(line);
   }
   table.append(local);
  }else direction.note('Suggested local priority: '+priorities[mandate.mandate.priority].label+' · '+priorities[mandate.mandate.priority].detail+' Select a settlement scope to include it.');
  if(mandate.charters.length){
   table.append(element('h4','Settlement charters'));
   for(const row of mandate.charters){
    const line=keyNode(element('div',null,'civic-direction-row'),'charter:'+row.id);
    line.dataset.planStatus=row.status;
    const title=element('span',null,'civic-direction-title'),effect=element('span',null,'civic-direction-effect');
    title.append(element('strong',row.name),element('small',settlementCharters[row.to].detail));
    effect.append(element('strong',(settlementCharters[row.from]?.name??'Unchartered')+' → '+settlementCharters[row.to].name),
     element('small',row.blocker??statusText(row)));
    line.append(title,effect);table.append(line);
   }
  }
  direction.host.append(table);
  direction.note('Other laws, immigration settings, workers, construction and trade orders are not changed. Unavailable changes will be skipped.');
  const apply=direction.actions().addControl('mandate-apply','Apply available direction',()=>{
   if(act('mandate',{mandateId:mandate.mandateId,scope:mandate.scope,includeCharters,token:mandate.token})!==true)return;
   for(const row of mandate.charters)if(row.status!=='blocked')delete context.charterDrafts[row.id];
   context.mandateCharters=false;
   context.mandateNotice=mandate.mandate.label+' enacted · '+mandate.changeCount+' changes.';
   refresh();
  },!mandate.changeCount,true);
  apply.setAttribute('aria-label','Apply available direction');
  const feedback=element('p',context.mandateNotice??'','civic-copy');
  feedback.setAttribute('role','status');feedback.hidden=!context.mandateNotice;direction.host.append(feedback);

  const migration=immigrationOutlook(s,w);
  const intakeOn=migration.unlocked&&migration.policy.percentage>0;
  immigrationSettings({
   box:card('immigration','Immigration',migration.unlocked?(intakeOn?'Intake open':'Intake paused'):'Research required',intakeOn?'active':undefined),
   report:migration,context,refresh,save:input=>app.economic(input),research
  });
  for(const [key,[name,tech,detail]] of Object.entries(policies)){
   const active=c.policies[key],locked=!known(tech),standDown=key==='recruitment'&&c.force;
   const label=key==='migration'?'Internal resettlement':name;
   const box=card(key,label,active?'Active':locked?'Research required':'Inactive',active?'active':undefined);
   box.note(detail+(key==='migration'?' within your nation. This does not add new residents to your nation.':'.'));
   const actions=box.actions();
   if(locked)actions.addControl('tech:'+tech,'Research '+techName(tech),()=>research(tech));
   else actions.action((active?'Revoke ':'Adopt ')+label,'policy',{key},Boolean(standDown),!active);
   if(standDown)box.note('Stand down the militia before changing this policy.');
  }
 }else if(page==='civic-settlements'){
  top.note('Review growth and choose which work each settlement prioritizes.');
  const administration=territorialAdministration(s),commonwealth=developmentStage(me)==='commonwealth';
  if(commonwealth)administrationRows(top,administration);
  const seatsByTown=new Map(administration.seats.map(row=>[row.town.id,row]));
  const charterIcons={agriculture:'dried-apples',industry:'pine-planks',territory:'stone',learning:'records-office'};
  const entries=own.map(town=>{
   const people=cohortTotal(town.cohorts);
   const seat=seatsByTown.get(town.id);
   const rank=town.rank??townReport(s,town,w).rank;
   const needs=Boolean(town.placementWarning||town.housing<people||(s.meals?.[town.id]?.shortfall??0)>0||seat&&!seat.active);
   return {town,people,seat,rank,needs};
  });
  const controls=element('div',null,'civic-roster-controls');
  const query=keyNode(element('input'),'settlement-query');query.type='search';query.placeholder='Find settlement…';query.setAttribute('aria-label','Find settlements');query.value=context.settlementQuery;
  query.oninput=event=>{context.settlementQuery=event.currentTarget.value;context.settlementPage=0;refresh();};
  controls.append(query);
  const sort=keyNode(element('select'),'settlement-sort');sort.setAttribute('aria-label','Sort settlements');
  for(const [id,label] of [['name','Name'],['population','Population'],['rank','Rank'],['attention','Needs attention']])sort.append(new Option(label,id,false,context.settlementSort===id));
  sort.onchange=event=>{context.settlementSort=event.currentTarget.value;context.settlementPage=0;refresh();};controls.append(sort);
  const filter=keyNode(element('select'),'settlement-filter');filter.setAttribute('aria-label','Filter settlements');
  for(const [id,label] of [['all','All settlements'],['needs','Needs attention'],['seat','Regional seats'],['chartered','Chartered']])filter.append(new Option(label,id,false,context.settlementFilter===id));
  filter.onchange=event=>{context.settlementFilter=event.currentTarget.value;context.settlementPage=0;refresh();};controls.append(filter);
  content.append(controls);
  const rankOrder=['Encampment','Village','Town','City'];
  const sorted=entries.filter(row=>row.town.name.toLocaleLowerCase().includes(context.settlementQuery.trim().toLocaleLowerCase())&&
   (context.settlementFilter==='all'||context.settlementFilter==='needs'&&row.needs||context.settlementFilter==='seat'&&row.seat||context.settlementFilter==='chartered'&&row.town.charter))
   .sort((a,b)=>(context.settlementSort==='population'?b.people-a.people:context.settlementSort==='rank'?rankOrder.indexOf(b.rank)-rankOrder.indexOf(a.rank):context.settlementSort==='attention'?Number(b.needs)-Number(a.needs):0)||a.town.name.localeCompare(b.town.name));
  const PAGE=12;const last=Math.max(0,Math.ceil(sorted.length/PAGE)-1);
  context.settlementPage=Math.min(last,context.settlementPage);
  if(!entries.some(row=>row.town.id===context.selectedTown))context.selectedTown=(entries.find(row=>row.town.capital)??entries[0])?.town.id;
  const shown=sorted.slice(context.settlementPage*PAGE,(context.settlementPage+1)*PAGE);
  const ledger=element('div',null,'civic-settlement-ledger');ledger.setAttribute('role','group');ledger.setAttribute('aria-label','Settlement roster');
  for(const {town,people,seat,rank,needs} of shown){
   const control=keyNode(button(null,()=>{context.selectedTown=town.id;refresh();}),'roster:'+town.id);
   control.className='civic-settlement-row';control.dataset.townId=town.id;control.dataset.selected=String(context.selectedTown===town.id);
   control.setAttribute('aria-label','Select '+town.name);control.setAttribute('aria-pressed',String(context.selectedTown===town.id));control.dataset.attention=String(needs);
   const name=element('span',null,'civic-settlement-name');const marker=element('img');marker.alt='';marker.src=new URL('../../assets/icons/map-nodes/'+(town.capital?'capital':'settlement')+'.svg',import.meta.url).href;
   const identity=element('span');identity.append(element('strong',town.name),element('small',rank+(town.capital?' · Capital':'')));name.append(marker,identity);
   const food=settlementFood(s,town,w.radius),metrics=element('span',null,'civic-settlement-values');metrics.append(element('strong',people.toLocaleString()),element('small',food.days==null?'No residents':food.days.toFixed(1)+'d food'));
   const roles=element('span',null,'civic-settlement-roles');
   if(town.charter)roles.append(illustratedLabel(charterIcons[town.charter],settlementCharters[town.charter].name));
   else roles.append(element('small','Unchartered'));
   if(seat){const flag=element('small',seat.active?'Seat · +4 districts':'Seat suspended');flag.dataset.tone=seat.active?'active':'warning';roles.append(flag);}
   if(needs){const alert=element('small','Needs attention');alert.dataset.tone='warning';roles.append(alert);}
   control.append(name,metrics,roles);ledger.append(control);
  }
  if(!shown.length)ledger.append(element('p','No settlements match these filters.','civic-copy'));
  content.append(ledger);
  if(last){const pages=ui(content).actions();pages.addControl('settlement-prev','Previous',()=>{context.settlementPage--;refresh();},!context.settlementPage);pages.note('Page '+(context.settlementPage+1)+' / '+(last+1));pages.addControl('settlement-next','Next',()=>{context.settlementPage++;refresh();},context.settlementPage===last);}
  const selectedTown=own.find(town=>town.id===context.selectedTown);
  if(selectedTown){
   const town=selectedTown;
   const report=townReport(s,town,w),box=card(town.id,town.name,report.rank);box.host.classList.add('civic-settlement-detail');
   box.host.dataset.selectedTown=town.id;
   if(!shown.some(row=>row.town.id===town.id))box.note('Selected settlement is outside the current roster results.');
   box.row([['Sheltered',Math.min(report.people,town.housing)+' of '+report.people],['Wellbeing',report.wellbeing+' / 100'],
    ['Food reserves',report.days.toFixed(1)+' days'],['Last month fed',report.mealCoverage===null?'No review yet':report.mealCoverage.toFixed(1)+'%'],['Main industry',geographicDefinitions.get(report.focus)?.name??pretty(report.focus)]]);
   const promotion=report.promotion;
   if(promotion){
    const details=keyNode(element('section',null,'civic-rank-promotion'),'promotion:'+town.id);
    details.append(element('h4','Next rank: '+promotion.name));
    const renderChecks=checks=>{
     const list=element('ul',null,'civic-rank-checks');
     for(const {label,value,target,met} of checks){
      const row=element('li');row.dataset.met=String(met);
      const amount=Number.isInteger(value)?value:value.toFixed(1);
      row.append(element('span',label),element('strong',amount+' / '+target));
      list.append(row);
     }
     details.append(list);
    };
    renderChecks(promotion.checks);
    if(promotion.roleOptions.length){
     details.append(element('p','Qualify through either livelihood below.','civic-copy'));
     for(const role of promotion.roleOptions){
      details.append(element('h5',role.name+(role.met?' · Ready':'')));
      renderChecks(role.checks);
     }
    }
    if(promotion.reviewRequired){
     const copy=promotion.met?'On track for the next monthly review.':'Meet the requirements to start or continue your review.';
     details.append(element('p',promotion.reviewCount+' / '+promotion.reviewRequired+' consecutive reviews passed. '+copy,'civic-copy'));
    }
    box.host.append(details);
   }
   if(report.shortfall>0)box.note('Food insecure · '+report.shortfall.toFixed(1)+' rations short at the latest meal.','civic-warning');
   report.alerts.forEach(text=>box.note(text,'civic-warning'));
   const focus=box.actions();
   for(const [key,{label,detail}] of Object.entries(priorities)){
    const active=(town.priority??'balanced')===key,blocked=priorityBlocker(me,key);
    const b=focus.action(label,'priority',{townId:town.id,key},active||Boolean(blocked));
    b.setAttribute('aria-pressed',String(active));b.title=detail+(blocked?' Requires '+techName(blocked.id)+'.':'');
   }
   const activePriority=priorities[town.priority??'balanced'];
   box.note('Current priority: '+activePriority.label+' · '+activePriority.detail);
   if(priorityBlocker(me,'knowledge'))box.actions().addControl('tech:record-keeping:'+town.id,'Unlock Knowledge priority',()=>research('record-keeping'));
   const charterDraft=context.charterDrafts[town.id]??town.charter??'';
   const charterForm=keyNode(element('section',null,'civic-rank-promotion'),'charter-form:'+town.id);
   const picker=element('label','Settlement charter','civic-picker'),options=element('select');
   options.append(new Option('Unchartered','',false,!charterDraft));
   for(const [id,definition] of Object.entries(settlementCharters)){
    const locked=(town.charter??'')!==id&&charterBlocker(s,me,town,id);
    options.append(new Option(definition.name+(locked?' · Locked':''),id,false,charterDraft===id));
   }
   options.onchange=event=>{context.charterDrafts[town.id]=event.currentTarget.value;refresh();};
   picker.append(options);charterForm.append(picker);
   const selected=settlementCharters[charterDraft],current=settlementCharters[town.charter];
   const blocker=charterDraft!==(town.charter??'')?charterBlocker(s,me,town,charterDraft||null):null;
   const charterUi=ui(charterForm);
   const badge=element('p','Current charter · '+(current?.name??'Unchartered'),'civic-charter-badge');
   badge.dataset.active=String(Boolean(current));charterForm.append(badge);
   if(selected){
    const factors=element('div',null,'civic-charter-factors');
    const labels={food:'Food processing',manufacturing:'Manufacturing','wood-gathering':'Timber','stone-gathering':'Surface stone',research:'Research'};
    for(const [id,factor] of Object.entries(selected.factors)){
     const amount=Math.round((factor-1)*100);
     const chip=element('span',labels[id]+' '+(amount>0?'+':'')+amount+'%');
     chip.dataset.effect=amount>0?'benefit':'cost';factors.append(chip);
    }
    charterForm.append(factors);charterUi.note(selected.detail);
    if(selected.planning){
     charterUi.note(selected.planning);
     charterUi.actions().link('Review development programs','government-programs');
    }
   }
   if(blocker)charterUi.note(blocker,'civic-warning');
   if(charterDraft!==(town.charter??''))charterUi.actions().addControl('save-charter:'+town.id,'Apply charter',()=>{
    if(app.economic({type:'set-charter',townId:town.id,charter:charterDraft||null})===true){delete context.charterDrafts[town.id];refresh();}
   },Boolean(blocker));
   box.host.append(charterForm);
   if(commonwealth&&!town.capital){
    const seatBox=keyNode(element('section',null,'civic-rank-promotion'),'regional-seat:'+town.id);
    seatBox.append(element('h4','Regional seat'));box.host.append(seatBox);
    const view=ui(seatBox),active=administration.seats.find(row=>row.town.id===town.id);
    if(active){
     view.note(active.active?'Operational · +'+regionalSeatRules.districts+' districts':active.blocker.detail,active.active?'civic-copy':'civic-warning');
     const capacityAfter=administration.limit-(active.active?regionalSeatRules.districts:0);
     view.note('Revocation leaves '+capacityAfter+' district capacity and keeps '+administration.used+' existing claims.');
     routeLink(view,active.route);
     view.actions().addControl('revoke:'+town.id,'Revoke regional seat',()=>seatAction('revoke',town.id,JSON.stringify(active.seat)));
    }else{
     const quote=context.regionalSeatQuotes.get(town.id);
     view.actions().addControl('review:'+town.id,quote?'Refresh seat preview':'Review regional seat',()=>{
      context.regionalSeatQuotes.set(town.id,regionalSeatPlan(app.state,town.id));refresh();
     });
     if(quote){
      const {byOrigin,byDestination}=routeCrews(s);
      const routes=[...(byOrigin.get(town.id)??[]),...(byDestination.get(town.id)??[])].filter(route=>route.originId===me.capitalId||route.destinationId===me.capitalId);
      if(routes.length>1){
       const label=element('label','Capital supply route','civic-picker'),select=element('select');
       for(const route of routes)select.append(new Option(goodName(route.resourceId)+' · '+route.workers+' carriers · '+(route.lastDelivery?' delivered day '+(route.lastDelivery.day+1):'no delivery yet'),route.id,false,route.id===quote.route?.id));
       select.onchange=event=>{context.regionalSeatQuotes.set(town.id,regionalSeatPlan(app.state,town.id,event.currentTarget.value));refresh();};
       label.append(select);seatBox.append(label);
      }
      if(quote.reviewChanged)view.note('Conditions changed. Review the updated seat before commissioning.','civic-warning civic-review-notice');
      const list=element('ul',null,'civic-rank-checks civic-seat-checks');
      for(const {label,met,detail} of quote.checks){
       const line=element('li');line.dataset.met=String(met);line.append(element('span',(met?'✓ ':'○ ')+label),element('strong',detail));list.append(line);
      }
      seatBox.append(list);
      if(quote.route?.lastDelivery)view.note('Capital route delivered '+formatQuantity(quote.route.resourceId,quote.route.lastDelivery.amount)+' on day '+(quote.route.lastDelivery.day+1)+'.');
      if(quote.blocker)view.note(quote.blocker,'civic-warning');
      else view.note('Capacity '+administration.limit+' → '+(administration.limit+regionalSeatRules.districts)+' · '+administration.used+' districts in use. Claims still use the capital for supply.');
      routeLink(view,quote.route);
      const civic=view.actions();
      civic.link('Review civic buildings','government-institutions');
      if(!quote.office){
       const office=(economicIndex(s).bySettlement.get(town.id)??[]).find(site=>site.definitionId==='records-office');
       if(office)civic.addControl('office:'+office.id,'Inspect local Records Office',()=>app.api.selectFacility(office));
      }
      civic.addControl('commission:'+town.id,'Commission regional seat',()=>seatAction('commission',town.id,quote.token,quote.route?.id),!quote.ready,true);
     }
    }
   }
   box.actions().addControl('town:'+town.id,'Manage '+town.name,()=>app.api.selectSettlement(town,'overview'));
  }
 }else if(page==='frontier'){
  receipt();
  const administration=territorialAdministration(s);
  administrationRows(top,administration);
  top.row([['Capital supply range',reach(s)/1000+' km']]);
  if(developmentStage(me)==='commonwealth')top.actions().link('Review regional seats','civic-settlements');
  top.actions().link('View expeditions'+(missions.length?' · '+missions.length:''),'expeditions');
  const surveyed=new Set(c.surveyed),claimable=new Set(frontier(s,w)),inProgress=new Set(missions.map(m=>m.cell));
  const allCells=[...new Set([...Object.keys(c.claims).map(Number),...explorationFrontier(s,w)])];
  const filter=element('label','Show districts','civic-picker'),choices=element('select');
  for(const [id,label] of [['all','All districts'],['survey','Needs survey'],['claim','Claimable'],['owned','Owned'],['busy','Surveys underway']])choices.append(new Option(label,id,false,(context.frontierFilter??'all')===id));
  choices.onchange=event=>{context.frontierFilter=event.currentTarget.value;panel.dataset.offset=0;refresh();};filter.append(choices);content.append(filter);
  const cells=allCells.filter(cell=>({survey:()=>!surveyed.has(cell)&&!inProgress.has(cell),claim:()=>surveyed.has(cell)&&claimable.has(cell)&&s.owners[cell]!==me.id&&!inProgress.has(cell),owned:()=>s.owners[cell]===me.id,busy:()=>inProgress.has(cell)}[context.frontierFilter]?.()??true));
  if(!cells.length)top.note(allCells.length?'No districts match this filter.':'No reachable frontier districts have been identified.');
  const size=8,last=Math.max(0,Math.ceil(cells.length/size)-1),offset=Math.min(Number(panel.dataset.offset??0),last);
  if(last){
   const nav=top.actions();
   nav.addControl('prev','Previous districts',()=>{panel.dataset.offset=offset-1;refresh();},!offset);
   nav.addControl('next','Next districts',()=>{panel.dataset.offset=offset+1;refresh();},offset===last);
   top.note('Page '+(offset+1)+' of '+(last+1)+' · '+cells.length+' districts');
  }
  for(const cell of cells.slice(offset*size,(offset+1)*size)){
   const ownerId=s.owners[cell],ownCell=ownerId===me.id,seen=surveyed.has(cell),busy=inProgress.has(cell);
   const host=seen&&contacts.find(n=>n.id===ownerId)?.name;
   const badge=busy?'Survey underway':ownCell?'Your district':seen?(host??(ownerId?'Foreign district':'Surveyed')):'Unsurveyed';
   const box=card('district:'+cell,'Cell '+cell,badge,busy?'active':undefined);
   let plan;try{plan=frontierPlan(s,w,cell);}catch{box.note('No habitable site.');continue;}
   const {km,position,area,days:travel,stone}=plan;
   box.note(Math.round(km)+' km from capital · '+Math.ceil(area)+' km²');
   const actions=box.actions();
   actions.addControl('locate:'+cell,'Locate on globe',()=>app.api.focusSite(position));
   if(!travel){box.note('No verified trail in range. Try Pathfinding or Frontier mandate.','civic-warning');continue;}
   if(busy){box.note('This party is on its way.');continue;}
   if(!seen){
    box.note(days(travel*2)+' round trip · '+4*travel+' scout rations or '+8*travel+' expedition rations');
    actions.addControl('action:scout:'+cell,'Scout · 2 workers',()=>dispatch('scout',{cell}),crew.unassigned<parties.scout||rations<travel*4,true);
    actions.action('Expedition · 4 workers','expedition',{cell},crew.unassigned<parties.expedition||rations<travel*8);
    if(crew.unassigned<parties.scout||rations<travel*4)box.note('Free two capital workers and stock '+4*travel+' rations to scout.','civic-warning');
   }else if(ownCell){
    if(s.settlements.some(a=>a.cell===cell))box.note('A settlement already occupies this district.');
    else if(!known('colonies'))actions.addControl('tech:colonies','Research Colonization',()=>research('colonies'));
    else actions.action('Found outpost · 12 residents','outpost',{cell},false,true);
   }else if(ownerId&&s.settlements.some(a=>a.cell===cell)){
    box.note('Settlements are protected.');
   }else if(!claimable.has(cell)){
    box.note('Claims must touch your current border.');
   }else{
    const foreign=s.nations.find(n=>n.id===ownerId),protectedByPact=c.relations[ownerId]?.pact;
    const blocked=!administration.available||crew.unassigned<3||rations<travel*6||
     availableQuantity(s.inventories[inventoryId(t.id)],'stone')<stone||Boolean(foreign&&(!c.force||protectedByPact));
    box.row([['Capital stone',availableQuantity(s.inventories[inventoryId(t.id)],'stone')+' / '+stone+' required'],['Free capital workers',crew.unassigned+' / 3 required'],['Capital rations',Math.floor(rations)+' / '+travel*6+' required']]);
    if(foreign)box.note('Border strength '+borderStrength(s,foreign,w));
    actions.action(foreign?'Contest district':'Claim territory',foreign?'contest':'claim',{cell},blocked,true);
    if(blocked)box.note(!administration.available?'Administration at capacity. Review Council halls and regional seats.':protectedByPact?'A non-aggression pact protects this district.':foreign&&!c.force?'Recruit a militia to contest this district.':'Check capital workers and local supplies.','civic-warning');
   }
  }
  top.actions().link('Review foreign relations','relations');
 }else if(page==='expeditions'){
  if(!missions.length)empty('no-expeditions','No parties away','Returning scouts reveal territory and make contact with civilizations they encounter.','Survey the frontier','frontier');
  for(const m of missions){
   const box=card('survey:'+m.cell,(m.action==='scout'?'Scout party':'Expedition')+' · Cell '+m.cell,'Away','active');
   box.row([['Crew',m.crew],['Expected back',days(m.due-s.day)]]);
   const plan=frontierPlan(s,w,m.cell);
   box.actions().addControl('locate:'+m.cell,'Locate on globe',()=>app.api.focusSite(plan.position));
  }
  if(missions.length)top.actions().link('Find another district','frontier');
 }else if(page==='caravans'){
  top.row([['Crews away',cargo.length],['Completed barters',c.trades]]);
  if(!cargo.length)empty('no-caravans','No caravans underway','New trades and diplomatic gifts will be tracked here.','Compare barter offers','barter');
  for(const [index,m] of c.missions.entries())if(m.cargo&&!m.actorId){
   const partner=contacts.find(n=>n.id===m.key);
   const state=m.blocked?(m.returning?'Return blocked by storage':'Waiting for storage'):m.returning?'Returning cargo':'On the trail';
   const box=card('caravan:'+m.key+':'+index,(m.action==='gift'?'Gift to ':'Barter with ')+(partner?.name??'Neighbor'),state,m.blocked?'warning':'active');
   box.row([['Workers away',m.crew],[m.returning?'Expected back':'Expected arrival',m.blocked?'Not yet known':days(m.due-s.day)]]);
   listCargo(box,m);
   if(m.blocked)box.note(m.returning?'Clear room in the original stores so the crew can unload.':'The crew is holding its cargo until the receiving stores have room.','civic-warning');
   const actions=box.actions();
   if(m.blocked&&!m.returning)actions.action('Recall caravan','recall',{key:index});
   if(partner)actions.link('View partner','relations',partner.id);
  }
  const latest=lastCaravanOutcome(context,s.events);
  if(latest){
   const [label,detail]=latest.result;
   const report=card('last-caravan-outcome',label,'Day '+latest.day,'active');
   report.note(detail);
  }
  if(cargo.length)top.actions().link('Compare barter offers','barter');
  const history=c.tradeHistory??[];
  if(history.length){
   const recent=card('trade-history','Exchange history');
   for(const deal of history.slice(-10).reverse())recent.note('Day '+deal.day+' · '+goodName(deal.give)+' '+formatQuantity(deal.give,deal.q)+
    ' ⇄ '+goodName(deal.get)+' '+formatQuantity(deal.get,deal.k)+' · '+(contacts.find(n=>n.id===deal.key)?.name??'Partner'));
  }
 }else if(['relations','treaties','barter'].includes(page)){
  const selected=partnerPage();
  if(selected){
   const {n,r,partner}=selected,key=n.id;
   context.partner=key;
   if(page==='relations'){
    const travel=caravanDays(s,w,n),blocked=caravanBlocker(s,w,n,travel,['tools',2]);
    const knownTowns=s.settlements.filter(town=>town.ownerId===key);
    const exchanges=(c.tradeHistory??[]).filter(row=>row.key===key&&row.day>=s.day-90);
    partner.row([['Development style',n.personality??'Independent'],['Known settlements',knownTowns.length],
     ['Recent exchanges',exchanges.length],['Grievances',r.grievances??0],['Border tension',r.dispute===undefined?'Low':'Disputed district']]);
    for(const town of knownTowns.slice(0,6))partner.note(town.name+' · '+town.rank+' · '+Object.values(town.cohorts).reduce((a,b)=>a+b,0)+' residents');
    if(r.dispute!==undefined&&c.claims[r.dispute])partner.actions().action('Cede disputed district','cede-dispute',{key});
    partner.note('A delivered gift earns 10 standing.');
    partner.actions().action('Send gift · 2 tools','gift',{key},Boolean(blocked));
    if(blocked)partner.note(blocked,'civic-warning');
    const routes=partner.actions();
    routes.link('Propose barter','barter',key,true);routes.link('Review treaties','treaties',key);
   }else if(page==='treaties'){
    for(const [id,label,detail,tech] of [
     ['access','Territorial access','Allows temporary worksites in foreign territory and triples caravan range.',null],
     ['pact','Non-aggression','Prevents clashes between these civilizations.','envoys']
    ]){
     const box=card(id,label,r[id]?'In force':'Not agreed',r[id]?'active':undefined);
     box.note(detail);
     if(!r[id]){
      const min=agreements[id],need=!known(tech);
      if(r.standing<min||need)box.note('Requires '+min+' standing'+(tech?' and '+techName(tech):'')+'.','civic-warning');
      if(need)box.actions().addControl('tech:'+tech,'Research '+techName(tech),()=>research(tech));
      box.actions().action('Request '+label.toLowerCase(),id,{key},r.standing<min||need,true);
     }
    }
    const exchange=card('exchange-pact','Trade pact',r.tradePact?'In force':r.embargo?'Embargo in force':'Available for negotiation');
    if(!r.tradePact)exchange.actions().action('Request trade pact','trade-pact',{key},r.embargo||r.standing<exchangeRules.treatyStanding);
    exchange.actions().action(r.embargo?'Lift embargo':'Impose embargo','embargo',{key});
    exchange.note('Standing '+r.standing+' · Grievances '+(r.grievances??0));
    top.actions().link('Back to contacts','relations',key);
   }else{
    const travel=caravanDays(s,w,n);
    partner.actions().link('View caravans'+(cargo.length?' · '+cargo.length:''),'caravans');
    receipt();
    const invitation=c.invitations?.find(row=>row.key===key&&row.day+exchangeRules.invitationLifetime>s.day);
    if(invitation&&!r.embargo){
     const offer=card('foreign-proposal',n.name+' proposes an exchange','Received on day '+invitation.day);
     const {origin,destination,travel,pantry,blocker}=invitationPreview(s,w,invitation);
     if(origin&&destination)offer.note(origin.name+' → '+destination.name);
     if(invitation.need?.kind==='food'&&destination)
      offer.note('When requested, '+destination.name+' was projected to run short of food in '+days(invitation.need.days)+'.');
     offer.host.append(exchangeTerms(invitation.give,invitation.q,invitation.get,invitation.k));
     if(travel)offer.note(days(travel)+' round trip · '+exchangeRules.crew+' workers · '+travel*exchangeRules.crew+' travel rations');
     if(pantry)offer.note(pantry);
     if(blocker)offer.note(blocker,'civic-warning');
     offer.actions().addControl('accept-partner-proposal','Accept partner proposal',()=>dispatch('exchange',{...invitation,invitationDay:invitation.day}),Boolean(blocker),true);
    }
    context.exchanges??={};
    content.append(exchangePanel(s,w,n,context.exchanges[key]??={},(action,args)=>
     action==='cancel-exchange'?act(action,args):dispatch(action,args),refresh));
    const rows=market(s,n,w).map(row=>({...row,blocker:row.accepted&&row.enough?
     caravanBlocker(s,w,n,travel,[row.give,row.q,row.get,row.k]):null}));
    const viable=rows.filter(row=>row.accepted&&row.enough&&!row.blocker&&!r.embargo);
    const fixed=keyNode(element('details',null,'catalogue-group'),'fixed-barter:'+key);
    fixed.open=context.fixedBarter===true;
    fixed.ontoggle=event=>{
     context.fixedBarter=event.currentTarget.open;
    };
    fixed.append(element('summary','Fixed barter offers'));
    ui(fixed).note(travel?days(travel)+' round trip from your capital · 2 workers · '+2*travel+' travel rations · +3 standing on delivery':'No capital-to-capital caravan trail in range.');
    content.append(fixed);
    if(!viable.length)ui(fixed).note(r.embargo?'Trade is suspended under the embargo.':rows.find(row=>row.blocker)?.blocker??'No fixed barter is ready at the current stocks and standing.','civic-warning');
    const unavailable=rows.filter(row=>!viable.includes(row)),show=context.showUnavailable.has(key);
    for(const row of [...viable,...(show?unavailable:[])]){
     const {give,q,get,k,offer,accepted,enough,blocker}=row,ready=accepted&&enough&&!blocker&&!r.embargo;
     const box=card('offer:'+key+':'+offer,ready&&row===viable[0]?'Suggested exchange':'Exchange',ready?'Ready':!accepted?'Declined':!enough?'Stock short':'Blocked');
     fixed.append(box.host);
     listCargo(box,{cargo:[{id:give,amount:q,to:n.capitalId},{id:get,amount:k,to:t.id}]});
     if(blocker)box.note(blocker,'civic-warning');
     const send=box.actions().addControl('action:trade:'+offer,'Send caravan',()=>dispatch('trade',{key,offer}),!ready,row===viable[0]);
     send.setAttribute('aria-label','Send caravan · '+q+' '+pretty(give)+' ⇄ '+k+' '+pretty(get));
    }
    if(unavailable.length){
     const toggle=ui(fixed).actions().addControl('unavailable:'+key,(show?'Hide':'Show')+' unavailable offers · '+unavailable.length,()=>{
      if(show)context.showUnavailable.delete(key);else context.showUnavailable.add(key);
      refresh();
     });
     toggle.setAttribute('aria-expanded',String(show));
    }
   }
  }
 }else if(page==='forces'){
  const units=formations(s).filter(unit=>unit.ownerId===s.playerId);
  const militaryAct=args=>app.economic({type:'military',...args});
  const overview=card('formations-overview','Military formations',units.length+' formations');
  overview.row([['Serving',units.reduce((sum,row)=>sum+row.members,0)],['Home',units.filter(row=>row.phase==='home').length],['Away',units.filter(row=>row.phase!=='home').length]]);
  overview.note('Formations use local workers and equipment. Field orders pay extra provisions for the march, station and return; residents still count in settlement demand.');
  const enlist=card('formation-recruit','Raise a formation');
  const recruitTown=own.find(town=>town.id===context.recruitTown)??t;
  const picker=element('select');picker.setAttribute('aria-label','Recruiting settlement');
  for(const town of own)picker.append(new Option(town.name,town.id,false,town.id===recruitTown.id));
  picker.onchange=event=>{context.recruitTown=event.currentTarget.value;refresh();};
  const enlistLabel=element('label','Recruiting settlement','civic-picker');enlistLabel.append(picker);enlist.host.append(enlistLabel);
  for(const [id,def] of formationTypes){
   const plan=recruitmentPlan(s,w,recruitTown.id,id);
   enlist.row([[def.name,def.members+' recruits'],['Equipment',Object.entries(def.equipment).map(([good,count])=>count+' '+goodName(good)).join(', ')],['Provisions',plan.cost+' rations']]);
   if(plan.blocker)enlist.note(plan.blocker,'civic-warning');
   enlist.actions().addControl('recruit:'+id,'Raise '+def.name,()=>militaryAct({action:'recruit',townId:recruitTown.id,formationType:id}),Boolean(plan.blocker),true);
  }
  const homeUnits=units.filter(unit=>unit.phase==='home');
  if(!homeUnits.some(unit=>unit.id===context.formationPlanner)){
   context.formationPlanner=homeUnits[0]?.id;context.formationQuery='';
  }
  const townNames=new Map(s.settlements.map(town=>[town.cell,town.name]));
  const districtName=cell=>townNames.has(cell)?townNames.get(cell)+' · district '+cell:'District '+cell;
  // Compute eligible targets once for the active planner, not for every unit.
  const optionKey=[s.owners,s.settlements,s.facilities,s.military?.wars,s.playerId];
  let options=context.militaryOptions?.key.every((value,i)=>value===optionKey[i])?context.militaryOptions.rows:null;
  if(homeUnits.length&&!options){
   const facilities=new Set(s.facilities.map(site=>site.cell));
   const townByCell=new Map(s.settlements.map(town=>[town.cell,town]));
   const enemyCells=frontier(s,w).filter(cell=>s.owners[cell]&&atWar(s,s.playerId,s.owners[cell]));
   const ownCells=Object.keys(s.owners).filter(cell=>s.owners[cell]===s.playerId).map(Number);
   const rows=[...ownCells.map(cell=>({cell,intent:'garrison'})),...enemyCells.flatMap(cell=>townByCell.get(cell)?.ownerId===s.owners[cell]?[{cell,intent:'raid'}]:facilities.has(cell)?[]:[{cell,intent:'contest'}])];
   options=rows.map(row=>({...row,label:row.intent[0].toUpperCase()+row.intent.slice(1)+' · '+districtName(row.cell)}));
   context.militaryOptions={key:optionKey,rows:options};
  }
  for(const unit of units){
   const home=own.find(town=>town.id===unit.homeId);
   const box=card(unit.id,formationTypes.get(unit.type).name+' · '+home.name,unit.phase==='home'?'At home':unit.phase);
   box.row([['Members',unit.members],['Strength',formationStrength(s,unit)],['Last reached district',districtName(unit.cell)],['Next transition',unit.order?days(unit.order.due-s.day):'—']]);
   if(unit.order){const span=unit.phase==='stationed'?militaryRules.stationDays:unit.order.days;const bar=progress('Formation '+unit.id+' '+unit.phase);bar.max=span;bar.value=Math.max(0,span-(unit.order.due-s.day));box.host.append(bar);box.note('Destination · '+districtName(unit.order.cell));}
   box.actions().addControl('focus:'+unit.id,'Locate formation',()=>app.api.focusSite(formationPosition(s,unit)));
   if(unit.phase==='home'){
    const active=unit.id===context.formationPlanner;
    if(!active){
     box.actions().addControl('plan:'+unit.id,'Plan deployment',()=>{context.formationPlanner=unit.id;context.formationQuery='';refresh();panel.querySelector('#deployment-search')?.focus({preventScroll:true});});
    }else if(options?.length){
     context.formationTargets??={};
     const option=options.find(row=>row.cell===context.formationTargets[unit.id])??options.find(row=>row.cell===home.cell)??options[0];
     const query=(context.formationQuery??'').trim().toLocaleLowerCase();
     const matching=options.filter(row=>!query||row.label.toLocaleLowerCase().includes(query));
     const visible=matching.slice(0,40);
     if(!visible.includes(option))visible.unshift(option);
     const form=keyNode(element('form',null,'civic-immigration-form'),'deployment-search:'+unit.id);
     const search=element('input');search.type='search';search.id='deployment-search';search.value=context.formationQuery??'';search.placeholder='Settlement, district, or order';
     const searchLabel=element('label','Search deployment targets','civic-picker');searchLabel.append(search);form.append(searchLabel);
     form.oninput=event=>{if(event.target.id===search.id){context.formationQuery=event.target.value;refresh();}};
     form.onsubmit=event=>event.preventDefault();
     const select=element('select');select.setAttribute('aria-label','Deployment district');
     for(const row of visible)select.append(new Option(row.label,String(row.cell),false,row.cell===option.cell));
     select.onchange=event=>{context.formationTargets[unit.id]=Number(event.currentTarget.value);refresh();};
     const targetLabel=element('label','Deployment district','civic-picker');targetLabel.append(select);form.append(targetLabel);
     form.append(element('p',(matching.length?matching.length+' matching targets':'No matching targets')+(matching.length>40?' · Narrow search to see other districts':'')+'. The selected target remains visible.','civic-copy'));
     box.host.append(form);
     const plan=deploymentPlan(s,w,unit,option.cell,option.intent);
     box.note(plan.blocker??('March '+days(plan.days)+' · '+(option.intent==='raid'?1:militaryRules.stationDays)+' days on station · '+plan.cost+' field rations'));
     if(Number.isFinite(plan.cost)){
      const pantry=settlementFood(s,home,w.radius),after=Math.max(0,pantry.rations-plan.cost);
      box.row([['Pantry now',Math.floor(pantry.rations)+' rations'],['After dispatch',Math.floor(after)+' rations'],['Protected reserve',Math.ceil(pantry.demand*militaryRules.reserveDays)+' rations']]);
     }
     if(option.intent!=='garrison')box.note('Enemy defence is not confirmed; defenders may change before arrival. Ties favour the defender. A failed attack may cost a serving adult.');
     if(plan.position)box.actions().addControl('target:'+unit.id,'Locate destination',()=>app.api.focusSite(plan.position));
     const {cell,intent}=option;
     box.actions().addControl('deploy:'+unit.id,'Dispatch '+intent,()=>militaryAct({action:'deploy',id:unit.id,cell,intent}),Boolean(plan.blocker),true);
    }
    box.actions().addControl('dismiss:'+unit.id,'Stand down',()=>militaryAct({action:'dismiss',id:unit.id}));
   }else if(unit.phase==='stationed')box.actions().addControl('recall:'+unit.id,'Return home',()=>militaryAct({action:'recall',id:unit.id}));
  }
  const warCard=card('war-relations','War and peace');
  if(!contacts.length)warCard.note('Discover a civilization before opening diplomatic relations.');
  for(const n of contacts){
   const war=warBetween(s,s.playerId,n.id),rel=c.relations[n.id],active=war?.status==='war';
   const truce=war?.truceUntil>s.day;
   warCard.row([[n.name,active?'At war':truce?'Truce · '+days(war.truceUntil-s.day):rel.pact?'Non-aggression pact':'Peace']]);
   const blocker=active?(s.day-war.since<militaryRules.minimumPeaceDays?'Peace available in '+days(militaryRules.minimumPeaceDays-(s.day-war.since)):null):warDeclarationBlocker(s,w,n.id);
   if(blocker)warCard.note(n.name+' · '+blocker,'civic-warning');
   else if(!active&&rel.access)warCard.note(n.name+' · Declaring war ends passage.');
   warCard.actions().addControl('war:'+n.id,(active?'Conclude peace with ':'Declare war on ')+n.name,()=>{
    if(!active&&!window.confirm('Declare war on '+n.name+'? Standing falls by 20; passage, non-aggression and trade pacts end, and new trade is embargoed. Existing dispatched caravans follow their existing orders. Peace cannot be made for '+militaryRules.minimumPeaceDays+' days.'))return;
    militaryAct({action:active?'peace':'declare-war',otherId:n.id});
   },Boolean(blocker));
  }
  const discovered=new Set(contacts.map(n=>n.id));
  const foreignWars=wars(s).filter(row=>row.status==='war'&&discovered.has(row.a)&&discovered.has(row.b));
  if(foreignWars.length){const foreign=card('foreign-conflicts','Known foreign conflicts');for(const row of foreignWars)foreign.row([[s.nations.find(n=>n.id===row.a).name+' ↔ '+s.nations.find(n=>n.id===row.b).name,'At war']]);}
  warCard.note('War ends passage and new trade; dispatched caravans follow their existing orders. Peace establishes a 90-day truce; the embargo remains until lifted. Occupied districts cannot be captured; raids destroy unreserved tools and stone.');
  const box=card('militia','Capital militia',c.patrol?'On patrol':c.force?'Defending':'Not raised',c.patrol?'active':undefined);
  const stock=s.inventories[inventoryId(t.id)],kits=availableQuantity(stock,'spear-kit');
  box.row([['Serving',c.force],['Eligible workers free',crew.unassigned],['Monthly upkeep',c.force*(c.patrol?6:3)+' rations'],['Spear kits',kits]]);
  box.row([['Attack',c.force*(known('drill')?2:1)+(c.patrol?2:0)],['Defence',c.force*(known('drill')?2:1)+(c.patrol?3:0)+(completed(s,'palisades')?4:0)]]);
  const actions=box.actions();
  if(!c.force){
   const size=c.policies.recruitment?militia.levy:militia.regular;
   const {militaryMinimumAge:min,militaryMaximumAge:max}=s.laborPolicy;
   const eligible=Object.entries(t.cohorts).reduce((sum,[age,count])=>sum+(+age>=min&&+age<=max?count:0),0);
   const supplied=kits>=1||availableQuantity(stock,'tools')>=militia.tools;
   box.note('Recruiting uses '+size+' workers, '+size*3+' rations, and '+(kits>=1?'one spear kit.':militia.tools+' tools.'));
   actions.action('Recruit '+size+' adults','recruit',{},crew.unassigned<size||eligible<size||rations<size*3||!supplied,true);
   if(crew.unassigned<size||eligible<size||rations<size*3||!supplied)box.note('Check available workers aged '+min+'–'+max+', rations, and equipment.','civic-warning');
  }else{
   box.note(c.patrol?'Patrolling doubles upkeep and strengthens borders.':'Patrolling costs '+c.force+' rations up front and doubles upkeep.');
   actions.action(c.patrol?'Return to settlement defence':'Patrol · stronger borders','patrol',{},!c.patrol&&rations<c.force);
   actions.action('Stand down · release workers','dismiss');
  }
  const links=card('militia-links','Preparation').actions();
  links.link('Recruitment policy','policies');links.link('Build defences','build-infrastructure');links.link('Inspect borders','frontier');
 }
 const focused=document.activeElement,retained=panel.contains(focused);
 reconcileCouncil(panel,content);
 if(retained){
  if(panel.contains(focused)&&!focused.disabled){
   if(document.activeElement!==focused)focused.focus({preventScroll:true});
  }else panel.querySelector('h2')?.focus({preventScroll:true});
 }
}
