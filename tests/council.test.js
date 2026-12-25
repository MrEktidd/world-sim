import {cargoByGood} from '../src/game-ui/logistics.js';
import {destination} from '../src/world/operating-region.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {landRecord as r} from '../scripts/benchmark-food-labour.mjs';
import {command,advanceCampaign,restore,SIMULATION_VERSION} from '../src/simulation/engine.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {nationalEconomy,workforceReport} from '../src/simulation/economy.js';
import {townReport,council,frontier,reach,caravanBlocker,caravanDays} from '../src/simulation/council.js';
import {productivity} from '../src/definitions/technologies.js';
import {visibleCampaign} from '../src/game-ui/contacts.js';
import {capacity} from '../src/simulation/council.js';
const w=r.world;
const found=(rivals=1)=>command(r.edits.simulation,{type:'found',nation:'Vale',capital:'Port',color:'#113355',cell:130,rivals},w);
const order=(s,action,key,extra)=>command(s,{type:'council',action,key,...extra},w);
const days=(s,d)=>advanceCampaign(s,d,w);
const reload=s=>restore(JSON.parse(JSON.stringify(s)),w);
const goods=(s,i=0)=>s.inventories[inventoryId(s.settlements[i].id)].goods;
const study=(s,...ids)=>({...s,nations:s.nations.map((n,i)=>i?n:{...n,knowledge:[...n.knowledge,...ids]})});
const meet=s=>days(order(s,'scout',null,{cell:s.settlements[1].cell}),6);

test('autonomous nations use real assignments, research, supplies and housing',()=>{
 const s=found(3);
 assert.equal(s.nations.length,4);
 assert.equal(new Set(s.settlements.map(t=>t.cell)).size,4);
 assert.equal(found(0).nations.length,1);
 assert.throws(()=>found(201));
 const next=reload(days(s,125));
 for(const n of next.nations.slice(1)){
  const t=next.settlements.find(a=>a.id===n.capitalId);
  assert.ok(n.knowledge.length>6);
  assert.ok(t.housing>120);
  assert.ok(next.facilities.some(a=>a.ownerId===n.id&&next.assignments[a.id]?.workers));
  assert.equal(townReport(next,t,w).rank,'Village');
 }
 assert.equal(s.facilities.length,0);
});

test('scouts discover contacts on return, then barter conserves goods across a save',()=>{
 const base=found(),key=base.nations[1].id;
 assert.throws(()=>order(base,'gift',key));
 const s=meet(base);
 assert.ok(s.council.relations[key]);
 const trade=order(s,'trade',key,{offer:0});
 assert.equal(goods(trade).tools,goods(s).tools-2);
 assert.equal(goods(trade,1).stone,goods(s,1).stone-6);
 assert.equal(goods(trade).stone,goods(s).stone);
 assert.equal(nationalEconomy(trade).assigned,2);
 const cargo=cargoByGood([],new Set([trade.settlements[0].id]),trade.council.missions);
 assert.equal(cargo.get('tools'),2);
 assert.ok(!cargo.has('stone'));
 const loaded=reload(trade);
 const delivered=days(loaded,loaded.council.missions[0].due-loaded.day);
 assert.equal(goods(delivered).stone,goods(s).stone+6);
 assert.equal(goods(delivered,1).tools,goods(s,1).tools+2);
 assert.equal(nationalEconomy(delivered).assigned,0);
 assert.equal(reload(delivered).council.trades,1);
 assert.throws(()=>reload({...trade,council:{...trade.council,duty:{}}}));
});

test('diplomacy requires gifts, trust and research',()=>{
 let s=meet(found());
 const key=s.nations[1].id;
 s=days(order(s,'gift',key),6);
 assert.ok(council(s).relations[key].standing>=10);
 assert.throws(()=>order(s,'pact',key),/Research/);
 s=order(study(s,'record-keeping','envoys'),'pact',key);
 assert.ok(reload(order(s,'access',key)).council.relations[key].pact);
});

test('militia and scouts share the workplace pool, release on return and pay upkeep',()=>{
 const s=found(0),free=nationalEconomy(s).unassigned;
 let next=order(s,'policy','recruitment');
 next=order(next,'recruit');
 assert.equal(nationalEconomy(next).unassigned,free-8);
 assert.equal(goods(next).tools,goods(s).tools-2);
 assert.equal(workforceReport(next,next.settlements[0]).workplaces[0].workers,8);
 assert.throws(()=>order(next,'recruit'));
 next=order(next,'patrol');
 next=order(next,'scout',null,{cell:frontier(next,w)[0]});
 assert.equal(nationalEconomy(next).unassigned,free-10);
 next=reload(days(next,8));
 assert.equal(nationalEconomy(next).unassigned,free-8);
 assert.equal(nationalEconomy(order(next,'dismiss')).unassigned,free);
 assert.equal(days(next,52).council.force,0);
});

test('survey, logistics, claims and outposts move real founding cohorts',()=>{
 let s=found(0);
 const cell=frontier(s,w)[0];
 assert.throws(()=>order(s,'claim',null,{cell}),/Survey/);
 s=days(order(s,'expedition',null,{cell}),6);
 s=order(s,'claim',null,{cell});
 assert.equal(reload(s).owners[cell],s.playerId);
 assert.throws(()=>order(s,'outpost',null,{cell}),/Research/);
 const next=reload(order(study(s,'pathfinding','colonies'),'outpost',null,{cell}));
 assert.equal(nationalEconomy(next).population,nationalEconomy(s).population);
 assert.equal(townReport(next,next.settlements[1],w).people,12);
});

test('policies change reach, output, food costs and strategic equipment',()=>{
 let s=found(0);
 assert.throws(()=>order(s,'policy','labour'),/Research/);
 assert.equal(reach(order(s,'policy','expansion')),2*reach(s));
 s=study(s,'guilds','armoury','granaries');
 s=order(s,'policy','labour');
 assert.ok(productivity(s.nations[0],'food-gathering')<1);
 assert.ok(productivity(s.nations[0],'wood-gathering')>1);
 const position=destination(s.settlements[0].position,120,0,w.radius);
 let built=command(s,{type:'place-entity',definitionId:'spear-workshop',position},w);
 const id=built.facilities[0].id;
 built=command(built,{type:'queue-construction',id},w);
 built=days(command(built,{type:'assign-workers',holderId:id,workers:2},w),3);
 built=command(built,{type:'set-facility-recipe',id,recipeId:'make-spears'},w);
 built=reload(days(built,3));
 assert.ok(goods(built)['spear-kit']>0);
 assert.equal(goods(order(built,'recruit')).tools,20);
 const a=days(s,25),b=days(order(s,'policy','food'),25);
 assert.ok(goods(b)['dried-apples']>goods(a)['dried-apples']);
 assert.ok(reload(b).council.policies.food);
});


test('contact reveals the rival on the map and in the chronicle without changing ownership',()=>{
 const s=found(),view=visibleCampaign(s),rival=s.settlements[1];
 assert.equal(view.nations.length,1);
 assert.equal(view.owners[rival.cell],undefined);
 assert.equal(s.owners[rival.cell],rival.ownerId);
 const known=visibleCampaign(meet(s));
 assert.equal(known.nations.length,2);
 assert.equal(known.owners[rival.cell],rival.ownerId);
 assert.ok(known.events.some(e=>e.text.startsWith('First contact')));
});
test('territorial conflict changes ownership, population and standing while a pact prevents attack',()=>{
 let s=meet(found());
 const key=s.nations[1].id;
 const cell=frontier(s,w).find(id=>!s.owners[id]);
 s={...s,owners:{...s.owners,[cell]:key}};
 s=days(order(s,'scout',null,{cell}),6);
 s=order(order(s,'policy','recruitment'),'recruit');
 s=order(study(s,'drill'),'patrol');
 const before=nationalEconomy(s,key).population;
 const won=reload(order(s,'contest',null,{cell}));
 assert.equal(won.owners[cell],s.playerId);
 assert.equal(nationalEconomy(won,key).population,before-1);
 assert.equal(won.council.relations[key].standing,s.council.relations[key].standing-30);
 const gift=days(order(s,'gift',key),6);
 const pact=order(study(gift,'record-keeping','envoys'),'pact',key);
 assert.throws(()=>order(pact,'contest',null,{cell}),/non-aggression/);
 assert.equal(pact.owners[cell],key);
});
test('administration is granted by a completed council hall and persists',()=>{
 let s=study(found(0),'record-keeping','charters','councils');
 const position=destination(s.settlements[0].position,130,0,w.radius);
 s=command(s,{type:'place-entity',definitionId:'council-hall',position},w);
 const id=s.facilities[0].id;
 s=command(s,{type:'queue-construction',id},w);
 assert.equal(capacity(s),7);
 s=reload(days(command(s,{type:'assign-workers',holderId:id,workers:2},w),5));
 assert.equal(capacity(s),13);
});
test('outpost migration preserves residents and age records',()=>{
 let s=found(0);
 const cell=frontier(s,w)[0];
 s=days(order(s,'scout',null,{cell}),6);
 s=order(s,'claim',null,{cell});
 s=order(study(s,'pathfinding','colonies'),'outpost',null,{cell});
 s=days(s,29-s.day);
 s=command(s,{type:'deposit-goods',inventoryId:inventoryId(s.settlements[0].id),resourceId:'dried-apples',amount:140},w);
 const control=days(s,1),moved=reload(days(order(s,'policy','migration'),1));
 assert.equal(nationalEconomy(control).population,nationalEconomy(moved).population);
 assert.equal(townReport(control,control.settlements[1],w).people-townReport(moved,moved.settlements[1],w).people,2);
});
test('forged inbound shipments and unsupported policies fail validation',()=>{
 const s=meet(found());
 const trade=order(s,'trade',s.nations[1].id,{offer:0});
 trade.council.missions[0].cargo[1].amount=100;
 assert.throws(()=>reload(trade));
 s.council.policies.food=true;
 assert.throws(()=>reload(s));
});

test('population collapse releases service commitments and reconciles lost cargo',()=>{
 let s=meet(found());
 s=order(s,'trade',s.nations[1].id,{offer:0});
 s=order(s,'recruit');
 s=command(s,{type:'update-demographics',settlementId:s.settlements[0].id,cohorts:{32:1}},w);
 assert.equal(reload(s).council.force,0);
 assert.equal(s.council.missions.length,0);
 assert.equal(nationalEconomy(s).unassigned,1);
 assert.equal(s.transactions.at(-1).reason,'loss');
});

test('portable project archive preserves a caravan and deterministic delivery',async()=>{
 const {defaultEdits,newProject,rasterFoundation}=await import('../src/projects/project-schema.js');
 const {exportArchive,importArchive}=await import('../src/projects/project-archive.js');
 const s=meet(found()),trade=order(s,'trade',s.nations[1].id,{offer:0});
 const foundation=rasterFoundation(r.surface,'legacy-cache');
 const project=newProject({surface:r.surface,foundation});
 const file=await exportArchive({project,foundation,edits:{...defaultEdits(),simulation:trade}});
 const copy=await importArchive(file),loaded=restore(copy.edits.simulation,w);
 assert.deepEqual(loaded.council,trade.council);
 assert.deepEqual(days(loaded,6).inventories,days(trade,6).inventories);
});

test('territorial access opens foreign hunting grounds without transferring sovereignty',()=>{
 let s=meet(found());
 const n=s.nations[1],host=s.settlements[1];
 const input={type:'place-entity',definitionId:'hunting',position:destination(host.position,2000,Math.PI,w.radius),
  region:{type:'circle',radiusM:1200},resourceTargets:['deer']};
 assert.throws(()=>command(s,input,w),/territory/);
 s=days(order(s,'gift',n.id),6);
 s=order(s,'access',n.id);
 s=reload(command(s,input,w));
 const site=s.facilities.at(-1);
 assert.equal(site.jurisdictionId,n.id);
 assert.equal(site.ownerId,s.playerId);
 assert.equal(s.owners[site.cell],n.id);
});

test('land density respects physical area, the ceiling and explicit solo choices',async()=>{
 const {rivalCount}=await import('../src/simulation/rivals.js');
 const a=rivalCount(w,2,1e6),b=rivalCount({...w,radius:w.radius*2},2,1e6);
 assert.ok(a>0&&Math.abs(b-4*a)<=2);
 assert.equal(rivalCount({...w,radius:w.radius*100},200,1e6),200);
 assert.equal(rivalCount(w,0,1e6),0);
});

test('local economic priorities affect only the supporting town and survive reload',()=>{
 const s=found();
 const t=s.settlements[0],n=s.nations[0];
 const next=reload(order(s,'priority','materials',{townId:t.id}));
 assert.equal(productivity(n,'wood-gathering',next.settlements[0]),1.2);
 assert.equal(productivity(n,'hunting',next.settlements[0]),.85);
 assert.equal(productivity(n,'hunting',next.settlements[1]),1);
 assert.throws(()=>order(s,'priority','provisions',{townId:s.settlements[1].id}));
});

test('last release saves upgrade without introducing foreign settlements',()=>{
 const old={...found(0),version:17};
 const s=reload(old);
 assert.equal(s.version,SIMULATION_VERSION);
 assert.equal(days(s,30).nations.length,1);
 assert.equal(s.council,undefined);
});

test('scouts can travel past a surveyed district while claims need a contiguous border',async()=>{
 const {explorationFrontier}=await import('../src/simulation/council.js');
 let s=found(0);
 const cell=frontier(s,w)[0];
 s=days(order(s,'scout',null,{cell}),6);
 const distant=explorationFrontier(s,w).find(id=>!frontier(s,w).includes(id));
 assert.ok(Number.isInteger(distant));
 assert.throws(()=>order(s,'claim',null,{cell:distant}),/adjacent/);
 s=order(s,'policy','expansion');
 s=reload(days(order(s,'scout',null,{cell:distant}),18));
 assert.ok(s.council.surveyed.includes(distant));
});

test('an overflowing delivery blocks both lots and can be returned without creating goods',async()=>{
 const {depositCapacityTicks}=await import('../src/simulation/inventory.js');
 let s=meet(found());
 s=order(s,'trade',s.nations[1].id,{offer:0});
 const inv=inventoryId(s.settlements[0].id);
 s=command(s,{type:'deposit-goods',inventoryId:inv,resourceId:'stone',amount:depositCapacityTicks(s.inventories[inv],'stone',10000)},w);
 // Fill immediately before arrival so the daily meal cannot create enough room.
 const left=s.council.missions[0].due-s.day;
 s=days(s,left-1);
 const extra=depositCapacityTicks(s.inventories[inv],'stone',10000);
 if(extra)s=command(s,{type:'deposit-goods',inventoryId:inv,resourceId:'stone',amount:extra},w);
 s=reload(days(s,1));
 assert.equal(s.council.missions[0].blocked,true);
 assert.equal(s.council.trades,0);
 const fill=depositCapacityTicks(s.inventories[inv],'stone',10000);
 if(fill)s=command(s,{type:'deposit-goods',inventoryId:inv,resourceId:'stone',amount:fill},w);
 const before=goods(s).tools,duties=nationalEconomy(s).assigned,key=s.nations[1].id,standing=s.council.relations[key].standing;
 s=reload(order(s,'recall',0));
 assert.equal(s.council.missions[0].returning,true);
 assert.equal(goods(s).tools,before);
 assert.equal(nationalEconomy(s).assigned,duties);
 s=days(s,s.council.missions[0].due-s.day-1);
 const top=depositCapacityTicks(s.inventories[inv],'stone',10000);
 if(top)s=command(s,{type:'deposit-goods',inventoryId:inv,resourceId:'stone',amount:top},w);
 s=reload(days(s,1));
 assert.equal(s.council.missions[0].blocked,true);
 assert.equal(goods(s).tools,before);
 assert.equal(nationalEconomy(s).assigned,duties);
 assert.throws(()=>order(s,'recall',0));
 s=command(s,{type:'withdraw-goods',inventoryId:inv,resourceId:'stone',amount:20},w);
 s=reload(days(s,1));
 assert.equal(goods(s).tools,before+2);
 assert.equal(nationalEconomy(s).assigned,0);
 assert.equal(s.council.trades,0);
 assert.equal(s.council.relations[key].standing,standing);
 assert.equal(s.council.missions.length,0);
});

test('edible barter appears before unloading and reaches meal history just once',async()=>{
 const {incomingFood}=await import('../src/simulation/food-security.js');
 const {foodRations}=await import('../src/simulation/food-outlook.js');
 let s=meet(found()),t=s.settlements[0];
 s=reload(order(s,'trade',s.nations[1].id,{offer:4}));
 const eta=s.council.missions[0].due-s.day,rations=foodRations('dried-apples',5);
 assert.deepEqual(incomingFood(s,t),[{kind:'caravan',id:'caravan:0',days:eta,rations}]);
 s=reload(days(s,eta));
 assert.deepEqual(incomingFood(s,t),[]);
 assert.equal(s.meals[t.id].delivered['dried-apples'],5);
 assert.equal(s.foodOutlook[t.id].samples.at(-1).delivered,rations*1000);
 assert.deepEqual(days(s,1).meals[t.id].delivered,{});
});

test('barter preview and dispatch both protect travel rations from outgoing food',()=>{
 let s=meet(found());
 const town=s.settlements[0],inv=inventoryId(town.id),partner=s.nations[1];
 const voyageDays=caravanDays(s,w,partner),held=goods(s)['dried-apples'];
 s=command(s,{type:'withdraw-goods',inventoryId:inv,resourceId:'dried-apples',amount:held},w);
 s=command(s,{type:'deposit-goods',inventoryId:inv,resourceId:'dried-apples',amount:10},w);
 const blocker=caravanBlocker(s,w,partner,voyageDays,['dried-apples',10,'stone',10]);
 assert.match(blocker,/unreserved rations/);
 assert.throws(()=>order(s,'trade',partner.id,{offer:3}),error=>error.message===blocker);
 assert.equal(goods(s)['dried-apples'],10);
 assert.equal(s.council.missions.length,0);
});

test('legacy City recognition survives a reload; size alone does not promote a new settlement',()=>{
 let s=found(0);
 const town=s.settlements[0];
 const rank=()=>townReport(s,s.settlements[0],w).rank;
 s=command(s,{type:'update-demographics',settlementId:town.id,cohorts:{30:520}},w);
 assert.equal(rank(),'Encampment');
 for(const [i,definitionId] of ['food-gathering','hunting','wood-gathering','stone-gathering',
  'food-gathering','hunting','wood-gathering','stone-gathering'].entries()){
  const position=destination(town.position,1300+i*100,i*.7,w.radius);
  const target={'food-gathering':'apples','wood-gathering':'oak','stone-gathering':'salt',hunting:'deer'}[definitionId];
  s=command(s,{type:'place-entity',definitionId,position,resourceTargets:[target],region:{type:'circle',radiusM:750}},w);
  s=command(s,{type:'assign-workers',holderId:s.facilities.at(-1).id,workers:3},w);
  if(i===1)assert.equal(rank(),'Village');
  if(i===3)assert.equal(rank(),'Village');
 }
 assert.equal(rank(),'Village');
 const {rank:savedRank,...legacyTown}=s.settlements[0];
 s=reload({...s,settlements:[legacyTown]});
 assert.equal(rank(),'City');
});

test('an unfed partner protects edible stores and values offered provisions',async()=>{
 const {market}=await import('../src/simulation/council.js');
 let s=meet(found()),n=s.nations[1];
 const foreign=inventoryId(n.capitalId);
 s=command(s,{type:'withdraw-goods',inventoryId:foreign,ownerId:n.id,resourceId:'dried-apples',amount:goods(s,1)['dried-apples']-20},w);
 const rows=market(s,n,w);
 assert.equal(rows.find(row=>row.offer===4).accepted,false);
 assert.equal(rows.find(row=>row.offer===3).accepted,true);
});

test('a rival issues a real border dispute and passage removes the threat',async()=>{
 const {strategies}=await import('../src/definitions/civilization.js');
 const {strategicIssues}=await import('../src/simulation/advisories.js');
 let s=meet(found()),n=s.nations[1];
 const cell=frontier(s,w,n.id).find(id=>!s.owners[id]);
 s={...s,owners:{...s.owners,[cell]:s.playerId}};
 s.council.claims[cell]=true;
 const interval=strategies[n.personality].interval;
 s=days(s,interval+1-s.day);
 assert.equal(s.council.relations[n.id].dispute,cell);
 assert.ok(strategicIssues(s,s.settlements[0],nationalEconomy(s)).some(i=>i.key==='dispute'));
 assert.equal(days(s,interval).owners[cell],n.id);
 // A stationed formation must participate in the same legacy border dispute.
 let guarded=s;
 for(let i=0;i<2;i++){
  guarded=command(guarded,{type:'deposit-goods',inventoryId:inventoryId(guarded.settlements[0].id),resourceId:'dried-apples',amount:300},w);
  guarded=command(guarded,{type:'military',action:'recruit',townId:guarded.settlements[0].id,formationType:'warband'},w);
  const unit=guarded.military.formations.at(-1);
  guarded=command(guarded,{type:'military',action:'deploy',id:unit.id,cell,intent:'garrison'},w);
 }
 // Stage the next review with valid stationed orders (the normal garrison duration is 15 days).
 guarded=days(guarded,Math.max(...guarded.military.formations.map(unit=>unit.order.days)));
 assert.ok(guarded.military.formations.every(unit=>unit.phase==='stationed'));
 const reviewDay=s.day+interval;
 guarded={...guarded,day:reviewDay-1,military:{...guarded.military,formations:guarded.military.formations.map(unit=>({...unit,order:{...unit.order,due:reviewDay+1}}))}};
 assert.equal(days(guarded,1).owners[cell],s.playerId);
 s=command(s,{type:'deposit-goods',inventoryId:inventoryId(s.settlements[0].id),resourceId:'dried-apples',amount:300},w);
 s=days(order(s,'gift',n.id),8);
 s=order(s,'access',n.id);
 assert.equal(reload(days(s,interval)).owners[cell],s.playerId);
});

test('obsolete domestic/wild meat barter recalls in-flight cargo and keeps historical quantities',()=>{
 const base=meet(found()),key=base.nations[1].id;
 const old=JSON.parse(JSON.stringify(order(base,'trade',key,{offer:0})));
 old.version=22;
 const mission=old.council.missions[0],[out,back]=mission.cargo;
 mission.negotiated=true;mission.originId=out.from;
 mission.cargo=[{...out,id:'cattle-meat',amount:1},{...back,id:'wild-cattle-meat',amount:2}];
 const terms={key,from:out.from,to:out.to,give:'cattle-meat',get:'wild-cattle-meat',q:1,k:2};
 old.council.contracts=[{...terms,interval:30,due:old.day+30,paused:false}];
 old.council.tradeHistory=[{...terms,day:old.day}];
 const migrated=reload(old),restored=migrated.council.missions[0];
 assert.equal(restored.returning,true);
 assert.equal(restored.consolidated,true);
 assert.deepEqual(restored.cargo.map(p=>[p.id,p.amount]),[['wild-cattle-meat',1],['wild-cattle-meat',2]]);
 assert.deepEqual(migrated.council.contracts,[]);
 assert.deepEqual(migrated.council.tradeHistory.map(({give,get,q,k})=>[give,get,q,k]),[['wild-cattle-meat','wild-cattle-meat',1,2]]);
 const returned=reload(days(migrated,restored.due-migrated.day));
 assert.equal(returned.council.missions.length,0);
 assert.equal(returned.council.trades,old.council.trades);
});

test('legacy cattle hide barter too heavy under canonical dimensions returns existing parcels and keeps history',()=>{
 const base=meet(found()),key=base.nations[1].id;
 const old=JSON.parse(JSON.stringify(order(base,'trade',key,{offer:0})));
 old.version=23;
 const mission=old.council.missions[0],[out,back]=mission.cargo;
 mission.negotiated=true;mission.originId=out.from;
 mission.cargo=[{...out,id:'cattle-hide',amount:1},{...back,id:'stone',amount:6}];
 const terms={key,from:out.from,to:out.to,give:'cattle-hide',get:'stone',q:1,k:6};
 old.council.contracts=[{...terms,interval:30,due:old.day+30,paused:false}];
 old.council.tradeHistory=[{...terms,day:old.day}];
 for(const t of old.settlements)old.inventories[inventoryId(t.id)].capacity={massKg:null,volumeM3:null};
 const migrated=reload(old),restored=migrated.council.missions[0];
 assert.equal(restored.returning,true);
 assert.equal(restored.consolidated,true);
 assert.deepEqual(restored.cargo.map(p=>[p.id,p.amount]),[['wild-cattle-hide',1],['stone',6]]);
 assert.deepEqual(migrated.council.contracts,[]);
 assert.deepEqual(migrated.council.tradeHistory.map(({give,get,q,k})=>[give,get,q,k]),[['wild-cattle-hide','stone',1,6]]);
 const returned=reload(days(migrated,restored.due-migrated.day));
 assert.equal(returned.council.missions.length,0);
 assert.equal(returned.council.trades,old.council.trades);
 assert.equal(goods(returned)['wild-cattle-hide'],1);
});
