import test from 'node:test';
import assert from 'node:assert/strict';
import {geoPoint,makeRiver} from '../src/river-model.js';
import {buildCellData} from '../src/world/cell-data.js';
import {indexLakes} from '../src/world/hydrology.js';
import {foundation,settlementPosition} from '../src/simulation/foundation.js';
import {command,restore,totals} from '../src/simulation/engine.js';
import {inspectPlacement,worksiteSpatial} from '../src/simulation/geographic.js';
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
 assert.equal(totals(next,world).population,240);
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
 const {world,state}=fixture();
 const capital=state.settlements[0],point=m=>destination(capital.position,m,Math.PI/2,world.radius);
 const move=position=>({type:'correct-entity',id:capital.id,position});
 const next=command(state,move(point(160)),world);
 const result=next.settlements[0];
 assert.equal(result.id,capital.id);
 assert.deepEqual(result.anchorPosition,capital.position);
 assert.equal(result.establishedDay,capital.establishedDay);
 assert.deepEqual(result.inventory,capital.inventory);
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
 assert.throws(()=>command(state,site('fishing',center,{region:circle(120)}),world),/accessible water/);
 assert.throws(()=>command(state,site('quarry',center,{region:circle(100)}),world),/accessible limestone deposit/);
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
 const result=inspectPlacement(state,input,world);
 assert.deepEqual(result.errors,[]);
 assert.ok(result.productiveM2>10000&&result.productiveM2<result.areaM2);
 const next=command(state,input,world);
 assert.equal(next.facilities[0].cell,0);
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
 const [a,b]=coarse.allocateSubdivision(tile.id,sites,density,()=>.5);
 closeTo(a.quantity,Math.PI*28**2/1e6*500,.001);
 closeTo(b.quantity,0,1e-7);
 const moved={id:'C',position:destination(position,4,0,world.radius),region};
 assert.equal(coarse.allocateSubdivision(tile.id,[moved],density,()=>0)[0].quantity,0);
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
 const quantity=[...keys].reduce((sum,id)=>sum+fine.allocateSubdivision(id,sites,density,()=>.5).reduce((s,site)=>s+site.quantity,0),0);
 closeTo(quantity,a.quantity,.002);
});

test('v2 migration preserves legacy settlement ID and corrects invalid geography with history',()=>{
 const {world,state}=fixture();
 const legacy=structuredClone(state);
 legacy.version=2;delete legacy.facilities;
 for(const key of ['ownerId','definitionId','jurisdictionId','establishedDay','extraterritorial','lifecycle','anchorPosition'])
  delete legacy.settlements[0][key];
 world.cells.hydrology=indexLakes([{lon:legacy.settlements[0].position[0],lat:0,
  major:.003,minor:.003,angle:0,phase:0,level:.5,origin:'basin'}]);
 const next=restore(legacy,world);
 assert.equal(next.version,3);
 assert.equal(next.settlements[0].id,state.settlements[0].id);
 assert.equal(next.settlements[0].establishedDay,0);
 assert.equal(next.events.at(-1).type,'correct-entity');
 assert.equal(placementTerrain(world.cells,next.settlements[0].position).terrain,'land');
 assert.deepEqual(restore(next,world),next);
});
