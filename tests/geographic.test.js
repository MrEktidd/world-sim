import {withRemainingResearch} from './research-fixture.js';
import {geographicDefinitions} from '../src/definitions/geographic.js';
import {splitResourceRules} from '../src/resource-rules.js';
import {foundingBoundaries} from '../src/game-ui/map-preferences.js';
import {ResourceQuery} from '../src/resources/query.js';
import {circleRadiusForArea,splitRegionArea} from '../src/world/operating-region.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {geoPoint,makeRiver} from '../src/river-model.js';
import {buildCellData} from '../src/world/cell-data.js';
import {indexLakes} from '../src/world/hydrology.js';
import {foundation,settlementPosition} from '../src/simulation/foundation.js';
import {advanceCampaign,command,restore,SIMULATION_VERSION,totals} from '../src/simulation/engine.js';
import {distanceOutsideTerritory,inspectPlacement,worksiteResources,worksiteSpatial} from '../src/simulation/geographic.js';
import {projection} from '../src/projects/campaign.js';
import {WorldEntities} from '../src/world-entities.js';
import {placementTerrain} from '../src/world/geographic-terrain.js';
import {destination,distanceM,regionGeometry} from '../src/world/operating-region.js';
import {closestCameraRange} from '../src/scale-ruler.js';
import {pick,project} from '../src/geo.js';
import {stockKey} from '../src/resources/stocks.js';

const polygon=(west,south,east,north)=>[[west,south],[east,south],[east,north],[west,north],[west,south]];
function fixture(radius=1180,{seam=false,surface,hydrology}={}){
 const [west,center,east]=seam?[179.4,180,180.6]:[-.6,0,.6];
 const data=buildCellData({features:[[west,center],[center,east]].map(([a,b],id)=>({
  properties:{id,neighbors:[1-id],type:'land'},
  geometry:{type:'Polygon',coordinates:[polygon(a,-.6,b,.6).map(([lon,lat])=>[lon>180?lon-360:lon,lat])]}
 }))});
 const world=foundation(data,radius,hydrology,surface);
 const initial=command(null,{type:'initialize',id:'geography',seed:42},world);
 const state=command(initial,{type:'found',nation:'Cairn',capital:'Haven',cell:0,color:'#548573'},world);
 return {world,state,data};
}
const circle=radiusM=>({type:'circle',radiusM});
const site=(definitionId,position,rest={})=>({type:'place-entity',definitionId,position,...rest});
const closeTo=(value,expected,tolerance)=>assert.ok(Math.abs(value-expected)<=tolerance,value+' ≈ '+expected);

test('physical camera scale and picking agree for Skjira and Damia',()=>{
 for(const radius of [1180,10800]){
  const view={yaw:2.1,pitch:1.1,distance:1+closestCameraRange(radius)};
  const a=pick(440,260,1000,520,view),b=pick(560,260,1000,520,view);
  closeTo(distanceM([a.lon,a.lat],[b.lon,b.lat],radius),26.14,.04);
  const point=project(a.lon,a.lat,1000,520,view);
  closeTo(point.x,440,.0001);closeTo(point.y,260,.0001);
 }
});

test('Skjira and Damia macro-cells support independent metre-scale footprints',()=>{
 for(const [radius,areaKm2] of [[1180,150],[10800,4000]]){
  const span=Math.sqrt(areaKm2)/radius*180/Math.PI;
  const data=buildCellData({features:[0,1].map(id=>({
   properties:{id,type:'land',neighbors:[1-id]},
   geometry:{type:'Polygon',coordinates:[polygon((id-1)*span,-span/2,id*span,span/2)]}
  }))});
  const world=foundation(data,radius);
  closeTo(data.areas[0]*radius**2,areaKm2,.02);
  const state=command(command(null,{type:'initialize',id:'physical-cells',seed:123},world),
   {type:'found',cell:0,nation:'Cairn',capital:'Port',color:'#667788'},world);
  const position=destination(state.settlements[0].position,350,0,radius);
  const placed=command(state,site('warehouse',position),world);
  const work=site('food-gathering',position,{region:circle(125)});
  const preview=inspectPlacement(placed,work,world);
  assert.deepEqual(preview.errors,[]);
  assert.equal(preview.cell,0);
  assert.equal(preview.intersections.length,1);
  closeTo(preview.areaM2,Math.PI*125**2,.001);
  assert.equal(command(placed,work,world).facilities.length,2);
 }
});

test('founding chooses dry, habitable terrain using actual rivers and generated lakes',()=>{
 const radius=1180,center=[-.3,0];
 const river=makeRiver('test',[geoPoint(-.3,-.6),geoPoint(-.3,.6)],{discharge:40000,widthScale:2});
 const lake={lon:-.3,lat:0,major:.005,minor:.004,angle:.4,phase:1,level:.5,origin:'basin'};
 const hydrology=indexLakes([lake]);
 const surface={width:1,height:1,data:Uint8Array.of(35,4,1,0),hydrology,riverModel:[river]};
 const {state,world}=fixture(radius,{surface,hydrology});
 assert.equal(placementTerrain(world.cells,center).terrain,'water');
 assert.equal(placementTerrain(world.cells,[-.3,.05]).terrain,'water');
 assert.equal(placementTerrain(world.cells,state.settlements[0].position).terrain,'land');
 assert.notDeepEqual(state.settlements[0].position,center);
 world.cells.placementSurface={...surface,data:Uint8Array.of(5,0,0,0)};
 assert.throws(()=>settlementPosition(world.cells,0),/lacks a valid settlement site/);
});

test('multiple geographic entities share one cell without duplicating settlements or changing borders',()=>{
 const {world,state}=fixture(10800);
 const capital=state.settlements[0],point=(m,t=0)=>destination(capital.position,m,t,world.radius);
 let next=command(state,site('settlement',point(450),{name:'Hamlet'}),world);
 next=command(next,site('warehouse',point(125),{name:'West warehouse'}),world);
 next=command(next,site('food-gathering',point(200,2),{region:circle(90)}),world);
 assert.deepEqual([...next.settlements,...next.facilities].map(entity=>entity.cell),[0,0,0,0]);
 assert.deepEqual(next.owners,state.owners);
 assert.equal(totals(next,world).population,120);
 assert.equal(next.facilities[0].lifecycle,'planned');
 assert.equal(next.facilities[0].settlementId,capital.id);
 assert.equal(next.facilities[1].lifecycle,'established');
 const directory=new WorldEntities(null);
 directory.update({cellData:world.cells.data},projection(next,true));
 assert.equal(directory.burgs.size,2);
 assert.equal(directory.capital({id:state.playerId}).id,capital.id);
 assert.equal(directory.get('building:'+next.facilities[0].id).record,next.facilities[0]);
 const previous=next.facilities[1];
 next=command(next,{type:'associate-entity',id:previous.id,associationMode:'manual',settlementId:next.settlements[1].id},world);
 assert.equal(next.facilities[1].settlementId,next.settlements[1].id);
 assert.deepEqual(next.facilities[1].position,previous.position);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(next)),world),next);
});

test('permanent corrections preserve identity, inventory, dates and a cumulative physical anchor',()=>{
 const {world,state:stocked}=fixture();
 const inventory=Object.values(stocked.inventories)[0];
 const state={...stocked,inventories:{[inventory.id]:{...inventory,goods:{}}}};
 const capital=state.settlements[0],point=m=>destination(capital.position,m,Math.PI/2,world.radius);
 const move=position=>({type:'correct-entity',id:capital.id,position});
 const next=command(state,move(point(160)),world);
 const result=next.settlements[0];
 assert.equal(result.id,capital.id);
 assert.deepEqual(result.anchorPosition,capital.position);
 assert.equal(result.establishedDay,capital.establishedDay);
 assert.deepEqual(next.inventories,state.inventories);
 assert.equal(next.nations[0].capitalId,result.id);
 assert.deepEqual(next.events.at(-1).previousPosition,capital.position);
 assert.throws(()=>command(next,move(point(280)),world),/correction limit/);
 assert.throws(()=>command(next,site('warehouse',result.position),world),/too close/);
 world.geography={correctionM:{settlement:300}};
 assert.doesNotThrow(()=>command(next,move(point(280)),world));
});

test('worksite intersections, hard limits and territorial permissions use the whole region',()=>{
 const {state,world}=fixture();
 delete state.owners[1];
 const capital=state.settlements[0];
 // The site straddles a cell edge, independent of either cell centre.
 const position=[-.001,0],work=site('food-gathering',position,{region:circle(180)});
 const result=inspectPlacement(state,work,world);
 assert.deepEqual(result.errors,[]);
 assert.equal(result.intersections.length,2);
 const sum=result.intersections.reduce((a,hit)=>a+hit.areaM2,0);
 closeTo(result.areaM2,Math.PI*180**2,.01);
 closeTo(sum,result.areaM2,result.areaM2*.0005);
 assert.ok(result.extraterritorial);
 assert.equal(result.settlementId,capital.id);
 const next=command(state,work,world),saved=next.facilities[0];
 const edit={type:'edit-worksite',id:saved.id,position:[.001,0],region:circle(100)};
 const moved=command(next,edit,world);
 assert.equal(moved.facilities[0].id,saved.id);
 assert.equal(moved.facilities[0].cell,1);
 assert.deepEqual(moved.owners,next.owners);
 assert.deepEqual(moved.events.at(-1).previousRegion,saved.region);
 assert.throws(()=>command({...next,owners:{...next.owners,1:'foreign'}},edit,world),/another nation/);
 assert.throws(()=>command({...state,owners:{...state.owners,1:'foreign'}},work,world),/region overlaps/);
 assert.throws(()=>command(state,{...work,region:circle(1200)},world),/permitted operating area/);
 world.geography={limits:()=>({maxDistanceM:distanceM(capital.position,position,world.radius)+100})};
 assert.throws(()=>command(state,work,world),/beyond the permitted operating distance/);
});

test('worksites validate self-intersections, water habitat, deposits and manual reassignment',()=>{
 const {state,world}=fixture();
 const center=[-.2,.04];
 const vertices=[[-.21,.03],[-.19,.03],[-.19,.05],[-.21,.05]];
 const type='polygon';
 const input=site('food-gathering',center,{region:{type,vertices}});
 const started=command(state,input,world);
 const entity=started.facilities[0];
 assert.deepEqual(entity.region.vertices,vertices);
 assert.throws(()=>command(state,{...input,region:{type,vertices:[vertices[0],vertices[2],vertices[1],vertices[3]]}},world),/crosses itself/);
 assert.throws(()=>command(state,{...input,region:{type,vertices:[vertices[0],vertices[0],vertices[1]]}},world),/duplicate/);
 const fishingStarted=command(state,{type:'start-research',id:'fishing'},world);
 const fishingKnown=advanceCampaign(withRemainingResearch(fishingStarted,'fishing',8),1,world);
 assert.throws(()=>command(fishingKnown,site('fishing',center,{region:circle(120)}),world),/accessible water/);
 assert.throws(()=>command(state,site('quarry',center,{region:circle(100)}),world),/accessible stone deposit/);
 world.geography={hasDeposit:(id,position)=>id==='limestone'&&position===center};
 assert.doesNotThrow(()=>command(state,site('quarry',center,{region:circle(100)}),world));
 assert.throws(()=>command(started,{type:'associate-entity',id:entity.id,associationMode:'manual',settlementId:'foreign'},world),/suitable settlement/);
});

test('fishing measures generated water inside a land cell',()=>{
 const lake={lon:-.2,lat:.015,major:.005,minor:.004,angle:.3,phase:1,level:.5,origin:'basin'};
 const hydrology=indexLakes([lake]);
 const surface={width:1,height:1,data:Uint8Array.of(36,4,1,0),hydrology};
 const {state,world}=fixture(1180,{surface,hydrology});
 const input=site('fishing',[lake.lon,lake.lat],{region:circle(160)});
 assert.throws(()=>command(state,input,world),/Research Fishing Methods/);
 const started=command(state,{type:'start-research',id:'fishing'},world);
 const waiting=advanceCampaign(withRemainingResearch(started,'fishing',16),1,world);
 assert.throws(()=>command(waiting,input,world),/Research Fishing Methods/);
 const known=advanceCampaign(waiting,1,world);
 const result=inspectPlacement(known,input,world);
 assert.deepEqual(result.errors,[]);
 assert.ok(result.productiveM2>10000&&result.productiveM2<result.areaM2);
 const next=command(known,input,world);
 assert.equal(next.facilities[0].cell,0);
 assert.ok(!next.nations[0].knowledge.includes('cultivation'));
});

test('dateline and polar polygons use physical area and dateline cells intersect once',()=>{
 const {world}=fixture(1180,{seam:true});
 const vertices=[[179.99,-.01],[-179.99,-.01],[-179.99,.01],[179.99,.01]];
 const spatial=worksiteSpatial(world),region={type:'polygon',vertices};
 const query=spatial.query([180,0],region);
 assert.deepEqual(query.intersections.map(hit=>hit.cell).sort(),[0,1]);
 closeTo(query.intersections.reduce((sum,hit)=>sum+hit.areaM2,0),query.areaM2,1);
 closeTo(query.areaM2,(1180000*.02*Math.PI/180)**2,1);
 assert.equal(spatial.query([180,0],region),query);
 assert.notEqual(spatial.query([180,0],{...region,vertices:vertices.map(([a,b])=>[a,b*2])}),query);
 const pole=[90,90],around=[0,90,180,270].map(deg=>destination(pole,300,deg*Math.PI/180,1180));
 closeTo(regionGeometry(pole,{type:'polygon',vertices:around},1180).areaM2,180000,.1);
});

test('localized overlaps share stock and preserve area-weighted quantities when refined',()=>{
 const {world}=fixture();
 const coarse=worksiteSpatial(world),p=[-.29,.03],tile=coarse.subdivision(p);
 const position=[tile.lon,tile.lat];
 assert.equal(tile.id,stockKey(...position,world.radius));
 const region=circle(28),sites=[{id:'A',position,region},{id:'B',position,region}];
 const density=()=>1000;
 const a=coarse.sharedSubdivision(tile.id,sites,density,()=>.5);
 closeTo(a.quantity,Math.PI*28**2/1e6*500,.001);
 assert.deepEqual(coarse.sharedSubdivision(tile.id,[...sites].reverse(),density,()=>.5),a);
 const moved={id:'C',position:destination(position,4,0,world.radius),region};
 assert.equal(coarse.sharedSubdivision(tile.id,[moved],density,()=>0).quantity,0);
 const query=coarse.query(position,region);
 const cellArea=world.cells.data.areas[0]*(world.radius*1000)**2;
 closeTo(coarse.estimate(query,()=>500),500*query.intersections[0].areaM2/cellArea,1e-9);
 world.geography={resolutionM:10};
 const fine=worksiteSpatial(world);
 assert.notEqual(fine,coarse);
 const keys=new Set();
 for(let x=-35;x<=35;x+=3)for(let y=-35;y<=35;y+=3){
  const point=destination(destination(position,x,Math.PI/2,world.radius),y,0,world.radius);
  keys.add(fine.subdivision(point).id);
 }
 const quantity=[...keys].reduce((sum,id)=>sum+fine.sharedSubdivision(id,sites,density,()=>.5).quantity,0);
 closeTo(quantity,a.quantity,.002);
});

test('v2 migration preserves legacy settlement ID and corrects invalid geography with history',()=>{
 const {world,state}=fixture();
 const legacy=structuredClone(state);
 legacy.version=2;delete legacy.facilities;
 legacy.settlements[0].population=120;
 legacy.settlements[0].inventory={food:12};
 for(const key of ['ownerId','definitionId','jurisdictionId','establishedDay','extraterritorial','lifecycle','anchorPosition'])
  delete legacy.settlements[0][key];
 world.cells.hydrology=indexLakes([{lon:legacy.settlements[0].position[0],lat:0,
  major:.003,minor:.003,angle:0,phase:0,level:.5,origin:'basin'}]);
 const next=restore(legacy,world);
 assert.equal(next.version,SIMULATION_VERSION);
 assert.equal(next.settlements[0].id,state.settlements[0].id);
 assert.equal(next.settlements[0].establishedDay,0);
 assert.equal(next.events.at(-1).type,'correct-entity');
 assert.equal(placementTerrain(world.cells,next.settlements[0].position).terrain,'land');
 assert.deepEqual(restore(next,world),next);
});

test('map defaults and founding override respect explicitly saved preferences',()=>{
 const {state,world}=fixture();
 assert.equal(state.mapView.mode,0);
 assert.equal(foundingBoundaries(state.mapView,false),true);
 assert.equal(foundingBoundaries(state.mapView,true),false);
 const view={mode:3,layers:{'cell-boundaries':true,'geographic-worksites':false},overlayOpacity:50};
 const next=command(state,{type:'set-map-view',view},world);
 assert.equal(foundingBoundaries(view,true),true);
 assert.equal(foundingBoundaries({...view,layers:{'cell-boundaries':false}},false),false);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(next)),world).mapView,view);
 assert.throws(()=>command(state,{type:'set-map-view',view:{...view,mode:10}},world),/Invalid/);
});

test('removal protects the capital and clears references while retaining history and stocks',()=>{
 const {state,world}=fixture(),capital=state.settlements[0];
 const location=destination(capital.position,500,0,world.radius);
 const settled=command(state,site('settlement',location),world),town=settled.settlements.at(-1);
 const built=command(settled,site('warehouse',destination(location,100,0,world.radius)),world),support=built.facilities[0];
 const work=command(built,site('food-gathering',location,{region:circle(50),supportId:support.id,
  associationMode:'manual',settlementId:town.id}),world);
 const remove=(from,id)=>command(from,{type:'remove-entity',id},world);
 assert.throws(()=>remove(work,capital.id),/cannot be removed/);
 const unplanned=remove(work,support.id);
 assert.equal(unplanned.facilities[0].supportId,null);
 const resettled=remove(unplanned,town.id);
 assert.equal(resettled.facilities[0].settlementId,capital.id);
 assert.equal(resettled.facilities[0].associationMode,'automatic');
 const cleared=remove(resettled,resettled.facilities[0].id);
 assert.equal(cleared.facilities.length,0);
 assert.equal(cleared.stocks,state.stocks);
 assert.equal(cleared.removedEntities.length,3);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(cleared)),world),cleared);
});

test('support corrections and manual reassignment validate dependent worksite range',()=>{
 const {state,world}=fixture(),capital=state.settlements[0];
 const offset=(m,b=0)=>destination(capital.position,m,b,world.radius);
 const laid=command(state,site('warehouse',offset(200)),world);
 const warehouse=laid.facilities[0];
 const active={...laid,facilities:[{...warehouse,lifecycle:'established',establishedDay:state.day}]};
 world.geography={limits:()=>({maxDistanceM:170})};
 const work=command(active,site('food-gathering',offset(310),{region:circle(25),supportId:warehouse.id}),world);
 const correction={type:'correct-entity',id:warehouse.id,position:offset(120)};
 assert.throws(()=>command(work,correction,world),/leave .* beyond/);
 const reassign={type:'associate-entity',id:work.facilities[1].id,supportId:null};
 assert.throws(()=>command(work,reassign,world),/beyond/);
});

test('worksites persist several registry resource targets and reject unrelated resources',()=>{
 const {state,world}=fixture();
 const position=state.settlements[0].position;
 const placed=command(state,site('food-gathering',position,{region:circle(45),resourceTargets:['apples','blueberries']}),world);
 const entity=placed.facilities[0];
 assert.deepEqual(restore(placed,world).facilities[0].resourceTargets,['apples','blueberries']);
 const edited=command(placed,{type:'edit-worksite',id:entity.id,resourceTargets:['strawberries','apples']},world);
 assert.deepEqual(edited.facilities[0].resourceTargets,['strawberries','apples']);
 assert.throws(()=>command(placed,{type:'edit-worksite',id:entity.id,resourceTargets:['oak']},world),/eligible/);
});

test('non-default stock resolution matches commands, spatial keys, queries and restore',()=>{
 const {world}=fixture(),p=[-.29,.025];
 const state=command(null,{type:'initialize',id:'fine',seed:42,stockResolutionM:50},world);
 const next=command(state,{type:'set-resource-stock',lon:p[0],lat:p[1],id:'oak',fraction:.25},world);
 const spatial=worksiteSpatial(world,next.stockResolutionM),key=spatial.subdivision(p).id;
 assert.match(key,/^physical-50:/);
 assert.ok(Object.hasOwn(next.stocks,key));
 const query=new ResourceQuery({planet:{radiusKm:world.radius}},undefined,next.stocks,undefined,next.stockResolutionM);
 assert.equal(query.stockAt({lon:p[0],lat:p[1]}).id,key);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(next)),world),next);
 assert.throws(()=>restore({...next,stockResolutionM:100},world),/Invalid campaign/);
});

test('prospective area clipping preserves the total and separates the physical excess',()=>{
 const radius=10800,origin=[179.999,0];
 const vertices=[0,90,180,270].map(b=>destination(origin,500,b*Math.PI/180,radius));
 const geometry=regionGeometry(origin,{type:'polygon',vertices},radius);
 const permitted=geometry.areaM2*.7,parts=splitRegionArea(geometry,permitted);
 const area=parts=>geometry.area(parts.map(part=>part.map(geometry.chart.project)));
 closeTo(area(parts.valid),permitted,.4);
 closeTo(area(parts.excess),geometry.areaM2-permitted,.4);
});


test('local availability uses existing ecosystem quantities and depleted stock',()=>{
 const surface={width:1,height:1,data:Uint8Array.of(30,6,1,0),temperature:Uint8Array.of(96),planet:{seed:'survey'}};
 const {state,world}=fixture(1180,{surface});
 const rules=splitResourceRules();
 rules.ecosystem.guarantee=true;
 world.geography={survey(state,samples,options){
  return new ResourceQuery(world.cells.placementSurface,{resources:3,rules},state.stocks,undefined,state.stockResolutionM)
   .overArea(samples,options);
 }};
 const tile=worksiteSpatial(world).subdivision([-.29,.02]),position=[tile.lon,tile.lat];
 const definition=geographicDefinitions.get('food-gathering'),region=circle(22);
 const before=worksiteResources(state,world,definition,position,region);
 const apples=before.find(r=>r.id==='apples');
 assert.equal(apples.unit,'kg');
 assert.ok(apples.quantity>0);
 const changed=command(state,{type:'set-resource-stock',lon:tile.lon,lat:tile.lat,id:'apples',fraction:0},world);
 const after=worksiteResources(changed,world,definition,position,region);
 assert.equal(after.find(r=>r.id==='apples').status,'Depleted');
 assert.equal(after.find(r=>r.id==='apples').quantity,0);
 assert.deepEqual(after.find(r=>r.id==='blueberries'),before.find(r=>r.id==='blueberries'));
});


test('unmapped water still uses one shared physical stock subdivision',()=>{
 const {world}=fixture();
 const spatial=worksiteSpatial(world),tile=spatial.subdivision([.61,0]);
 const region=circle(20),position=[tile.lon,tile.lat];
 const report=spatial.sharedSubdivision(tile.id,[{id:'fish-a',position,region},{id:'fish-b',position,region}],
  hit=>hit.cell===null?1000:0);
 assert.deepEqual(report.siteIds,['fish-a','fish-b']);
 closeTo(report.quantity,Math.PI*20**2/1000,.001);
});


test('circle limit inverts the physical area used for validation at different planet scales',()=>{
 for(const radius of [10,1180,10800])for(const area of [1e4,2e6,5e6,20e6]){
  const max=circleRadiusForArea(area,radius);
  const inside=regionGeometry([0,0],{type:'circle',radiusM:max},radius);
  closeTo(inside.areaM2,area,1e-7);
  assert.ok(regionGeometry([0,0],{type:'circle',radiusM:max+.01},radius).areaM2>area);
 }
});


test('outside-border distance uses the nearest owned edge, not the town or cell centre',()=>{
 const {state,world}=fixture();
 const owner=state.playerId;
 const left={...state,owners:{0:owner}};
 const at=[.1,.05];
 assert.equal(distanceOutsideTerritory(left,world,owner,[-.1,.05]),0);
 closeTo(distanceOutsideTerritory(left,world,owner,at),distanceM(at,[0,.05],world.radius),2);
 assert.equal(distanceOutsideTerritory(left,world,owner,[20,0]),null);
 const tiny=fixture(10);
 const actual=distanceOutsideTerritory({...tiny.state,owners:{0:tiny.state.playerId}},tiny.world,tiny.state.playerId,[120,0]);
 assert.ok(actual>=20000&&actual<=22000,'small planets report even more than a quarter-turn from the border');
 const seam=fixture(1180,{seam:true});
 const across=distanceOutsideTerritory({...seam.state,owners:{0:seam.state.playerId}},seam.world,seam.state.playerId,[-179.9,0]);
 closeTo(across,distanceM([-179.9,0],[180,0],1180),2);
});

test('a paused project keeps a valid settlement reference until cancelled',()=>{
 const {world,state}=fixture(10800);
 const position=destination(state.settlements[0].position,450,0,world.radius);
 const settled=command(state,site('settlement',position,{name:'Hamlet'}),world);
 const id=settled.settlements.at(-1).id;
 const started=command(settled,{type:'start-research',id:'fishing',settlementId:id},world);
 const paused=command(started,{type:'pause-research',paused:true},world);
 assert.throws(()=>command(paused,{type:'remove-entity',id},world),/research project/);
 const cancelled=command(paused,{type:'cancel-research'},world);
 const removed=command(cancelled,{type:'remove-entity',id},world);
 assert.equal(restore(removed,world).settlements.length,1);
});
