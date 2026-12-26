// Reproducible World Sim provisioning scenarios. Run from a checkout:
// node /path/to/benchmark-food-labour.mjs [--repo path] [--crews 3,6,9,12,18,24,30,36] [--years 2] [--knowledge none|all] [--spread] [--verify] [--json]
// Geography is generated here, but ecology, placement, harvest, hauling, and
// feeding are production game logic. These are representative cases, not a
// random survey of playable worlds or an economic balance target.
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const args=process.argv.slice(2);
const arg=(name,fallback)=>{const i=args.indexOf(name);return i<0?fallback:args[i+1];};
const repo=resolve(arg('--repo',process.cwd()));
const crews=arg('--crews','3,6,9,12').split(',').map(Number);
const years=Number(arg('--years','1'));
const spread=args.includes('--spread');
const knowledge=arg('--knowledge','none');
if(!['none','all'].includes(knowledge))throw Error('Expected --knowledge none or all.');
const checkForecasts=args.includes('--verify')||args.includes('--check-forecasts');
if(!Number.isInteger(years)||years<1||years>10)throw Error('Expected --years to be an integer from 1–10.');
const caseFilter=arg('--cases','').split(',').filter(Boolean);
if(crews.some(n=>!Number.isInteger(n)||n<1||n>36))throw Error('Expected a comma-separated list of total crew sizes from 1–36.');

const load=file=>import(pathToFileURL(resolve(repo,'src',file+'.js')));
const {prepareCampaign}=await load('projects/campaign');
const {splitResourceRules}=await load('resource-rules');
const {command,advanceCampaign}=await load('simulation/engine');
const {learnedKnowledge}=await load('definitions/technologies');
const {destination,distanceM}=await load('world/operating-region');
const {settlementFood}=await load('simulation/food');
const {foodCrisisMonitor}=await load('simulation/food-security');
const {cohortTotal}=await load('simulation/demographics');
const {registry}=await load('resources/registry');
const {worksiteDeliveryPlan,worksiteFoodForecast}=await load('simulation/extraction');
const {fromGeoJSON}=await load('river-model');
const {daysPerMonth,monthsPerYear}=await load('simulation/clock');
const year=daysPerMonth*monthsPerYear;
const duration=years*year;
const yearBuckets=make=>Array.from({length:years},make);

const size=24,side=20,radius=1180;
const idx=(x,y)=>y*size+x,v=(x,y)=>y*(size+1)+x;
const seed=6;
function generateMap(){
 const vertices=[],cells=[];
 for(let y=0;y<=size;y++)for(let x=0;x<=size;x++)vertices.push({i:v(x,y),p:[x*side,y*side]});
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const edge=Math.min(x,size-1-x,y,size-1-y);
  const coastal=Math.sin(x+seed)*Math.cos(y)>0.1;
  const h=edge<1?12:edge<2&&coastal?15:Math.round(26+9*Math.sin(x/3+seed)*Math.cos(y/4)+.35*edge);
  const biome=h<20?0:(.58*Math.sin(x/5+seed)+.52*Math.cos(y/5)<-.22?4:6);
  cells.push({i:idx(x,y),p:[(x+.5)*side,(y+.5)*side],h,biome,f:h<20?0:1,fl:0,
   c:[[x-1,y],[x+1,y],[x,y-1],[x,y+1]].filter(([a,b])=>a>=0&&b>=0&&a<size&&b<size).map(([a,b])=>idx(a,b)),
   v:[v(x,y),v(x+1,y),v(x+1,y+1),v(x,y+1)]});
 }
 return {info:{version:'1.108',mapName:'Food labour benchmark',width:size*side,height:size*side,seed:String(seed)},
  settings:{distanceUnit:'km',distanceScale:Math.PI*radius/size/side/6},
  mapCoordinates:{lonW:-27,lonT:54,latN:61,latT:47},pack:{vertices,cells,rivers:[],features:[{i:0,type:'ocean'},{i:1,type:'island'}]}};
}

const source=generateMap();
globalThis.self={};
await load('import-worker');
let imported;
globalThis.postMessage=message=>{if(message.error)throw Error(message.error);if(message.result)imported=message.result;};
await self.onmessage({data:{files:[{name:'Labour coast and inland.json',text:async()=>JSON.stringify(source)}]}});

function found(record,cell,position){
 const {world}=record;
 const check=(s,type,params)=>command(s,{type,...params},world);
 return check(record.edits.simulation,'found',{nation:'Surveyors',capital:'Haven',color:'#6699aa',cell,position});
}
const flow=goods=>Object.entries(goods??{}).reduce((n,[id,q])=>n+q*(registry.definitions.get(id)?.components.food?.hunger??0),0);
const ratio=(n,d)=>d?n/d:null;
const rounded=(n,f=1)=>n==null?null:Number(n.toFixed(f));
function recordFor(surface){
 return prepareCampaign({project:{id:'food-labour-6',seed:String(seed)},surface,
  edits:{planet:{radius},generation:{resources:3,rules:splitResourceRules()}}});
}
// Build the site well inside a single raster/interpolator pixel's dry land coverage.
const landRecord=recordFor(imported.surface);
const inlandCase=(name,id,definitionId,cell,radiusM,dist=1700)=>({
 name,id,definitionId,cell,radiusM,
 position(town){return destination(town.position,dist,0,radius);}
});
// These fixed sites were picked from the seed's starting survey; they are
// intentionally not reselected when comparing balance changes.
const cases=[
 inlandCase('small game','rabbits','hunting',328,1500,1700),
 inlandCase('medium game','deer','hunting',130,1500,2200),
 inlandCase('large game','bison','hunting',241,1500,2200),
 inlandCase('apples','apples','food-gathering',130,790),
 inlandCase('blueberries','blueberries','food-gathering',67,790)
];
const coastCell=idx(22,4);
const coastLand=Array.from(landRecord.world.cells.data.centers.slice(coastCell*2,coastCell*2+2));
const coastWaterCell=idx(23,4);
const coastWater=Array.from(landRecord.world.cells.data.centers.slice(coastWaterCell*2,coastWaterCell*2+2));
const coastEdge=coastLand.map((x,i)=>(x+coastWater[i])/2);
const coastTown=coastEdge.map((x,i)=>x+(coastLand[i]-x)*.08);
const coastSite=coastEdge.map((x,i)=>x+(coastWater[i]-x)*.10);
cases.push({name:'coastal marine',id:'cod',definitionId:'fishing',cell:coastCell,townPos:coastTown,
 radiusM:1250,position:()=>coastSite});

const riverCell=130;
const riverCentroid=Array.from(landRecord.world.cells.data.centers.slice(riverCell*2,riverCell*2+2));
const [rx,ry]=destination(riverCentroid,1800,Math.PI/2,radius);
const river=fromGeoJSON({type:'FeatureCollection',features:[{type:'Feature',properties:{id:'benchmark-river',discharge:180},
 geometry:{type:'LineString',coordinates:[[rx,ry-.35],[rx,ry+.35]]}}]});
const riverRecord=recordFor({...imported.surface,riverModel:river});
cases.push({name:'freshwater river',id:'trout',definitionId:'fishing',cell:riverCell,
 radiusM:1250,position:()=>[rx,ry],record:riverRecord});

const plot=(id,definitionId,radiusM,distance,bearing)=>({id,definitionId,radiusM,position:town=>destination(town.position,distance,bearing,radius)});
const apple=plot('apples','food-gathering',790,1550,0);
const deer=plot('deer','hunting',1500,2200,Math.PI);
cases.push(
 {name:'mixed inland',cell:130,mixture:[apple,deer,plot('blueberries','food-gathering',790,2100,Math.PI*1.5)]},
 {name:'mixed river town',cell:130,record:riverRecord,mixture:[apple,deer,
  {id:'trout',definitionId:'fishing',radiusM:1250,position:()=>[rx,ry]}]},
 {name:'mixed orchard stretch',cell:130,mixture:[apple,deer,plot('apples','food-gathering',790,1900,Math.PI/2)]}
);

function runCase(plan,workers,spreadOut=false){
 if(!Number.isSafeInteger(plan.cell))return null;
 const record=plan.record??landRecord,{world}=record;
 let s=found(record,plan.cell,plan.townPos);
 // Compare ecology and hauling from the same day-zero staffed baseline.
 // These fishing trials explicitly assume the placement technology is known.
 const unlocked=knowledge==='all'?[...learnedKnowledge.keys()]:
  [plan,...(plan.mixture??[])].some(entry=>entry.definitionId==='fishing')?['fishing']:[];
 if(unlocked.length)s={...s,nations:s.nations.map(n=>({...n,knowledge:[...new Set([...n.knowledge,...unlocked])]}))};
 const town=s.settlements[0],initialPopulation=cohortTotal(town.cohorts);
 const nSites=plan.mixture?.length??Math.ceil(workers/12)+(spreadOut?1:0),sites=[];
 if(nSites>workers)return null;
 if(plan.mixture&&workers/nSites<3)return null;
 const q=world.geography.resources(s);
 function density(p,entry){
  const ids=new Set([entry.id]);
  return q.point({lon:p[0],lat:p[1]},{ids})[0]?.initialExtractableDensity??0;
 }
 function sampleDensity(p,entry){
  let sum=density(p,entry);
  for(let i=0;i<6;i++)sum+=density(destination(p,.65*entry.radiusM,i*Math.PI/3,radius),entry);
  return sum/7;
 }
 function rank(p,entry){
  // For a river, the center must be in water; the density check deliberately
  // keeps the constant thin channel visible in the candidate pool.
  const distance=distanceM(town.position,p,radius)/1000;
  return (entry.id==='trout'?density(p,entry):sampleDensity(p,entry))/(1+distance/8);
 }
 const firstPos=plan.mixture?null:plan.position(town);
 const candidatePos=plan.mixture?plan.mixture.map(entry=>({position:entry.position(town),entry})):[{position:firstPos,entry:plan}];
 if(!plan.mixture&&nSites>1){
  const rings=[1700,2600,3600,4800,6200,8000,10000];
  for(const distance of rings)for(let i=0;i<24;i++){
   const p=destination(firstPos,distance,i*Math.PI/12,radius);
   if(distanceM(town.position,p,radius)<=12000&&rank(p,plan)>0)candidatePos.push({position:p,entry:plan});
  }
  const tail=candidatePos.splice(1);
  tail.sort((a,b)=>rank(b.position,plan)-rank(a.position,plan));
  candidatePos.push(...tail);
 }
 for(const {position,entry} of candidatePos){
  if(sites.length===nSites)break;
  if(sites.some(x=>distanceM(position,x.site.position,radius)<x.radiusM+entry.radiusM+80))continue;
  if(!(rank(position,entry)>0))continue;
  const staff=Math.floor(workers/nSites)+(sites.length<workers%nSites?1:0);
  let place;
  try{
   place=command(s,{type:'place-entity',definitionId:entry.definitionId,position,resourceTargets:[entry.id],
    region:{type:'circle',radiusM:entry.radiusM}},world);
  }catch(error){if(!sites.length&&position===firstPos||plan.mixture)throw error;continue;}
  const site=place.facilities.at(-1);
  const {hours:tripHours}=worksiteDeliveryPlan(place,world,site,town);
  if(!(tripHours>0))continue;
  s=command(place,{type:'assign-workers',holderId:site.id,workers:staff},world);
  sites.push({site,staff,id:entry.id,radiusM:entry.radiusM,tripHours,sourceDensity:sampleDensity(position,entry),harvest:0,delivered:0,
   annual:yearBuckets(()=>({delivered:0,staffedDays:0,blockedDays:0,groundEnd:null})),
   firstDeliveryDay:null,harvestHours:0,haulHours:0,lateRations:0,firstDepleted:null,depletedDays:0,blockedDays:0,groundLow:null,groundEnd:null});
 }

 if(sites.length!==nSites)throw Error('Only '+sites.length+' of '+nSites+' disjoint reachable grounds found within 12 km.');
 const forecasts=[],alerts=[],detectCrisis=foodCrisisMonitor();
 const annual=yearBuckets(()=>({delivered:0,demand:0,firstMiss:null,hungryDays:0}));
 function gatherForecast(){
  if(typeof worksiteFoodForecast!=='function')return;
  const items=sites.map(stat=>worksiteFoodForecast(s,world,stat.site));
  const settled=items.every(item=>Number.isFinite(item.settled))?items.reduce((n,item)=>n+item.settled,0):null;
  const arrivalDays=items.map(item=>item.firstDeliveryDays).filter(Number.isFinite);
  if(s.day===0)sites.forEach((stat,i)=>{stat.initialForecast=items[i];});
  forecasts.push({day:s.day,expected:rounded(items.reduce((n,item)=>n+(item.expected??0),0)),
   settled:rounded(settled),firstDeliveryDays:arrivalDays.length?Math.min(...arrivalDays):null,
   lowReturnSites:items.filter(item=>item.diminishingReturns).length,
   observed:items.some(item=>Number.isFinite(item.actual))?rounded(items.reduce((n,item)=>n+(item.actual??0),0)):null,falling:items.filter(item=>item.falling).length});
 }
 gatherForecast();
 let firstMiss=null,hungryDays=0,demand=0,delivered=0;
 for(let day=1;day<=duration;day++){
  const yearIndex=Math.floor((day-1)/year),annualTotals=annual[yearIndex];
  s=advanceCampaign(s,1,world,{practicalDiscovery:false});
  const meal=s.meals[town.id];
  // The real in-game monitor sees every simulated day. Keep advancing, as
  // though each alert was dismissed and the player resumed without changes.
  for(const signal of detectCrisis(s))alerts.push({day,kind:signal.kind,estimatedDays:rounded(signal.days),
   missedRations:rounded(signal.shortfall),site:signal.site?.name??null});
  if(meal.shortfall>0){firstMiss??=day;hungryDays++;annualTotals.firstMiss??=day;annualTotals.hungryDays++;}
  demand+=meal.demand;
  annualTotals.demand+=meal.demand;
  const mealDelivery=flow(meal.delivered);
  delivered+=mealDelivery;
  annualTotals.delivered+=mealDelivery;
  if(day===30||(day%year===180)||(day%year===0))gatherForecast();
  for(const stat of sites){
   const report=s.worksiteActivity[stat.site.id];
   const activity=report?.day===s.day?report:null,calc=activity?.calculation;
   const ground=calc?.targets?.[stat.id]?.reserveShare??null;
   stat.harvest+=flow(activity?.output);
   const delivery=flow(activity?.delivered),siteYear=stat.annual[yearIndex];
   stat.delivered+=delivery;
   siteYear.delivered+=delivery;
   if(delivery>0)stat.firstDeliveryDay??=day;
   if((s.assignments[stat.site.id]?.workers??0)===stat.staff)siteYear.staffedDays++;
   stat.haulHours+=calc?.haulingHours??0;
   stat.harvestHours+=calc?.extractionHours??0;
   if(day>duration-90)stat.lateRations+=delivery;
   if(day%year===0)siteYear.groundEnd=ground;
   if(day===duration)stat.groundEnd=ground;
   if(ground!==null)stat.groundLow=Math.min(stat.groundLow??Infinity,ground);
   if(activity?.status==='depleted'){stat.firstDepleted??=day;stat.depletedDays++;}
   if(activity?.status==='storage'||activity?.delivery==='blocked'){stat.blockedDays++;siteYear.blockedDays++;}
  }
 }
 const finalTown=s.settlements.find(t=>t.id===town.id),pantry=settlementFood(s,finalTown,radius);
 const deviation=(estimated,actual)=>Number.isFinite(estimated)&&actual>0?rounded(100*(estimated-actual)/actual,2):null;
 const rows=sites.map(stat=>({resource:stat.id,radiusM:stat.radiusM,workers:stat.staff,distanceKm:rounded(distanceM(town.position,stat.site.position,radius)/1000,2),
  tripHours:rounded(stat.tripHours,2),initialDensity:rounded(stat.sourceDensity,3),
  firstDeliveryDay:stat.firstDeliveryDay,initialDeliveryDays:stat.initialForecast?.firstDeliveryDays??null,
  initialExpectedDaily:rounded(stat.initialForecast?.expected),settledExpectedDaily:rounded(stat.initialForecast?.settled),
  diminishingReturns:stat.initialForecast?.diminishingReturns?{
   workers:stat.initialForecast.diminishingReturns.workers,
   settledDaily:rounded(stat.initialForecast.diminishingReturns.settled)
  }:null,
  yearTwoErrorPct:stat.annual[1]?deviation(stat.initialForecast?.settled,stat.annual[1].delivered/year):null,
  annual:stat.annual.map((entry,i)=>({year:i+1,deliveredDaily:rounded(entry.delivered/year),
   staffedDays:entry.staffedDays,blockedDays:entry.blockedDays,groundFinalPct:entry.groundEnd===null?null:rounded(100*entry.groundEnd)})),
  deliveredDaily:rounded(stat.delivered/duration),harvestedDaily:rounded(stat.harvest/duration),
  last90DeliveredDaily:rounded(stat.lateRations/90),
  harvestHoursDaily:rounded(stat.harvestHours/duration,2),haulHoursDaily:rounded(stat.haulHours/duration,2),
  firstDepleted:stat.firstDepleted,depletedDays:stat.depletedDays,blockedDays:stat.blockedDays,
  groundFinalPct:stat.groundEnd===null?null:rounded(100*stat.groundEnd),groundLowPct:stat.groundLow===null?null:rounded(100*stat.groundLow)}));
 const sum=key=>rows.reduce((total,row)=>total+(row[key]??0),0);
 const mean=key=>{
  const real=rows.filter(row=>row[key]!==null);
  return real.length?rounded(sum(key)/real.length):null;
 };
 const deliveries=sites.map(stat=>stat.firstDeliveryDay).filter(Number.isFinite);
 const initialSettled=sites.every(stat=>Number.isFinite(stat.initialForecast?.settled))?
  sites.reduce((total,stat)=>total+stat.initialForecast.settled,0):null;
 return {case:plan.name+(spreadOut?' (spread)':''),allocation:plan.mixture?'mixed':spreadOut?'spread':'concentrated',years,resource:plan.id??plan.mixture.map(x=>x.id).join('+'),cell:plan.cell,workers,initialPopulation,siteCount:nSites,radiusM:plan.radiusM,
  distanceKm:mean('distanceKm'),tripHours:mean('tripHours'),
  firstDeliveryDay:deliveries.length?Math.min(...deliveries):null,firstAlert:alerts[0]?.day??null,firstMiss,
  alertLeadDays:firstMiss!==null&&alerts[0]?firstMiss-alerts[0].day:null,hungryDays,finalPopulation:cohortTotal(finalTown.cohorts),
  deliveredDaily:rounded(delivered/duration),harvestedDaily:rounded(sum('harvestedDaily')),last90DeliveredDaily:rounded(sum('last90DeliveredDaily')),
  demandDaily:rounded(demand/duration),shareOfDemand:rounded(ratio(delivered,demand),3),shareOfStartingDemand:rounded(delivered/duration/initialPopulation,3),
  settledExpectedDaily:rounded(initialSettled),yearTwoErrorPct:annual[1]?deviation(initialSettled,annual[1].delivered/year):null,
  annual:annual.map((entry,i)=>({year:i+1,firstMiss:entry.firstMiss,hungryDays:entry.hungryDays,
   deliveredDaily:rounded(entry.delivered/year),demandDaily:rounded(entry.demand/year)})),
  pantryDays:rounded(pantry.days),harvestHoursDaily:rounded(sum('harvestHoursDaily'),2),haulHoursDaily:rounded(sum('haulHoursDaily'),2),
  groundFinalPct:mean('groundFinalPct'),groundLowPct:mean('groundLowPct'),sites:rows,forecasts,alerts};
}

export {landRecord,riverRecord,found,plot,year,source as foodBenchmarkMap};

function benchmark(){
const start=performance.now(),model=[];
if(checkForecasts&&(years!==2||caseFilter.length||!crews.includes(12)))throw Error('Use --verify with --years 2 --crews 12 and no --cases filter.');
for(const plan of cases){
 if(caseFilter.length&&!caseFilter.some(term=>plan.name.includes(term)))continue;
 for(const workers of crews){
  for(const spreadOut of (spread&&!plan.mixture)?[false,true]:[false]){
   try{const result=runCase(plan,workers,spreadOut);if(result)model.push({...result,knowledge});}
   catch(error){model.push({case:plan.name+(spreadOut?' (spread)':''),resource:plan.id,workers,error:error.message});}
  }
 }
}
if(!model.length)throw Error('No matching food benchmark scenarios.');
if(checkForecasts){
 // Test the fixed 12-worker plans, plus the same crews split over two
 // grounds with --spread. Compare predictions with actual Year 2 deliveries.
 const required=cases.filter(plan=>!plan.mixture).flatMap(plan=>spread?[plan.name,plan.name+' (spread)']:[plan.name]);
 const checked=required.map(name=>model.find(row=>row.case===name&&row.workers===12));
 const errors=checked.flatMap((row,i)=>{
  const name=required[i];
  if(!row?.sites?.length)return [name+': fixture did not run'];
  return row.sites.flatMap((stat,j)=>{
   const label=name+' · ground '+(j+1);
   if(stat.annual[1].staffedDays!==year||stat.annual[1].blockedDays)
    return [label+': fixture did not remain fully staffed with room to deliver'];
   if(!Number.isFinite(stat.yearTwoErrorPct)||Math.abs(stat.yearTwoErrorPct)>20.5)
    return [label+': starting settled estimate vs Year 2 error '+(stat.yearTwoErrorPct??'unavailable')+'%'];
   if(!Number.isFinite(stat.initialDeliveryDays)||!Number.isFinite(stat.firstDeliveryDay)||
     Math.abs(stat.initialDeliveryDays-stat.firstDeliveryDay)>Math.max(2,.20*stat.firstDeliveryDay))
    return [label+': first-delivery estimate '+(stat.initialDeliveryDays??'unavailable')+
     ' days vs observed day '+(stat.firstDeliveryDay??'never')];
   return [];
  });
 });
 if(errors.length){console.error('Forecast checks failed:\n'+errors.join('\n'));process.exitCode=1;}
 else console.error('Forecast checks passed for all '+checked.length+' fixed provisioning plans.');
}
if(args.includes('--json'))console.log(JSON.stringify(model,null,2));
else{
 const cols=['case','resource','workers','siteCount','distanceKm','tripHours','deliveredDaily','demandDaily','harvestHoursDaily','haulHoursDaily','groundFinalPct','firstAlert','firstMiss','hungryDays','finalPopulation','pantryDays'];
 console.table(model.map(row=>Object.fromEntries(cols.concat(row.error?'error':[]).map(k=>[k,row[k]]))));
 if(years>1)console.table(model.filter(row=>row.annual).map(row=>({
  case:row.case,workers:row.workers,sites:row.siteCount,firstYear:row.annual[0].deliveredDaily,
  yearTwo:row.annual[1].deliveredDaily,settled:row.settledExpectedDaily,errorPct:row.yearTwoErrorPct,
  estimatedArrival:row.forecasts[0]?.firstDeliveryDays,firstDelivery:row.firstDeliveryDay,
  yearTwoHungryDays:row.annual[1].hungryDays
 })));
 const summary=Object.groupBy(model,r=>r.case);
 for(const [name,runs] of Object.entries(summary)){
  const enough=runs.filter(o=>o.annual?.[0].hungryDays===0).sort((a,b)=>a.workers-b.workers)[0];
  console.log(name+': '+(enough?'first year sustained by '+enough.workers+' of '+enough.initialPopulation+' residents in these crew sizes':'no tested crew covered the first year'));
 }
 console.log('Knowledge: '+knowledge+' (fixed throughout each case).');
 console.log('Completed '+model.length+' simulations in '+rounded((performance.now()-start)/1000,2)+' s.');
}
}

if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))benchmark();
