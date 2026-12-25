import {categories,learnedKnowledge} from '../definitions/technologies.js';
import {researchView,eligible,projectedResearch} from '../simulation/research.js';
import {researchId} from '../simulation/economy.js';
import {element} from './ui.js';
import {progressIndicator,progressFraction} from './progress-indicator.js';

const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const integer=new Intl.NumberFormat(undefined,{maximumFractionDigits:0});
const fmt=n=>number.format(n);

// Use the same staffing projection as the research workspace. XP is an
// independent discovery path; do not add it to RP or promise a completion date
// from one day's XP observations.
export function researchGamebarReport(state){
 const {nation,project,progress,rates}=researchView(state);
 const definition=learnedKnowledge.get(project?.id);
 if(!nation||!project||!definition)return {
  project:null,name:'No active project',status:'Idle',workers:0,
  rp:0,rpTarget:0,rate:0,lastRP:0,eta:null,xp:0,xpTarget:0,lastXP:0
 };
 const workers=state.assignments[researchId(nation.id)]?.workers??0;
 const canResearch=eligible(state,nation,definition);
 const rp=progress[definition.id]?.rp??0,xp=progress[definition.id]?.xp??0;
 const rate=projectedResearch(state,nation);
 const status=project.paused?'Paused':!canResearch?'Requirements missing':!workers?'No researchers assigned':'Researching';
 return {
  project:definition.id,name:definition.name,category:categories.get(definition.category),
  town:state.settlements.find(t=>t.id===project.settlementId)?.name,
  status,workers,rp,rpTarget:definition.rp,rate,lastRP:rates[definition.id]?.rp??0,
  eta:rate>0?Math.ceil(Math.max(0,definition.rp-rp)/rate):null,
  xp,xpTarget:definition.xp??0,lastXP:rates[definition.id]?.xp??0,
  campaignKey:state.id??nation.id
 };
}

const contexts=new WeakMap();
function report(context){
 let value=contexts.get(context);
 if(!value){value=researchGamebarReport(context.state);contexts.set(context,value);}
 return value;
}
const projectPercent=r=>Math.floor(progressFraction(r.rp,r.rpTarget)*100);
function etaText(r){
 if(r.eta!==null)return '~'+integer.format(r.eta)+'d';
 if(r.status==='Paused')return 'Paused';
 if(r.status==='Requirements missing')return 'Blocked';
 if(r.status==='No researchers assigned')return 'No crew';
 return '—';
}

export const researchGamebarCategory={
 id:'research',label:'Research',page:'research',icon:'research',
 value:context=>report(context).name,
 tone:context=>report(context).project?'research':'research-idle',
 ariaLabel(context){
  const r=report(context);
  return r.project?'Research: '+r.name+', '+(r.eta!==null?'estimated '+integer.format(r.eta)+' days at current staffing':r.status)+
   ', '+fmt(r.rate)+' projected RP per day, '+projectPercent(r)+' percent RP progress':
   'Research: no active project, choose a technology';
 },
 mount({control,value}){
  control.classList.add('gamebar-research');
  const eta=element('span','—','gamebar-research-eta');
  const rate=element('span','0 RP/day','gamebar-research-rate');
  const percent=element('span',null,'gamebar-research-percent');
  const meter=progressIndicator('Research point progress',{decorative:true});
  meter.root.classList.add('gamebar-research-progress');
  control.append(eta,rate,percent,meter.root);
  return {update(context){
   const r=report(context);
   value.title=r.name;
   eta.textContent=etaText(r);
   eta.title=r.eta===null?r.status:'Estimated '+integer.format(r.eta)+' days at full workdays for current staffing';
   rate.textContent=(r.rate?'~':'')+fmt(r.rate)+' RP/day';
   rate.title='Projected RP per day at current staffing; last completed day: '+fmt(r.lastRP)+' RP';
   percent.textContent=r.project?projectPercent(r)+'% RP':'';
   control.dataset.researchStatus=r.status;
   meter.update(r.rp,r.rpTarget,{key:(context.projectId??r.campaignKey)+'|'+r.project,animate:r.status==='Researching'});
  }};
 },
 detail(context){
  const r=report(context);
  if(!r.project)return {rows:[['Current project','None selected'],['Research rate','0 RP/day']],
   note:'Open Research to choose a technology and assign a supporting settlement and crew.'};
  return {rows:[
   ['Current project',{id:r.project,type:'knowledge',label:r.name}],['Field',r.category],['Status',r.status],
   ['Supporting settlement',r.town??'—'],['Assigned researchers',fmt(r.workers)],
   ['Research points',fmt(r.rp)+' / '+fmt(r.rpTarget)+' RP ('+projectPercent(r)+'%)'],
   ['Estimated completion',r.eta===null?'—':'~'+integer.format(r.eta)+' days'],
   ['Projected rate',fmt(r.rate)+' RP/day'],
   ['Last completed day',fmt(r.lastRP)+' RP'],
   ...(r.xpTarget?[
    ['Alternatively, practical discovery',fmt(r.xp)+' / '+fmt(r.xpTarget)+' XP ('+Math.floor(progressFraction(r.xp,r.xpTarget)*100)+'%)'],
    ['Last day of practice',fmt(r.lastXP)+' XP']
   ]:[])
  ],note:'Completion estimate assumes full workdays at current staffing. The indicator tracks the RP path.'+
   (r.xpTarget?' Practical discovery can finish this technology sooner; XP and RP are separate paths.':'')};
 }
};
