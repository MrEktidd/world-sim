import {capabilities,capabilitySources,hasCapability} from '../definitions/technologies.js';
import {calendar,daysPerMonth,monthsPerYear} from '../simulation/clock.js';
import {dataChart} from './chart.js';
import {element} from './ui.js';

const capability='settlement-records';
const columns=[['population','Residents','line'],['workforce','Eligible workers','line'],['naturalChange','Births minus deaths','columns']];
const counts=['population','workforce','births','naturalDeaths','hungerDeaths'];
const format=new Intl.NumberFormat();
const number=value=>format.format(value);
const signed=value=>(value>0?'+':'')+number(value);
const monthLabel=day=>{
 const {year,month}=calendar(day-1);
 return 'Y'+year+' M'+month;
};

// Missing records aren't zero population. Work is bounded by the visible year.
export function summarizeSettlementTrends(state,towns){
 const end=Math.floor(state.day/daysPerMonth)*daysPerMonth;
 const start=Math.max(daysPerMonth,end-(monthsPerYear-1)*daysPerMonth);
 const totals=new Map();
 for(const town of towns){
  const history=state.populationDynamics?.[town.id]?.history??[];
  for(let i=history.length-1;i>=0;i--){
   const row=history[i];
   if(row.day<start)break;
   if(row.day>end||row.day%daysPerMonth)continue;
   if(!totals.has(row.day))totals.set(row.day,{
    day:row.day,coverage:0,population:0,workforce:0,births:0,naturalDeaths:0,hungerDeaths:0,
   });
   const month=totals.get(row.day);
   month.coverage++;
   for(const key of counts)month[key]+=row[key];
  }
 }
 const rows=[];
 for(let day=start;day<=end;day+=daysPerMonth){
  const month=totals.get(day);
  rows.push(month?{...month,naturalChange:month.births-month.naturalDeaths-month.hungerDeaths}:{day,coverage:0});
 }
 return rows;
}

function metric(label,value){
 const row=element('div');
 row.append(element('dt',label),element('dd',value));
 return row;
}
function option(select,value,name){
 const item=element('option',name);
 item.value=value;
 select.append(item);
}
export function settlementTrendsPanel(root){
 const intro=element('div',undefined,'population-card');
 intro.append(element('h3',capabilities.get(capability).label),element('p',
  'Compare your nation or inspect a single settlement across the last 12 months. Earlier monthly records are available as soon as you unlock this report.','muted'));
 const options=element('div',undefined,'tech-tools');
 const scope=element('select'),measure=element('select');
 scope.setAttribute('aria-label','Settlement scope');
 measure.setAttribute('aria-label','Trend to chart');
 for(const [id,label] of columns)option(measure,id,label);
 options.append(scope,measure);
 const note=element('p',undefined,'muted'),view=element('div');
 root.replaceChildren(intro,options,note,view);
 let campaignId,previousState,months=-1,roster=null,towns=[],scopeLabels=[],chosen='',rows=[];
 const selectedTowns=()=>chosen?towns.filter(town=>town.id===chosen):towns;
 const draw=()=>{
  const selected=selectedTowns();
  const [key,title,kind]=columns.find(item=>item[0]===measure.value)??columns[0];
  const recorded=rows.filter(row=>row.coverage),latest=recorded.at(-1);
  const total=recorded.reduce((t,row)=>({births:t.births+row.births,deaths:t.deaths+row.naturalDeaths,
   hunger:t.hunger+row.hungerDeaths}),{births:0,deaths:0,hunger:0});
  const totals=element('dl',undefined,'population-metrics');
  if(latest)totals.append(metric('Latest recorded residents',number(latest.population)),
   metric('Latest eligible workers',number(latest.workforce)),metric('Births in shown records',number(total.births)),
   metric('Deaths in shown records',number(total.deaths+total.hunger)),metric('Deaths from hunger',number(total.hunger)));
  const coverageNotice=selected.length>1?
   'National totals include only settlements with a record that month. Changing coverage can shift totals. ':'';
  note.textContent=latest?coverageNotice+'Latest record: '+monthLabel(latest.day)+' · '+latest.coverage+' of '+selected.length+
   ' settlements reporting. Births minus deaths excludes migration and transfers.':
   'No monthly records yet. A settlement’s first record appears after a month ends.';
  const points=rows.map(row=>({label:monthLabel(row.day),value:row.coverage?row[key]:null}));
  const details=view.querySelector('details');
  const slider=view.querySelector('[role=slider]');
  const active=document.activeElement;
  const index=active===slider?Number(slider?.getAttribute('aria-valuenow')):rows.lastIndexOf(latest);
  const chart=dataChart({title,kind,points,yLabel:title,xLabel:'Recorded month',initialIndex:Math.max(0,index),
   formatValue:key==='naturalChange'?signed:number,emptyMessage:'No records in this period.',
   table:{label:'Monthly census records',columns:['Month','Towns','Residents','Workers','Births','Natural deaths','Hunger deaths','Births − deaths'],
    rows:()=>rows.map(row=>[monthLabel(row.day),row.coverage+' / '+selected.length,
     ...[row.population,row.workforce,row.births,row.naturalDeaths,row.hungerDeaths].map(value=>row.coverage?number(value):'—'),
     row.coverage?signed(row.naturalChange):'—'])}});
  const nextDetails=chart.querySelector('details');
  if(details?.open&&nextDetails)nextDetails.open=true;
  view.replaceChildren(...(latest?[totals]:[]),chart);
  if(active===slider)chart.querySelector('[role=slider]')?.focus({preventScroll:true});
  if(active===details?.querySelector('summary'))nextDetails?.querySelector('summary')?.focus({preventScroll:true});
 };
 scope.addEventListener('change',()=>{
  if(!previousState)return;
  chosen=scope.value;
  rows=summarizeSettlementTrends(previousState,selectedTowns());
  draw();
 });
 measure.addEventListener('change',()=>{if(previousState)draw();});
 return state=>{
  if(root.hidden||!state?.playerId)return;
  const nation=state.nations.find(n=>n.id===state.playerId);
  if(!hasCapability(nation,capability)){
   options.hidden=true;
   note.textContent='Research '+capabilitySources.get(capability).map(tech=>tech.name).join(' or ')+' to access these records.';
   if(view.childNodes.length)view.replaceChildren();
   months=-1;previousState=null;
   return;
  }
  options.hidden=false;
  if(state.id!==campaignId){
   chosen='';campaignId=state.id;months=-1;roster=null;scopeLabels=[];
  }
  const month=Math.floor(state.day/daysPerMonth);
  const replaced=previousState&&state.day<=previousState.day&&state.populationDynamics!==previousState.populationDynamics;
  const changed=month!==months||roster!==state.settlements||replaced;
  previousState=state;
  if(!changed)return;
  months=month;roster=state.settlements;
  towns=roster.filter(town=>town.ownerId===state.playerId);
  const labels=towns.map(town=>JSON.stringify([town.id,town.name]));
  if(labels.length!==scopeLabels.length||labels.some((name,i)=>name!==scopeLabels[i])||!scope.options.length){
   scopeLabels=labels;
   if(!towns.some(town=>town.id===chosen))chosen='';
   scope.replaceChildren();
   option(scope,'','All settlements');
   for(const town of towns)option(scope,town.id,town.name);
   scope.value=chosen;
  }
  rows=summarizeSettlementTrends(state,selectedTowns());
  draw();
 };
}
