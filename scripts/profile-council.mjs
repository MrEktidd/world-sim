// Measure a saved mature campaign under deliberate in-game conflict or with
// the real worksite inspector selected in Chromium. Pass the same fixture to both builds.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {landRecord,foodBenchmarkMap} from './benchmark-food-labour.mjs';

const args=process.argv.slice(2);
const option=(key,fallback)=>args.includes(key)?args[args.indexOf(key)+1]:fallback;
const repo=resolve(option('--repo',process.cwd()));
const load=path=>import(pathToFileURL(resolve(repo,'src',path+'.js')));
const [{advanceCampaign,command,restore},{workforceSummary},{inventoryId},{prepareCampaign},
 {militaryCommand,recruitmentPlan,deploymentPlan},{formations},{destination},{geographicDefinitions},
 {inspectPlacement,worksiteResources},{recipeInputGoods,processingRecipes},{stockResolution}]=await Promise.all([
 'simulation/engine','simulation/economy','simulation/inventory','projects/campaign',
 'simulation/military','simulation/military-state','world/operating-region','definitions/geographic',
 'simulation/geographic','definitions/production','resources/stocks'
].map(load));
const {world,edits,surface,project}=landRecord;
const saved=readFileSync(option('--fixture',''), 'utf8');
const mature=restore(JSON.parse(saved),world);
assert.equal(mature.nations.length,31);
const stats=values=>{
 assert.ok(values.length);
 const sorted=values.toSorted((a,b)=>a-b),round=n=>Math.round(n*100)/100;
 return {mean:round(values.reduce((a,b)=>a+b,0)/values.length),p95:round(sorted[Math.ceil(.95*values.length)-1])};
};

function warFixture(){
 const eligible=mature.settlements.filter(t=>t.ownerId!==mature.playerId&&!recruitmentPlan(mature,world,t.id,'warband').blocker);
 const war=(state,ownerId,action,options)=>militaryCommand(state,{action,...options},world,command,ownerId);
 for(const defence of eligible){
  const neighbours=world.cells.neighbors(world.cells.row(defence.cell));
  const owners=new Set(Array.from(neighbours,cell=>mature.owners[cell]));
  for(const attack of eligible.filter(t=>t.ownerId!==defence.ownerId&&owners.has(t.ownerId))){
   try{
    let next=war(mature,attack.ownerId,'declare-war',{otherId:defence.ownerId});
    next=war(next,attack.ownerId,'recruit',{townId:attack.id,formationType:'warband'});
    next=war(next,defence.ownerId,'recruit',{townId:defence.id,formationType:'warband'});
    const raider=formations(next).find(unit=>unit.ownerId===attack.ownerId);
    const guard=formations(next).find(unit=>unit.ownerId===defence.ownerId);
    const order=deploymentPlan(next,world,raider,defence.cell,'raid');
    if(order.blocker)continue;
    next=war(next,defence.ownerId,'deploy',{id:guard.id,cell:defence.cell,intent:'garrison'});
    next=war(next,attack.ownerId,'deploy',{id:raider.id,cell:defence.cell,intent:'raid'});
    // The mature save has staffed looms without inputs. Stock two existing
    // looms once so the run includes real funding and completion alongside cargo.
    let suppliedLooms=0;
    for(const site of next.facilities.filter(site=>site.recipeId==='weave-cloth'&&next.assignments[site.id])){
     try{
      next=command(next,{type:'deposit-goods',ownerId:site.ownerId,inventoryId:inventoryId(site.settlementId),
       resourceId:'flax-crop',amount:18,reason:'initialization'},world);
      if(++suppliedLooms===2)break;
     }catch{/* A filled depot cannot take the fixture supplies. */}
    }
    if(suppliedLooms<2)continue;
    return {state:next,daysToTarget:order.days,prepaidRations:order.cost,suppliedLooms,flaxKg:18*suppliedLooms,
     attack:attack.cell,defence:defence.cell};
   }catch{/* Try a different legal and supplied border. */}
  }
 }
 throw Error('No adjacent, supplied rival towns could stage a legal raid and garrison.');
}

function profileWar(){
 const {state:initial,...setup}=warFixture();
 const coldAt=performance.now();
 const cold=prepareCampaign({project:{...project},edits:{...edits,simulation:JSON.parse(JSON.stringify(initial))},surface});
 const loadMs=performance.now()-coldAt;
 let state=cold.edits.simulation;
 const total=[],extraction=[],owners=new Set(),towns=new Set(),sites=new Set(),pools=new Set(),producingPositions=[];
 let activeWars=0,visibleFormations=0,movingFormations=0,loadedDays=0,deliveries=0,batches=0,inputWithdrawals=0;
 for(let i=0;i<60;i++){
  const at=performance.now();
  state=advanceCampaign(state,1,cold.world,{profileStage:(name,ms)=>{if(name==='extraction')extraction.push(ms);}});
  total.push(performance.now()-at);
  if(state.military.wars.some(row=>row.status==='war'))activeWars++;
  visibleFormations=Math.max(visibleFormations,formations(state).length);
  movingFormations+=formations(state).filter(unit=>['outbound','returning'].includes(unit.phase)).length;
  if(state.transportRoutes.some(route=>route.trip?.cargo>0))loadedDays++;
  deliveries+=state.transportRoutes.filter(route=>route.lastDelivery?.day===state.day).length;
  for(const site of state.facilities){
   if(site.lastBatchDay===state.day)batches++;
   const recipe=processingRecipes.get(site.recipeId);
   if(recipe&&(site.batch?.startedDay===state.day||recipe.days===1&&site.lastBatchDay===state.day)){
    const inputs=recipeInputGoods(recipe),store=inventoryId(site.settlementId);
    inputWithdrawals+=state.transactions.filter(row=>row.day===state.day&&row.from===store&&
     row.operation==='withdraw'&&row.reason==='consumption'&&inputs.includes(row.resourceId)).length;
   }
   const activity=state.worksiteActivity[site.id];
   if(activity?.day!==state.day||!Object.values(activity.output).some(Boolean))continue;
   owners.add(site.ownerId);towns.add(site.settlementId);
   if(!sites.has(site.id)){sites.add(site.id);producingPositions.push(site.position);}
  }
  for(const [key,dates] of Object.entries(state.stockRecovery)){
   if(stockResolution(key)===state.stockModel.poolResolutionM&&Object.values(dates).includes(state.day))pools.add(key);
  }
 }
 const conflicts=state.events.filter(row=>row.day>initial.day&&row.type==='military'&&/raid|repuls|plunder/i.test(row.text));
 const span=d=>Math.max(...producingPositions.map(point=>point[d]))-Math.min(...producingPositions.map(point=>point[d]));
 assert.ok(activeWars&&visibleFormations>=2&&movingFormations&&conflicts.length);
 assert.ok(owners.size>10&&pools.size>20&&loadedDays&&deliveries&&batches&&inputWithdrawals,JSON.stringify({owners:owners.size,pools:pools.size,loadedDays,deliveries,batches,inputWithdrawals}));
 restore(JSON.parse(JSON.stringify(state)),cold.world);
 console.log(JSON.stringify({...setup,loadMs,coldFirstDayMs:total[0],total:stats(total.slice(1)),extraction:stats(extraction.slice(1)),
  activeWars,peakFormations:visibleFormations,movingFormationDays:movingFormations,conflicts:conflicts.map(row=>row.text),
  producingOwners:owners.size,producingTowns:towns.size,productiveSites:sites.size,renewablePoolsDebited:pools.size,
  longitudeSpan:span(0),latitudeSpan:span(1),loadedDays,deliveries,batches,inputWithdrawals}));
}

function rank(state,id,planned=[]){
 const ids=state.facilities.filter(site=>site.region&&(state.assignments[site.id]||planned.includes(site.id)))
  .map(site=>site.id).sort();
 const index=ids.indexOf(id);
 return index<0?-1:(index-(state.day+1)%ids.length+ids.length)%ids.length/ids.length;
}
function inspectorFixture(){
 const def=geographicDefinitions.get('wood-gathering'),region={type:'circle',radiusM:870};
 const towns=mature.settlements.filter(t=>t.ownerId===mature.playerId&&workforceSummary(mature,t).unassigned>=6);
 const started=performance.now();
 for(const town of towns){
  const grounds=Array.from({length:12},(_,i)=>destination(town.position,950,i*Math.PI/6,world.radius))
   .flatMap(position=>worksiteResources(mature,world,def,position,region)
    .filter(resource=>resource.quantity>0).map(wood=>({position,wood})))
   .sort((a,b)=>b.wood.quantity-a.wood.quantity);
  for(const {position,wood} of grounds){
   const placement={type:'place-entity',definitionId:def.id,position,region,resourceTargets:[wood.id],
    settlementId:town.id,ownerId:town.ownerId,associationMode:'manual'};
   if(inspectPlacement(mature,placement,world).errors.length)continue;
   // The unattended player town has six workers and little food on day 720.
   // Keep its two three-worker crews supplied while finding a late rotation.
   let state=command(mature,{type:'deposit-goods',ownerId:town.ownerId,inventoryId:inventoryId(town.id),
    resourceId:'dried-apples',amount:250,reason:'initialization'},world);
   const ids=[];
   for(let i=0;i<2;i++){
    state=command(state,placement,world);
    ids.push(state.facilities.at(-1).id);
   }
   const placementMs=performance.now()-started;
   let id;
   for(let i=0;i<190;i++){
    const ordered=ids.toSorted((a,b)=>rank(state,b,ids)-rank(state,a,ids));
    if(rank(state,ordered[0],ids)>.86&&rank(state,ordered[1],ids)>=0){id=ordered[0];break;}
    state=advanceCampaign(state,1,world);
   }
   if(!id)continue;
   for(const holderId of ids)state=command(state,{type:'assign-workers',ownerId:town.ownerId,holderId,workers:3},world);
   state={...state,nations:state.nations.map(n=>n.id===town.ownerId?
    {...n,knowledge:[...new Set([...n.knowledge,'axes'])]}:n)};
   state=command(state,{type:'deposit-goods',ownerId:town.ownerId,inventoryId:inventoryId(town.id),
    resourceId:'hafted-stone-axe',amount:1},world);
   const equipped=command(state,{type:'set-equipment',id,good:'hafted-stone-axe',units:1},world);
   restore(structuredClone(equipped),world);
   return {state:equipped,id,peer:ids.find(other=>other!==id),placementMs};
  }
 }
 throw Error('No supplied equipped site with an earlier shared-pool crew late in the mature rotation.');
}

async function profileInspector(){
 const {state,id,peer,placementMs}=inspectorFixture();
 const {chromium}=createRequire(import.meta.url)('playwright');
 const executablePath=process.env.WORLDBUILDER_CHROMIUM;
 const browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  await page.goto(option('--url','http://127.0.0.1:8814'));
  await page.locator('#project-launcher').waitFor();
  const report=await page.evaluate(async({source,edits,project,snapshot,id,peer})=>{
   const worker=new Worker('/src/import-worker.js',{type:'module'});
   const surface=await new Promise((res,rej)=>{
    worker.onmessage=({data})=>{if(data.error)rej(Error(data.error));if(data.result)res(data.result.surface);};
    worker.onerror=e=>rej(Error(e.message));
    worker.postMessage({files:[new File([JSON.stringify(source)],'Labour coast and inland.json',{type:'application/json'})]});
   });
   worker.terminate();
   const t=performance.now();
   const [{prepareCampaign},{advanceCampaign},{worksiteProduction}]=await Promise.all([
    import('/src/projects/campaign.js'),import('/src/simulation/engine.js'),import('/src/game-ui/worksite-production.js')
   ]);
   const record=prepareCampaign({project,surface,edits:{...edits,simulation:snapshot}});
   let state=record.edits.simulation;
   const loadMs=performance.now()-t,simulationStart=performance.now();
   state=advanceCampaign(state,1,record.world);
   const coldFirstDayMs=performance.now()-simulationStart;
   const site=state.facilities.find(row=>row.id===id);
   const panel=worksiteProduction(site,()=>state,record.world);
   const root=panel.root??panel;
   document.body.append(root);
   const js=[],frames=[],ranks=[];
   let sharedOutput=0,peerOutput=0;
   const statuses=new Set();
   for(let i=0;i<28&&js.length<15;i++){
    const sorted=state.facilities.filter(row=>row.region&&state.assignments[row.id]).map(row=>row.id).sort();
    const start=(state.day+1)%sorted.length;
    const order=key=>(sorted.indexOf(key)-start+sorted.length)%sorted.length;
    if(order(id)>.70*sorted.length&&order(peer)<order(id)&&state.assignments[id]){
     await new Promise(requestAnimationFrame);
     const begin=performance.now();
     root.refresh();
     root.getBoundingClientRect();
     js.push(performance.now()-begin);
     await new Promise(requestAnimationFrame);
     frames.push(performance.now()-begin);
     ranks.push(order(id)/sorted.length);
     statuses.add(state.worksiteActivity[id]?.status);
     sharedOutput+=Object.values(state.worksiteActivity[id]?.output??{}).reduce((sum,n)=>sum+n,0);
     peerOutput+=Object.values(state.worksiteActivity[peer]?.output??{}).reduce((sum,n)=>sum+n,0);
    }
    state=advanceCampaign(state,1,record.world);
   }
   return {js,frames,ranks,loadMs,coldFirstDayMs,sharedOutput,peerOutput,statuses:[...statuses],equipped:root.querySelector('.equipment-coverage')?.textContent,
    browser:document.documentElement.dataset.worldSimRelease};
  },{source:foodBenchmarkMap,edits:{planet:edits.planet,generation:edits.generation},project,snapshot:state,id,peer});
  assert.equal(report.browser,'0.4.0');
  assert.match(report.equipped,/1 of 3 equipped/);
  assert.ok(report.js.length>=8&&report.sharedOutput>0&&report.peerOutput>0,JSON.stringify(report));
  const {js,frames,ranks,...other}=report;
  console.log(JSON.stringify({...other,placementMs,samples:js.length,rank:{min:Math.min(...ranks),max:Math.max(...ranks)},
   updateAndLayout:stats(js),nextFrame:stats(frames)}));
 }finally{await browser.close();}
}
if(args.includes('--inspector'))await profileInspector();
else profileWar();
