import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {riverRecord,year} from './benchmark-food-labour.mjs';
import {plans} from './playtest-first-year.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {developmentReport} from '../src/simulation/development.js';
import {charterBlocker} from '../src/simulation/settlement-charters.js';
import {civicHousingPlan,publicWorksAuthority} from '../src/simulation/administration.js';
import {economicSeries} from '../src/simulation/economic-history.js';
import {governancePlan} from '../src/simulation/governance-plan.js';
import {exchangeTravel,frontier,frontierPlan} from '../src/simulation/council.js';
import {economicIndex,localInventories,workforceSummary} from '../src/simulation/economy.js';
import {settlementFood} from '../src/simulation/food.js';
import {availableQuantity,inventoryId} from '../src/simulation/inventory.js';
import {worksiteFoodForecast} from '../src/simulation/extraction.js';
import {destination,distanceM} from '../src/world/operating-region.js';
import {logGoods,timberSpecies} from '../src/resources/timber.js';

const {world,edits}=riverRecord;
const plansByPath={
 commerce:{studies:['fishing','pathfinding','pack-trains','guilds','record-keeping','charters','welcoming-customs','councils']},
 agriculture:{studies:['fishing','cultivation','record-keeping','charters','grain-processing','welcoming-customs','councils']},
 industry:{studies:['fishing','wedges','record-keeping','charters','permanent-storage','guilds','welcoming-customs','councils']},
 territory:{studies:['fishing','pathfinding','colonies','record-keeping','charters','welcoming-customs','councils']}
};
const option=name=>process.argv.slice(2).find(arg=>arg.startsWith('--'+name+'='))?.split('=')[1];

async function play(path){
 const approach=plansByPath[path];
 const siteName=option('geography')??(path==='commerce'?'generous':'ordinary');
 const scenario=plans.find(plan=>plan.name===siteName);
 assert.ok(scenario,'Choose a known starting geography.');
 let state=command(edits.simulation,{type:'found',nation:path[0].toUpperCase()+path.slice(1),capital:'Haven',
  cell:scenario.cell,color:'#3e857d',rivals:path==='commerce'?2:0},world);
 const capital=()=>state.settlements[0],nation=()=>state.nations[0];
 const owned=()=>state.settlements.filter(town=>town.ownerId===state.playerId);
 const knows=id=>nation().knowledge.includes(id);
 const sites=town=>economicIndex(state).bySettlement.get(town.id)??[];
 const assigned=(town,workers)=>workforceSummary(state,town).unassigned>=workers;
 const stock=town=>state.inventories[inventoryId(town.id)].goods;
 const nearby=(town,distance,angle)=>destination(town.position,distance,angle,world.radius);
 const onHand=(town,id)=>localInventories(state,town.id,world.radius).reduce((sum,inventory)=>sum+availableQuantity(inventory,id),0);
 const goods=(town,ids)=>ids.reduce((sum,id)=>sum+(stock(town)[id]??0),0);
 const transactions={constructionLogs:0,constructionStone:0,logsForShelters:0};
 let completedJobs=0,housingOrderDay,selectedCell,firstCharterDay,firstCharter,firstRecord,firstWorks,foodReviews=0;
 let hungryDays=0,researchCompleted=0,foodSitesAdded=0,directionApplied=false,firstExchangeDay;
 const act=input=>{state=command(state,input,world);};
 const tryAct=input=>{
  try{act(input);return true;}catch{return false;}
 };
 const staff=(id,workers)=>act({type:'assign-workers',holderId:id,workers});
 function placeBuilding(town,id,logs,stone){
  if(sites(town).some(site=>site.definitionId===id)||goods(town,logGoods)<logs||
    (stock(town).stone??0)<stone&&goods(town,['limestone-raw','obsidian-raw','gypsum-raw'])<stone/100||!assigned(town,3))return;
  for(let i=0;i<6;i++){
   const distance=96+sites(town).length*13+(i%3)*20;
   if(!tryAct({type:'place-entity',definitionId:id,position:nearby(town,distance,i*1.68+distance/49),
     associationMode:'manual',settlementId:town.id}))continue;
   const site=state.facilities.at(-1);
   act({type:'queue-construction',id:site.id});
   staff(site.id,2);
   return site;
  }
 }
 function extraction(town,definitionId,ids,workers,distance=800,radiusM=500,{allowOtherTargets=false}={}){
  if(!assigned(town,workers)||sites(town).some(site=>site.definitionId===definitionId&&
    (!allowOtherTargets||site.resourceTargets?.some(id=>ids.includes(id)))))return;
  const survey=world.geography.resources(state);
  const candidates=Array.from({length:12},(_,i)=>{
   const position=nearby(town,distance+(i%3)*190,i*2.4);
   const [lon,lat]=position;
   const resource=survey.point({lon,lat,ids:new Set(ids)}).filter(row=>ids.includes(row.id)).sort((a,b)=>b.extractableDensity-a.extractableDensity)[0];
   return {position,id:resource?.id,density:resource?.extractableDensity??0};
  }).sort((a,b)=>b.density-a.density);
  for(const candidate of candidates){
   if(!candidate.density)break;
   if(tryAct({type:'place-entity',definitionId,position:candidate.position,resourceTargets:[candidate.id],
     region:{type:'circle',radiusM},settlementId:town.id,associationMode:'manual'})){
    staff(state.facilities.at(-1).id,workers);return;
   }
  }
 }
 function provision(town){
  const reserveFloor=path==='agriculture'&&sites(town).some(site=>site.definitionId==='farm')?32:42;
  if((settlementFood(state,town,world.radius).days??0)>=reserveFloor)return;
  const township=sites(town),gathering=township.filter(site=>site.definitionId==='food-gathering'&&state.assignments[site.id]?.workers);
  const workforce=workforceSummary(state,town);
  const free=Math.max(0,workforce.unassigned-(town.capital?8:1));
  const measured=site=>(state.worksiteActivity[site.id]?.foodSupply?.samples??[])
   .reduce((sum,sample)=>sum+sample.rations,0)/14;
  const weak=gathering.toSorted((a,b)=>measured(a)-measured(b))[0];
  const rotating=free<(town.capital?6:3)||gathering.length>=(town.capital?7:3);
  const old=rotating?weak:null;
  const workers=old?state.assignments[old.id].workers:Math.min(town.capital?8:4,free);
  if(workers<3)return;
  const sample=foodReviews++;
  const region={type:'circle',radiusM:780},ids=new Set(['apples','blueberries','wheat']);
  const query=world.geography.resources(state);
  const radius=1600+sample%6*810;
  const candidates=Array.from({length:14},(_,i)=>{
   const position=nearby(town,radius,(i+sample*.31)*Math.PI/7);
   const [lon,lat]=position;
   const best=query.point({lon,lat,ids}).filter(row=>ids.has(row.id))
    .sort((a,b)=>b.extractableDensity-a.extractableDensity)[0];
   return {position,best};
  }).filter(({position,best})=>best?.extractableDensity>0&&gathering.every(site=>
   site===old||distanceM(site.position,position,world.radius)>1450))
   .sort((a,b)=>b.best.extractableDensity-a.best.extractableDensity).slice(0,4);
  for(const {position,best} of candidates){
   try{
    const preview=command(state,{type:'place-entity',definitionId:'food-gathering',position,region,
     resourceTargets:[best.id],associationMode:'manual',settlementId:town.id},world);
    const site=preview.facilities.at(-1);
    const flow=worksiteFoodForecast(preview,world,site,workers,{compareStaffing:false});
    if(flow?.firstDeliveryDays==null||(flow.settled??flow.expected)<Math.max(2,old?measured(old)*1.12:2))continue;
    state=preview;
    if(old){
     staff(old.id,0);
     tryAct({type:'remove-entity',id:old.id});
    }
    staff(site.id,workers);
    foodSitesAdded++;
    return;
   }catch{/* Try the next surveyed patch. */}
  }
 }
 function fisheries(){
  const town=capital();
  if(!knows('fishing')||!assigned(town,9))return;
  const count=sites(town).filter(site=>site.definitionId==='fishing').length;
  if(count>=2)return;
  const river=nearby(town,1800,Math.PI/2);
  const position=destination(river,count*4200,0,world.radius);
  const region={type:'circle',radiusM:1250};
  if(tryAct({type:'place-entity',definitionId:'fishing',position,region,resourceTargets:['trout'],
    associationMode:'manual',settlementId:town.id})){
   staff(state.facilities.at(-1).id,9);
  }
 }
 function staffingAndStores(town,materialWorkers){
  const rawStone=['limestone-raw','obsidian-raw','gypsum-raw'];
  const woodOnHand=goods(town,logGoods);
  const stoneOnHand=(stock(town).stone??0)+100*goods(town,rawStone);
  for(const [siteId,resources,onHand,target,workers] of [
   ['wood-gathering',timberSpecies,woodOnHand,12,materialWorkers],
   ['stone-gathering',['limestone','obsidian','gypsum'],stoneOnHand,28,3]
  ]){
   const site=sites(town).find(row=>row.definitionId===siteId);
   const crew=state.assignments[site?.id]?.workers??0;
   if(onHand>=target&&crew)staff(site.id,0);
   if(onHand<target*.65&&!crew&&assigned(town,workers)){
    if(site)staff(site.id,workers);
    else extraction(town,siteId,resources,workers);
   }
  }
  if(state.day>14&&!sites(town).some(site=>site.definitionId==='stockpile')){
   for(let i=0;i<5;i++)if(tryAct({type:'place-entity',definitionId:'stockpile',position:nearby(town,180,i*1.5),
     associationMode:'manual',settlementId:town.id}))break;
  }
 }
 function farm(){
  const town=capital();
  if(!knows('cultivation'))return;
  if(state.research[nation().id]?.rewards.includes('cultivation'))tryAct({type:'claim-research-supplies',id:'cultivation'});
  const fields=sites(town).filter(site=>site.definitionId==='farm');
  if(fields.length<3&&(!fields.length||onHand(town,'barley-crop')>=8)&&assigned(town,8)){
   for(let i=0;i<6;i++)if(tryAct({type:'place-entity',definitionId:'farm',position:nearby(town,440+i*51,i*1.5),
    associationMode:'manual',settlementId:town.id,region:{type:'circle',radiusM:55}})){
    const field=state.facilities.at(-1);staff(field.id,4);act({type:'configure-farm',id:field.id,repeat:true});break;
   }
  }
  if(knows('granaries'))placeBuilding(town,'granary',4,5);
  if(fields.length&&knows('grain-processing'))placeBuilding(town,'grain-kitchen',3,8);
  const kitchen=sites(town).find(site=>site.definitionId==='grain-kitchen'&&site.lifecycle==='established');
  if(kitchen&&!kitchen.recipeId&&!kitchen.orders)
   act({type:'production-order',action:'add',id:kitchen.id,recipeId:'cook-bulk-barley',mode:'maintain',target:30,reserves:{'barley-crop':4}});
  if(fields.length>=2&&(settlementFood(state,town,world.radius).days??0)>40&&!assigned(town,10)){
   const rations=site=>(state.worksiteActivity[site.id]?.foodSupply?.samples??[]).reduce((n,sample)=>n+sample.rations,0);
   const redundant=sites(town).filter(site=>site.definitionId==='food-gathering'&&state.assignments[site.id]?.workers)
    .sort((a,b)=>rations(a)-rations(b))[0];
   if(redundant)staff(redundant.id,0);
  }
 }
 function workshop(){
  const town=capital();
  placeBuilding(town,'woodworking-shelter',2,4);
  const shop=sites(town).find(site=>site.definitionId==='woodworking-shelter'&&site.lifecycle==='established');
  if(shop&&!shop.recipeId&&!shop.orders){
   const log=logGoods.filter(id=>(stock(town)[id]??0)>=3).sort((a,b)=>stock(town)[b]-stock(town)[a])[0];
   if(log){
    const order={type:'production-order',id:shop.id,action:'add',mode:'maintain'};
    act({...order,recipeId:'saw-'+log.replace(/-logs$/,''),target:6,reserves:{[log]:2}});
    act({...order,recipeId:'carve-housewares',target:30,priority:2});
   }
  }
  if(knows('guilds'))placeBuilding(town,'communal-hearth',1,8);
  const hearth=sites(town).find(site=>site.definitionId==='communal-hearth'&&site.lifecycle==='established');
  if(hearth&&!town.economicPlan)act({type:'set-economic-plan',townId:town.id,foodDays:14,resourceId:'charcoal',amount:12});
 }
 function commerce(){
  const town=capital();
  const foreign=state.settlements.filter(row=>row.ownerId!==state.playerId&&row.capital)
   .sort((a,b)=>distanceM(a.position,town.position,world.radius)-distanceM(b.position,town.position,world.radius))[0];
  if(!foreign)return;
  const c=state.council,relation=c?.relations[foreign.ownerId];
  if(!relation&&!c?.missions.some(mission=>mission.cell===foreign.cell))
   tryAct({type:'council',action:'scout',cell:foreign.cell});
  if(!knows('guilds'))return;
  if(!sites(town).some(site=>site.definitionId==='marketplace')){
   extraction(town,'food-gathering',['flax','cotton'],3,800+(state.day%11)*540,770,{allowOtherTargets:true});
   placeBuilding(town,'loom-house',3,3);
  }
  const loom=sites(town).find(site=>site.definitionId==='loom-house'&&site.lifecycle==='established');
  if(loom&&!loom.orders&&!loom.recipeId)
   act({type:'production-order',action:'add',id:loom.id,recipeId:'weave-cloth',mode:'maintain',target:4});
  if(knows('charters')&&onHand(town,'woven-cloth')>=2)
   placeBuilding(town,'marketplace',3,6);
  if(!knows('pack-trains')||!relation||!sites(town).some(site=>site.definitionId==='marketplace'&&site.lifecycle==='established')||
    c?.missions.some(mission=>mission.negotiated)||state.day-(c?.tradeHistory?.at(-1)?.day??-360)<90)return;
  if(!exchangeTravel(state,world,foreign.ownerId,town.id,foreign.id))return;
  const base={type:'council',action:'exchange',key:foreign.ownerId,from:town.id,to:foreign.id};
  for(const [give,q,get,k] of [['tools',3,'stone',2],['woven-cloth',2,'stone',2],['dried-apples',4,'stone',2]]){
   if(tryAct({...base,give,q,get,k}))break;
  }
 }
 function frontierTown(){
  if(!knows('colonies'))return;
  if(state.settlements.length===1){
   const choices=[...new Set([...frontier(state,world),...Object.keys(state.owners).map(Number)])]
    .filter(cell=>cell!==capital().cell&&(!state.owners[cell]||state.owners[cell]===state.playerId))
    .map(cell=>({cell,...frontierPlan(state,world,cell)}))
    .filter(row=>row.days&&row.stone<70).sort((a,b)=>a.days-b.days||a.stone-b.stone);
   selectedCell??=choices[0]?.cell;
   if(selectedCell===undefined)return;
   const c=state.council;
   if(!c?.surveyed.includes(selectedCell)&&!c?.missions.some(m=>m.cell===selectedCell))
    tryAct({type:'council',action:'expedition',cell:selectedCell});
   if(c?.surveyed.includes(selectedCell)){
    if(!state.owners[selectedCell])tryAct({type:'council',action:'claim',cell:selectedCell});
    if(state.owners[selectedCell])tryAct({type:'council',action:'outpost',cell:selectedCell});
   }
  }
  const outpost=state.settlements[1];
  if(outpost){
   extraction(outpost,'food-gathering',['apples','blueberries','wheat'],3,1250,650);
   if(!state.transportRoutes.some(route=>route.destinationId===outpost.id)){
    const timber=logGoods.find(id=>id!=='pine-logs'&&(stock(capital())[id]??0)>=4);
    if(timber)tryAct({type:'configure-route',originId:capital().id,destinationId:outpost.id,resourceId:timber,
     workers:4,targetLoad:2,minLoad:1,stockTarget:4,originReserve:2});
   }
  }
 }
 act({type:'council',action:'policy',key:'reserves'});
 const finalDay=10*year;
 for(let day=0;day<finalDay;day++){
  for(const order of scenario.sites.filter(site=>site.day===day)){
   act({type:'place-entity',definitionId:order.definitionId,position:order.position(capital()),resourceTargets:[order.id],
    region:{type:'circle',radiusM:order.radiusM}});
   staff(state.facilities.at(-1).id,order.workers);
  }
  if(day>=7&&day%7===0){
   fisheries();
   if(day%14===0)for(const town of owned())provision(town);
   staffingAndStores(capital(),3);
   if(!state.research[nation().id]?.project){
    const id=approach.studies.find(id=>!knows(id));
    if(id&&assigned(capital(),7))act({type:'start-research',id,workers:7});
   }
   if(path==='agriculture')farm();
   if(path==='industry')workshop();
   if(path==='territory')frontierTown();
   if(path==='commerce')commerce();
   if(!directionApplied&&(path!=='industry'||knows('guilds'))){
    const direction=governancePlan(state,{agriculture:'stability',industry:'industry',territory:'frontier',commerce:'stability'}[path],
     path==='territory'?'national':capital().id);
    if(direction.changeCount){
     act({type:'council',action:'mandate',mandateId:direction.mandateId,scope:direction.scope,token:direction.token});
     directionApplied=true;
    }
   }
   if(knows('welcoming-customs')&&!housingOrderDay&&settlementFood(state,capital(),world.radius).days>=12){
    if(tryAct({type:'immigration',percentage:12,minAge:null,maxAge:null,townId:capital().id,foreign:false}))housingOrderDay=day;
   }
   if(nation().development){
    const recordOffice=knows('record-keeping')&&placeBuilding(capital(),'records-office',2,5);
    const works=knows('charters')&&placeBuilding(capital(),'public-works',3,8);
    if(recordOffice)firstRecord??=day;
    if(works)firstWorks??=day;
    if(knows('councils'))placeBuilding(capital(),'council-hall',5,12);
    const town=path==='territory'?state.settlements[1]:capital();
    const charter=path==='commerce'?'industry':path;
    if(town&&!town.charter&&!charterBlocker(state,nation(),town,charter)){
     act({type:'set-charter',townId:town.id,charter});
     firstCharterDay??=day;firstCharter??=charter;
    }
    for(const [index,town] of owned().entries()){
     if(!publicWorksAuthority(state,town))continue;
     const population=workforceSummary(state,town).population;
     if(town.administration?.roles.includes('housing')&&(town.housing<town.administration.housingTarget||
       town.housing>population+6||(settlementFood(state,town,world.radius).days??0)<14))continue;
     act({type:'set-administration',townId:town.id,policy:{roles:['housing',...(path==='territory'?['reserves','supply']:path==='industry'?['industry']:[])],
      keepFree:index?1:6,carriers:path==='territory'?2:0,priority:'building',housingTarget:town.housing+12}});
    }
    if(nation().development.stage==='commonwealth'&&day%84===0){
     const plan=civicHousingPlan(state,'all',12);
     if(plan.changed&&!plan.blocker&&plan.rows.some(row=>row.shelters&&row.capacity<row.residents+4))
      act({type:'apply-civic-housing',scope:'all',buffer:12,token:plan.token});
    }
   }
  }
  const next=advanceCampaign(state,1,world);
  firstExchangeDay??=next.council?.tradeHistory?.at(-1)?.day;
  for(const event of next.transactions){
   if(event.day!==next.day||event.operation!=='consume-reservation'||event.source?.nationId!==state.playerId)continue;
   if(event.purpose.startsWith('Construction of Primitive shelter'))transactions.logsForShelters+=event.amount;
   else if(logGoods.includes(event.resourceId))transactions.constructionLogs+=event.amount;
   else if(event.resourceId==='stone')transactions.constructionStone+=event.amount;
  }
  hungryDays+=Number(next.meals[capital().id]?.shortfall>0);
  researchCompleted+=next.nations[0].knowledge.length-nation().knowledge.length;
  completedJobs+=next.settlements.reduce((n,town,index)=>n+Number(town.ownerId===state.playerId&&town.housing>(state.settlements[index]?.housing??Infinity)),0);
  state=next;
  if((day+1)%year===0){
   state=restore(JSON.parse(JSON.stringify(state)),world);
   if(process.argv.includes('--trace'))console.error(path,(day+1)/year,capital().housing,
    workforceSummary(state,capital()).population,Math.round(settlementFood(state,capital(),world.radius).days??0),hungryDays);
  }
 }
 const production={};
 const track=new Set(['barley-crop','cooked-grain','housewares','charcoal','woven-cloth']);
 for(const period of economicSeries(state.economicHistory,'annual',{nationId:state.playerId,groupBy:'nation'}))
  for(const row of period.rows)if(row.category==='production'&&track.has(row.resourceId))
   production[row.resourceId]=(production[row.resourceId]??0)+row.amount;
 const report=developmentReport(state),out={
  path,geography:scenario.name,stage:report.stage,stageDay:nation().development?.stageDay??null,
  unlocks:report.paths.filter(row=>row.earnedDay!==undefined).map(row=>({path:row.id,day:row.earnedDay})),
  charter:firstCharter??null,firstCharterDay:firstCharterDay??null,recordsPlan:firstRecord??null,publicWorksPlan:firstWorks??null,
  deliveries:state.transportRoutes.filter(route=>route.lastDelivery&&owned().some(town=>town.id===route.originId)).map(route=>({resource:route.resourceId,latest:route.lastDelivery.day})),
  residents:owned().map(town=>({name:town.name,people:workforceSummary(state,town).population,housing:town.housing,
   charter:town.charter??null,foodDays:Math.round(settlementFood(state,town,world.radius).days),
   delegated:town.administration?.roles??[]})),
  completedShelters:completedJobs,...transactions,hungryDays,foodSitesAdded,researchCompleted,production,
  playerExchanges:state.council.trades,firstExchangeDay:firstExchangeDay??null,
  establishments:[...new Set(state.facilities.filter(site=>site.lifecycle==='established'&&site.ownerId===state.playerId).map(site=>site.definitionId))],
  research:nation().knowledge.slice(6)
 };
 console.log(JSON.stringify(out));
 if(option('save'))await writeFile(option('save')+'/'+path+'.json',JSON.stringify(state));
 if(process.argv.includes('--verify')){
  assert.equal(out.stage,'commonwealth','Complete Commonwealth recognition');
  assert.equal(out.hungryDays,0,'Keep the capital provisioned throughout the decade');
  assert.ok(out.unlocks.some(row=>row.path===path),'Earn the planned path');
  assert.equal(out.unlocks.find(row=>row.path===path)?.day,Math.min(...out.unlocks.map(row=>row.day)),'Earn the selected path no later than any supporting specialization');
  assert.ok(out.establishments.includes('records-office')&&out.establishments.includes('public-works')&&out.establishments.includes('council-hall'),'Build the physical civic institutions');
  assert.equal(out.charter,path==='commerce'?'industry':path);
  assert.ok(out.completedShelters>0&&out.logsForShelters>=2);
  assert.ok(out.residents.every(row=>row.people>0));
  assert.ok(out.residents.some(row=>row.delegated.includes('housing')));
  if(path==='agriculture')assert.ok(out.production['barley-crop']>0,'The fields need to yield crops');
  if(path==='commerce'){
   assert.ok(out.playerExchanges>0&&out.establishments.includes('marketplace'),'Trade from a finished Marketplace');
   assert.ok(out.production['woven-cloth']>=2,'Weave cloth from collected fibre');
  }
  if(path==='industry')assert.ok(out.production.housewares>0,'The workshop has to finish household goods');
  if(path==='territory')assert.ok(out.residents.length>1&&out.deliveries.some(row=>logGoods.includes(row.resource)),'The inhabited frontier needs a real timber delivery');
 }
}

const selected=option('path');
for(const path of selected?[selected]:['agriculture','industry','territory']){
 assert.ok(Object.hasOwn(plansByPath,path),path);
 await play(path);
}
