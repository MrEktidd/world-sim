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
 const mid=step(b,250),end=step(b,260,0);
 assert.ok(start<mid&&mid<end);
 close(step(b,1000),end);
 assert.ok(step(state([{...route('blocked',0),trail}]),1100)>end);
});
