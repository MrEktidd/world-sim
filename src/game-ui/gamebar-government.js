// Government display choices are player UI preferences, not campaign rules.
// Keep them separate per project and nation just like Commerce and Stockpile.
import {developmentStage,developmentStages} from '../definitions/development.js';
import {developmentReport,regionalAuthorityBlocker} from '../simulation/development.js';
import {regionalPrograms} from '../definitions/regional-programs.js';
import {territorialAdministration} from '../simulation/council.js';
import {regionalSeatRules} from '../simulation/regional-seats.js';
import {governmentProgramStatus} from './government-program-status.js';
import {element,readPreference,savePreference} from './ui.js';

export const GOVERNMENT_HEADLINES=Object.freeze([
 {id:'stage',label:'Civilization stage'},
 {id:'districts',label:'District capacity'},
 {id:'programs',label:'Regional programs'}
]);
export const governmentHeadlineEvent='government-headline-change';
const prefix='world-sim.government-display.v1.';
const session=new Map();
export const normalizeGovernmentHeadline=value=>GOVERNMENT_HEADLINES.some(row=>row.id===value)?value:'stage';
export const governmentHeadlineKey=(projectId,playerId)=>prefix+encodeURIComponent(projectId??'campaign')+':'+encodeURIComponent(playerId);
export function loadGovernmentHeadline(projectId,playerId){
 const key=governmentHeadlineKey(projectId,playerId);
 if(!session.has(key))session.set(key,normalizeGovernmentHeadline(readPreference(key).headline));
 return session.get(key);
}
export function saveGovernmentHeadline(projectId,playerId,value){
 if(!playerId)return;
 const key=governmentHeadlineKey(projectId,playerId),headline=normalizeGovernmentHeadline(value);
 session.set(key,headline);savePreference(key,{headline});
 if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(governmentHeadlineEvent,{detail:{key,headline}}));
}

// A small labelled native select fits either Government overview or hover.
// It does not install global listeners per render; owners update on refresh.
export function governmentHeadlineSelect(projectId,playerId){
 const label=element('label',null,'government-headline-setting'),select=element('select');
 label.append(element('span','Gamebar headline'),select);
 select.setAttribute('aria-label','Government gamebar headline');
 for(const row of GOVERNMENT_HEADLINES){
  const option=element('option',row.label);option.value=row.id;select.append(option);
 }
 select.value=loadGovernmentHeadline(projectId,playerId);
 select.onchange=()=>saveGovernmentHeadline(projectId,playerId,select.value);
 return label;
}

const shortStage=nation=>developmentStage(nation)==='settled'?'Settled':developmentStages[developmentStage(nation)].name;
const page=(label,id,program)=>({page:id,label,...(program?{program}:{})});
const stat=(text,tone,title)=>({text,tone,title});
const programIds=Object.keys(regionalPrograms);
const programStatuses=({state,world})=>programIds.map(id=>({id,status:governmentProgramStatus(state,world,id)}));
const programWarning=status=>status&&(
 status.authorization!=='authorized'||['needs-attention','awaiting-authority','paused'].includes(status.status)
);
export function governmentHeadlineSummary(context,headline='stage'){
 const {state,nation}=context;
 const stage=shortStage(nation);
 if(headline==='districts'){
  const a=territorialAdministration(state);
  return {value:a.used+' / '+a.limit,label:'Government · '+stage+', '+a.used+' of '+a.limit+' districts administered',
   tone:a.overCapacity||!a.available?'warning':'government'};
 }
 if(headline==='programs'){
  const statuses=programStatuses(context).map(row=>row.status).filter(Boolean);
  return {value:statuses.length+'/'+programIds.length+' programs',
   label:'Government · '+stage+', '+statuses.length+' of '+programIds.length+' regional programs authorized',
   tone:statuses.some(programWarning)?'warning':'government'};
 }
 return {value:stage,label:'Government · '+developmentStages[developmentStage(nation)].name,tone:'government'};
}

export function governmentDetail(context){
 const {state}=context,{stage,paths,settled,commonwealth,scale}=developmentReport(state),a=territorialAdministration(state);
 const rows=[
  [page('Civilization stage','government-development'),developmentStages[stage].name,'stage'],
  [page('District capacity','frontier'),stat(a.used+' / '+a.limit,a.overCapacity||!a.available?'warning':'',a.overCapacity?a.overCapacity+' existing districts over capacity':a.available+' districts available'),'districts'],
  ['Available districts',stat(a.overCapacity?'Over by '+a.overCapacity:String(a.available),a.overCapacity?'warning':''),'headroom']
 ];
 if(stage==='commonwealth'){
  const active=a.seats.filter(row=>row.active).length;
  rows.push([page('Regional seats','civic-settlements'),stat(active+' operational · '+a.seats.length+'/'+regionalSeatRules.maxSeats+' seats',active<a.seats.length?'warning':'',a.bonus+' additional districts'),'seats']);
 }
 if(stage!=='commonwealth'){
  rows.push(['Next stage',developmentStages[stage==='tribe'?'settled':'commonwealth'].name,'next-stage']);
  for(const check of stage==='tribe'?settled:[...commonwealth,...scale]){
   const met=check.value>=check.target;
   rows.push([check.label,stat(check.value+' / '+check.target,met?'good':''),'stage:'+check.label]);
  }
 }
 for(const path of paths){
  const earned=path.earnedDay!==undefined;
  rows.push([path.name,stat(earned?'Earned · day '+path.earnedDay:path.met?'Ready for review':path.checks.filter(row=>row.met).length+' / '+path.checks.length+' ready',earned||path.met?'good':''),'path:'+path.id]);
  if(!earned&&!path.met){
   const research=path.checks.find(check=>check.study&&!check.met);
   if(research)rows.push([{id:research.study,type:'knowledge'},'Research required','research:'+path.id]);
   else for(const check of path.checks.filter(row=>!row.met))rows.push([check.label,check.value+' / '+check.target,'requirement:'+path.id+':'+check.label]);
  }
 }
 if(stage==='commonwealth')for(const {id,status} of programStatuses(context)){
  if(status)rows.push([page(regionalPrograms[id].name,'government-programs',id),stat(status.label,programWarning(status)?'warning':status.status==='waiting'?'':'good',status.detail),'program:'+id]);
  else rows.push([page(regionalPrograms[id].name,'government-programs',id),'Not authorized','program:'+id]);
 }
 if(stage==='commonwealth'){
  // Explicit catalogue references, not matching arbitrary prose. Useful
  // when the player is looking for the institutions that grant authority.
  for(const id of ['food','industry']){
   const blocker=regionalAuthorityBlocker(state,id);
   if(blocker&&!state.regionalPrograms?.[id]){
    const institution=regionalPrograms[id].institution;
    rows.push([{id:institution,type:'place'},'Authority required','authority:'+id]);
   }
  }
 }
 const rule=stage==='tribe'?' Earn one path and meet both stage requirements.':stage==='settled'?' Complete a Council hall and meet either the population or path requirement.':' Changing authority never removes existing claims.';
 return {rows,note:developmentStages[stage].detail+rule};
}
