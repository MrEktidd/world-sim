import test from 'node:test';
import assert from 'node:assert/strict';
import {createLogisticsJourneyModel,pointOnLogisticsTrail} from '../src/game-ui/logistics-journeys.js';
import {LogisticsJourneyOverlay,RoadOverlay} from '../src/game-ui/logistics-journey-overlay.js';

const endpoints=[[0,0],[1,0],[1,3]];
const route=(phase='outbound',remainingHours=24)=>({id:'food',originId:'a',destinationId:'b',resourceId:'dried-apples',
 workers:3,travelHours:40,trail:{points:endpoints},trip:phase===null?null:{phase,remainingHours,cargo:phase==='returning'?0:7}});
const towns=[{id:'a',ownerId:'me'},{id:'b',ownerId:'me'},{id:'c',ownerId:'other'}];
const state=transportRoutes=>({playerId:'me',settlements:towns,transportRoutes});
function close(a,b){assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`);}

test('shipment follows uneven trail lengths and crosses the date line locally',()=>{
 const [lon,lat]=pointOnLogisticsTrail(endpoints,.5);
 close(lon,1);close(lat,1);
 const [seam,seamLat]=pointOnLogisticsTrail([[179,0],[-179,0]],.5);
 close(Math.abs(seam),180);close(seamLat,0);
 assert.deepEqual(pointOnLogisticsTrail([[0,0],[0,0]],.5),[0,0]);
 assert.equal(pointOnLogisticsTrail([[0,NaN],[0,0]],.5),null);
});

test('one marker per active route; blocked cargo stays with the crew',()=>{
 const read=createLogisticsJourneyModel();
 const [outbound]=read(state([route()]));
 assert.equal(outbound.phase,'outbound');assert.equal(outbound.cargo,7);
 const [blocked]=read(state([route('blocked',0)]));
 assert.deepEqual(blocked.position,[1,3]);assert.equal(blocked.cargo,7);
 const [returning]=read(state([route('returning',40)]));
 assert.deepEqual(returning.position,[1,3]);assert.equal(returning.cargo,0);
 assert.equal(read(state([route(null)])).length,0);
});

test('recall reverses from the current position; waiting at origin pins to origin',()=>{
 const read=createLogisticsJourneyModel();
 const [outbound]=read(state([route('outbound',32)])),[recall]=read(state([route('recalling',8)]));
 for(let i=0;i<2;i++)close(outbound.position[i],recall.position[i]);
 assert.deepEqual(read(state([route('recall-blocked',0)]))[0].position,[0,0]);
 assert.deepEqual(read(state([{...route('outbound',0),travelHours:0}]))[0].position,[0,0]);
});

test('projection is cached, filters foreign and invalid trips, and can request one route',()=>{
 const read=createLogisticsJourneyModel(),active=route(),other={...active,id:'second'};
 const routes=[active,other,route(null),null,{...route(),id:'foreign',destinationId:'c'},
  {...route(),id:'bad',trip:{...active.trip,phase:'constructor'}},{...route(),id:'no-path',trail:null}];
 const markers=read(state(routes));
 assert.deepEqual(markers.map(marker=>marker.id),['food','second']);
 assert.equal(read(state(routes)),markers);
 assert.deepEqual(read(state(routes),'second'),[markers[1]]);
 assert.equal(read(state([active]))[0],markers[0]);
 assert.equal(read({...state(routes),playerId:'other'}).length,0);
});

test('overlay renders one blocked badge, avoids redraw on unchanged frames, and hides at orbit',()=>{
 const glyphs=[];
 let clears=0;
 const ctx={setTransform(){},clearRect(){clears++;},beginPath(){},arc(){},fill(){},stroke(){},fillRect(){},setLineDash(){},moveTo(){},lineTo(){},
  fillText(text){glyphs.push(text);}};
 const canvas={dataset:{},parentElement:{clientWidth:900,clientHeight:600},getContext:()=>ctx};
 const overlay=new LogisticsJourneyOverlay(canvas);
 overlay.image=()=>undefined;
 const view={yaw:0,pitch:0,distance:1.01},options={selectedId:'food',showAll:true,accent:'#99dabb'};
 const trip={...route('blocked',0),trail:{points:[[0,0],[.01,.01]]}};
 const snapshot=state([trip]);
 overlay.draw(view,snapshot,1200,options);
 assert.equal(canvas.dataset.journeyCount,'1');
 assert.equal(canvas.dataset.journeyPhase,'blocked');
 assert.ok(glyphs.includes('!'));
 overlay.draw(view,state([trip]),1200,options);
 assert.equal(clears,1);
 overlay.draw({...view,distance:3},snapshot,1200,options);
 assert.equal(canvas.hidden,true);
 assert.equal(canvas.dataset.journeyCount,'0');
});

const near={yaw:0,pitch:0,distance:1.01};
function travelCanvas(){
 const strokes=[],ctx={setTransform(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},
  setLineDash(dash){this.dash=dash;},stroke(){strokes.push(this.dash);}};
 return {strokes,dataset:{},parentElement:{clientWidth:900,clientHeight:600},getContext:()=>ctx};
}

test('idle tracks persist without a route and hide when ownership changes',()=>{
 const canvas=travelCanvas(),roads=new RoadOverlay(canvas);
 const row={from:'a',to:'b',level:1,path:'[[0,0],[0.01,0]]'};
 const draw=(level,playerId='me')=>roads.draw(near,{...state([]),playerId,corridors:{'["a","b"]':{...row,level}}},1200,true);
 draw(0);assert.equal(canvas.hidden,true);
 draw(1);assert.deepEqual(canvas.strokes.at(-1),[5,3]);
 draw(2);assert.deepEqual(canvas.strokes.at(-1),[]);
 draw(2,'other');assert.equal(canvas.hidden,true);
});

test('crew interpolation stays behind the committed position and snaps on pause and phase changes',()=>{
 const overlay=new LogisticsJourneyOverlay(travelCanvas()),trail={points:[[0,0],[.01,0]]};
 let x;
 overlay.marker=(_ctx,_journey,p)=>{x=p.x;};
 const step=(snapshot,ms,duration=100)=>{overlay.draw(near,snapshot,1200,{showAll:true,ms,duration});return x;};
 const a=state([{...route('outbound',40),trail}]),b=state([{...route('outbound',20),trail}]);
 const start=step(a,100);
 close(step(b,200),start);
 const mid=step(b,275),end=step(b,280,0);
 assert.ok(start<mid&&mid<end);
 close(step(b,1000),end);
 assert.ok(step(state([{...route('blocked',0),trail}]),1100)>end);
});

test('same coordinates in distinct campaigns do not borrow another corridor ID',()=>{
 const canvas=travelCanvas(),overlay=new RoadOverlay(canvas),path='[[0,0],[0.01,0]]';
 const snapshot=(a,b,level)=>({playerId:'me',settlements:[{id:a,ownerId:'me'},{id:b,ownerId:'me'}],
  corridors:{[JSON.stringify([a,b])]:{from:a,to:b,path,level,visits:4}},facilities:[]});
 overlay.draw(near,snapshot('a','b',1),1200,true);
 assert.equal(canvas.hidden,false);
 overlay.draw(near,snapshot('c','d',2),1200,true);
 assert.equal(canvas.hidden,false);assert.deepEqual(canvas.strokes.at(-1),[]);
 assert.ok(overlay.drawn.has('["c","d"]'));assert.ok(!overlay.drawn.has('["a","b"]'));
});
test('road index culls far-side paths and skips redraw for unchanged traffic-only levels',()=>{
 const canvas=travelCanvas(),overlay=new RoadOverlay(canvas);
 const settlements=[],corridors={};
 for(let i=0;i<300;i++){
  const a='a'+i,b='b'+i;settlements.push({id:a,ownerId:'me'},{id:b,ownerId:'me'});
  const lon=i===299?0:100;
  corridors[JSON.stringify([a,b])]={from:a,to:b,path:JSON.stringify([[lon,0],[lon+.01,0]]),level:1,visits:4};
 }
 const snapshot={playerId:'me',settlements,corridors,facilities:[]};
 overlay.draw(near,snapshot,1200,true);
 assert.equal(overlay.drawn.size,1);assert.ok(overlay.lastProjectedSegments<=1);
 const prior=overlay.index,drawn=overlay.drawn;
 overlay.draw(near,{...snapshot,corridors:Object.fromEntries(Object.entries(corridors).map(([k,r])=>[k,{...r,visits:5}]))},1200,true);
 assert.equal(overlay.index,prior);assert.equal(overlay.drawn,drawn);
});
test('interrupted crew tween is causal; new dispatch, changed path, speed and resize snap promptly',()=>{
 const overlay=new LogisticsJourneyOverlay(travelCanvas()),trail={points:[[0,0],[.01,0]]};let x,y;
 overlay.marker=(_ctx,_journey,p)=>{x=p.x;y=p.y;};
 const routeAt=(hours,dispatch=1,path=trail)=>({...route('outbound',hours),trail:path,lastDispatchDay:dispatch});
 const draw=(r,ms,duration=300)=>{overlay.draw(near,state([r]),1200,{showAll:true,ms,duration});return [x,y];};
 const start=draw(routeAt(40),100)[0]; draw(routeAt(30),200);
 const half=draw(routeAt(30),350)[0];assert.ok(half>start);
 assert.equal(draw(routeAt(20),360)[0],half,'new update resumes last painted position');
 const snap=draw(routeAt(20),365,100)[0];assert.ok(snap>half,'speed change commits latest position');
 const changedTrail={points:[[0,0],[0,.01]]};
 const switched=draw(routeAt(10,1,changedTrail),400,100);assert.equal(switched[0],start);assert.ok(switched[1]<300);
 const newTrip=draw(routeAt(5,2,changedTrail),410,100);assert.ok(newTrip[1]<switched[1]);
 overlay.canvas.parentElement.clientWidth=1000;
 assert.ok(draw(routeAt(5,2,changedTrail),420,100)[0]>switched[0]);
});

test('road overlay reset releases geometry and cleared campaign state',()=>{
 const overlay=new RoadOverlay(travelCanvas());
 const row={from:'a',to:'b',level:1,path:'[[0,0],[0.01,0]]'};
 overlay.draw(near,{...state([]),corridors:{'["a","b"]':row}},1200,true);
 assert.ok(overlay.index&&overlay.drawn.size);
 overlay.reset();
 assert.equal(overlay.index,null);assert.equal(overlay.routes,null);
 assert.equal(overlay.chunks.length,0);assert.equal(overlay.drawn.size,0);
 assert.equal(overlay.canvas.hidden,true);
});
