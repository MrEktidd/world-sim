import {atWar,militaryEligible,militaryWorkers,legacyMilitia} from './military-state.js';
import {foundingPartyPlan} from './founders.js';
import {landTrail} from '../world/land-trail.js';
import {immigrationRules as rules} from '../definitions/immigration.js';
import {hasCapability} from '../definitions/technologies.js';
import {distanceM,validPosition} from '../world/operating-region.js';
import {calendar,daysPerMonth,monthsPerYear,isMonthBoundary} from './clock.js';
import {MAX_AGE,cohortTotal,eligibleWorkers} from './demographics.js';
import {settlementFood} from './food.js';
import {pantryTrend} from './food-outlook.js';
import {synchronizePopulationDynamics} from './population.js';

const households=rules.householdsPerWave*rules.waves;
const daysPerYear=daysPerMonth*monthsPerYear;
const player=s=>s.nations.find(n=>n.id===s.playerId);
const ownedTowns=s=>s.settlements.filter(t=>t.ownerId===s.playerId);
const unlocked=s=>hasCapability(player(s),rules.technologyId);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const validAge=n=>n===null||integer(n,rules.minimumLeadAge,rules.maximumLeadAge);
const validPolicy=p=>Boolean(p&&integer(p.percentage,0,rules.maximumPercentage)&&validAge(p.minAge)&&validAge(p.maxAge)&&
 (p.minAge??rules.minimumLeadAge)<=(p.maxAge??rules.maximumLeadAge)&&typeof p.townId==='string'&&(p.foreign===undefined||typeof p.foreign==='boolean'));
export const annualImmigrationLimit=(openingPopulation,percentage)=>Math.floor(openingPopulation/100)*percentage+
 Math.floor((openingPopulation%100)*percentage/100);
const population=s=>ownedTowns(s).reduce((sum,t)=>sum+cohortTotal(t.cohorts),0);
const firstDay=id=>daysPerMonth*(1+Math.floor(id/rules.householdsPerWave)*rules.waveMonths);
const expires=id=>firstDay(id)+daysPerMonth*rules.availableMonths;
const ageMatch=(age,p)=>age>=(p.minAge??rules.minimumLeadAge)&&age<=(p.maxAge??rules.maximumLeadAge);
const defaultPolicy=townId=>({percentage:0,minAge:null,maxAge:null,townId});

export function initializeImmigration(s){
 if(s.immigration||!s.playerId)return s;
 const town=s.settlements.find(t=>t.id===player(s)?.capitalId);
 if(!town)return s;
 return {...s,immigration:{
  sourceCell:town.cell,sourcePosition:[...town.position],year:calendar(s.day).year,
  openingPopulation:population(s),policy:defaultPolicy(town.id),admissions:[]
 }};
}

function nextYear(s){
 const next=initializeImmigration(s),entry=next.immigration;
 const year=calendar(s.day).year;
 return entry&&entry.year!==year?{...next,immigration:{...entry,year,openingPopulation:population(next),foreignAdmitted:0}}:next;
}

function makeHousehold(seed,cell,id,day){
 // This independent hash never consumes the campaign's simulation random stream.
 let x=(seed^Math.imul(cell+1,0x9e3779b9)^Math.imul(id+1,0x85ebca6b))>>>0;
 const roll=n=>{
  x=Math.imul(x^(x>>>16),0x45d9f3b)>>>0;
  x=(x^(x>>>16))>>>0;
  return x%n;
 };
 const p=rules.householdProfiles[roll(rules.householdProfiles.length)];
 const lead=rules.minimumInitialLeadAge+roll(1+rules.maximumInitialLeadAge-rules.minimumInitialLeadAge);
 const years=Math.max(0,Math.floor((day-firstDay(id))/daysPerYear));
 const ages=[lead];
 if(p.partner)ages.push(Math.max(rules.minimumLeadAge,lead+roll(13)-6));
 for(let i=0;i<p.children;i++)ages.push(roll(1+Math.min(16,lead-rules.minimumLeadAge)));
 if(p.elder)ages.push(lead+18+roll(9));
 return {id,leadAge:Math.min(MAX_AGE,lead+years),ages:ages.map(age=>Math.min(MAX_AGE,age+years))};
}

const peopleIn=rows=>rows.reduce((sum,h)=>sum+h.ages.length,0);
const addHouseholds=(cohorts,rows)=>{
 const next={...cohorts};
 for(const {ages} of rows)for(const age of ages)next[age]=(next[age]??0)+1;
 return next;
};

export function immigrationCommand(state,input,world){
 if(!state?.playerId||!unlocked(state))throw Error('Research Welcoming Customs before changing immigration policy.');
 const policy={percentage:input.percentage,minAge:input.minAge,maxAge:input.maxAge,townId:input.townId,...(input.foreign===undefined?{}:{foreign:input.foreign})};
 if(!validPolicy(policy))throw Error('Choose a valid intake percentage and lead applicant age range.');
 const town=ownedTowns(state).find(t=>t.id===policy.townId);
 if(!town)throw Error('Choose one of your settlements to receive households.');
 const next=nextYear(state),entry=next.immigration;
 if(!policy.foreign&&!insideRegion(town,entry,world))throw Error('Choose a settlement within reach of this region’s households.');
 if(policy.percentage&&!policy.foreign&&!sourceTrail(town,entry,world))throw Error('No verified land trail reaches that settlement from the founding region.');
 return {...next,immigration:{...entry,policy}};
}

const trailCaches=new WeakMap();
const insideRegion=(town,entry,world)=>Boolean(town&&world?.radius&&distanceM(town.position,entry.sourcePosition,world.radius)<=rules.regionRangeM);

function sourceTrail(town,entry,world){
 if(!town||town.placementWarning)return false;
 const from=entry.sourcePosition,to=town.position;
 if(from[0]===to[0]&&from[1]===to[1])return true;
 let cache=trailCaches.get(world);
 if(!cache){cache=new Map();trailCaches.set(world,cache);}
 const key=[...from,...to].join(',');
 if(cache.has(key))return cache.get(key);
 const trail=landTrail(world,from,to,{...rules.trailSearch,maxDistanceM:rules.regionRangeM});
 if(cache.size>=rules.maximumTrailCacheEntries)cache.delete(cache.keys().next().value);
 cache.set(key,Boolean(trail));
 return Boolean(trail);
}

function plan(state,world){
 const entry=nextYear(state).immigration;
 if(!entry)return null;
 const {policy,openingPopulation}=entry,hasResearch=unlocked(state);
 const towns=ownedTowns(state).filter(t=>policy.foreign||insideRegion(t,entry,world));
 const town=towns.find(t=>t.id===policy.townId);
 const reachable=hasResearch&&policy.percentage>0&&insideRegion(town,entry,world)&&sourceTrail(town,entry,world);
 const dayOfYear=(entry.year-1)*daysPerYear;
 const used=new Set(entry.admissions.map(a=>a.id));
 const admitted=(entry.foreignAdmitted??0)+entry.admissions.reduce((sum,a)=>a.day>=dayOfYear?
  sum+makeHousehold(state.seed,entry.sourceCell,a.id,a.day).ages.length:sum,0);
 const annualLimit=annualImmigrationLimit(openingPopulation,policy.percentage);
 const remaining=Math.max(0,annualLimit-admitted);
 const pop=town?cohortTotal(town.cohorts):0;
 const freeBeds=town?Math.max(0,town.housing-pop):0;
 const pantry=town?settlementFood(state,town,world.radius):null;
 // All residents count at full rations; rationing is not extra admissions capacity.
 const foodRoom=pantry?Math.max(0,Math.floor(pantry.rations/rules.minimumFoodDays)-pop):0;
 const recentPantryChange=town?pantryTrend(state.foodOutlook?.[town.id]?.samples).net:null;
 const available=[];
 // Candidates appear on review days and age whilst they remain available.
 // Never scan another nation, all map cells, or unbounded historical data.
 for(let id=0;id<households&&firstDay(id)<=state.day;id++){
  if(state.day<expires(id)&&!used.has(id))available.push(makeHousehold(state.seed,entry.sourceCell,id,state.day));
 }
 const eligible=available.filter(h=>ageMatch(h.leadAge,policy));
 const selections=[];
 let room=Math.min(remaining,freeBeds,foodRoom);
 if(reachable)for(const h of eligible){
  if(h.ages.length>room)continue;
  room-=h.ages.length;
  selections.push(h);
 }
 const workers=rows=>eligibleWorkers(addHouseholds({},rows),state.laborPolicy);
 let status='Households can be welcomed at the next monthly review if supplies still hold.';
 if(!hasResearch)status='Research Welcoming Customs to admit households.';
 else if(!policy.percentage)status='Immigration is closed. Set an annual intake to welcome households.';
 else if(!town)status='Choose an eligible receiving settlement.';
 else if(!reachable)status=policy.foreign?'Regional applicants cannot reach this settlement; foreign admissions are evaluated separately.':'No verified land trail reaches this settlement from the founding region.';
 else if(!remaining)status='No places remain in this year’s intake.';
 else if(!available.length)status=state.day>=expires(households-1)?'This region’s household opportunities have ended.':'No regional households are currently applying.';
 else if(!eligible.length)status='No current lead applicants meet your age limits.';
 else if(!selections.length){
  const smallest=Math.min(...eligible.map(h=>h.ages.length));
  status=remaining<smallest?'Not enough places remain this year for a whole household.':
   freeBeds<smallest?'Build enough finished shelter for a whole household.':
   'Keep at least '+rules.minimumFoodDays+' days of local food after adding a household.';
 }
 return {entry,town,selections,view:{
  unlocked:hasResearch,policy,year:entry.year,openingPopulation,annualLimit,admitted,remaining,
  foreignAdmitted:entry.foreignAdmitted??0,maximumPercentage:rules.maximumPercentage,minimumFoodDays:rules.minimumFoodDays,
  availableHouseholds:available.length,eligibleHouseholds:eligible.length,eligiblePeople:peopleIn(eligible),eligibleWorkers:workers(eligible),
  canWelcomePeople:peopleIn(selections),canWelcomeWorkers:workers(selections),freeBeds,foodDays:pantry?.days??null,foodRations:pantry?.rations??0,
  recentPantryChange,
  nextReviewDay:(Math.floor(state.day/daysPerMonth)+1)*daysPerMonth,status,
  townOptions:towns.map(t=>({id:t.id,name:t.name}))
 }};
}

export function immigrationOutlook(state,world){
 const report=plan(state,world);
 if(!report)return null;
 const candidate=foreignCandidate(state,world,report);
 return {...report.view,foreignStatus:candidate.reason??'A two-person transfer is currently possible.',foreignCandidateTown:candidate.from?.name??null};
}

// International movement is an opt-in monthly cohort transfer, not a new
// population source. Only known peaceful partners with passage qualify.
function foreignCandidate(state,world,report){
 const entry=report?.entry,town=report?.town;
 if(!entry?.policy.foreign)return {reason:'Foreign immigration is disabled.'};
 if(!town||!unlocked(state))return {reason:'Choose a destination and research Welcoming Customs.'};
 const room=Math.min(report.view.remaining,report.view.freeBeds,Math.floor(report.view.foodRations/rules.minimumFoodDays)-cohortTotal(town.cohorts));
 if(room<2)return {reason:'Need two available annual places, beds, and adequate food.'};
 const contacts=state.council?.relations??{};
 const candidates=state.settlements.filter(t=>t.ownerId!==state.playerId&&contacts[t.ownerId]?.access&&!atWar(state,state.playerId,t.ownerId)&&
  distanceM(t.position,town.position,world.radius)<=rules.regionRangeM);
 // Rotate a bounded shortlist; never run trail searches for every rival.
 if(!candidates.length)return {reason:'No nearby peaceful partner has granted passage.'};
 const offset=Math.floor(state.day/daysPerMonth)%Math.max(1,candidates.length);
 for(let i=0;i<Math.min(4,candidates.length);i++){
  const from=candidates[(offset+i)%candidates.length],people=cohortTotal(from.cohorts);
  if(people<12||settlementFood(state,from,world.radius).days>=7&&from.housing>=people)continue;
  const group=foundingPartyPlan(state,from,2);
  if(!group||group.workersRemaining<group.assigned||
   militaryEligible(state,{...from,cohorts:group.remaining})<militaryWorkers(state,from.id)+legacyMilitia(state,from))continue;
  if(!Object.keys(group.party).some(age=>+age>=rules.minimumLeadAge&&ageMatch(+age,entry.policy)))continue;
  if(!sourceTrail(town,{sourcePosition:from.position},world))continue;
  return {from,group};
 }
 return {reason:'No reachable stressed foreign town can release two eligible people on this review.'};
}
function foreignAdmission(state,world){
 const report=plan(state,world),{entry,town}=report;
 const {from,group}=foreignCandidate(state,world,report);
 if(!from)return state;
  const cohorts={...town.cohorts};
  for(const [age,count] of Object.entries(group.party))cohorts[age]=(cohorts[age]??0)+count;
  return synchronizePopulationDynamics(state,{...state,
   settlements:state.settlements.map(t=>t===from?{...t,cohorts:group.remaining}:t===town?{...t,cohorts}:t),
   immigration:{...entry,foreignAdmitted:(entry.foreignAdmitted??0)+2},
   events:[...state.events,{type:'foreign-migration',day:state.day,settlementId:town.id,ownerId:state.playerId,originId:from.id,
    text:'Two residents from '+from.name+' moved to '+town.name+' under the immigration policy.'}]
  },{originId:from.id,destinationId:town.id});
}

export function advanceImmigration(state,world){
 if(!state.playerId||!isMonthBoundary(state.day))return state;
 let next=nextYear(state);
 const entry=next.immigration;
 // No food scans or applicant generation on the default closed path.
 if(!entry?.policy.percentage)return next;
 if(entry.policy.foreign)next=foreignAdmission(next,world);
 const {town,selections}=plan(next,world);
 if(!selections.length)return next;
 const cohorts=addHouseholds(town.cohorts,selections),count=peopleIn(selections);
 return synchronizePopulationDynamics(next,{...next,
  settlements:next.settlements.map(t=>t===town?{...town,cohorts}:t),
  immigration:{...next.immigration,admissions:[...next.immigration.admissions,...selections.map(h=>({id:h.id,day:next.day}))]},
  events:[...next.events,{type:'immigration-arrival',day:next.day,settlementId:town.id,ownerId:next.playerId,
   text:count+' people from '+selections.length+(selections.length===1?' regional household settled in ':' regional households settled in ')+town.name+'.'}]
 });
}

export function clearRemovedImmigrationDestination(state,id){
 const entry=state.immigration;
 if(entry?.policy.townId!==id)return state;
 // Close admissions rather than silently redirect accepted households.
 return {...state,immigration:{...entry,policy:{...entry.policy,percentage:0,townId:player(state).capitalId}}};
}

export function validImmigration(state,world){
 const entry=state.immigration;
 if(entry===undefined)return true;
 if(!entry||!state.playerId||!integer(entry.sourceCell,0,Number.MAX_SAFE_INTEGER)||
    (world&&world.cells.row(entry.sourceCell)<0)||!validPosition(entry.sourcePosition)||
    !integer(entry.year,1,calendar(state.day).year)||!integer(entry.openingPopulation,0,Number.MAX_SAFE_INTEGER)||
    !validPolicy(entry.policy)||entry.foreignAdmitted!==undefined&&(!integer(entry.foreignAdmitted,0,annualImmigrationLimit(entry.openingPopulation,rules.maximumPercentage))||entry.foreignAdmitted%2!==0)||!Array.isArray(entry.admissions)||entry.admissions.length>households||
    !ownedTowns(state).some(t=>t.id===entry.policy.townId)||entry.policy.percentage&&!unlocked(state))return false;
 const ids=new Set();
 let prior=0;
 for(const a of entry.admissions){
  if(!a||!integer(a.id,0,households-1)||!integer(a.day,Math.max(prior,firstDay(a.id)),Math.min(state.day,expires(a.id)-1))||
   !isMonthBoundary(a.day)||ids.has(a.id))return false;
  prior=a.day;
  ids.add(a.id);
 }
 return true;
}
