// Controlled stress fixture, not an organic campaign or progression balance test.
// Seed knowledge and national recognition to exercise the feature immediately,
// then use ordinary placement, construction, staffing, workshop and charter
// commands. Include queued housing for all actors and prove save/restore.
import assert from 'node:assert/strict';
import {landRecord as record} from './benchmark-food-labour.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {destination} from '../src/world/operating-region.js';
import {housingId} from '../src/simulation/economy.js';
import {publicWorksAuthority} from '../src/simulation/administration.js';

const option=(name,fallback)=>process.argv.find(arg=>arg.startsWith('--'+name+'='))?.split('=')[1]??fallback;
const counts=option('rivals','10,30').split(',').map(Number),days=Number(option('days','60'));
assert.ok(counts.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=30)&&Number.isSafeInteger(days)&&days>0);
const {world,edits}=record;
for(const rivals of counts){
 let state=command({...edits.simulation,scenario:{...edits.simulation.scenario,logs:21,stone:90}},
  {type:'found',cell:130,nation:'Spring',capital:'Ash',color:'#203040',rivals},world);
 assert.equal(state.nations.length,rivals+1);
 const playerId=state.playerId;
 // Temporarily suspend autonomous rival planning during controlled setup,
 // so a rival cannot silently install conflicting production orders or
 // change staff before the fixture's explicit orders. Restore every original
 // personality before saving the first measured state.
 const personalities=new Map(state.nations.map(n=>[n.id,n.personality]));
 state={...state,nations:state.nations.map(({personality,...nation})=>nation)};
 state=advanceCampaign(state,1,world);
 state={...state,nations:state.nations.map(n=>({...n,
  knowledge:[...new Set([...n.knowledge,'record-keeping','charters','wedges'])],
  development:{stage:'settled',stageDay:1,paths:{industry:1}}}))};
 const ids=state.nations.map(n=>n.id);
 const capital=owner=>state.settlements.find(t=>t.id===state.nations.find(n=>n.id===owner).capitalId);
 const act=(owner,input)=>{
  state=command({...state,playerId:owner},input,world);
  state={...state,playerId};
 };
 const workers=(owner,holderId,workers)=>act(owner,{type:'assign-workers',holderId,workers});
 const office=(owner,definitionId,range,bearing)=>{
  const town=capital(owner);
  let found;
  for(let step=0;step<12&&!found;step++){
   try{
    act(owner,{type:'place-entity',definitionId,settlementId:town.id,associationMode:'manual',
     position:destination(town.position,range+(step>=8?90:0),bearing+step*Math.PI/4,world.radius)});
    found=state.facilities.at(-1).id;
   }catch{/* Local map geometry differs by capital. Try another nearby placement. */}
  }
  assert.ok(found,'No legal '+definitionId+' placement at '+town.name);
  act(owner,{type:'queue-construction',id:found});
  workers(owner,found,3);
  return found;
 };
 const sites=new Map();
 for(const owner of ids){
  sites.set(owner,{workshop:office(owner,'woodworking-shelter',115,0),
   records:office(owner,'records-office',160,2),works:office(owner,'public-works',210,4)});
 }
 state=advanceCampaign(state,5,world);
 for(const owner of ids){
  for(const id of Object.values(sites.get(owner)))assert.equal(state.facilities.find(site=>site.id===id)?.lifecycle,'established');
  const {workshop,records,works}=sites.get(owner);
  workers(owner,records,1);workers(owner,works,1);workers(owner,workshop,2);
  // Autonomous commerce can establish a queue even while ordinary rival
  // planning is suspended. Add a player-defined high-priority finite order
  // instead of overwriting paid work or cancelling any existing order.
  act(owner,{type:'production-order',action:'add',id:workshop,recipeId:'saw-pine',mode:'quantity',target:1,priority:2});
 }
 state=advanceCampaign(state,3,world);
 let startingShelters=0;
 for(const owner of ids){
  const {workshop}=sites.get(owner),town=capital(owner);
  assert.ok(state.facilities.find(site=>site.id===workshop)?.lastBatchDay,'No finished batch at '+town.name);
  act(owner,{type:'set-charter',townId:town.id,charter:'industry'});
  assert.equal(capital(owner).charter,'industry');
  assert.ok(publicWorksAuthority(state,capital(owner)));
  const policy={roles:['housing'],keepFree:3,carriers:0,priority:'building',housingTarget:town.housing+36};
  act(owner,{type:'set-administration',townId:town.id,policy});
  if(!capital(owner).housingProject)act(owner,{type:'queue-housing',settlementId:town.id});
  workers(owner,housingId(town.id),1);
  startingShelters+=town.housing;
 }
 const countsOf=state=>({recognized:state.nations.filter(n=>n.development).length,
  chartered:state.settlements.filter(t=>t.charter).length,
  staffedOffices:state.facilities.filter(s=>['records-office','public-works'].includes(s.definitionId)&&
    s.lifecycle==='established'&&state.assignments[s.id]?.workers).length,
  housingProjects:state.settlements.filter(t=>t.housingProject).length});
 state={...state,nations:state.nations.map(n=>personalities.get(n.id)?
  {...n,personality:personalities.get(n.id)}:n)};
 const started=countsOf(state);
 assert.equal(started.chartered,ids.length);assert.equal(started.staffedOffices,2*ids.length);
 assert.equal(started.housingProjects,ids.length);
 state=restore(JSON.parse(JSON.stringify(state)),world);
 const timings=[],cpu=process.cpuUsage();
 for(let d=0;d<days;d++){
  const start=performance.now();state=advanceCampaign(state,1,world);timings.push(performance.now()-start);
 }
 const elapsed=process.cpuUsage(cpu),end=countsOf(state);
 const finalShelters=ids.reduce((sum,id)=>sum+capital(id).housing,0);
 assert.ok(finalShelters>startingShelters,'No real shelter built in measured period');
 const save=JSON.stringify(state);restore(JSON.parse(save),world);
 timings.sort((a,b)=>a-b);
 const round=n=>Math.round(n*100)/100;
 console.log(JSON.stringify({scenario:'seeded civic stress (not organic progression)',rivals,days,started,end,
  addedShelterPlaces:finalShelters-startingShelters,meanMs:round(timings.reduce((a,b)=>a+b,0)/days),
  p95Ms:round(timings[Math.ceil(days*.95)-1]),cpuMsPerDay:round((elapsed.user+elapsed.system)/1000/days),
  saveKiB:round(Buffer.byteLength(save)/1024)}));
}
