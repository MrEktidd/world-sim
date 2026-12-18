// Equal-labour timber comparison, beginning just after the Axe unlock.
// Controlled geography and equally supplied food / timber demand isolate
// cutting, hauling and the full cost of replacing physical tools.
import assert from 'node:assert/strict';
import {equipmentBySite} from '../src/definitions/equipment.js';
import {daysPerMonth,monthsPerYear} from '../src/simulation/clock.js';
import {advanceCampaign,command} from '../src/simulation/engine.js';
import {equipmentReport} from '../src/simulation/equipment.js';
import {foundation} from '../src/simulation/foundation.js';
import {availableQuantity,inventoryId} from '../src/simulation/inventory.js';
import {stockKey} from '../src/resources/stocks.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

const axe='hafted-stone-axe', logs='oak-logs', billets='oak-billets';
const cutters=6, starterLogs=6, radius=1180, resolution=100;
const rule=equipmentBySite.get('wood-gathering').get(axe);
const year=daysPerMonth*monthsPerYear;
const days=2*year;

function create(distance,radiusM){
 const data=buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))});
 const world=foundation(data,radius);
 world.geography={resources:()=>({radius,point({lon,lat},{ids}){
  return ids.has('oak')?[{id:'oak',density:9000,habitat:'land',stockKey:stockKey(lon,lat,radius,resolution)}]:[];
 }})};
 let state=command(null,{type:'initialize',id:'equip-benchmark',seed:83,stockResolutionM:resolution},world);
 const act=(type,params={})=>state=command(state,{type,...params},world);
 act('configure-scenario',{scenario:{...state.scenario,timberLog:logs,logs:starterLogs,stone:100}});
 act('found',{cell:0,nation:'Timber Test',capital:'Haven',color:'#79ac91'});
 // Compare post-unlock choices. No manufactured goods or completed facilities
 // are given to the crew. Founding timber and stone are available in both runs.
 state={...state,nations:state.nations.map(n=>({...n,knowledge:[...n.knowledge,'wedges','axes']}))};
 const town=state.settlements[0],store=inventoryId(town.id);
 const position=(distance,bearing)=>destination(town.position,distance,bearing,radius);
 act('place-entity',{definitionId:'wood-gathering',position:position(distance,0),
  region:{type:'circle',radiusM},resourceTargets:['oak']});
 const site=state.facilities.at(-1);
 let timberOutlet=0;
 const staff=(id,workers)=>{
  if((state.assignments[id]?.workers??0)!==workers)act('assign-workers',{holderId:id,workers});
 };
 const available=good=>availableQuantity(state.inventories[store],good);
 const build=(definitionId,distance,bearing)=> {
  act('place-entity',{definitionId,position:position(distance,bearing)});
  const id=state.facilities.at(-1).id;
  act('queue-construction',{id});
  return id;
 };
 // Force split-log accounting: neither policy starts with ready billets.
 act('withdraw-goods',{inventoryId:store,resourceId:billets,amount:available(billets),reason:'loss'});
 return {act,site,town,build,staff,available,
  workers:()=>Object.values(state.assignments).reduce((sum,row)=>sum+row.workers,0),
  timberBalance:()=>timberOutlet+(state.inventories[store].goods[logs]??0),
  see:id=>state.facilities.find(site=>site.id===id),
  equip:()=>equipmentReport(state,site,rule,radius),
  day(){
   // Identical external food supply and timber outlet remove the unrelated
   // survival/warehouse ceilings. Take only excess timber already delivered.
   const pantry=available('dried-apples');
   if(pantry<400)act('deposit-goods',{inventoryId:store,resourceId:'dried-apples',amount:400});
   const excess=available(logs)-30;
   if(excess>0){
    act('withdraw-goods',{inventoryId:store,resourceId:logs,amount:excess,reason:'loss'});
    timberOutlet+=excess;
   }
   state=advanceCampaign(state,1,world);
   assert.equal(state.meals[town.id].shortfall,0,'Controlled settlement must remain fed');
   return state;
  }};
}

function makeAxes(f,target){
 const splitter=f.build('woodworking-shelter',110,Math.PI/2);
 const shop=f.build('toolmaker',140,Math.PI);
 f.act('set-equipment-target',{id:f.site.id,good:axe,units:target});
 return ()=>{
  const keep=(id,recipe)=>{
   const site=f.see(id);
   if(site.lifecycle==='established'&&!site.recipeId)f.act('set-facility-recipe',{id,recipeId:recipe});
  };
  keep(splitter,'split-oak');
  keep(shop,'haft-stone');
  const {units,available}=f.equip();
  // Top up to the crew target plus one spare set, pausing the shop when
  // stocked. This is a benchmark staffing policy, not game automation.
  const needAxes=units+available<2*target;
  const needBillets=needAxes&&f.available(billets)<2;
  const saw=f.see(splitter),smith=f.see(shop);
  const split=saw.lifecycle!=='established'||Boolean(saw.batch)||needBillets;
  const craft=smith.lifecycle!=='established'||Boolean(smith.batch)||needAxes&&!needBillets;
  f.staff(splitter,Number(split));
  f.staff(shop,Number(craft));
  return Number(split)+Number(craft);
 };
}

const makeTotals=()=>({delivered:0,logsSpent:0,billetsSpent:0,stoneSpent:0,crafted:0,broken:0,
 workerDays:0,cutHours:0,haulHours:0,workshopHours:0,equippedWorkerDays:0,
 firstBreak:null,firstFullCoverage:null,replacements:0,shortageDaysAfterEquipping:0,
 blockedTownStorageDays:0,reserveShare:null});
const round=n=>Number(n.toFixed(1));
function track(f,totals,workerCount,target=0){
 assert.equal(f.workers(),workerCount,'Both alternatives must assign the same labour before every shift');
 const before=f.equip();
 const state=f.day();
 const activity=state.worksiteActivity[f.site.id];
 const {calculation,delivered}=activity?.day===state.day?activity:{};
 totals.workerDays+=workerCount;
 totals.delivered+=delivered?.[logs]??0;
 if(calculation?.delivery==='blocked')totals.blockedTownStorageDays++;
 totals.reserveShare=calculation?.targets.oak?.reserveShare??null;
 totals.cutHours+=calculation?.extractionHours??0;
 totals.haulHours+=calculation?.haulingHours??0;
 totals.workshopHours+=Object.entries(state.worksiteLabour.crews)
  .filter(([id])=>id!==f.site.id).reduce((n,[,hours])=>n+hours,0);
 const tx=(good,tag)=>state.economicHistory.daily[state.day]?.[JSON.stringify([state.playerId,f.town.id,good,tag])]??0;
 totals.logsSpent+=tx(logs,'consumption');
 totals.billetsSpent+=tx(billets,'consumption');
 totals.stoneSpent+=tx('stone','consumption');
 totals.crafted+=tx(axe,'production');
 const broken=tx(axe,'loss');
 if(broken)totals.firstBreak??=state.day;
 totals.broken+=broken;
 const after=f.equip();
 totals.equippedWorkerDays+=before.equipped;
 if(totals.firstFullCoverage!==null){
  totals.replacements+=after.units-before.units+broken;
  if(before.units<target)totals.shortageDaysAfterEquipping++;
 }else if(target&&after.units===target){
  totals.firstFullCoverage=state.day;
 }
}
const snapshot=({cutHours,haulHours,workshopHours,reserveShare,...t})=>({...t,netLogs:t.delivered-t.logsSpent,
 cutHours:round(cutHours),haulHours:round(haulHours),workshopHours:round(workshopHours),
 groundRemainingPercent:reserveShare===null?null:round(100*reserveShare)});

function run(place,target){
 const equipped=create(place.distance,place.radiusM),hand=create(place.distance,place.radiusM);
 const make=makeAxes(equipped,target),equippedTotals=makeTotals(),handTotals=makeTotals(),checkpoints=[];
 equipped.staff(equipped.site.id,cutters);
 let firstAheadDay=null,wasBehind=false;
 for(let day=1;day<=days;day++){
  const support=make();
  hand.staff(hand.site.id,cutters+support);
  track(equipped,equippedTotals,cutters+support,target);
  track(hand,handTotals,cutters+support);
  assert.equal(equippedTotals.crafted-equippedTotals.broken,equipped.equip().units+equipped.equip().available,
   'Every manufactured axe is still here or in the breakage ledger');
  assert.equal(equippedTotals.delivered-equippedTotals.logsSpent,equipped.timberBalance()-starterLogs);
  assert.equal(handTotals.delivered,hand.timberBalance()-starterLogs);
  const delta=(equippedTotals.delivered-equippedTotals.logsSpent)-handTotals.delivered;
  if(delta<0)wasBehind=true;
  else if(delta>0&&wasBehind)firstAheadDay??=day;
  if([30,90,year,days].includes(day))checkpoints.push({day,hand:snapshot(handTotals),equipped:snapshot(equippedTotals),delta});
 }
 assert.equal(equippedTotals.workerDays,handTotals.workerDays);
 assert.ok(equippedTotals.firstFullCoverage!==null&&equippedTotals.replacements>0,
  'The comparison must include target coverage and at least one physical replacement');
 return {site:place.label,target,distanceM:place.distance,radiusM:place.radiusM,firstAheadDay,checkpoints};
}

const places=[
 {label:'Near / compact',distance:250,radiusM:180},
 {label:'Near / wide',distance:250,radiusM:800},
 {label:'Far / wide',distance:10000,radiusM:800}
];
const results=places.flatMap(place=>[2,6].map(target=>run(place,target)));
if(process.argv.includes('--json'))console.log(JSON.stringify(results,null,2));
else console.table(results.map(({site,target,checkpoints,firstAheadDay})=>{
 const end=checkpoints.at(-1);
 return {site,tools:target,day30:checkpoints[0].delta,day90:checkpoints[1].delta,year1:checkpoints[2].delta,
  year2:end.delta,logsHand:end.hand.netLogs,logsTools:end.equipped.netLogs,firstBreak:end.equipped.firstBreak,
  axesMade:end.equipped.crafted,replaced:end.equipped.replacements,stoneSpent:end.equipped.stoneSpent,
  workerDays:end.equipped.workerDays,firstAheadDay};
}));
