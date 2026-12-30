import {EconomicMapOverlay} from './game-ui/economic-map-overlay.js';
import {MilitaryOverlay} from './game-ui/military-overlay.js';
import {firstContactHint,visibleCampaign} from './game-ui/contacts.js';
import {RoadOverlay,LogisticsJourneyOverlay} from './game-ui/logistics-journey-overlay.js';
import {pointOnLogisticsTrail} from './game-ui/logistics-journeys.js';
import {routeCrews,supplyRouteTrail} from './simulation/transport.js';
import {worksiteFoodForecast} from './simulation/extraction.js';
import {supplyPanel} from './game-ui/supply.js';
import {localInventories} from './simulation/economy.js';
import {Catalogue,illustratedLabel,bindCatalogueReference} from './game-ui/catalogue.js';
import {preloadMapMarkers} from './game-ui/content-icons.js';
import {worksiteProduction} from './game-ui/worksite-production.js';
import {inventoryId} from './simulation/inventory.js';
import {facilityInventory,facilityProduction,facilityWorkforce,settlementPanel} from './game-ui/economy.js';
import {housingPanel} from './game-ui/settlement-housing.js';
import {removalLabel} from './simulation/geographic.js';
import {geographicDefinitions} from './definitions/geographic.js';
import {defaultMapView,foundingBoundaries,mapLayers} from './game-ui/map-preferences.js';
import {restore as restoreSimulation} from './simulation/engine.js';
import {GeographicEdit} from './game-ui/geographic-edit.js';
import {GeographicOverlay,sameFacilityPresentation} from './game-ui/geographic-overlay.js';
import {setPlacementSurface} from './simulation/foundation.js';
import {placementTerrain} from './world/geographic-terrain.js';
import {resourceSummary} from './resources/query.js';
import {GlobalSearch} from './game-ui/global-search.js';
import {PlanetContextMenu, planetActions} from './game-ui/context-menu.js';
import "./game-ui/appearance.js";
import "./game-ui/dropdown-motion.js";
import {bindButtonSelect,syncButtonSelect} from "./game-ui/button-select.js";
import "./game-ui/slider-motion.js";
import {PoliticalLayer} from './world/political-layer.js';
import {MapTools} from './world/map-tools.js';
import {Campaign} from './game-ui/campaign.js';
import {CampaignSetup} from './game-ui/setup.js';
import {projection} from './projects/campaign.js';
import {WorkspaceLayout} from './studio/workspace-layout.js';
import {AzgaarOverlay} from './studio/azgaar-overlay.js';
import {ProjectManager,estimateArchive} from './projects/project-manager.js';
import {ProjectWorkspace} from './projects/project-workspace.js';
import {ProjectLauncher} from './projects/project-launcher.js';
import {installReleaseUpdates} from './projects/release-updates.js';
import {migrateLegacyLibrary} from './projects/project-migrations.js';
import {buildLakeAtlas} from './world/lake-atlas.js';
import {lakeAt} from './world/hydrology.js';
import {buildRenderFields} from './render-fields.js';
import {buildRiverAtlas} from './river-geometry.js';
import {PlanetSettings} from './planet-settings.js';
import {MeasurementTool} from './measurement-tool.js';
import {closestCameraRange,metresPerPixel,ScaleRuler} from './scale-ruler.js';
import {EFFECTS} from './environment.js';
import {applyRiverAlpha} from './river-model.js';
import {ResourceView} from './resource-view.js';
import {bindPinchZoom} from './pinch-zoom.js';
import {PoliticsOverlay} from './politics-overlay.js';
import {stateAt} from './politics-model.js';
import {WorldInspector} from './world-inspector.js';
import {CellInspector} from './world/cell-inspector.js';
import {politicalCellColors} from './world/thematic-data.js';
import {ThematicMap} from './world/thematic-map.js';
import {NationResources} from './nation-resources.js';
import {renderScale,adjustScale} from './render-quality.js';import {GlobeRenderer} from './renderer.js';import {BIOMES,DEFAULT_VIEW,clamp,wrap,pick,sample} from './geo.js';
// An older service worker can still deliver the previous HTML during activation.
if(document.documentElement.dataset.worldSimRelease!=='0.4.391'){
 const current=new URL(location.href);
 if(current.searchParams.get('release')!=='0.4.391'){
  current.searchParams.set('release','0.4.391');
  location.replace(current);
 }else document.getElementById('project-message').textContent='Reload World Sim after its update finishes.';
 await new Promise(()=>{});
}
const $=id=>document.getElementById(id),canvas=$('globe'),view={...DEFAULT_VIEW},options={mode:0,clouds:true,atmosphere:true,sunlight:true,grid:false,rivers:true,sunLongitude:0,sunLatitude:15,geology:[]};let surface,renderer,spinning=false,drag=null,toastTimer,dirty=true;let quality='auto',adaptive=.72,lastMotion=-Infinity,wasMoving=false,lastDraw=0,lastAdjust=0,movingFrameTime=0;
let pendingPointer;
let atlasActive = false, openingAtlas = false;
let frameRequest;
const projects=new ProjectManager((message,error,detail)=>{
 const status=$('project-save-state');
 status.textContent=message;
 status.dataset.error=String(error);
 status.title=detail??message;
 $('project-backup').classList.toggle('backup-needed',error);
});
projects.onUpdate=(patch,record)=>{
 if(!patch.simulation)return;
 const changed=renderer?.resourceView.setStocks(patch.simulation.stocks,patch.simulation.stockRecovery,patch.simulation.day,patch.simulation.stockModel);
 if(changed){
  dirty=true;
  if(cells.selected>=0)cells.render();
 }
 const reportsChanged=nationResources.setSimulation(record.edits.simulation);
 if(reportsChanged)entityInspector.refreshResources();
};
let storageRequest=0;

async function refreshStorageUsage(){
 const active=projects.active;
 if(!active||!$('world-storage').open)return;
 const request=++storageRequest, status=$('world-storage-status');
 status.textContent='Checking expanded archive size…';
 try{
  const {project,foundation,edits}=active;
  const {total,largest,count,limit,entryLimit,maxEntries}=await estimateArchive({project,foundation,edits});
  if(request!==storageRequest||projects.active!==active)return;
  const size=value=>(value/1048576).toLocaleString(undefined,{maximumFractionDigits:1});
  const proportion=Math.max(total/limit,largest/entryLimit,count/maxEntries);
  const warning=proportion>1?' · Exceeds backup capacity':proportion>=.85?' · Approaching backup capacity':'';
  status.textContent=size(total)+' / '+size(limit)+' MiB expanded · Largest file '+size(largest)+' / '+size(entryLimit)+' MiB'+warning;
 }catch{
  if(request===storageRequest)status.textContent='Unable to estimate archive size.';
 }
}
$('world-storage').ontoggle=refreshStorageUsage;
$('world-storage-refresh').onclick=refreshStorageUsage;
const politics = new PoliticsOverlay($('politics-overlay'), () => { dirty = true; },place=>entityInspector.directory.name(place,true));
const politicalTooltip=$('political-tooltip');
const nationResources=new NationResources();
const entityInspector = new WorldInspector({
 openEntity:inspectEntry,
 geographicTabs(entity){
  if(!game.state?.playerId||entity.ownerId!==game.state.playerId||!geographicDefinitions.has(entity.definitionId))return [];
  return ['edit',...(!entity.cohorts&&(entity.region||entity.construction)?['advisor']:[])];
 },
 geographicDetails(entity,tab='overview'){
  if(tab==='edit')return geography.editorDetails(entity);
  const advisorOnly=tab==='advisor',content=advisorOnly?null:geography.inspect(entity);
  const openWorkforce=advisorOnly&&entity.ownerId===game.state.playerId?()=>{
   const current=game.state.facilities.find(site=>site.id===entity.id);
   const town=game.state.settlements.find(row=>row.id===current?.settlementId);
   if(town)game.api.selectSettlement(town,'workforce');
  }:undefined;
  if(!entity.cohorts){
   const staffing=advisorOnly?null:facilityWorkforce(game.state,entity,game.api.selectSettlement);
   if(entity.region){
    const definition=geographicDefinitions.get(entity.definitionId);
    const owned=entity.ownerId===game.state.playerId;
    const production=worksiteProduction(entity,()=>game.state,game.record.world,
     ()=>game.economic({type:'haul-worksite-goods',id:entity.id}),
     ()=>game.economic({type:'abandon-worksite',id:entity.id}),
     input=>game.economic(input),{
      openStorage:town=>{if(town)game.api.selectSettlement(town,'storage');},
      openSupply:town=>{if(town)game.api.selectSettlement(town,'supply');},
      advisorOnly,openWorkforce,
      editTargets:owned&&definition?.resourceGroups&&!definition.cultivation?()=>entityInspector.openEdit('targets'):undefined,
      editRegion:owned?()=>{
       const current=game.state.facilities.find(site=>site.id===entity.id);
       if(current?.ownerId===game.state.playerId)geography.change(current,'edit-worksite','edit');
      }:undefined
     });
    if(advisorOnly)return production;
    if(staffing)production.append(staffing.querySelector('button'));
    const panel=document.createDocumentFragment();
    panel.append(production,content);
    const inventory=facilityInventory(game.state,entity,game.record.world.radius);
    if(inventory)panel.append(inventory);
    return panel;
   }
   if(entity.construction){
    const production=facilityProduction(game.state,entity,game.record.world.radius,input=>game.economic(input),{advisorOnly,openWorkforce});
    if(advisorOnly)return production;
    const panel=document.createDocumentFragment();
    panel.append(production);
    if(staffing)panel.append(staffing);
    panel.append(content);
    const inventory=facilityInventory(game.state,entity,game.record.world.radius);
    if(inventory)panel.append(inventory);
    return panel;
   }
   if(staffing)content.append(staffing);
   const inventory=facilityInventory(game.state,entity,game.record.world.radius);
   if(inventory)content.append(inventory);
  }
  return content;
 },
 settlementDetails:(record,tab)=>tab==='supply'?supplyPanel(game.state,
  game.state.settlements.find(town=>town.id===record.id),{
   world:game.record.world,act:input=>game.economic(input),
   previewTrail(originId,destinationId,waypoint){
    const origin=game.state.settlements.find(town=>town.id===originId);
    const destination=game.state.settlements.find(town=>town.id===destinationId);
    return origin&&destination?supplyRouteTrail(game.state,game.record.world,origin,destination,{waypoint}):null;
   },
   showTrail:showSupplyTrail
  }):tab==='housing'?housingPanel(game.state,game.state.settlements.find(town=>town.id===record.id),
   game.record.world.radius,input=>game.economic(input)):settlementPanel(game.state,record,tab,{
  assign:(holderId,workers)=>game.economic({type:'assign-workers',holderId,workers}),
  retain:(holderId,retention)=>game.economic({type:'set-retention',holderId,retention}),
  reassign:(fromHolderId,holderId,workers)=>game.economic({type:'reassign-workers',fromHolderId,holderId,workers}),
  radius:game.record.world.radius,
  forecastFor:(site,workers,onUpdate)=>worksiteFoodForecast(game.state,game.record.world,
   game.state.facilities.find(row=>row.id===site.id)??site,workers,{onUpdate}),
  select:entity=>geography.api.select(entity)
 }),
 onSelect: place => {
  clearSupplyTrail();
  if(focusTarget)focusTarget=zoomTarget=null;
  politics.selected = ['state','burg'].includes(place?.type)?place:null;
  clearPoliticalHover();
  cells.clear();
  dirty = true;
 },
 onFocus: focusPlace,
 renderLocation,
 onFocusLocation: ({lon,lat})=>focusLocation([lon,lat]),
 managementLink: (place,tab)=>{
  if(place.type==='burg'&&place.record.id===game.state?.settlements[0]?.id)
   return {label:'Open capital stockpile',open:()=>layout.openPage('stockpile')};
  if(place.type==='state'&&place.record.id===game.state?.playerId&&tab==='geography')
   return {label:'Open territorial holdings',open:()=>layout.openPage('holdings')};
  return null;
 },
 planetSettings: () => planet,
 resourceReport: id => nationResources.report(id),
 importedGoods: () => renderer.resourceView.byId,
 onResource:showResourceOnMap,
 siteDetails: (position,id) => {
  if (!position || !surface) return [];
  const [lon, lat] = position;
  const indexed=entityInspector.directory.cells;
  const cell=indexed.pick(lon,lat),data=indexed.data;
  const raster=cell<0?sample(surface,lon,lat):null;
  const type=raster?.type??data?.kinds[cell];
  const height=raster?.height??indexed.value(cell,'elevation');
  const biome=raster?.biome??indexed.value(cell,'biome');
  const rows=[];
  const resources=renderer.resourceView;
  const km=game.state?.settlements.find(t=>t.id===id)?.catchmentKm??50;
  const nearby=resources.query?.within({lon,lat},km)??[];
  if(nearby.length){
   const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ul');
   summary.textContent='Resources within '+km+' km';
   for(const row of nearby){
    const item=document.createElement('li');
    const link=document.createElement('button');
    link.type='button';link.className='catalogue-inline';
    link.append(illustratedLabel(row.id));
    bindCatalogueReference(link,row.id,'natural');
    const summary=resourceSummary(row);
    item.append(link,summary.slice(row.name.length),row.habitats.some(h=>h!=='land')?' · accessible water':'');
    list.append(item);
   }
   details.append(summary,list);
   rows.push(['Catchment',details]);
  }
  if(height!==null){
   if(cell>=0&&data.format==='geojson')rows.push(['Exported elevation',height.toLocaleString()]);
   else{
    const elevation=planet.elevation({height,type});
    if(elevation!==null)rows.push(['Elevation',elevation]);
   }
  }
  if(type===1&&BIOMES[biome])rows.push(['Biome',BIOMES[biome]]);
  rows.push(['Location', fmt(lat,'N','S') + ' · ' + fmt(lon,'E','W')]);
  return rows;
 }
});
const layout=new WorkspaceLayout(()=>{dirty=true;},entityInspector);
const worldCatalogue=new Catalogue($('catalogue-page'),()=>layout.openPage('catalogue'),()=>({
 available:new Set(renderer?.resourceView.query?.byId.keys()??[]),nation:game.state?.nations?.find(n=>n.id===game.state.playerId)
}));
preloadMapMarkers(()=>{dirty=true;});
new GlobalSearch([
 ()=>layout.departments.flatMap(department=>department.pages.filter(page=>!page.preview).map(page=>({
  title:page.label,group:department.label,keywords:page.keywords,
  open:()=>{layout.openPage(page.id);$('studio-section-title').focus();}
 }))),
 function*(query){
  if(!query)return;
  for(const entry of entityInspector.directory.entries.values()){
   if(!['state','burg','worksite','building'].includes(entry.type))continue;
   yield {title:entry.name,group:entry.type==='state'?'Nation':entry.type==='burg'?'Settlement':entry.kind,
    keywords:entry.search,open:()=>entityInspector.select(entry,true)};
  }
 }
],()=>atlasActive&&!openingAtlas&&!document.querySelector('dialog[open]:not(#global-search)'));
$('studio-section-title').tabIndex=-1;
for(const link of document.querySelectorAll('[data-map-link]'))
 link.onclick=()=>setMapMode(Number(link.dataset.mapLink),true);
const imported=new AzgaarOverlay($('azgaar-overlay'),()=>{dirty=true;});

function inspectEntry(entry){
 if(!entry)return;
 const place=entityInspector.directory.get(entry.key??entry.id);
 if(['state','burg','worksite','building'].includes(place?.type))entityInspector.select(place);
 else toast(entry.name);
}

let projectedSimulation,activeSupplyTrail,trackedSupplyRoute;
const journeyLayer=$('layer-logistics-journeys');
const clearTrail=$('clear-supply-trail');
$('living-sites').onchange=drawGeographicOverlay;
$('living-towns').onchange=()=>drawPolitics(labelsVisible());
const roads=new RoadOverlay($('roads-overlay'));
const journeyOverlay=new LogisticsJourneyOverlay($('logistics-journey-overlay'));
const militaryOverlay=new MilitaryOverlay($('military-overlay'));
const economicOverlay=new EconomicMapOverlay({
 canvas:$('economic-map-overlay'),toggle:$('economic-map-open'),enabled:$('economic-map-enabled'),
 layer:$('economic-map-layer'),good:$('economic-map-good'),routes:$('economic-map-routes'),
 summary:$('economic-map-caption'),legend:$('economic-map-legend'),routeList:$('economic-map-active-routes'),
 focus:position=>{layout.popover();focusLocation(position);},
 inspectSupply:(id,townId)=>{layout.popover();game.inspectSupply(id,townId);},
 openRoute:route=>{if(layout.openPage('logistics')!==false){game.refreshLogistics();game.logistics.focusRoute(route.id);}}
});
$('economic-map-enabled').addEventListener('change',()=>{dirty=true;});
$('economic-map-open').onclick=()=>{
 const opening=$('economic-map-controls').hidden;
 if(opening&&!economicOverlay.active){
  economicOverlay.enabled.checked=true;
  economicOverlay.sync();
  dirty=true;
 }
 layout.popover(opening?'economic-map-open':null);
};


function clearSupplyTrail(){
 activeSupplyTrail=null;
 trackedSupplyRoute=null;
 clearTrail.hidden=true;
 dirty=true;
}

clearTrail.onclick=()=>{
 clearSupplyTrail();
 journeyLayer.focus({preventScroll:true});
};

function showSupplyTrail(trail,routeId){
 activeSupplyTrail=trail;
 trackedSupplyRoute=trail?routeId:null;
 clearTrail.hidden=!trail;
 dirty=true;
 if(!trail)return;
 const point=pointOnLogisticsTrail(trail.points,.5)??trail.points[Math.floor(trail.points.length/2)];
 focusLocation(point,1+Math.max(1.8,trail.distanceM/550)/planet.radius);
}

function supplyTrailAccent(){
 const tint=document.getElementById('ui-highlight');
 return tint?.value??'#a5e4c0';
}
const settlementGeometryKeys=["rank","charter",'id','name','position','stateId','ownerId','cell','jurisdictionId','capital',
 'placementWarning','extraterritorial','definitionId','establishedDay','lifecycle'];
const sameSettlementGeography=(before,after)=>before===after||Boolean(before&&before.length===after.length&&
 before.every((town,i)=>town===after[i]||settlementGeometryKeys.every(key=>town[key]===after[i][key])));

function projectCampaign(record){
 const state=visibleCampaign(record.edits.simulation),previous=projectedSimulation;
 const directory=entityInspector.directory;
 economicOverlay.setAvailable(Boolean(state.playerId));
 geography.bind(record.edits.simulation,record.world,state);
 refreshRivalHint(record.edits.simulation,state);
 $('geographic-layers').hidden=$('living-world-layers').hidden=!state.playerId;
 projectedSimulation=state;
 if(geography.overlay.updateCrops(state))drawGeographicOverlay();
 if(trackedSupplyRoute&&previous?.transportRoutes!==state.transportRoutes){
  const trail=state.transportRoutes.find(route=>route.id===trackedSupplyRoute)?.trail;
  if(!trail)clearSupplyTrail();
  else if(activeSupplyTrail!==trail){activeSupplyTrail=trail;dirty=true;}
 }
 if(previous&&previous.owners===state.owners&&sameSettlementGeography(previous.settlements,state.settlements)&&
  sameFacilityPresentation(previous.facilities,state.facilities)){
  const demographicsChanged=previous.settlements!==state.settlements;
  const housingVisualRevision=directory.housingVisualRevision;
  if(demographicsChanged&&directory.updateCampaignCensus(state.settlements)){
   politics.setSettlements(directory.burgs.values());
   if(thematic.kind==='population')thematic.switch(options.mode,directory,planet.radius);
   dirty=true;
  }
  if(housingVisualRevision!==directory.housingVisualRevision)dirty=true;
  if(previous.facilities!==state.facilities){
   for(const facility of state.facilities){
    const entry=directory.get((facility.region?'worksite:':'building:')+facility.id);
    if(entry)entry.record=facility;
   }
  }
  if(['supply','housing'].includes(entityInspector.entry?.tab)){
   const town=state.settlements.find(town=>town.id===entityInspector.selection?.record.id);
   if(town){
    const panel=entityInspector.body.firstElementChild;
    panel?.updateSupply?.(state,town);
    panel?.updateHousing?.(state,town);
   }
  }
  const tab=entityInspector.entry?.tab,type=entityInspector.selection?.type;
  const facility=type==='worksite'||type==='building';
  const rosterChanged=()=>{
   const id=entityInspector.selection?.record.id;
   const local=snapshot=>routeCrews(snapshot).byOrigin.get(id)??[];
   const before=local(previous),after=local(state);
   return before.length!==after.length||after.some((r,i)=>{
    const old=before[i];
    return old.id!==r.id||old.workers!==r.workers||old.retention!==r.retention||
     old.destinationId!==r.destinationId||old.resourceId!==r.resourceId||
     Boolean(old.trip)!==Boolean(r.trip)||!r.trip&&old.status!==r.status;
   });
  };
  if(tab==='workforce'&&previous.council?.duty!==state.council?.duty||
    tab==='workforce'&&previous.transportRoutes!==state.transportRoutes&&rosterChanged()||
    previous.assignments!==state.assignments&&(tab==='workforce'||facility)||
    previous.logistics!==state.logistics&&tab==='storage'||
    demographicsChanged&&(tab==='workforce'||type==='burg'&&tab==='overview'||type==='state'&&['overview','settlements'].includes(tab)))
   entityInspector.refreshSelection();
  return;
 }
 directory.update(surface,projection(state,record.project.keepCultures),renderer.resourceView.byId,record.mapLayers,record.edits.generation);
 for(const site of state.facilities){
  if(site.lifecycle!=="established"||site.definitionId!=="council-hall")continue;
  const town=directory.burgs.get(site.settlementId);
  if(town&&town.ownerId===site.ownerId)town.councilHall=true;
 }
 const layers=state.mapView.layers;
 imported.bind(directory,{...Object.fromEntries(['routes','markers','zones'].map(id=>[id,layers['layer-'+id]])),
  group:state.mapView.routeGroup});
 if(previous?.settlements!==state.settlements||previous?.owners!==state.owners)refreshResolvedPolitics();
 else {
  // A completed or dismantled hall can change without a new settlement array.
  for(const record of politics.burgs)if(!record.imported&&record.ownerId)record.councilHall=directory.burgs.get(record.id)?.councilHall;
  politics.key=null;
  refreshPoliticalUI();
 }
 entityInspector.refreshSelection();
 if(cells.selected>=0)cells.render();
}

const game=new Campaign({
 layout,projects,toast,showSupplyTrail,
 openResearch:id=>geography.research.open(id),
 startBuild:id=>geography.start(id),
 selectFacility:site=>geography.api.select(site,true),
 selectSettlement(town,tab){
  const place=entityInspector.directory.get('burg:'+town.id);
  if(place)entityInspector.select(place,true,tab);
 },
 project:projectCampaign,
 productionChanged(){
  const entity=entityInspector.selection?.record;
  if(!entity)return;
  document.querySelector('[data-production]')?.refresh();
  document.querySelector('[data-facility-production]')?.refresh(game.state);
  const insight=document.querySelector('[data-population-insight]');
  if(insight?.dataset.populationInsight===entity.id){
   const town=game.state.settlements.find(town=>town.id===entity.id);
   if(town)insight.updatePopulation?.(game.state,town);
  }
  const inventory=document.querySelector('[data-facility-inventory]');
  const updated=game.state.inventories[inventoryId(entity.id)];
  if(updated&&inventory?.dataset.facilityInventory===entity.id)inventory.updateInventories([updated]);
  const network=document.querySelector('[data-settlement-inventory]');
  if(network?.dataset.settlementInventory===entity.id){
   network.updateInventories(localInventories(game.state,entity.id,game.record.world.radius));
   network.updateFood(game.state,game.state.settlements.find(town=>town.id===entity.id));
  }
 },
 focus(state){
  const place=entityInspector.directory.get('burg:'+state.nations.find(n=>n.id===state.playerId).capitalId);
  focusPlace(place);
  entityInspector.select(place);
 },
 founded(){
  applyCampaignMap(game.state);
 },
 focusGround:position=>focusLocation(position,1.003),
 reviewGround:(input,workers)=>geography.start(input.definitionId,input.position,null,undefined,{input,workers}),
 focusSite:position=>focusLocation(position,1.65)
});
const thematic=new ThematicMap(()=>{dirty=true;},key=>inspectEntry(entityInspector.directory.entry(key)));
const cells=new CellInspector($('cell-overlay'),{
 redraw:()=>{dirty=true;},remember:()=>rememberMapLayer('cell-boundaries'),planet:()=>planet,
 directory:()=>entityInspector.directory,coordinates:coords,open:entry=>inspectEntry(entry),
 settlements:index=>entityInspector.directory.settlementsAt(index),
 resources:p=>renderer.resourceView.pointResources(p),lake:generatedLake,
 imported:id=>id?renderer.resourceView.byId?.get(String(id)):null,onResource:showResourceOnMap,
 painted:position=>{
  const painter=renderer.resourceView.painter;
  return painter.valuesAt(position,new Set(painter.strokes.map(stroke=>stroke.resource)));
 }
});
const planet=new PlanetSettings(()=>{
 entityInspector.directory?.refreshGeography(planet.radius);
 entityInspector.refreshMeasurements();
 if(cells.selected>=0)cells.render();
 thematic.switch(options.mode,entityInspector.directory,planet.radius);
 dirty=true;
},toast,settings=>{
 const record=projects.active;
 projects.update({planet:{...record.edits.planet,...settings}});
 if(record.world.radius!==planet.radius){
  setPlacementSurface(record.world.cells,surface,planet.radius);
  game.radius(planet.radius);
  bindResources(record,nationResources.coast);
  projectCampaign(record);
 }
});
const measure=new MeasurementTool({canvas,view,planet,surface:()=>surface,notify:toast,onToggle:active=>{
 if(!active){mapTools.release('measure');dirty=true;return true;}
 if(!surface){toast('Load a campaign first.');return false;}
 return mapTools.activate('measure',()=>{return true;});
}});
const mapTools=new MapTools(cancelMapInteractions);
const geography=new GeographicEdit({
 overlay:new GeographicOverlay($('geographic-overlay')),
 activate(){
  mapTools.activate('geography');
  entityInspector.close();
  layout.popover();
 },
 release:()=>mapTools.release('geography'),
 select(entity,focus=false,tab=null){
  if(!entity)return;
  const key=(entity.definitionId==='settlement'?'burg':entity.region?'worksite':'building')+':'+entity.id;
  const place=entityInspector.directory.get(key);
  if(!place)return;
  if(focus)focusPlace(place);
  entityInspector.select(place,false,tab);
 },
 notify:toast,
 redraw:()=>{dirty=true;},
 redrawOverlay:drawGeographicOverlay,
 mapFocus:()=>canvas.focus({preventScroll:true}),
 scale:()=>metresPerPixel(view,canvas.clientHeight,planet.radius),
 focus:(position,close)=>focusLocation(position,close?Math.min(view.distance,1+1.4/planet.radius):view.distance),
 commit:input=>game.geographic(input),
 economic:input=>game.economic(input),
 openResearchWorkforce:town=>{if(layout.openPage('workforce'))game.api.selectSettlement(town,'workforce');},
 openPage:id=>layout.openPage(id),
 resource:id=>showResourceOnMap(id,'generated',false)
});
const politicalLayer=new PoliticalLayer(installResolvedPolitics,toast,()=>{
 const current=politics.model;
 if(current)installResolvedPolitics({...current,states:[...entityInspector.directory.states.values()],ownership:new Uint16Array(),boundaries:new Float32Array(),boundaryOwners:[]});
});
const ruler=new ScaleRuler({canvas,view,planet,terrain:()=>null,zoom,stopSpin:()=>{spinning=false;$('spin').textContent='▷';dirty=true;}});
let zoomTarget=null,focusTarget=null;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const touchControls=matchMedia('(pointer: coarse)').matches;
const orbitHint=touchControls?'Drag to orbit · Pinch to zoom · Tap to inspect':'Drag to orbit · Scroll to zoom · Click to inspect';
$('hint').textContent=orbitHint;

function loadTerrainPhotos(force=false){
 const photos=renderer?.photos;
 if(!photos?.enabled||photos.ready||photos.loading||(!force&&Date.now()<(photos.retryAt??0)))return;
 photos.load(message=>{$('terrain-material-status').textContent=message;dirty=true;});
}

function loadTerrainRelief(force=false){
 const relief=renderer?.relief;
 if(!relief||relief.data||relief.loading||(!force&&Date.now()<(relief.retryAt??0)))return;
 $('terrain-relief-status').textContent='Loading mountain elevation detail…';
 relief.load().then(ok=>{
  $('terrain-relief-status').textContent=ok?'Mountain elevation detail ready':'Mountain elevation unavailable · retrying';
  dirty=true;
 });
}

function motion(){lastMotion=performance.now();dirty=true;}

function prepareFields(s,settings,regenerateRivers){
 return new Promise((resolve,reject)=>{
  const w=new Worker(new URL('./render-worker.js',import.meta.url),{type:'module'});
  w.onmessage=e=>{
   if(e.data.progress){reportAtlasLoading(e.data.progress);return;}
   w.terminate();e.data.error?reject(Error(e.data.error)):resolve(e.data.fields);
  };
  w.onerror=e=>{w.terminate();reject(Error(e.message||'Terrain preparation failed'));};
  w.postMessage({width:s.width,height:s.height,data:s.data,temperature:s.temperature,riverSegments:s.riverSegments,riverModel:s.riverModel,regenerateRivers,geographicHydrology:true,profile:s.riverModel?.length?planet.profileFor(s,settings):null});
 });
}

function toast(message,action){
 const notice=$('toast');
 notice.textContent=message;
 if(action?.open){
  const link=document.createElement('button');
  link.type='button';
  link.className='entity-action';
  link.textContent=action.label;
  link.onclick=()=>{notice.hidden=true;clearTimeout(toastTimer);action.open();};
  notice.append(' ',link);
 }
 notice.hidden=false;
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>{
  if(!notice.contains(document.activeElement))notice.hidden=true;
 },action?.open?14000:6500);
}

function installSurface(source,fields){
 const flow=fields.routing;
 const active=flow?{...source,data:source.data.slice(),routedRivers:flow.model}:source;
 if(flow)applyRiverAlpha(active.data,flow.alpha);
 if(active.hydrology)fields.poolAtlas=buildLakeAtlas(active.hydrology);
 renderer.setSurface(active,fields);
 surface=active;
 $('river-count').textContent=active.rivers?active.rivers.toLocaleString():'Not loaded';
 const notes=[...active.notes];
 if(!active.cellData)notes.push('Source cell inspection and cell-based map themes require Full JSON or Cells GeoJSON.');
 else if(active.cellData.format==='geojson')notes.push('Named civilization records and climate fields may be unavailable in Cells GeoJSON.');
 if(flow){
  notes.push(flow.routed+' terrain-routed rivers.');
  if(flow.routed<active.rivers)notes.push('Some routes still use their original guides.');
  if(flow.regional)notes.push('Routing used regional terrain.');
 }
 if(fields.routingNote)notes.push(fields.routingNote);
 if(active.hydrology)notes.push(active.hydrology.features.length.toLocaleString()+' generated lakes.');
 if(fields.riverAtlas.overflow)notes.push('Some dense river areas use the legacy raster fallback.');
 $('source-note').textContent=notes.join(' ')||'Derived surface cache. Original source data is unchanged.';
 dirty=true;
}

async function prepareProjectSurface(base,edits){
 const override=edits.rivers!==null;
 const working=override?{...base,data:base.data.slice(),riverModel:edits.rivers,rivers:edits.rivers.length,riverEdited:true}:base;
 const fields=await prepareFields(working,edits.planet,override);
 if(fields.sourceRiver){
  applyRiverAlpha(working.data,fields.sourceRiver.alpha);
  working.riverSegments=fields.sourceRiver.segments;
  delete fields.sourceRiver;
 }
 return {working,fields};
}
// Both the field worker and the national report sample the same scale.

function bindResources(record,coast){
 const {surface:base}=record,edits=record.renderEdits??record.edits;
 const scaled={...base,planet:{...base.planet,radiusKm:planet.radius}};
 nationResources.setWorld(scaled,coast,edits);
 renderer.resourceView.setSurface(scaled,coast,edits);
}

async function setSurface(record){
 const renderEdits=record.renderEdits??record.edits;
 const {working,fields}=await prepareProjectSurface(record.surface,renderEdits);
 installSurface(working,fields);
 record.world.geography.coast=fields.coast;
 setPlacementSurface(record.world.cells,surface,record.world.radius);
 ruler.release();measure.toggle(false);planet.setSurface(working,record.edits.planet);
 options.geology=renderEdits.geology;
 installPolitics(working.politics??null);
 bindResources(record,fields.coast);
 $('world-name').textContent=record.project.name;
 $('world-name').title=record.project.name;
 $('source').textContent=working.source;
 $('cell-count').textContent=working.cells.toLocaleString();
 $('resolution').textContent=working.width+' × '+working.height;
 $('inspector').hidden=true;
 $('inspect-title').textContent='Select a location';$('inspect-data').textContent='Click anywhere on the globe.';
}

function point(e){
 const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
 return pick(x,y,rect.width,rect.height,view);
}

function fmt(v,pos,neg){return Math.abs(v).toFixed(2)+'° '+(v>=0?pos:neg)}

function coords(p){return 'LAT '+fmt(p.lat,'N','S')+'   LON '+fmt(p.lon,'E','W')}

function showInspection(title, details) {
 $('inspector').hidden = false;
 $('inspect-title').textContent = title;
 $('inspector').dataset.cell='false';
 $('inspect-data').replaceChildren(...details.map(text => {
  const line = document.createElement('div');
  line.append(text);
  return line;
 }));
}

function surfaceDetails(cell) {
 return ['Relative elevation: ' + cell.height + ' / 100',
  ...(planet.elevation(cell) ? ['Source elevation: ' + planet.elevation(cell)] : []),
  cell.river ? 'River present' : 'Source surface sample · visual detail is procedural'];
}

function generatedLake(p){return lakeAt(surface?.hydrology,p.lon,p.lat);}

function inspect(p,focusTitle=false) {
 if(p&&surface)entityInspector.selectLocation(p,focusTitle);
}

function renderLocation(p) {
 dirty = true;
 if(cells.inspect(p)){
  $('inspector').hidden=false;
  cells.render();
  return;
 }
 const cell = sample(surface, p.lon, p.lat);
 const title = cell.generatedLake?'Generated lake':cell.type === 1 ? BIOMES[cell.biome] || 'Land' : cell.type === 2 ? 'Inland water' : 'Ocean';
 showInspection(title, [coords(p), ...(cell.generatedLake?['Persistent inland water']:surfaceDetails(cell)), ...renderer.resourceView.details(p),
  cells.cells?.data?'No source cell at this location.':'Source cell data is unavailable for this world.']);
}

function politicalOverlayVisible() {
 return Boolean((politics.model||politics.burgs.length) );
}

function drawPolitics(labels){
 const show=politicalOverlayVisible();
 politics.draw(view,show&&$('politics-borders').checked,labels,show,
  {scale:metresPerPixel(view,canvas.clientHeight,planet.radius),settlements:$('geographic-settlements').checked,
   footprints:livingWorldVisible()&&$('living-towns').checked,housingRevision:entityInspector.directory?.housingVisualRevision??0});
}

function labelsVisible() {
 return politicalOverlayVisible() && $('politics-labels').checked;
}

function inspectAtlas(event, location) {
 if(labelsVisible())drawPolitics(true);
 const rect = canvas.getBoundingClientRect();
 game.pick(location);
 if(entityInspector.pinned)return;
 if(!cells.active){
  const entity=geography.overlay.hit(event.clientX-rect.left,event.clientY-rect.top);
  if(entity){geography.api.select(entity);return;}
 }
 if(location&&generatedLake(location)){inspect(location);return;}
 const hit = labelsVisible() && politics.hit(event.clientX - rect.left, event.clientY - rect.top);
 if (hit) {
  entityInspector.select(hit);
  return;
 }
 if(!cells.active){
  const feature=entityInspector.directory.entry(imported.hit(event.clientX-rect.left,event.clientY-rect.top));
  if(feature){inspectEntry(feature);return;}
 }
 if(location&&(options.mode===3||options.mode>=5||cells.active)){inspect(location);return;}
 if (location && politics.model ) {
  const state = nationAt(location);
  if (state) {
   entityInspector.select({type:'state',record:state});
   return;
  }
 }
 if (location) inspect(location);
 else {entityInspector.close();$('inspector').hidden=true;cells.clear();}
}

function clearPoliticalHover() {
 if(geography.overlay.hovered){geography.overlay.hovered=null;dirty=true;}
 if(politics.hovered){politics.hovered=null;dirty=true;}
 politicalTooltip.hidden=true;
 cells.hoverAt(null);
 canvas.classList.remove('label-hover','place-hover');
}

function updatePoliticalHover(event, location) {
 const rect=canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
 const facility=geography.overlay.hit(x,y);
 if(geography.overlay.hovered!==facility){geography.overlay.hovered=facility;dirty=true;}
 const label=labelsVisible()&&politics.hit(x,y);
 const state=label ? (label.type==='state'?label.record:politics.stateById.get(label.record.stateId)) :
  location && nationAt(location);
 if(politics.hovered!==state){politics.hovered=state;dirty=true;}
 const feature=!label&&!cells.active&&entityInspector.directory.entry(imported.hit(x,y));
 const name=(location&&generatedLake(location)?'Generated lake':null)??facility?.name??feature?.name??(label?.type==='burg'?entityInspector.directory.name(label):state?entityInspector.directory.name({type:'state',record:state}):null);
 politicalTooltip.hidden=!name;
 if(name){
  if(politicalTooltip.textContent!==name)politicalTooltip.textContent=name;
  politicalTooltip.style.left=Math.min(x+12,Math.max(0,rect.width-180))+'px';
  politicalTooltip.style.top=Math.min(y+16,rect.height-34)+'px';
 }
 canvas.classList.toggle('place-hover',Boolean(name));
}

function updatePlaceResults() {
 const query = $('place-search').value.trim().toLocaleLowerCase();
 const currentName=(type,record)=>entityInspector.directory.name({type,record});
 const matching = (type,records) => records.filter(record => record.position &&
  [currentName(type,record),record.name,record.source?.fullName].some(name => name?.toLocaleLowerCase().includes(query)));
 const states = matching('state',politics.states);
 const burgs = matching('burg',politics.burgs);
 const results = $('place-results');
 results.replaceChildren(new Option(states.length || burgs.length ? 'Select a place…' : 'No matching places', ''));
 for (const [type, records] of [['state', states], ['burg', burgs]]) {
  if (!records.length) continue;
  const group = document.createElement('optgroup');
  group.label = type === 'state' ? 'Nations' : 'Settlements';
  for (const record of records.slice(0, 60)) {
   const state = type === 'burg' ? politics.stateById.get(record.stateId) : null;
   const label = currentName(type,record) + (state ? ' · ' + currentName('state',state) : '');
   group.append(new Option(label, type + ':' + record.id));
  }
  results.append(group);
 }
 $('place-focus').disabled = !states.length && !burgs.length;
}

function refreshPoliticalControls() {
 $('politics-borders-label').hidden = !politics.states.length;
 $('politics-colors-label').hidden = !politics.states.length;
 if(!labelsVisible())clearPoliticalHover();
 dirty = true;
}

function refreshRivalHint(state,visible){
 $('political-rival-hint').hidden=!firstContactHint(state,options.mode,visible);
}
$('political-expeditions').onclick=()=>layout.openPage('expeditions');

let politicalFillColors;

function refreshResolvedPolitics(){
 const directory=entityInspector.directory;
 directory.refreshGeography(planet.radius);
 politicalFillColors=directory.cells.data&&directory.states.size
  ?politicalCellColors(directory.cells,[...directory.states.values()]):null;
 politicalLayer.update(directory);
 politics.setSettlements(directory.burgs.values());
 refreshPoliticalUI();
 thematic.switch(options.mode,directory,planet.radius);
}

function installResolvedPolitics(model){
 const directory=entityInspector.directory;
 const previous=nationResources.model?.ownership;
 politics.setModel({...model,burgs:[...directory.burgs.values()]},politics.positions);
 renderer.politicalTint.setModel(model);
 nationResources.setPolitics(model);
 refreshPoliticalUI();
 if(previous!==model.ownership){
  entityInspector.refreshResources();
 }
}

function refreshPoliticalUI(){
 const selected=entityInspector.entry?.key;
 const place=selected?entityInspector.directory.get(selected):null;
 politics.selected=['state','burg'].includes(place?.type)?place:null;
 const available=Boolean(politics.states.length||politics.burgs.length);
 $('politics-source').hidden=available;
 $('politics-options').hidden=!available;
 $('studio-place-finder').hidden=!available;
 clearPoliticalHover();
 updatePlaceResults();
 refreshPoliticalControls();
}

function nationAt(location){
 if(generatedLake(location))return null;
 const directory=entityInspector.directory, index=directory.cells.pick(location.lon,location.lat);
 if(index>=0)return directory.states.get(directory.cells.value(index,'state'));
 if(directory.cells.layers.has('state'))return null;
 return stateAt(politics.model,location.lon,location.lat);
}

function installPolitics(model) {
 clearPoliticalHover();
 politics.setModel(null);
 entityInspector.setModel(model);

 renderer.politicalTint.setModel(null);
 $('politics-source').hidden = Boolean(model);
 $('studio-place-finder').hidden = !model || !(model.states.length || model.burgs.length);
 $('politics-options').hidden = !model;
 $('place-search').value = '';
 updatePlaceResults();
 refreshPoliticalControls();
}
for (const id of ['politics-borders', 'politics-labels', 'politics-colors']) $(id).onchange = ()=>{refreshPoliticalControls();};
$('place-search').oninput = updatePlaceResults;
$('place-search-form').onsubmit = event => {
 event.preventDefault();
 const results = $('place-results');
 const place=entityInspector.directory.get(results.value||results.options[1]?.value||'');
 if(!place?.record.position||openingAtlas)return;
 entityInspector.select(place);
 focusPlace(place);
};

function focusPlace(place) {
 if (!place?.record.position || openingAtlas) return;
 const [lon,lat]=place.record.position;
 const distance=['state','burg'].includes(place.type)?politics.focusDistance(place,canvas.clientWidth/Math.max(1,canvas.clientHeight)):
  1+1.8/planet.radius;
 focusLocation([lon,lat],distance);
}

function focusLocation([lon,lat],distance=Math.min(view.distance,1.65)) {
 if(openingAtlas)return;
 clearPoliticalHover();
 measure.toggle(false);
 spinning=false;
 $('spin').textContent='▷';
 distance=Math.max(distance,1+closestCameraRange(planet.radius));
 const target={yaw:lon*Math.PI/180,pitch:clamp(lat*Math.PI/180,-Math.PI/2,Math.PI/2),distance};
 if(reducedMotion.matches){
  Object.assign(view,target);
  focusTarget=zoomTarget=null;
 }else{
  focusTarget=target;
  zoomTarget=distance;
 }
 motion();
}

function zoom(factor){
 focusTarget=null;
 clearPoliticalHover();
 const range=(zoomTarget??view.distance)-1;
 const min=closestCameraRange(planet.radius);
 zoomTarget=1+clamp(range*factor,min,5);
 motion();
}

function reset(){
 focusTarget=zoomTarget=null;
 clearPoliticalHover();
 Object.assign(view,DEFAULT_VIEW);
 dirty=true;
}
bindPinchZoom(canvas, {
 start() {
  drag=null;
  geography.endVertex(true);
  clearPoliticalHover();
  focusTarget=zoomTarget=null;
  spinning = false;
  $('spin').textContent = '▷';
  motion();
 },
 zoom
});
canvas.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0)return;
 focusTarget=zoomTarget=null;
 clearPoliticalHover();
 geography.clearSurveyHover();
 canvas.setPointerCapture(e.pointerId);
 if(geography.startVertex(e.offsetX,e.offsetY))return;
 spinning=false;
 $('spin').textContent='▷';
 drag = {x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,moved:false};
});
canvas.addEventListener('pointermove',e=>{
 if(geography.dragging){
  geography.moveVertex(point(e),e.offsetX,e.offsetY);
  return;
 }
 if(drag&&(drag.moved||Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)>4)){
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   const factor=.005*Math.min(1,(view.distance-1)/1.6);
   view.yaw-=dx*factor;
   view.pitch=clamp(view.pitch+dy*factor,-Math.PI/2,Math.PI/2);
  drag.moved=true;
  drag.x=e.clientX;
  drag.y=e.clientY;
  motion();
 }
 pendingPointer=e;
});

function updatePointer(e){
 const p=point(e);
 if(!drag)economicOverlay.hover(e.offsetX,e.offsetY);
 if(geography.current&&!drag)geography.hover(p);
 if(!touchControls&&!geography.current&&!drag&&!measure.active)cells.hoverAt(p);
 if (!touchControls && !drag && !spinning && !focusTarget && zoomTarget===null && !measure.active &&
      (surface?.hydrology||politicalOverlayVisible()||!$('azgaar-overlay').hidden)) updatePoliticalHover(e,p);
 $('coordinates').textContent=p?coords(p):'LAT —   LON —';
}
canvas.addEventListener('pointerup',e=>{
 if(geography.dragging){geography.endVertex();return;}
 if(e.isPrimary&&e.button===0&&drag&&!drag.moved&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<=4){
  const p=point(e);
  if(geography.current)geography.click(p);
  else if(measure.active)measure.add(p);
  else if(entityInspector.pinned||cells.active||!economicOverlay.pick(e.offsetX,e.offsetY))inspectAtlas(e,p);
 }
 drag=null;
});
canvas.addEventListener('pointercancel',()=>{
 geography.endVertex(true);
 drag=null;
});
canvas.addEventListener('lostpointercapture',()=>{geography.endVertex(true);drag=null;});
canvas.addEventListener('pointerleave',()=>{pendingPointer=null;geography.hover(null);clearPoliticalHover();economicOverlay.hover(-100,-100);});
const planetMenu=new PlanetContextMenu(canvas,planetActions,contextSite);

function contextSite(clientX,clientY){
 if(openingAtlas||!atlasActive||drag||geography.current)return null;
 const location=point({clientX,clientY});
 if(!location)return null;
 const directory=entityInspector.directory;
 const rect=canvas.getBoundingClientRect();
 const hit=labelsVisible()&&politics.hit(clientX-rect.left,clientY-rect.top);
 const facility=geography.overlay.hit(clientX-rect.left,clientY-rect.top);
 const {row,terrain}=placementTerrain(game.record.world.cells,[location.lon,location.lat]);
 const dryLand=terrain==='land';
 const owner=game.state.playerId;
 const territorialOwner=directory.cells.value(row,'state');
 const settlement=hit?.type==='burg'?hit.record:null;
 const nation=(hit?.type==='state'?hit.record:directory.states.get(settlement?.stateId))??(dryLand?nationAt(location):null);
 layout.popover();
 clearPoliticalHover();
 spinning=false;
 focusTarget=zoomTarget=null;
 $('spin').textContent='▷';
 return {
  location, land:dryLand, canPreview:dryLand&&row>=0&&!nation&&!game.state.playerId,
  removalLabel:(facility??settlement)?.ownerId===owner&&(facility??settlement)?removalLabel(facility??settlement):null,
  facility,settlement:settlement&&directory.get('burg:'+settlement.id),
  canCorrect:owner&&((facility?facility.ownerId===owner&&!facility.region:hit?.type==='burg'&&settlement.ownerId===owner)),
  canEditRegion:owner&&facility?.ownerId===owner&&facility.region,
  canBuild:owner&&dryLand&&(!territorialOwner||territorialOwner===owner),
  canDesignate:owner&&(!territorialOwner||territorialOwner===owner),
  nation:nation&&directory.get('state:'+nation.id),
  label:facility?.name??settlement?.name??(dryLand?'Land location':'Water location'),
  api:{
   inspect:location=>inspect(location,true),
   entity:entity=>entityInspector.select(entity,true),
   inspectFacility:entity=>geography.api.select(entity),
   remove:entity=>geography.remove(entity),
   correct:entity=>geography.change(entity,'correct-entity'),
   editRegion:entity=>geography.change(entity,'edit-worksite'),
   place:(id,{lon,lat})=>geography.start(id,[lon,lat]),
   resources:location=>{setMapMode(3,true);inspect(location,true);},
   preview:location=>{game.pick(location);layout.openPage('overview');},
   focus:({lon,lat})=>focusLocation([lon,lat]),
   measure:location=>{measure.mode.value='route';measure.toggle(true);measure.add(location);},
   async copy({lon,lat}){
    const value=lat.toFixed(5)+', '+lon.toFixed(5);
    try{await navigator.clipboard.writeText(value);toast('Coordinates copied');}
    catch{toast(value);}
   }
  }
 };
}
canvas.addEventListener('wheel',e=>{e.preventDefault();geography.clearSurveyHover();zoom(Math.exp(clamp(e.deltaY,-100,100)*.0028))},{passive:false});
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open]'))return;
 if(geography.current){e.preventDefault();geography.cancel(true);}
 else if(cells.active){e.preventDefault();cells.toggleTool(false);}
 else if(!entityInspector.panel.hidden){e.preventDefault();entityInspector.close(true);}
});
$('zoom-in').onclick=()=>zoom(.72);$('zoom-out').onclick=()=>zoom(1.4);$('reset').onclick=reset;$('spin').onclick=()=>{focusTarget=null;clearPoliticalHover();spinning=!spinning;$('spin').textContent=spinning?'Ⅱ':'▷';motion()};
for(const key of ['clouds','atmosphere','sunlight','grid','rivers',...EFFECTS]){
 options[key]=$(key).checked;
 $(key).onchange=e=>{
  options[key]=e.target.checked;
  if(key==='celestial')$('sun-position').hidden=!options.celestial;
  dirty=true;
 };
}
for(const [id,key] of [['sun-longitude','sunLongitude'],['sun-latitude','sunLatitude']]){
 $(id).oninput=e=>{
  options[key]=+e.target.value;
  $(id+'-value').textContent=e.target.value+'°';
  dirty=true;
 };
}

const layerDefaults=Object.fromEntries(mapLayers.map(id=>[id,$(id).checked]));
function rememberMapLayer(id){
 if(!atlasActive||openingAtlas||!game.state)return;
 const current=game.state.mapView;
 game.preferences({...current,layers:{...current.layers,[id]:$(id).checked}});
}
for(const id of mapLayers.filter(id=>id!=='cell-boundaries')){
 $(id).addEventListener('change',()=>rememberMapLayer(id));
}
$('layer-group').addEventListener('change',()=>{
 if(atlasActive&&!openingAtlas&&game.state)
  game.preferences({...game.state.mapView,routeGroup:$('layer-group').value});
});
const overlayOpacity=$('map-overlay-opacity');
function applyOverlayOpacity(value){
 overlayOpacity.value=value;
 $('viewport').style.setProperty('--map-overlay-opacity',value/100);
 options.mapOverlayOpacity=value/100;
 dirty=true;
}
overlayOpacity.oninput=()=>applyOverlayOpacity(+overlayOpacity.value);
overlayOpacity.onchange=()=>game.preferences({...game.state.mapView,overlayOpacity:+overlayOpacity.value});
function applyCampaignMap(state){
 const view=state.mapView??defaultMapView();
 for(const id of mapLayers){
  const fallback=id.startsWith('layer-')&&id!=='layer-logistics-journeys'?!$(id).disabled:layerDefaults[id];
  $(id).checked=id==='cell-boundaries'?foundingBoundaries(view,state.playerId):view.layers[id]??fallback;
  if(Object.hasOwn(options,id))options[id]=$(id).checked;
 }
 refreshPoliticalControls();
 applyOverlayOpacity(view.overlayOpacity);
 setMapMode(view.mode,false,false);
}
function showResourceOnMap(id,source,openFilters=true){
 if(!renderer.resourceView.showResource(id,source))return;
 setMapMode(3,openFilters);
 if(layout.desktopDocks.matches&&layout.visibleDocks?.center===0){
  if(!entityInspector.panel.hidden)entityInspector.setCollapsed(true,false);
  layout.updateDocks();
  if(layout.visibleDocks.center===0&&layout.expanded())layout.collapse();
 }
}

function setMapMode(mode,openFilters=false,persist=true){
 if(!Number.isInteger(mode)||mode<0||mode>8)return;
 if(persist&&atlasActive&&!openingAtlas&&game.state&&game.state.mapView.mode!==mode)
  game.preferences({...game.state.mapView,mode});
 options.mode=mode;
 refreshRivalHint(game.state);
 for(const control of document.querySelectorAll('[data-mode]')){
  control.setAttribute('aria-pressed',String(Number(control.dataset.mode)===mode));
 }
 $('mode-label').textContent=['SATELLITE','ELEVATION','BIOMES','RESOURCES','POLITICAL','CULTURES','RELIGIONS','POPULATION DENSITY','PROVINCES'][mode];
 $('atlas-thematic-mode').value=mode>=4?String(mode):'';
 syncButtonSelect($('atlas-thematic-mode'));
 thematic.switch(mode,entityInspector.directory,planet.radius);
 renderer?.resourceView.setEnabled(mode===3);
 layout.setMode(mode,openFilters);
 dirty=true;
}
for(const button of document.querySelectorAll('[data-mode]'))button.onclick=()=>{
 const mode=Number(button.dataset.mode);
 if(mode===3&&options.mode===3)layout.popover($('studio-resource-panel').hidden?'studio-resource-toggle':null);
 else setMapMode(mode,true);
};
$('atlas-thematic-mode').onchange=event=>{setMapMode(Number(event.target.value),true);};
bindButtonSelect($('atlas-thematic-mode'),{onOpen:()=>layout.popover()});
bindButtonSelect($('speed'));
$('studio-select-tool').onclick=()=>mapTools.activate('select');

function cancelMapInteractions(tool){
 if(tool!=='geography')geography.cancel();
 cells.toggleTool(false);
 if(tool!=='measure')measure.toggle(false);
 clearPoliticalHover();
 drag=null;
 focusTarget=zoomTarget=null;
 spinning=false;
 $('spin').textContent='▷';
 return true;
}
$('close-inspector').onclick=()=>entityInspector.close(true);
$('cell-inspect-mode').onclick=()=>{
 if(cells.active){cells.toggleTool(false);return;}
 if(mapTools.activate('select')){
  cells.toggleTool(true);
  $('globe').focus();
  toast('Select a point on the globe to inspect its cell.');
 }
};
$('show-info').onclick=()=>{
 if(!entityInspector.panel.hidden){
  entityInspector.setCollapsed(entityInspector.panel.dataset.collapsed!=='true');
  return;
 }
 inspect({lon:view.yaw*180/Math.PI,lat:view.pitch*180/Math.PI},true);
};
$('quality').onchange=e=>{quality=e.target.value;dirty=true};
$('orbit-background-toggle').onchange=e=>{if(renderer){renderer.background.enabled=e.target.checked;dirty=true;}try{localStorage.setItem('worldbuilder.orbitBackground.enabled',String(e.target.checked));}catch{}};
$('orbit-background-choose').onclick=()=>$('orbit-background-file').click();
$('orbit-background-file').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file||!renderer)return;try{const result=await renderer.background.choose(file);if(!result)return;$('orbit-background-status').textContent=result.name+(result.saved?' · saved locally':' · session only');$('orbit-background-toggle').checked=true;$('orbit-background-toggle').onchange({target:$('orbit-background-toggle')});dirty=true;if(!result.saved)toast('Background loaded, but local storage was unavailable.');}catch(error){toast(error.message);}};
$('orbit-background-reset').onclick=async()=>{if(!renderer)return;$('orbit-background-status').textContent=await renderer.background.reset();dirty=true;};
$('terrain-photos').onchange=e=>{
 if(!renderer)return;
 renderer.photos.enabled=e.target.checked;
 if(renderer.photos.enabled)loadTerrainPhotos(true);
 dirty=true;
};

function reportAtlasLoading(message){
 $('loading-detail').textContent=message;
 if(!$('campaign-loading').hidden)$('campaign-loading-detail').textContent=message;
 if($('world-creation').open)$('world-creation-stage').textContent=message;
}
reducedMotion.addEventListener('change',()=>{dirty=true;});
new ResizeObserver(()=>{dirty=true;}).observe(canvas);canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();$('status').textContent='Renderer lost — reload to recover';toast('Graphics context lost. Reload the page to recover.');});
let last=0,weatherTime=0;

function frame(ms,opening=false){
 if((!atlasActive&&!opening)||!surface)return;
 if(!opening)frameRequest=requestAnimationFrame(frame);
 const previousFrameDrew=lastDraw===last&&lastDraw!==0;
 const elapsed=last?ms-last:16.7,dt=Math.min(elapsed/1000,.05);
 last=ms;
 if(focusTarget){
  const dyaw=((focusTarget.yaw-view.yaw+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;
  const dpitch=focusTarget.pitch-view.pitch;
  const amount=1-Math.exp(-dt*14);
  if(Math.abs(dyaw)+Math.abs(dpitch)<.001){
   view.yaw=focusTarget.yaw;
   view.pitch=focusTarget.pitch;
   focusTarget=null;
  }else{
   view.yaw+=dyaw*amount;
   view.pitch+=dpitch*amount;
  }
  lastMotion=ms;dirty=true;
 }
 if(zoomTarget!==null){
  const delta=zoomTarget-view.distance;
  if(Math.abs(delta)<(zoomTarget-1)*.002){
   view.distance=zoomTarget;
   zoomTarget=null;
  }else view.distance+=delta*(1-Math.exp(-dt*18));
  lastMotion=ms;dirty=true;
 }
 if(options.mode===0&&view.distance<1.65){
  loadTerrainPhotos();
  loadTerrainRelief();
 }
 if(spinning){view.yaw+=dt*.06;dirty=true;lastMotion=ms;}
 const moving=spinning||Boolean(drag?.moved)||ms-lastMotion<110;
 if(moving!==wasMoving){
  dirty=true;
  movingFrameTime=0;
  lastAdjust=ms;
  wasMoving=moving;
 }else if(moving&&quality==='auto'&&previousFrameDrew&&elapsed<1000){
  const sample=Math.min(elapsed,100);
  movingFrameTime=movingFrameTime?movingFrameTime*.75+sample*.25:sample;
  if(ms-lastAdjust>=140){
   adaptive=adjustScale(adaptive,movingFrameTime);
   lastAdjust=ms;
  }
 }
 if(pendingPointer){
  const event=pendingPointer;
  pendingPointer=null;
  updatePointer(event);
 }
 const animate=!reducedMotion.matches&&quality!=='performance'&&options.mode===0;
 if(animate)weatherTime+=Math.min(elapsed,200)/1000;
 const weather=options.clouds||(options.waterMotion&&view.distance<1.16);
 const weatherTick=animate&&weather&&ms-lastDraw>=(view.distance<1.16?140:270);
 if(renderer&&surface&&(dirty||weatherTick)){
  const scale=renderScale(quality,moving,Math.round(adaptive*20)/20);
  options.interactiveDetail=moving&&quality!=='high';
  const time=weatherTime;
  const showPolitics = politicalOverlayVisible();
  options.politicalColors = showPolitics&&(options.mode<3&&$('politics-colors').checked||
   options.mode===4&&!thematic.cells);
  options.thematic=thematic.texture;
  options.cellFills=cells.draw(view,true,options.thematic?.cellColors??
   (options.mode<3&&options.politicalColors?politicalFillColors:null),scale);
  renderer.render(view,options,time,scale);
  renderer.resourceView.draw(view,options.mode===3);
  drawPolitics(showPolitics && $('politics-labels').checked);
  imported.draw(view,null,true,true,false);
  drawGeographicOverlay();
  $('studio-active-tool').textContent=geography.current?'PLACEMENT':measure.active?'MEASURE':cells.active?'INSPECT CELLS':'SELECT';
  measure.draw();
  $('planet-altitude').textContent='Altitude above datum: '+planet.length((view.distance-1)*planet.radius);
  ruler.refresh();
  if(!opening)captureThumbnail();
  lastDraw=ms;dirty=false;
  $('scale').textContent=(view.distance<1.035?'LOCAL VIEW':view.distance<1.25?'REGIONAL VIEW':view.distance<2?'NEAR ORBIT':'ORBIT')+(moving&&scale<1?' · ADAPTIVE':'');
 }
 const ambient=livingWorldVisible();
 roads.draw(view,projectedSimulation,planet.radius,ambient&&$('living-roads').checked,entityInspector.directory?.burgs);
 if(journeyLayer.checked||trackedSupplyRoute||!journeyOverlay.canvas.hidden)
  journeyOverlay.draw(view,projectedSimulation,planet.radius,{selectedId:trackedSupplyRoute,
   drawnRoads:roads.drawn,ms,duration:game.clock?.last!=null&&quality!=="performance"&&!document.hidden&&!reducedMotion.matches&&$('living-motion').checked?
    Math.max(100,game.clock.duration/game.clock.speed):0,
   showAll:ambient&&journeyLayer.checked,accent:supplyTrailAccent()});
 militaryOverlay.draw(view,projectedSimulation,supplyTrailAccent());
 if(economicOverlay.active)economicOverlay.draw(view,game.state,game.record?.world,ms);
}

function livingWorldVisible(){return options.mode===0&&!economicOverlay.active;}
function drawGeographicOverlay(){
 const selected=entityInspector.selection;
 geography.overlay.draw(view,{selected:['building','worksite'].includes(selected?.type)?selected.record:null,
  details:livingWorldVisible()&&$('living-sites').checked,editor:geography.overlayState(),trail:activeSupplyTrail,accent:supplyTrailAccent(),buildings:$('geographic-buildings').checked,worksites:$('geographic-worksites').checked});
}

function initializeRenderer(){
 if(renderer)return;
 renderer=new GlobeRenderer(canvas);
 renderer.resourceView=new ResourceView(renderer.gl,()=>{
  dirty=true;
  if(options.mode===3&&cells.selected>=0)cells.render();
 },edits=>{
  projects.update(edits);
  nationResources.clearReports();
  entityInspector.refreshResources();
 },resources=>{
  if(atlasActive&&!openingAtlas&&game.state)
   game.preferences({...game.state.mapView,resources});
 });
 try{$('orbit-background-toggle').checked=localStorage.getItem('worldbuilder.orbitBackground.enabled')!=='false';}catch{}
 renderer.background.enabled=$('orbit-background-toggle').checked;
 renderer.background.restore().then(name=>{$('orbit-background-status').textContent=name;dirty=true;});
 renderer.photos.enabled=$('terrain-photos').checked;
 renderer.weather.load().then(()=>{dirty=true;});
}

async function mountProject(record,saveSetup){
 openingAtlas=true;
 cancelAnimationFrame(frameRequest);
 renderer?.resourceView.clearWorld();
 launcher.hide();
 $('atlas-app').inert=true;
 $('loading').hidden=false;
 $('projects-back').disabled=true;
 reportAtlasLoading('Preparing terrain for the globe…');
 try{
  initializeRenderer();
  loadTerrainRelief(true);
  loadTerrainPhotos(true);
  reset();
  setMapMode(0,false,false);
  await setSurface(record);
  reportAtlasLoading('Preparing globe controls…');
  if(!saveSetup)projects.use(record);
  worldCatalogue.resetView();
  if(record.legacySimulation){
   projects.update({simulation:restoreSimulation(record.legacySimulation,record.world)});
   delete record.legacySimulation;
  }
  politicalLayer.reset(record.surface);
  thematic.reset(record.surface.cellData,record.surface.politics);
  const capital=record.edits.simulation.settlements[0];
  projectedSimulation=null;
  economicOverlay.reset();
  if(capital){
   const [lon,lat]=capital.position;
   view.yaw=lon*Math.PI/180;
   view.pitch=clamp(lat*Math.PI/180,-Math.PI/2,Math.PI/2);
   view.distance=1.65;
  }
  game.mount(record);
  cells.setWorld(entityInspector.directory.cells);
  applyCampaignMap(game.state);
  last=lastDraw=0;
  pendingPointer=null;
  adaptive=.72;
  dirty=true;
  reportAtlasLoading('Drawing the globe…');
  await new Promise((resolve,reject)=>{
   frameRequest=requestAnimationFrame(ms=>{
    try{
     frame(ms,true);
     if(renderer.gl.isContextLost())throw Error('The graphics context was lost while preparing the globe.');
     resolve();
    }
    catch(error){reject(error);}
   });
  });
  if(saveSetup){
   reportAtlasLoading('Saving the campaign…');
   await saveSetup();
   projects.use(record);
  }
  if($('world-storage').open)refreshStorageUsage();
  $('status').textContent='Campaign ready';
  $('loading').hidden=true;
  $('atlas-app').inert=false;
  atlasActive=true;
  dirty=true;
  frameRequest=requestAnimationFrame(frame);
 }catch(error){
  atlasActive=false;
  cancelAnimationFrame(frameRequest);
  if(saveSetup)game.close();
  await launcher.show();
  throw error;
 }finally{
  openingAtlas=false;
  $('projects-back').disabled=false;
 }
}
const workspace=new ProjectWorkspace(mountProject,new CampaignSetup());
// Give the browser a chance to paint before IndexedDB deserialization or
// synchronous world restoration. A hidden tab must not wait indefinitely for a frame.
function paintCampaignLoading(){
 return new Promise(resolve=>{
  const timer=setTimeout(resolve,100);
  requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timer);resolve();}));
 });
}
function dismissCampaignLoading(){
 $('campaign-loading').hidden=true;
 $('project-launcher').inert=false;
}
const launcher=new ProjectLauncher({
 async open(id,progress){
  const overlay=$('campaign-loading');
  $('campaign-loading-detail').textContent='Reading saved campaign…';
  $('project-launcher').inert=true;
  overlay.hidden=false;
  try{
   await paintCampaignLoading();
   await workspace.open(id,message=>{
    progress(message);
    if(!overlay.hidden)$('campaign-loading-detail').textContent=message;
   },dismissCampaignLoading);
  }finally{dismissCampaignLoading();}
 },
 create:(...args)=>workspace.create(...args),
 import:(file,progress)=>workspace.import(file,progress),
 export:(id,progress)=>workspace.export(id,progress)
});

function captureThumbnail(){
 const active=projects.active;
 if(!active||active.project.thumbnail||active.capturing||canvas.width<2)return;
 active.capturing=true;
 const thumb=document.createElement('canvas');
 thumb.width=320;
 thumb.height=184;
 const scale=Math.max(thumb.width/canvas.width,thumb.height/canvas.height);
 const width=canvas.width*scale,height=canvas.height*scale;
 thumb.getContext('2d').drawImage(canvas,(thumb.width-width)/2,(thumb.height-height)/2,width,height);
 thumb.toBlob(blob=>{
  if(!blob||blob.type!=='image/webp')return;
  active.project.thumbnail=blob;
  projects.saveThumbnail(active.project.id,blob).catch(()=>{});
 },'image/webp',.76);
}
$('projects-back').onclick=async()=>{
 if(openingAtlas)return;
 game.pause();
 $('projects-back').disabled=true;
 try{
  try{await projects.close();}
  catch(error){
   toast(error.message);
   if(!confirm('This campaign has unsaved changes. Go back to the library without saving?'))return;
   projects.leaveWithoutSaving();
  }
  planetMenu.close();
  geography.cancel();
  geography.overlay.bind([],1);
  clearSupplyTrail();
  roads.reset();
  journeyOverlay.hide();militaryOverlay.hide();economicOverlay.reset();
  projectedSimulation=null;
  game.close();imported.release();
  atlasActive=false;
  cancelAnimationFrame(frameRequest);
  measure.toggle(false);ruler.release();reset();
  for(const id of ['planet-panel','measure-panel'])$(id).hidden=true;
  renderer.resourceView.clearWorld();
  installPolitics(null);
  politicalLayer.reset(null);
  nationResources.setWorld(null);
  cells.setWorld(null);
  thematic.reset(null);
  const blank={width:1,height:1,data:new Uint8Array(4),riverModel:[]};
  const fields=buildRenderFields(blank);
  fields.riverAtlas=buildRiverAtlas();
  if(!renderer.gl.isContextLost()){
   renderer.setSurface(blank,fields);
  }
  surface=null;
  await launcher.show();
 }catch(error){toast(error.message);}
 finally{$('projects-back').disabled=false;}
};
$('project-save').onclick=()=>projects.flush().catch(error=>toast(error.message));
$('project-backup').onclick=async()=>{
 const active=projects.active;
 if(!active)return;
 $('project-backup').disabled=true;
 try{await workspace.export(active.project.id,()=>{},active);}
 catch(error){toast(error.message);}
 finally{$('project-backup').disabled=false;}
};
document.addEventListener('keydown',event=>{
 if(atlasActive&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){
  event.preventDefault();
  $('project-save').click();
 }
});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){projects.flush().catch(()=>{});}
});
window.addEventListener('beforeunload',event=>{
 if(Object.keys(projects.pending).length||projects.inFlight){event.preventDefault();event.returnValue='';}
});
launcher.setBusy(true);
launcher.message('Checking campaigns…');
try{
 await migrateLegacyLibrary();
 await launcher.show();
 launcher.message('');
}catch(error){
 try{await launcher.show();}catch{}
 launcher.message('Local library could not finish loading. '+error.message,true);
}finally{launcher.setBusy(false);}
if('serviceWorker' in navigator&&location.protocol!=='file:'){
 const updateDialog=$('release-update-dialog'),updateProgress=$('release-update-progress');
 updateDialog.addEventListener('cancel',event=>event.preventDefault());
 installReleaseUpdates({
  buttons:[$('launcher-update'),$('game-update')],
  async prepareRestart(){
   if(launcher.busy||openingAtlas||$('projects-back').disabled||$('project-backup').disabled||
      document.querySelector('dialog[open]'))
    throw Error('Finish the current campaign operation before updating.');
   updateProgress.textContent='Saving your campaign…';
   updateDialog.showModal();
   document.querySelector('#atlas-app').inert=true;
   document.querySelector('#project-library').inert=true;
   if(projects.active){game.pause();await projects.flush();}
  },
  showProgress(message){updateProgress.textContent=message;},
  finishProgress(){
   if(!updateDialog.open)return;
   updateDialog.close();
   if(atlasActive)$('atlas-app').inert=false;
   if(!launcher.busy)$('project-library').inert=false;
  },
  reportError(message){
   if(atlasActive)toast(message);
   else launcher.message(message,true);
  }
 }).catch(()=>{});
}
