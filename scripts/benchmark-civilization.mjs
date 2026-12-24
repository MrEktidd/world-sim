import {worksiteDeliveryPlan} from '../src/simulation/extraction.js';
import {economicSeries} from '../src/simulation/economic-history.js';
import {extractionRecipes} from '../src/definitions/extraction.js';
import {ResourceQuery} from '../src/resources/query.js';
import {legacyStockModel,newStockModel,stockResolution} from '../src/resources/stocks.js';
import {splitResourceRules} from '../src/resource-rules.js';
import {geoPoint,makeRiver} from '../src/river-model.js';
import {seedCohorts} from '../src/simulation/demographics.js';
import {inventoryTotals,nationalEconomy,workforceReport} from '../src/simulation/economy.js';
import {makeInventory} from '../src/simulation/inventory.js';
import {GeographicOverlay} from '../src/game-ui/geographic-overlay.js';
import {foundation} from "../src/simulation/foundation.js";
import {inspectPlacement,worksiteSpatial} from '../src/simulation/geographic.js';
import {destination} from '../src/world/operating-region.js';
import {advanceCampaign,command} from "../src/simulation/engine.js";
import {advance} from "../src/simulation/clock.js";
// Deterministic 300k-cell Azgaar-shaped fixture. Run with npm run benchmark:world.
import {performance} from 'node:perf_hooks';
import {cellTransfers} from '../src/world/cell-data.js';
import {ResolvedCells,applyTerritory} from '../src/world/territory.js';
import {politicalGeometry} from '../src/world/political-geometry.js';
import {rasterizeCellSlots,themePixels} from '../src/world/thematic-data.js';
import {generateLakes,buildHydrology} from '../src/world/hydrology-generation.js';
import {defaultHydrology} from '../src/world/hydrology.js';

const small=process.argv.includes("--100k");
const columns=small?400:600,rows=small?250:500,n=columns*rows, vertices=[], cells=[],grid=[];
const world={info:{mapName:'Benchmark atlas',width:columns,height:rows,seed:'8500'},
 mapCoordinates:{lonW:-100,lonT:200,latN:75,latT:150},settings:{populationRate:1000,urbanization:1.5},
 pack:{vertices,cells,states:[],burgs:[],features:[null,{i:1,type:'island'}]},grid:{cells:grid}};
for(let y=0;y<=rows;y++)for(let x=0;x<=columns;x++){
 const id=vertices.length;
 vertices.push({i:id,p:[x,y],c:[id-columns-2,id-columns-1,id],v:[id-1,id+1,id+columns+1]});
}
for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
 const i=cells.length,v=y*(columns+1)+x;
 const c=[x>0?i-1:-1,x+1<columns?i+1:-1,y>0?i-columns:-1,y+1<rows?i+columns:-1]
  .filter(id=>id>=0);
 const polygon=[v,v+1,v+columns+2,v+columns+1];
 cells.push({i,p:[x+.5,y+.5],v:polygon,c,g:i,h:30+i%30,area:1,f:1,t:2,haven:0,harbor:0,fl:2,r:0,
  conf:0,biome:4+i%3,s:5,pop:(i%31)/10,state:0,culture:0,burg:0,religion:0,province:0,good:0,market:0,
  development:0,prosperity:0});
 grid.push({i,v:polygon,c,b:0,f:1,t:2,h:30,temp:15,prec:40});
}
const file=new File([JSON.stringify(world)],'benchmark-full.json');
globalThis.self={};
let message;
globalThis.postMessage=data=>{message=data;};
await import('../src/import-worker.js');
const importStart=performance.now();
await self.onmessage({data:{files:[file]}});
if(!message?.result)throw Error(message?.error??'Import failed.');
const {cellData}=message.result.surface;
const imported=performance.now();
const resolved=new ResolvedCells(cellData,[],[]);
const initialized=performance.now();
for(let i=0;i<1000;i++){
 const x=i%columns,y=Math.floor(i/columns);
 if(resolved.pick(-100+(x+.5)*200/columns,75-(y+.5)*150/rows)!==i)throw Error('A cell pick changed.');
}
const picked=performance.now();
const owner='wb-e0244479-97ab-4fb8-8acc-262f863856d1';
const changed=new Map(Array.from({length:5000},(_,i)=>[i,owner]));
const edits=applyTerritory([],resolved,'state',changed);
resolved.update(edits,[]);
const stat=resolved.stats(owner,6371);
if(stat.count!==changed.size)throw Error('A territorial assignment was lost.');
const painted=performance.now();
const slots=rasterizeCellSlots(cellData,2048,1024);
const political=politicalGeometry(cellData,slots,{states:[owner],masked:false,patches:[...changed]});
themePixels(cellData,slots,{kind:'state',radius:6371,colors:{[owner]:'#73dabb'},patches:[...changed]});
const derived=performance.now();
if(!political.boundaries.length||!political.ownership.includes(1))throw Error('Political display is empty.');
const mib=bytes=>Math.round(bytes/104857.6)/10;
console.log(JSON.stringify({
 cells:n,sourceMiB:mib(file.size),
 cellCacheMiB:mib(cellTransfers(cellData).reduce((sum,buffer)=>sum+buffer.byteLength,0)),
 authoredPatchKiB:Math.round(Buffer.byteLength(JSON.stringify(edits))/1024),
 importMs:Math.round(imported-importStart),resolveMs:Math.round(initialized-imported),pick1000Ms:Math.round(picked-initialized),
 paint5000AndReportMs:Math.round(painted-picked),derivedPoliticalAndThemeMs:Math.round(derived-painted)
},null,2));
const start=performance.now();
const geography=foundation(cellData,6371);
const ready=performance.now();
const initial=command(null,{type:'initialize',id:'benchmark',seed:8500},geography);
const founded=command(initial,{type:'found',cell:0,nation:'Test',capital:'Port',color:'#fafafa'},geography);
const running=performance.now();
const result=advance(founded,100000);
console.log({validationMs:ready-start,foundingMs:running-ready,days100kMs:performance.now()-running,
 simulationBytes:Buffer.byteLength(JSON.stringify(result))});

const lakeStart=performance.now();
const lakes=await generateLakes(message.result.surface,6371,defaultHydrology);
const generated=performance.now();
const {lakeArea}=buildHydrology(cellData,lakes);
console.log({generatedLakes:lakes.length,mixedCells:lakeArea.size,
 lakeGenerationMs:Math.round(generated-lakeStart),lakeIndexMs:Math.round(performance.now()-generated),
 lakeCatalogBytes:Buffer.byteLength(JSON.stringify(lakes))});

const spatial=worksiteSpatial(geography);
const siteCenter=founded.settlements[0].position;
const region={type:'circle',radiusM:2500};
const siteStart=performance.now();
let intersections=0;
for(let i=0;i<100;i++){
 const position=destination(siteCenter,i*150,Math.PI/2,geography.radius);
 intersections+=spatial.query(position,region).intersections.length;
}
if(intersections<100)throw Error('Worksite geometry failed to intersect imported cells.');
const queried=performance.now();
const cached=spatial.query(siteCenter,region);
const cacheStart=performance.now();
for(let i=0;i<10000;i++)if(spatial.query(siteCenter,region)!==cached)throw Error('Worksite cache missed.');
console.log({worksiteQueries:100,intersections,worksiteQueryMs:Math.round(queried-siteStart),
 cachedWorksiteQueries:10000,cachedWorksiteQueryMs:Math.round(performance.now()-cacheStart)});

const byOffset=(east,north)=>destination(destination(siteCenter,east,Math.PI/2,geography.radius),north,0,geography.radius);
const capital=founded.settlements[0];
const settlements=[capital,...Array.from({length:250},(_,i)=>({...capital,id:'town-'+i,capital:false,
 position:byOffset(300+(i%25)*160,300+Math.floor(i/25)*160)}))];
const facilities=Array.from({length:1750},(_,i)=>({id:'site-'+i,ownerId:capital.ownerId,
 definitionId:i%5?'warehouse':'food-gathering',position:byOffset(300+(i%50)*160,2400+Math.floor(i/50)*160),
 ...(i%5?{}:{region:{type:'circle',radiusM:70}})}));
const busy={...founded,settlements,facilities};
const placeStart=performance.now();
for(let i=0;i<200;i++){
 const position=byOffset(82+i*17,140);
 const preview=inspectPlacement(busy,{type:'place-entity',definitionId:'warehouse',position},geography);
 if(!preview.settlementId)throw Error('Settlement association is missing.');
}
const placementMs=Math.round(performance.now()-placeStart);
const overlapPoint=byOffset(400,350),tile=spatial.subdivision(overlapPoint);
const overlap=Array.from({length:60},(_,i)=>({id:'overlap-'+i,
 position:destination(overlapPoint,i/2,Math.PI/2,geography.radius),region:{type:'circle',radiusM:25}}));
const overlapStart=performance.now();
const shared=spatial.sharedSubdivision(tile.id,overlap,()=>1000);
console.log({entities:settlements.length+facilities.length,placementChecks:200,placementMs,
 overlappingSites:overlap.length,sharedAreaM2:Math.round(shared.areaM2),sharedStockMs:Math.round(performance.now()-overlapStart)});

// Exercise the real overlay code with a minimal drawing sink so timings measure
// viewport culling, projection and marker placement independently of GPU drivers.
globalThis.devicePixelRatio=1;
globalThis.Path2D=class{moveTo(){} lineTo(){} closePath(){}};
const noop=()=>{};
const context=Object.fromEntries(['setTransform','clearRect','beginPath','arc','rect','stroke','fill','moveTo',
 'lineTo','closePath','strokeText','fillText'].map(name=>[name,noop]));
const overlay=new GeographicOverlay({clientWidth:1200,clientHeight:800,getContext:()=>context});
const overlayStart=performance.now();
overlay.bind(facilities,geography.radius);
const overlayIndexed=performance.now();
const [lon,lat]=byOffset(4000,4000).map(value=>value*Math.PI/180);
let visibleMarkers=0;
for(let i=0;i<30;i++){
 overlay.draw({yaw:lon+i*.00001,pitch:lat,distance:1+1/geography.radius},
  {buildings:true,worksites:true,selected:facilities[4]});
 visibleMarkers+=overlay.hits.length;
}
if(!visibleMarkers)throw Error('Facility overlay produced no visible entities.');
console.log({facilityIndexMs:Math.round(overlayIndexed-overlayStart),overlayFrames:30,
 overlayCpuMs:Math.round(performance.now()-overlayIndexed),meanHitRegions:Math.round(visibleMarkers/30)});


const economicStart=performance.now();
const cohorts=seedCohorts(200000,founded.scenario.weights);
const towns=Array.from({length:2500},(_,i)=>({...capital,id:'economy-town-'+i,cohorts,housing:200000}));
const inventories=Object.fromEntries(towns.map(town=>{
 const inventory=makeInventory(town,'settlement');
 return [inventory.id,{...inventory,goods:{food:3600,'pine-billets':150,stone:40}}];
}));
const economicState={...founded,settlements:towns,facilities:[],inventories};
const economicReady=performance.now();
const national=nationalEconomy(economicState),goods=inventoryTotals(national.inventories);
if(national.population!==500000000||goods.food.stored!==9000000)throw Error('Economic aggregation lost population or goods.');
console.log({economicSettlements:towns.length,aggregatedPopulation:national.population,inventoryRows:towns.length*3,
 economicFixtureMs:Math.round(economicReady-economicStart),economicReportMs:Math.round(performance.now()-economicReady)});

const workforceTown=towns[0];
const workplaces=Array.from({length:10000},(_,i)=>({
 id:'workforce-site-'+i,definitionId:'food-gathering',lifecycle:'established',ownerId:capital.ownerId,settlementId:workforceTown.id
}));
const assignments=Object.fromEntries(workplaces.map(site=>[site.id,{settlementId:workforceTown.id,workers:2}]));
const workforceState={...economicState,facilities:workplaces,assignments};
const workforceStart=performance.now();
const report=workforceReport(workforceState,workforceTown);
const workforceReady=performance.now();
const moved=command(workforceState,{type:'reassign-workers',fromHolderId:workplaces[0].id,holderId:workplaces[1].id,workers:1},geography);
if(report.assigned!==20000||moved.assignments[workplaces[1].id].workers!==3)
 throw Error('Workforce reporting or reassignment lost workers.');
console.log({workplaces:report.workplaces.length,workforceReportMs:Math.round(workforceReady-workforceStart),
 workforceReassignmentMs:Math.round(performance.now()-workforceReady)});

const crews=small?120:320,days=180,warmDays=12;
const methods=[
 ['food-gathering',['apples','blueberries','wheat'],400],
 ['wood-gathering',['oak','birch','pine'],470],
 ['hunting',['bees','rabbits','deer'],680],
 ['stone-gathering',['limestone','clay'],380],
 ['fishing',['trout','salmon','perch'],250]
];
const source=message.result.surface;
const riverStart=byOffset(1400,-30000),riverEnd=byOffset(1400,100000);
const river=makeRiver('economy-river',[geoPoint(...riverStart),geoPoint(...riverEnd)],{discharge:300});
const activeSurface={...source,riverModel:[river],temperature:new Uint8Array(source.width*source.height).fill(92),
 planet:{radiusKm:geography.radius,seed:'active-economy-atlas'}};
const activeWorld=foundation(cellData,geography.radius,undefined,activeSurface);
const rules=splitResourceRules();
// Guarantee native ranges for reproducible mixed work, while using real
// climate, habitat, river geometry, geology and procedural density.
rules.ecosystem.guarantee=true;
const generation={rules};
let resourceQuery;
activeWorld.geography={resources(current){
 resourceQuery??=new ResourceQuery(activeSurface,generation,current.stocks,undefined,current.stockResolutionM);
 resourceQuery.setStocks(current.stocks,current.stockRecovery,current.day,current.stockModel);
 return resourceQuery;
}};
const activeSites=Array.from({length:crews},(_,i)=>{
 const [definitionId,resourceTargets,radiusM]=methods[i%methods.length];
 const town=towns[i],offset=Math.floor(i/methods.length);
 const position=definitionId==='fishing'?byOffset(1400,200+offset*37):
  byOffset(2600+(offset%16)*65,450+Math.floor(offset/16)*75+(i%5)*30);
 return {id:'harvest-'+i,definitionId,lifecycle:'established',ownerId:town.ownerId,settlementId:town.id,
  position,region:{type:'circle',radiusM},resourceTargets};
});
const harvestInventories={...inventories};
for(const site of activeSites){
 const inventory=makeInventory(site,'field');
 harvestInventories[inventory.id]=inventory;
}
// Give most land crews a town on their bank; leave some across the broad
// river to measure blocked-haul behavior without filling every field store.
const activeTowns=towns.map((town,i)=>i<crews&&i%5!==4&&Math.floor(i/5)%4!==0?
 {...town,position:byOffset(1850,400)}:town);
const stockModel=process.argv.includes("--fine-stocks")?legacyStockModel:newStockModel;
const activeEconomy={...economicState,stockModel,settlements:activeTowns,facilities:activeSites,inventories:harvestInventories,
 assignments:Object.fromEntries(activeSites.map((site,i)=>[site.id,{settlementId:site.settlementId,workers:3+i%6}]))};
const snapshotBytes=state=>Buffer.byteLength(JSON.stringify(state));
globalThis.gc?.();
const memory=()=>{const {rss,heapUsed}=process.memoryUsage();return {rssMiB:mib(rss),heapMiB:mib(heapUsed)};};
const initialBytes=snapshotBytes(activeEconomy),memoryBefore=memory();
const productionStart=performance.now();
const firstHarvest=advanceCampaign(activeEconomy,1,activeWorld);
const firstDayMs=Math.round(performance.now()-productionStart);
const worksiteHauling={land:0,aquatic:0,'no-land-trail':0,'out-of-range':0};
activeSites.forEach((site,i)=>worksiteHauling[worksiteDeliveryPlan(activeEconomy,activeWorld,site,activeTowns[i]).kind]++);
if(!worksiteHauling.land||!worksiteHauling.aquatic||!worksiteHauling['no-land-trail'])
 throw Error('Worksite benchmark needs connected land, aquatic and river-blocked hauling. '+JSON.stringify(worksiteHauling));
const coldBytes=snapshotBytes(firstHarvest),memoryCold=memory();
const warmStart=performance.now();
const warmed=advanceCampaign(firstHarvest,warmDays,activeWorld);
const warmMs=performance.now()-warmStart;
const sustainedStart=performance.now();
const harvest=advanceCampaign(warmed,days-1-warmDays,activeWorld);
const sustainedMs=performance.now()-sustainedStart;
globalThis.gc?.();
const memoryAfter=memory(),finalBytes=snapshotBytes(harvest);
const harvested=new Map(economicSeries(harvest.economicHistory,'annual',{groupBy:'nation'})[0].rows
 .filter(row=>row.category==='production').map(row=>[row.resourceId,row.amount]));
const production=Object.fromEntries(methods.map(([method])=>{
 const rows=extractionRecipes.get(method);
 const ids=new Set([...rows.values()].flatMap(recipe=>Object.keys(recipe.outputs)));
 return [method,Object.fromEntries([...ids].filter(id=>harvested.has(id)).map(id=>[id,harvested.get(id)]))];
}));
const producedMethods=Object.values(production).filter(goods=>Object.keys(goods).length).length;
if(producedMethods!==methods.length||harvest.transactions.length>128)
 throw Error('Extraction benchmark failed to exercise all methods or retain bounded recent history. '+JSON.stringify(production));
console.log({crews,days,targets:methods.reduce((sum,[,ids])=>sum+ids.length,0),
 worksiteHauling,firstDayMs,warmedMeanDayMs:Math.round(warmMs/warmDays),
 sustainedMeanDayMs:Math.round(sustainedMs/(days-1-warmDays)),sustainedMs:Math.round(sustainedMs),production,
 modifiedStockRecords:Object.keys(harvest.stocks).length,
 changedPools:Object.keys(harvest.stocks).filter(key=>stockResolution(key)===stockModel.poolResolutionM).length,
 sitePoolLinks:Object.values(harvest.worksiteActivity).flatMap(row=>Object.values(row.calculation?.targets??{}))
  .reduce((sum,target)=>sum+(target.poolCount??0),0),
 initialBytes,coldBytes,finalBytes,saveGrowthBytes:finalBytes-initialBytes,
 memoryBefore,memoryCold,memoryAfter,peakRssMiB:mib(process.resourceUsage().maxRSS*1024)});
