import {calendar,daysPerMonth} from '../simulation/clock.js';
import {populationSummary} from '../simulation/population.js';
import {workforceSummary} from '../simulation/economy.js';
import {dataChart} from './chart.js';
import {element} from './ui.js';

const format=new Intl.NumberFormat();
const number=value=>format.format(value??0);
const signed=value=>(value>0?'+':'')+number(value);
function paintMetrics(list,rows){
 list.replaceChildren(...rows.map(([title,answer])=>{
  const row=element('div');
  row.append(element('dt',title),element('dd',answer));
  return row;
 }));
}
const label=(day,short=false)=>{
 const {year,month}=calendar(day);
 return short?'Y'+year+' M'+month:'Year '+year+' · Month '+month;
};
const recordedMonth=(day,short=false)=>label(Math.max(0,day-1),short);
const statusCopy={
 strained:'Sustained food shortages are slowing population growth.',
 severe:'Severe food shortages now risk costing lives.',
 recovering:'Food supply has improved. The settlement is still recovering from earlier shortages.',
};
const plural=(count,singular,many=singular+'s')=>number(count)+' '+(count===1?singular:many);

function monthFacts(latest){
 if(!latest)return '';
 const facts=[];
 if(latest.births)facts.push(plural(latest.births,'birth'));
 if(latest.naturalDeaths)facts.push(plural(latest.naturalDeaths,'natural death'));
 if(latest.hungerDeaths)facts.push(plural(latest.hungerDeaths,'death from hunger','deaths from hunger'));
 return facts.length?facts.join(' · '):'No births or deaths';
}

function staffingFacts(staffing){
 if(!staffing?.released)return '';
 const groups=[];
 if(staffing.workplaces)groups.push(plural(staffing.workplaces,'workplace'));
 if(staffing.routes)groups.push(plural(staffing.routes,'supply route'));
 return plural(staffing.released,'worker')+' released'+(groups.length?' across '+groups.join(' and '):'')+'.';
}

export function populationOutlook(state,town){
 const {history,latest,hardshipStatus,lastStaffing}=populationSummary(state,town);
 const workforce=workforceSummary(state,town);
 const changed=latest&&(latest.births||latest.naturalDeaths||latest.hungerDeaths||latest.workforceDelta||latest.enteredWorkforce||latest.leftWorkforce);
 const recentCuts=lastStaffing&&(!latest||lastStaffing.day>latest.day-daysPerMonth)?staffingFacts(lastStaffing):null;
 const residentTrend=history.length>=2?latest.population-history.at(-2).population:null;
 return {residentTrend,context:statusCopy[hardshipStatus]??null,monthly:changed?monthFacts(latest)+(latest.workforceDelta?' · '+signed(latest.workforceDelta)+' eligible workers':''):null,
  cuts:recentCuts||null,overcommitted:workforce.overcommitted??0};
}

function historyChart(history){
 const points=history.map(row=>({label:recordedMonth(row.day,true),value:row.population}));
 return dataChart({title:'Recorded population',points,kind:'line',xLabel:'Month and year',yLabel:'Residents',
  initialIndex:Math.max(0,points.length-1),exploreLabel:'Explore recorded monthly population',
  defaultReadout:points.length?number(points.at(-1).value)+' residents in the latest record':undefined,
  formatPoint:(_point,index)=>recordedMonth(history[index].day)+' · '+number(history[index].population)+' residents',
  emptyMessage:'The first history entry appears after a month passes.',
  table:{label:'Monthly population records',columns:['Month','Residents','Births','Natural deaths','Hunger deaths','Eligible workers'],
   rows:()=>history.map(row=>[recordedMonth(row.day,true),number(row.population),number(row.births),number(row.naturalDeaths),number(row.hungerDeaths),number(row.workforce)])},
 });
}

function assignmentName(state,assignment){
 if(assignment.name)return assignment.name;
 if(assignment.type==='workplace')return state.facilities.find(site=>site.id===assignment.id)?.name??'Former workplace';
 const route=state.transportRoutes.find(route=>route.id===assignment.id);
 const destination=route&&state.settlements.find(town=>town.id===route.destinationId);
 return destination?'Supply route to '+destination.name:'Former supply route';
}

// Keep the age chart mounted between daily updates. The history chart and its
// detailed data table are built only when a player opens their disclosures.
export function populationPanel(state,town,ageChart,cohorts=town?.cohorts){
 const root=element('section',undefined,'population-insight');
 if(town)root.dataset.populationInsight=town.id;
 const card=element('div',undefined,'population-card');
 const heading=element('h3','Population change');
 const note=element('p',undefined,'muted'),context=element('p',undefined,'muted'),values=element('dl',undefined,'population-metrics');
 const cuts=element('details',undefined,'population-staffing');
 const cutsTitle=element('summary'),cutsBody=element('div');cuts.append(cutsTitle,cutsBody);
 const history=element('details',undefined,'population-history');
 const historyTitle=element('summary','Population history');
 const historyBody=element('div');
 const distribution=element('div');
 history.append(historyTitle,historyBody);
 card.append(heading,note,values,context,cuts);
 root.append(card,distribution,history);
 let lastKey,lastCohorts,records=[],lastHistoryKey,drawnHistoryKey;
 const drawHistory=()=>{
  if(history.open&&drawnHistoryKey!==lastHistoryKey){
   drawnHistoryKey=lastHistoryKey;
   historyBody.replaceChildren(historyChart(records));
  }
 };
 history.addEventListener('toggle',drawHistory);
 root.updatePopulation=(current,currentTown=null,currentCohorts=currentTown?.cohorts)=>{
  if(currentCohorts&&currentCohorts!==lastCohorts){
   lastCohorts=currentCohorts;
   distribution.replaceChildren(ageChart(currentCohorts));
  }
  const report=populationSummary(current,currentTown),latest=report.latest,lastStaffing=report.lastStaffing;
  const workforce=currentTown?workforceSummary(current,currentTown):null;
  const hardship=statusCopy[report.hardshipStatus];
  const overcommitted=workforce?.overcommitted??0;
  const key=JSON.stringify([report.population,report.workforce,latest,hardship,overcommitted,lastStaffing]);
  if(key!==lastKey){
   lastKey=key;
   note.textContent=latest?'Latest month recorded: '+recordedMonth(latest.day):'Monthly changes appear once the campaign advances.';
   const entered=latest?.enteredWorkforce??0,left=latest?.leftWorkforce??0;
   const workerDeaths=Math.max(0,(latest?.workersLost??0)-left);
   paintMetrics(values,[['Residents',number(report.population)],['Eligible workers',number(report.workforce)],
    ...(latest?[['Births and deaths',monthFacts(latest)],['Eligible workforce change',signed(latest.workforceDelta??0)],
     ...((entered||left)?[['Working age',number(entered)+' entered · '+number(left)+' aged out']]:[]),
     ...(workerDeaths?[['Deaths among workers',number(workerDeaths)]]:[])]:[])]);
   context.textContent=[hardship,overcommitted?plural(overcommitted,'worker')+' beyond current eligibility '+(overcommitted===1?'remains':'remain')+' committed until supply crews return.':''].filter(Boolean).join(' ');
   context.hidden=!context.textContent;
   cuts.hidden=!lastStaffing?.released&&!lastStaffing?.lostShipments;
   if(!cuts.hidden){
    cutsTitle.textContent='Latest staffing cuts · '+label(lastStaffing.day);
    const list=element('ul');
    for(const assignment of lastStaffing.details??[])list.append(element('li',assignmentName(current,assignment)+' · '+plural(assignment.workers,'worker')+' released'));
    cutsBody.replaceChildren(element('p',staffingFacts(lastStaffing)),
     ...(list.childElementCount?[list]:[]),
     ...(lastStaffing.lostShipments?[element('p',plural(lastStaffing.lostShipments,'shipment')+' lost after the crew could no longer return it.')]:[]));
   }
  }
  records=report.history??[];
  lastHistoryKey=current.id+':'+records.length+':'+(records.at(-1)?.day??'none');
  drawHistory();
 };
 root.updatePopulation(state,town,cohorts);
 return root;
}
