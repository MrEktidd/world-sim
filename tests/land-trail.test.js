import {fromGeoJSON} from "../src/river-model.js";
import assert from 'node:assert/strict';
import test from 'node:test';
import {buildCellData,CellData} from '../src/world/cell-data.js';
import {landTrail,supplyTrail,verifySupplyTrail,trailCellIds} from '../src/world/land-trail.js';

function fixture(features,radius=50){
 return {radius,cells:new CellData(buildCellData({features}))};
}
function cell(id,x,y,neighbors,height=28,type='land'){
 const box=[[x,y],[x+1,y],[x+1,y+1],[x,y+1],[x,y]];
 return {geometry:{type:'Polygon',coordinates:[box]},properties:{id,neighbors,height,type}};
}
test('a longer flat land trail beats the steep shortcut with sparse cell IDs',()=>{
 const world=fixture([
  cell(12,0,0,[87,201]),cell(87,1,0,[12,51],91),cell(51,2,0,[87,204]),
  cell(201,0,1,[12,208]),cell(208,1,1,[201,204]),cell(204,2,1,[208,51])
 ]);
 const trail=landTrail(world,[.8,.7],[2.2,.7]);
 const throughHighGround=landTrail(world,[.8,.7],[2.2,.7],{waypoint:[1.5,.5]});
 assert.ok(trail&&throughHighGround);
 assert.ok(trail.points.some(([,lat])=>lat>1));
 assert.ok(trail.distanceM>throughHighGround.distanceM);
 assert.ok(trail.effortM<throughHighGround.effortM);
 assert.deepEqual(landTrail(world,[.8,.7],[2.2,.7]),trail);
});
test('a narrow water cell breaks the land graph',()=>{
 const world=fixture([cell(21,0,0,[29]),cell(29,1,0,[21,41],12,'ocean'),cell(41,2,0,[29])]);
 assert.equal(landTrail(world,[.8,.5],[2.1,.5]),null);
 assert.equal(landTrail(world,[.8,.5],[1.5,.5]),null);
});
test('same-cell trails preserve exact endpoints and avoid a mapped inland water hole',()=>{
 const ring=cell(9,0,0,[]);
 ring.geometry.coordinates.push([[.45,.35],[.55,.35],[.55,.65],[.45,.65],[.45,.35]]);
 const world=fixture([ring]),from=[.2,.5],to=[.8,.5];
 const trail=landTrail(world,from,to);
 assert.ok(trail&&trail.points.length>2);
 assert.deepEqual(trail.points[0],from);assert.deepEqual(trail.points.at(-1),to);
 assert.equal(landTrail(world,from,to,{maxNodes:0}),null);
 assert.equal(landTrail(world,from,to,{maxDistanceM:trail.distanceM-1}),null);
 assert.deepEqual(landTrail(world,[.1,.1],[.2,.1]).points,[[.1,.1],[.2,.1]]);
});
test('the longitude seam is traversed by the short arc',()=>{
 const world=fixture([cell(8,179,0,[80]),cell(80,-180,0,[8])]);
 const route=landTrail(world,[179.8,.5],[-179.8,.5]);
 assert.ok(route&&route.distanceM<400);
});

function riverWorld(widthScale=1,path=[[.5,-1],[.5,2]]){
 const world=fixture([cell(15,0,0,[])],100);
 const width=360,height=180,data=new Uint8Array(width*height*4);
 for(let i=0;i<data.length;i+=4)data.set([30,4,1,0],i);
 world.cells.placementSurface={width,height,data,planet:{radiusKm:world.radius},riverModel:fromGeoJSON({features:[{
  geometry:{type:'LineString',coordinates:path},properties:{discharge:10,worldbuilderWidth:widthScale}
 }]})};
 return world;
}
test('a narrow stream is fordable, with one deterministic transport cost',()=>{
 const world=riverWorld();
 const trail=landTrail(world,[.1,.5],[.9,.5]);
 assert.ok(trail);
 assert.equal(trail.crossings,1);
 assert.equal(trail.crossingEffortM,900);
 assert.ok(Math.abs(trail.effortM-trail.distanceM-900)<.01);
 assert.equal(landTrail(world,[.9,.5],[.1,.5]).crossings,1);
});
test('a broad river or a parallel channel is not a ford',()=>{
 assert.equal(landTrail(riverWorld(4),[.1,.5],[.9,.5]),null);
 assert.equal(landTrail(riverWorld(1,[[.1,.5],[.9,.5]]),[.15,.5],[.85,.5]),null);
});
test('a river geometry cannot turn a raster coast or lake into a ford',()=>{
 for(const kind of [0,2]){
  const world=riverWorld();
  world.cells.placementSurface.data[(89*360+180)*4+2]=kind;
  assert.equal(landTrail(world,[.2,.45],[.8,.45]),null);
 }
});

test('domestic trails cut across flat neighboring cells instead of following cell centers',()=>{
 const world=fixture([cell(1,0,0,[2,3]),cell(2,1,0,[1,4]),cell(3,0,1,[1,4]),cell(4,1,1,[2,3])]);
 const from=[.5,.5],to=[1.5,1.5];
 const old=landTrail(world,from,to),trail=supplyTrail(world,from,to);
 assert.ok(old.points.length>2);
 assert.deepEqual(trail.points,[from,to]);
 assert.ok(trail.distanceM<old.distanceM*.8);
 assert.ok(trail.effortM<=old.effortM);
 assert.deepEqual(supplyTrail(world,to,from).points,trail.points.toReversed());
 assert.deepEqual(verifySupplyTrail(world,trail.points),trail);
});
test('refinement never cuts a water pinch, steep terrain detour or explicit waypoint',()=>{
 const coast=fixture([cell(1,0,0,[2,3]),cell(2,1,0,[1,4],28,'ocean'),cell(3,0,1,[1,4]),cell(4,1,1,[2,3])]);
 const from=[.5,.5],to=[1.5,1.5];
 const coastTrail=supplyTrail(coast,from,to);
 assert.ok(coastTrail&&coastTrail.points.length>2);
 assert.equal(verifySupplyTrail(coast,[from,to]),null,'do not cross a dry-diagonal corner next to water');
 const hills=fixture([cell(12,0,0,[87,201]),cell(87,1,0,[12,51],91),cell(51,2,0,[87,204]),
  cell(201,0,1,[12,208]),cell(208,1,1,[201,204]),cell(204,2,1,[208,51])]);
 const a=[.8,.7],b=[2.2,.7],waypoint=[1.5,.5];
 const trail=supplyTrail(hills,a,b),forced=supplyTrail(hills,a,b,{waypoint});
 assert.ok(trail&&forced);assert.ok(trail.effortM<forced.effortM);
 assert.ok(trail.points.some(([,lat])=>lat>1));
 assert.ok(forced.points.some(p=>p[0]===waypoint[0]&&p[1]===waypoint[1]));
 assert.deepEqual(supplyTrail(hills,b,a).points,trail.points.toReversed());
});
test('verified natural trails still reject mapped water holes and broad rivers',()=>{
 const ring=cell(9,0,0,[]);ring.geometry.coordinates.push([[.45,.35],[.55,.35],[.55,.65],[.45,.65],[.45,.35]]);
 const world=fixture([ring]),a=[.2,.5],b=[.8,.5];
 assert.equal(verifySupplyTrail(world,[a,b]),null);
 assert.ok(supplyTrail(world,a,b).points.length>2);
 assert.equal(supplyTrail(riverWorld(4),[.1,.5],[.9,.5]),null);
 assert.equal(verifySupplyTrail(riverWorld(4),[[.1,.5],[.9,.5]]),null);
 assert.equal(supplyTrail(riverWorld(),[.1,.5],[.9,.5]).crossings,1);
});

test('sparse natural route still covers intermediate ownership cells',()=>{
 const world=fixture([cell(1,0,0,[2]),cell(2,1,0,[1,3]),cell(3,2,0,[2])]);
 const trail=supplyTrail(world,[.2,.5],[2.8,.5]);
 assert.equal(trail.points.length,2);
 const cells=trailCellIds(world,trail.points);
 assert.deepEqual(cells,[1,2,3]);assert.equal(trailCellIds(world,trail.points),cells);
});
