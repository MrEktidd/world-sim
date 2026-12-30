import {developmentBuildingBlocker} from '../definitions/development.js';
import {crops} from '../definitions/cultivation.js';
import {registry} from '../resources/registry.js';
import {formatQuantity} from '../simulation/quantity.js';
import {researchPanel} from './research.js';
import {sameFacilityPresentation} from './geographic-overlay.js';
import {learnedKnowledge} from '../definitions/scenarios.js';
import {extractionRecipes} from '../definitions/extraction.js';
import {catalogueLink,catalogueMaterials,cataloguePreview,illustratedLabel,bindCatalogueReference} from './catalogue.js';
import {eligibleResources,geographicDefinitions} from '../definitions/geographic.js';
import {facilityPhase} from './economy.js';
import {borderReportingRangeM,distanceOutsideTerritory,geographicEntities,geographicEntity,inspectPlacement,operatingLimits,removalLabel,worksiteResources} from '../simulation/geographic.js';
import {circleRadiusForArea,distanceM,localChart,MAX_VERTICES,regionGeometry,validPosition} from '../world/operating-region.js';
import {button,element} from './ui.js';
import {renderBuildCatalogue} from './build-catalogue.js';
import {worksiteFoodForecast} from '../simulation/extraction.js';
import {foodForecastCard,hasFoodWorksite,selectsFoodWorksite} from './worksite-food.js';

const $=id=>document.getElementById(id);
const format=(value,digits=2)=>value.toLocaleString(undefined,{maximumFractionDigits:digits});
const area=value=>value==null?'—':value>=1e6?format(value/1e6,6)+' km²':format(value,3)+' m²';
const length=value=>value==null?'—':value>=1000?format(value/1000,3)+' km':format(value,2)+' m';
const surveyAmount=row=>row.quantity<=0?'None here':row.unit==='animals'&&row.quantity<1?'Less than 1 animal':
 format(row.quantity,row.unit==='animals'?1:3)+' '+row.unit;
const borderLabel=value=>value===null?'More than '+length(borderReportingRangeM)+' outside owned territory':
 value===0?'Centre inside owned territory':length(value)+' outside owned territory';
const coordinate=p=>validPosition(p)?p.map(n=>n.toFixed(6)).join(', ') :'—';
const option=(value,label)=>Object.assign(element('option',label),{value});
const HOVER_SURVEY_DELAY_MS=500;


function stats(container,rows){
 const list=element('dl',undefined,'entity-stats');
 for(const [label,value] of rows){
  const row=element('div'),details=element('dd');
  row.append(element('dt',label),details);
  details.append(value??'—');
  list.append(row);
 }
 container.append(list);
}

export class GeographicEdit {
 constructor(api){
  this.api=api;
  this.overlay=api.overlay;
  this.panel=$('geographic-editor');
  this.revision=0;
  this.positionPicking=false;
  this.research=researchPanel($('research-page'),this.api);
  $('development-search').oninput=()=>this.catalogue();
  $('development-upcoming').onchange=()=>this.catalogue();
  new MutationObserver(()=>this.catalogue()).observe($('development-page'),{
   attributes:true,attributeFilter:['data-build-group']
  });
  for(const control of document.querySelectorAll('[data-place-definition]')){
   control.onclick=()=>this.start(control.dataset.placeDefinition);
  }
  for(const id of ['geographic-buildings','geographic-worksites','geographic-settlements'])$(id).onchange=api.redraw;
  $('geographic-cancel').onclick=()=>this.cancel(true);
  $('geographic-focus').onclick=()=>{
   const position=this.current?.input.position??this.current?.original?.position;
   if(position)api.focus(position,true);
  };
  $('geographic-name').oninput=event=>{
   this.current.input.name=event.target.value;this.preview();
  };
  $('geographic-definition').onchange=event=>{
   const position=this.current.input.position;
   this.start(event.target.value,position);
  };
  $('geographic-radius').oninput=event=>{
   this.clearSurveyHover();
   this.current.input.region={type:'circle',radiusM:event.target.valueAsNumber};
   clearTimeout(this.surveyTimer);
   this.surveyTimer=setTimeout(()=>{this.surveyTimer=null;this.preview();},120);
   this.preview();
  };
  $('geographic-fit-radius').onclick=()=>{
   this.clearSurveyHover();
   clearTimeout(this.surveyTimer);this.surveyTimer=null;
   this.remember();
   const radiusM=this.radiusLimit(this.current.input.definitionId,this.current.original).maxRadiusM;
   this.current.input.region={type:'circle',radiusM};
   this.current.initialRadius=radiusM;
   this.controls();this.preview();
  };
  $('geographic-radius').onchange=()=>{
   if($('geographic-radius').valueAsNumber!==this.current.initialRadius){
    const prior={...this.current.input.region,radiusM:this.current.initialRadius};
    this.remember(prior);
    this.current.initialRadius=this.current.input.region.radiusM;
   }
  };
  $('geographic-shape').onchange=event=>{
   this.clearSurveyHover();
   this.remember();
   this.current.input.region=event.target.value==='circle'?{type:'circle',radiusM:this.defaultRadius(this.current.input.definitionId,this.current.original)}:{type:'polygon',vertices:[]};
   this.current.closed=false;
   this.current.initialRadius=this.defaultRadius(this.current.input.definitionId,this.current.original);
   this.current.activeVertex=null;
   this.controls();this.preview();
  };
  $('geographic-settlement').onchange=event=>{
   const value=event.target.value;
   this.current.input.associationMode=value?'manual':'automatic';
   this.current.input.settlementId=value||null;
   this.preview();
  };
  $('geographic-support').onchange=event=>{this.current.input.supportId=event.target.value||null;this.preview();};
  $('geographic-pick').onclick=()=>{
   this.clearSurveyHover();
   this.cursor=null;
   this.positionPicking=!this.positionPicking;
   this.controls();this.preview();
   api.mapFocus();
  };
  $('geographic-complete').onclick=()=>this.complete();
  $('geographic-remove').onclick=()=>this.removeVertex();
  $('geographic-vertex').onchange=event=>{
   this.current.activeVertex=Number(event.target.value);
   this.controls();this.preview();
  };
  $('geographic-undo').onclick=()=>this.undo();
  $('geographic-reset').onclick=()=>{
   this.clearSurveyHover();
   this.remember();
   const {input}=this.current;
   input.region=input.region.type==='circle'?{type:'circle',radiusM:this.defaultRadius(this.current.input.definitionId,this.current.original)}:{type:'polygon',vertices:[]};
   this.current.initialRadius=this.defaultRadius(this.current.input.definitionId,this.current.original);
   this.current.closed=false;this.current.activeVertex=null;
   this.controls();this.preview();
  };
  $('geographic-resource-list').parentElement.ontoggle=()=>{if(this.current&&$('geographic-resources').open)this.preview();};
  $('geographic-position-details').ontoggle=()=>{if(this.current&&$('geographic-position-details').open)this.preview();};
  this.foodPreview=foodForecastCard({title:'Food forecast',showActual:false});
  this.refreshFoodForecast=()=>{if(this.current)this.updateFoodPreview();};
  const label=element('label','Preview crew (not assigned)');
  this.foodCrew=element('input');
  this.foodCrew.type='number';this.foodCrew.min='0';this.foodCrew.step='1';
  label.append(this.foodCrew);
  this.foodPreview.root.insertBefore(label,this.foodPreview.root.children[1]);
  $('geographic-resources').after(this.foodPreview.root);
  this.foodCrew.addEventListener('input',()=>{
   clearTimeout(this.foodPreviewTimer);
   const draft=this.current;
   this.foodPreviewTimer=setTimeout(()=>{if(this.current===draft)this.updateFoodPreview();},110);
  });
  $('geographic-confirm').onclick=()=>this.confirm();
  this.catalogue();
 }

 bind(state,world,visible=state){
  if(this.state?.id!==state.id||this.state?.playerId!==state.playerId||this.world!==world){this.editDraft=null;this.inspectDetails=null;}
  const changed=this.world!==world||this.state?.settlements!==state.settlements||!sameFacilityPresentation(this.state?.facilities,state.facilities);
  const changedKnowledge=this.state?.nations!==state.nations;
  this.state=state;this.world=world;
  this.research.update(state);
  this.overlay.bind(visible.facilities,world.radius,visible.nations);
  if(changed||changedKnowledge)this.catalogue();
 }

 catalogue(){
  renderBuildCatalogue($('development-page'),this.state,{
   start:id=>this.start(id),openResearch:id=>this.research.open(id),select:(entity,focus)=>this.api.select(entity,focus)
  });
 }

 radiusLimit(id,existing){
  const definition=geographicDefinitions.get(id);
  const {maxAreaM2,maxDistanceM}=operatingLimits(this.world,definition,existing?.ownerId??this.state.playerId,existing,this.state);
  // Round down to the centimetre so the displayed maximum is always legal.
  const exactRadiusM=circleRadiusForArea(maxAreaM2,this.world.radius);
  return {maxAreaM2,maxDistanceM,exactRadiusM,maxRadiusM:Math.floor(exactRadiusM*100)/100};
 }

 defaultRadius(id,existing){
  return Math.min(geographicDefinitions.get(id).cultivation?50:1500,this.radiusLimit(id,existing).maxRadiusM);
 }

 updateAreaSize(limits){
  if($('geographic-area-size').hidden)return;
  const {input,original}=this.current;
  const circle=input.region.type==='circle';
  const {maxAreaM2,maxDistanceM,maxRadiusM,exactRadiusM}=limits??this.radiusLimit(input.definitionId,original);
  $('geographic-area-limit').textContent=(circle?'Max radius: '+format(maxRadiusM)+' m · ':'')+'Max area: '+area(maxAreaM2)+
   ' · Reach: '+length(maxDistanceM)+' from support (including the area’s edge)';
  const oversized=circle&&input.region.radiusM>exactRadiusM;
  $('geographic-fit-radius').hidden=!oversized;
  $('geographic-area-over').hidden=!oversized;
 }

 start(definitionId,position,existing=null,action,survey,returnTab){
  if(!this.state?.playerId)return;
  const definition=geographicDefinitions.get(definitionId);
  if(!definition||definition.upcoming)return;
  const nation=this.state.nations.find(n=>n.id===this.state.playerId);
  const lock=developmentBuildingBlocker(definition,nation);
  if(lock&&!existing){this.api.notify(lock+' before placing this building.');return;}
  const required=definition.placementKnowledge;
  if(required&&!existing&&!nation?.knowledge.includes(required)){
   this.api.notify('Research '+learnedKnowledge.get(required).name+' in the Research department first.');return;
  }
  this.api.activate();
  this.clearSurveyHover();
  this.cursor=null;
  clearTimeout(this.surveyTimer);
  this.surveyTimer=null;
  const type=action??(existing?'correct-entity':'place-entity');
  const region=survey?structuredClone(survey.input.region):existing?.region?structuredClone(existing.region):definition.category==='worksite'?{type:'circle',radiusM:this.defaultRadius(definitionId,existing)}:undefined;
  $('geographic-resource-list').replaceChildren();
  $('geographic-resources').open=false;
  $('geographic-position-details').open=false;
  this.current={input:{type,definitionId,...(existing?{id:existing.id}:{}),
   name:existing?.name??definition.name,position:position??existing?.position,region,
   settlementId:existing?.settlementId,associationMode:existing?.associationMode??'automatic',supportId:existing?.supportId??null,resourceTargets:[...(survey?.input.resourceTargets??existing?.resourceTargets??[])]},
   original:existing,returnTab,history:[],closed:Boolean(existing?.region?.type==='polygon'),initialRadius:region?.radiusM,activeVertex:null,
   materials:!existing&&definition.construction?catalogueMaterials(definition.construction.materials):null};
  if(type==='associate-entity'){
   delete this.current.input.position;
   delete this.current.input.region;
  }
  this.foodCrew.max=definition.staffing?.maximum??0;
  this.foodCrew.value=survey?survey.workers:existing?this.state.assignments[existing.id]?.workers??definition.staffing?.required??0:definition.staffing?.required??0;
  this.positionPicking=type==='correct-entity'||!this.current.input.position&&type!=='associate-entity';
  this.panel.hidden=false;
  this.panel.scrollTop=0;
  $('geographic-name').value=this.current.input.name;
  const selector=$('geographic-definition');
  selector.replaceChildren(...[...geographicDefinitions.values()].filter(def=>!def.upcoming).map(def=>option(def.id,def.name)));
  selector.value=definitionId;
  selector.disabled=Boolean(existing);
  this.controls();this.preview();
  this.api.mapFocus();
 }

 change(entity,type,returnTab='edit'){
  if(!entity)return;
  const live=geographicEntity(this.state,entity.id);
  if(live?.ownerId!==this.state.playerId)return;
  this.start(live.definitionId,live.position,live,type,undefined,returnTab);
 }

 cancel(restore=false){
  if(!this.current)return;
  const {original,returnTab}=this.current;
  clearTimeout(this.foodPreviewTimer);
  this.foodPreview.update(null);
  this.clearSurveyHover();
  clearTimeout(this.previewTimer);
  this.previewTimer=null;
  clearTimeout(this.surveyTimer);
  this.surveyTimer=null;
  this.current=this.result=this.cursor=this.dragging=null;
  this.panel.hidden=true;
  this.api.release();
  this.api.redraw();
  if(restore&&original)this.api.select(geographicEntity(this.state,original.id),false,returnTab);
 }

 controls(){
  const {input,original,closed,history,activeVertex}=this.current;
  const definition=geographicDefinitions.get(input.definitionId);
  const association=input.type==='associate-entity',region=input.region;
  const polygon=region?.type==='polygon';
  const check=$('geographic-site-check'),hint=$('geographic-hint');
  if(definition.category==='worksite'&&!definition.cultivation){
   if(hint.nextElementSibling!==check)hint.after(check);
  }else if(region){
   const size=$('geographic-area-size');
   if(size.nextElementSibling!==check)size.after(check);
  }else if(check.parentElement.firstElementChild!==check)check.parentElement.prepend(check);
  $('geographic-title').textContent=association?'Reassign facility':original?
   (region?'Edit operating region':'Correct position'):'Place '+definition.name.toLowerCase();
  // Existing nodes are named directly in their Edit tab. Hand the player off
  // only for geographic changes, never back to the creation form.
  $('geographic-definition').parentElement.hidden=Boolean(original);
  $('geographic-name').parentElement.hidden=Boolean(original);
  $('geographic-name').disabled=Boolean(original);
  $('geographic-cancel').setAttribute('aria-label',original?'Cancel geographic edit':'Cancel placement');
  $('geographic-pick').hidden=association;
  $('geographic-pick').textContent=this.positionPicking?'Picking map position':region?'Pick new centre':'Pick position';
  $('geographic-pick').setAttribute('aria-pressed',this.positionPicking);
  $('geographic-focus').hidden=!input.position&&!original;
  $('geographic-region').hidden=!region;
  $('geographic-association').hidden=definition.category==='settlement';
  $('geographic-shape').value=region?.type??'circle';
  $('geographic-area-size').hidden=!region;
  $('geographic-radius-label').hidden=region?.type!=='circle';
  $('geographic-radius-label').parentElement.hidden=region?.type!=='circle';
  $('geographic-radius').value=region?.radiusM??'';
  const limits=region?this.radiusLimit(input.definitionId,original):null;
  this.current.exactRadiusM=limits?.exactRadiusM;
  this.updateAreaSize(limits);
  $('geographic-complete').hidden=!polygon||closed;
  $('geographic-complete').disabled=!polygon||region.vertices.length<3;
  $('geographic-vertex-label').hidden=!polygon||!region.vertices.length;
  const vertices=$('geographic-vertex');
  if(polygon){
   vertices.replaceChildren(...region.vertices.map((p,i)=>option(i,'Vertex '+(i+1)+' · '+coordinate(p))));
   if(activeVertex!=null)vertices.value=activeVertex;
  }
  $('geographic-remove').hidden=!polygon;
  $('geographic-remove').disabled=activeVertex==null;
  $('geographic-undo').disabled=!history.length;
  const owner=original?.ownerId??this.state.playerId;
  const towns=this.state.settlements.filter(town=>town.ownerId===owner&&!town.placementWarning);
  $('geographic-settlement').replaceChildren(option('','Automatic · nearest suitable settlement'),...towns.map(town=>option(town.id,town.name)));
  $('geographic-settlement').value=input.associationMode==='manual'?input.settlementId:'';
  const supports=this.state.facilities.filter(entity=>entity.ownerId===owner&&
   geographicDefinitions.get(entity.definitionId).capabilities.includes('Worksite support'));
  $('geographic-support-label').hidden=definition.category!=='worksite'||!supports.length;
  $('geographic-support').replaceChildren(option('','Associated settlement'),...supports.map(entity=>option(entity.id,entity.name+(entity.lifecycle==='planned'?' · planned':''))));
  $('geographic-support').value=input.supportId??'';
  $('geographic-resources').hidden=!definition.resourceGroups||definition.cultivation||association||Boolean(original);
  $('geographic-survey').hidden=!definition.resourceGroups||definition.cultivation||association;
  $('geographic-confirm').textContent=association?'Save association':original?(region?'Save operating area':'Save position'):
   definition.category==='building'?(definition.activation==='immediate'?'Place storage':'Save building plan'):definition.category==='worksite'?'Designate worksite':'Establish settlement';
  $('geographic-hint').textContent=association?'':this.canHoverSurvey()?
   'Hover and pause to survey. Click to select a spot.':this.positionPicking?'Click the globe to set the position.':
   polygon?(closed?'Drag vertices to adjust the finished polygon.':'Click to add vertices, then complete the polygon.'):
   region?'Change the radius or click the globe to move the area.':'Click another spot to compare before confirming.';
 }

 remember(region=this.current.input.region){
  const {input,closed,activeVertex}=this.current;
  this.current.history.push({position:input.position,region:structuredClone(region),closed,activeVertex});
  if(this.current.history.length>40)this.current.history.shift();
 }

 undo(){
  this.clearSurveyHover();
  const snapshot=this.current.history.pop();
  if(!snapshot)return;
  const {position,region,closed,activeVertex}=snapshot;
  Object.assign(this.current.input,{position,region});
  Object.assign(this.current,{closed,activeVertex,initialRadius:region?.radiusM});
  this.controls();this.preview();
 }

 complete(){
  this.remember();
  this.current.closed=true;
  this.controls();this.preview();
 }

 removeVertex(){
  const {input,activeVertex}=this.current;
  if(activeVertex==null)return;
  this.remember();
  input.region.vertices.splice(activeVertex,1);
  this.current.activeVertex=input.region.vertices.length?Math.min(activeVertex,input.region.vertices.length-1):null;
  this.current.closed&&=input.region.vertices.length>=3;
  this.controls();this.preview();
 }

 proposal(position){
  const {input}=this.current;
  if(!input.position||!input.region?.vertices?.length)return {...input,position};
  const from=localChart(input.position,this.world.radius),to=localChart(position,this.world.radius);
  const vertices=input.region.vertices.map(vertex=>{
   const local=from.project(vertex);
   return local?to.unproject(local):vertex;
  });
  return {...input,position,region:{type:'polygon',vertices}};
 }

 movePosition(position){
  Object.assign(this.current.input,this.proposal(position));
 }

 click(location){
  if(!this.current||!location)return;
  const p=[location.lon,location.lat],{input,closed}=this.current;
  this.clearSurveyHover();
  this.cursor=null;
  const polygon=input.region?.type==='polygon';
  if(this.positionPicking||!input.position){
   this.remember();
   this.movePosition(p);
   if(polygon&&!input.region.vertices.length)input.region.vertices.push(p);
   this.positionPicking=false;
  }else if(polygon&&!closed&&input.region.vertices.length<MAX_VERTICES){
   if(input.region.vertices.length>=3&&distanceM(input.region.vertices[0],p,this.world.radius)<
    7*this.api.scale()){this.complete();return;}
   this.remember();
   input.region.vertices.push(p);
   this.current.activeVertex=input.region.vertices.length-1;
  }else if(!polygon&&input.type!=='associate-entity'){
   this.remember();this.movePosition(p);
  }
  this.controls();this.preview();
 }

 canHoverSurvey(){
  const input=this.current?.input;
  const definition=input&&geographicDefinitions.get(input.definitionId);
  return Boolean(definition?.resourceGroups&&!definition.cultivation&&input.region?.type==='circle'&&input.type!=='associate-entity');
 }

 clearSurveyHover(){
  if(!this.surveyCursor)return;
  clearTimeout(this.hoverSurveyTimer);
  this.hoverSurveyTimer=null;
  this.surveyCursor=null;
  $('geographic-hover-survey').hidden=true;
  $('geographic-survey-results').hidden=false;
  $('geographic-survey-title').textContent='Inside this worksite';
  this.revision++;
  this.api.redrawOverlay();
 }

 hoverSurvey(location){
  if(!location){this.clearSurveyHover();return;}
  const position=[location.lon,location.lat];
  if(this.surveyCursor?.[0]===position[0]&&this.surveyCursor[1]===position[1])return;
  this.surveyCursor=position;
  const root=$('geographic-hover-survey');
  const message='Pause here to survey. Click to select this spot.';
  if(root.textContent!==message)root.replaceChildren(element('p',message,'muted'));
  if(root.hidden){
   $('geographic-survey-results').hidden=true;
   root.hidden=false;
   $('geographic-survey-title').textContent='Hover survey';
  }
  this.revision++;
  this.api.redrawOverlay();
  clearTimeout(this.hoverSurveyTimer);
  // Run only after movement stops. Never route deliveries or change the selected draft here.
  this.hoverSurveyTimer=setTimeout(()=>{
   this.hoverSurveyTimer=null;
   if(this.surveyCursor!==position||!this.canHoverSurvey())return;
   const {input}=this.current;
   const definition=geographicDefinitions.get(input.definitionId);
   const result=inspectPlacement(this.state,{...input,position},this.world,{skipDelivery:true});
   if(result.productiveM2>0)
    this.renderWorksiteSurvey(root,definition,worksiteResources(this.state,this.world,definition,position,input.region),input.resourceTargets);
   else root.replaceChildren(element('p',result.errors[0]??'No productive area found at this spot.','muted'));
  },HOVER_SURVEY_DELAY_MS);
 }

 hover(location){
  if(!this.current||this.dragging)return;
  if(this.canHoverSurvey()){this.hoverSurvey(location);return;}
  this.cursor=location?[location.lon,location.lat]:null;
  if(this.positionPicking||!this.current.input.position||!this.current.closed&&this.current.input.region?.type==='polygon')this.schedulePreview();
  else{this.revision++;this.api.redraw();}
 }

 startVertex(x,y){
  const vertex=this.overlay.vertexAt(x,y);
  if(!this.current||this.positionPicking||vertex==null)return false;
  if(!this.current.closed&&vertex===0&&this.current.input.region.vertices.length>=3)return false;
  this.remember();
  this.dragging={vertex,x,y,moved:false};
  this.current.activeVertex=vertex;
  this.controls();
  return true;
 }

 moveVertex(location,x,y){
  if(!this.dragging||!location)return;
  if(!this.dragging.moved&&Math.hypot(x-this.dragging.x,y-this.dragging.y)<3)return;
  this.dragging.moved=true;
  this.current.input.region.vertices[this.dragging.vertex]=[location.lon,location.lat];
  this.schedulePreview();
 }

 endVertex(cancelled=false){
  if(!this.dragging)return;
  const moved=this.dragging.moved;
  this.dragging=null;
  if(cancelled){this.undo();return;}
  if(!moved)this.current.history.pop();
  this.controls();this.preview();
 }

 schedulePreview(){
  this.revision++;
  this.api.redraw();
  this.previewTimer??=setTimeout(()=>{this.previewTimer=null;this.preview();},70);
 }

 preview(){
  if(!this.current)return;
  const {input,original,closed}=this.current;
  const proposed=this.draft();
  this.updateAreaSize();
  const transient=proposed.region!==input.region||Boolean(this.dragging)||this.positionPicking;
  this.result=inspectPlacement(this.state,proposed,this.world,{geometryOnly:transient});
  const definition=geographicDefinitions.get(input.definitionId);
  if(!$('geographic-survey').hidden)this.previewWorksite(definition,input,transient,closed);
  const result=this.result;
  const position=proposed.position??original?.position;
  const canForecast=!transient&&!this.surveyTimer&&!result.errors.length&&
   (proposed.region?.type!=='polygon'||closed)&&result.settlementId&&proposed.region&&hasFoodWorksite(proposed);
  if(canForecast){
   const key=JSON.stringify([proposed.definitionId,position,proposed.region,result.settlementId,proposed.resourceTargets]);
   if(key!==this.current.foodSiteKey){
    this.current.foodSiteKey=key;
    this.current.foodSite={...proposed,position,settlementId:result.settlementId,
     ownerId:original?.ownerId??this.state.playerId,lifecycle:'established'};
   }
  }else{
   this.current.foodSiteKey=this.current.foodSite=null;
  }
  this.updateFoodPreview();
  const region=proposed.region;
  const technical=[['Coordinates',coordinate(position)],['World cell',result.cell?.toString()??'—']];
  const rows=[];
  if(result.terrain&&!region)rows.push(['Site',({land:'Dry land',water:'Water',unsuitable:'Unsuitable terrain',unknown:'Unmapped terrain'})[result.terrain]]);
  if(original&&input.type==='correct-entity'){
   technical.push(['Original position',coordinate(original.position)]);
   rows.push(['Displacement',length(result.displacementM)],...(result.correctionM==null?[]:[['Correction limit',length(result.correctionM)]]));
  }
  if(result.anchor)rows.push(['Associated settlement',this.state.settlements.find(t=>t.id===result.settlementId)?.name],
   ['Distance to '+(result.supportActive?'building':'settlement'),length(result.distanceM)]);
  if(result.deliveryPlan?.hours)rows.push(['Delivery',format(result.deliveryPlan.hours)+' hours round trip · '+
   (result.deliveryPlan.kind==='aquatic'?'Aquatic delivery':'Land trail'+(result.deliveryPlan.crossings?' · '+result.deliveryPlan.crossings+' stream crossing(s)':''))]);
  if(result.cropPlot){
   const {area:plot,fertility,yield:expected,seed,cropId}=result.cropPlot,crop=crops.get(cropId);
   rows.push(['Usable plot (max. '+format(result.cropPlot.maxAreaM2/10000,2)+' ha)',area(plot)],[crop.name+' suitability',format(fertility*100,0)+'%'],
    ['Expected harvest',formatQuantity(crop.harvestGood,expected)],['Seed needed',formatQuantity(crop.seedGood,seed)]);
  }
  if(result.supportId&&!result.supportActive)rows.push(['Supporting building','Planned · distance uses settlement']);
  if(definition.construction&&!original){
   rows.push(['Materials to build',this.current.materials],
    ['Construction labour',format(definition.construction.hours,0)+' hours']);
  }else if(definition.category==='building'&&!original){
   rows.push(['Placement',definition.activation==='immediate'?'Available once placed':'Saves a building plan']);
  }
  if(region)rows.push(['Selected area',area(result.areaM2)],['Permitted area',area(result.permittedM2)],
   ['Excess area',area(result.excessM2)],['Productive area estimate',area(result.productiveM2)],
   ['Farthest point',length(result.farthestM)],['Distance limit',length(result.maxDistanceM)]);
  if(region&&!transient&&result.extraterritorial&&validPosition(position)){
   const owner=original?.ownerId??this.state.playerId;
   const key=[owner,...position].join('/');
   let cached=this.current.borderDistance;
   if(cached?.key!==key||cached.owners!==this.state.owners){
    cached={key,owners:this.state.owners,value:distanceOutsideTerritory(this.state,this.world,owner,position)};
    this.current.borderDistance=cached;
   }
   rows.push(['Territory',borderLabel(cached.value)]);
  }
  if(result.extraterritorial)rows.push(['Protection','Extraterritorial · unprotected']);
  else if(result.jurisdictionId)rows.push(['Jurisdiction',this.state.nations.find(n=>n.id===result.jurisdictionId)?.name]);
  const target=$('geographic-details');
  target.replaceChildren();
  if(rows.length)stats(target,rows);
  const mapDetails=$('geographic-position-data');
  if($('geographic-position-details').open){
   mapDetails.replaceChildren();
   stats(mapDetails,technical);
  }
  const incomplete=region?.type==='polygon'&&!closed;
  const message=$('geographic-validation');
  const errors=incomplete?result.errors.filter(error=>!error.startsWith('Complete a polygon')):result.errors;
  const caution=!errors.length&&!incomplete&&result.warnings.length;
  message.textContent=errors.length?errors.join(' '):incomplete?'Complete the polygon to confirm.':
   caution?result.warnings.join(' '):this.positionPicking?'Click the map to use this position.':'Placement valid';
  message.dataset.caution=String(Boolean(caution));
  message.dataset.valid=String(!errors.length&&!incomplete&&!this.positionPicking);
  $('geographic-confirm').disabled=Boolean(result.errors.length||incomplete||this.positionPicking||Boolean(this.dragging));
  this.revision++;this.api.redraw();
 }

 updateFoodPreview(){
  const draft=this.current;
  const site=draft?.foodSite;
  if(!site){this.foodPreview.update(null);return;}
  const settlement=this.state.settlements.find(town=>town.id===site.settlementId)?.name;
  const workers=this.foodCrew.valueAsNumber;
  const message=!selectsFoodWorksite(site)?'Select a food harvest target above to estimate this worksite’s contribution.':
   !Number.isSafeInteger(workers)||workers<0||workers>Number(this.foodCrew.max)?'Enter a valid crew size for this worksite.':null;
  this.foodPreview.update(message?null:worksiteFoodForecast(this.state,this.world,site,workers,{onUpdate:this.refreshFoodForecast}),{message,settlement});
 }

 previewWorksite(definition,input,transient,closed){
  const full=$('geographic-resources'),target=$('geographic-resource-list'),summary=$('geographic-survey-results');
  const ready=!transient&&(input.region.type!=='polygon'||closed)&&this.result.intersections&&this.result.productiveM2>0;
  if(!ready){
   const message=input.region.type==='polygon'?'Finish the polygon to survey the area.':!input.position?
    'Hover over the map and pause to survey a spot.':'Choose a valid area to see what it contains.';
   if(summary.textContent!==message)summary.replaceChildren(element('p',message,'muted'));
   if(full.open&&target.textContent!==message){
    target.textContent=message;
    delete target.dataset.survey;
   }
   this.current.surveyRows=null;
   return;
  }
  if(this.surveyTimer){
   const message='Updating resource estimates…';
   if(summary.textContent!==message)summary.replaceChildren(element('p',message,'muted'));
   if(full.open&&target.textContent!==message){
    target.textContent=message;
    delete target.dataset.survey;
   }
   this.current.surveyRows=null;
   return;
  }
  const rows=worksiteResources(this.state,this.world,definition,input.position,input.region);
  if(rows!==this.current.surveyRows){
   this.current.surveyRows=rows;
   this.renderWorksiteSurvey(summary,definition,rows,null,input.resourceTargets);
  }
  if(full.open)this.resourceList(target,rows,input.resourceTargets,id=>{
   const next=new Set(input.resourceTargets);
   if(next.has(id))next.delete(id);else next.add(id);
   input.resourceTargets=[...next];
   if(this.current.foodSite){
    this.current.foodSite={...this.current.foodSite,resourceTargets:input.resourceTargets};
    const {definitionId,position,region,settlementId,resourceTargets}=this.current.foodSite;
    this.current.foodSiteKey=JSON.stringify([definitionId,position,region,settlementId,resourceTargets]);
   }
   this.updateFoodPreview();
   this.renderWorksiteSurvey(summary,definition,rows,null,input.resourceTargets);
   if(definition.requiresDeposit)this.preview();
  },definition.id);
 }

 renderWorksiteSurvey(summary,definition,rows,targets=null,chosen=targets){
  const recipe=extractionRecipes.get(definition.id);
  const suitable=rows.filter(row=>!recipe||recipe.has(row.id));
  const found=suitable.filter(row=>row.quantity>0);
  const selected=new Set(chosen);
  const visible=suitable.filter(row=>row.quantity>0||selected.has(row.id)).sort((a,b)=>
   Number(selected.has(b.id))-Number(selected.has(a.id))||
   Number(b.status==='Abundant')-Number(a.status==='Abundant')||a.name.localeCompare(b.name)
  );
  summary.replaceChildren();
  if(!visible.length){
   const copy=!this.world.geography?.survey?'Resource estimates are unavailable for this map.':
    suitable.some(row=>row.status==='Depleted')?'No remaining stock found in this area.':'No eligible resources found in this area.';
   summary.append(element('p',copy,'muted'));
   return;
  }
  if(targets===null){
   const text=selected.size?selected.size+' harvest target'+(selected.size===1?'':'s')+' selected.':
    'Choose what the crew will harvest in the list below.';
   summary.append(element('p',text,'geographic-target-note muted'));
  }
  const list=element('ul',undefined,'geographic-survey-list');
  list.tabIndex=0;
  list.setAttribute('aria-label','Surveyed resources');
  for(const row of visible){
   const item=element('li');
   const label=illustratedLabel(row.id,row.name);
   let name=label;
   if(targets===null){
    name=button(null,null,'catalogue-inline');
    name.append(label);
    bindCatalogueReference(name,row.id,'natural');
   }else label.style.color=cataloguePreview(row.id,'natural')?.color??'';
   const amount=element('span',surveyAmount(row),'geographic-survey-amount');
   item.append(name,amount);
   list.append(item);
  }
  summary.append(element('p',found.length+' resource'+(found.length===1?'':'s')+' found · estimated remaining stock','muted'),list);
 }

 confirm(){
  if($('geographic-confirm').disabled)return;
  if(this.result?.deliveryPlan&&!this.result.deliveryPlan.hours&&
    !window.confirm(this.result.warnings.join(' ')+' Continue anyway?'))return;
  try{
   const {input,original,returnTab}=this.current;
   // A map edit updates geometry/association, not metadata or harvest targets.
   const proposal={...input};
   if(original){delete proposal.name;delete proposal.resourceTargets;}
   const id=this.api.commit(proposal);
   this.cancel();
   this.api.select(geographicEntities(this.state).find(entity=>entity.id===id),false,returnTab);
  }catch(error){this.api.notify(error.message);this.preview();}
 }

 draft(){
  const {input,closed}=this.current;
  if(this.positionPicking&&this.cursor)return this.proposal(this.cursor);
  const region=input.region;
  if(!closed&&!this.dragging&&this.cursor&&region?.type==='polygon'&&region.vertices.length>=2&&region.vertices.length<MAX_VERTICES){
   return {...input,region:{...region,vertices:[...region.vertices,this.cursor]}};
  }
  return input;
 }

 resourceList(root,rows,selected,change,definitionId,{inspector=false}={}){
  const key=JSON.stringify([rows,selected]);
  if(root.dataset.survey===key&&root.firstChild)return;
  root.dataset.survey=key;
  root.replaceChildren();
  for(const row of rows){
   const entry=element('div',undefined,'geographic-resource-row');
   const label=element('span');
   if(change){
    const input=element('input');
    input.type='checkbox';
    input.checked=selected.includes(row.id);
    input.setAttribute('aria-label',row.name);
    if(inspector)input.dataset.inspectorFocus='target-'+row.id;
    input.onchange=()=>change(row.id);
    label.append(input);
   }
   const recipe=extractionRecipes.get(definitionId);
   const term=button(null,null,'catalogue-inline');
   term.append(illustratedLabel(row.id,row.name));
   bindCatalogueReference(term,row.id,'natural');
   label.append(term,' · '+row.status+((!change||inspector)&&row.quantity>0?' · '+surveyAmount(row):''));
   if(recipe&&!recipe.has(row.id))label.append(' · No harvest recipe');
   entry.append(label);
   if(row.status!=='Absent'&&row.status!=='Unsuitable')entry.append(button('Layer',()=>this.api.resource(row.id),'entity-action'));
   root.append(entry);
  }
 }

 overlayState(){
  if(!this.current||!this.result)return null;
  const {input,original,closed,activeVertex}=this.current;
  const proposed=this.draft();
  return {revision:this.revision,id:original?.id,original:input.type==='correct-entity'?original.position:null,
   position:proposed.position??original?.position,region:proposed.region,surveyCursor:this.surveyCursor,maxRadiusM:this.current.exactRadiusM,
   category:geographicDefinitions.get(input.definitionId).category,closed,cursor:this.cursor,activeVertex,
   anchor:this.result.anchor,result:this.result};
 }

 remove(entity){
  if(!entity)return;
  const label=removalLabel(entity);
  if(!label||!window.confirm(label+' “'+entity.name+'”?'))return;
  try{this.api.commit({type:'remove-entity',id:entity.id});}
  catch(error){this.api.notify(error.message);}
 }

 /** The selected node owns its editable metadata and staged harvest targets.
  * Keep one draft across inspector refreshes, and only survey on explicit open.
  * Map geometry still uses the validated globe editor and returns to Edit. */
 editorDetails(entity){
  const root=element('section',undefined,'entity-section geographic-inspector-edit');
  root.dataset.entityEdit=entity.id;
  const current=()=>geographicEntity(this.state,entity.id);
  const live=current();
  if(!live||live.ownerId!==this.state.playerId){root.append(element('p','Only your own settlements and facilities can be edited.','muted'));return root;}
  const definition=geographicDefinitions.get(live.definitionId);
  const targets=live.resourceTargets??[];
  const sameTargets=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id));
  let draft=this.editDraft;
  if(!draft||draft.id!==live.id){
   draft=this.editDraft={id:live.id,name:live.name,baseName:live.name,targets:[...targets],baseTargets:[...targets],surveyOpen:false};
  }else{
   if(draft.name===draft.baseName)draft.name=draft.baseName=live.name;
   if(sameTargets(draft.targets,draft.baseTargets))draft.targets=draft.baseTargets=[...targets];
  }
  if(draft.position!==live.position||draft.region!==live.region){
   // Compare actual geometry as some commands replace equivalent references.
   if(JSON.stringify([draft.position,draft.region])!==JSON.stringify([live.position,live.region]))draft.rows=null;
   draft.position=live.position;draft.region=live.region;
  }
  const nameBlock=element('div',undefined,'geographic-edit-block');
  nameBlock.append(element('h3','Name','ledger-heading'));
  const form=element('form',undefined,'staffing-form'),label=element('label','Display name');
  const input=element('input');input.type='text';input.maxLength=60;input.required=true;input.value=draft.name;
  input.id='geographic-inspector-name';input.dataset.inspectorFocus='entity-name';
  const saveName=element('button','Save name','primary');saveName.type='submit';
  const resetName=button('Cancel',()=>{draft.name=draft.baseName=current()?.name??draft.baseName;input.value=draft.name;refresh();},'entity-action');
  label.append(input);form.append(label,saveName,resetName);nameBlock.append(form);root.append(nameBlock);
  const actions=element('div',undefined,'geographic-actions');
  const mapEdit=button(live.region?'Edit operating region':'Correct position',()=>this.change(current(),live.region?'edit-worksite':'correct-entity','edit'),'entity-action');
  actions.append(mapEdit);
  const reassign=definition.category!=='settlement'?button('Reassign',()=>this.change(current(),'associate-entity','edit'),'entity-action'):null;
  if(reassign)actions.append(reassign);
  const remove=removalLabel(live),removeButton=remove?button(remove,()=>this.remove(current()),'entity-action'):null;
  const geometry=element('div',undefined,'geographic-edit-block');
  geometry.append(element('h3',live.region?'Operating area':'Location','ledger-heading'),
   element('p',live.region?'Edit the circle or polygon on the globe, then return here.':'Correct the marker position on the globe, then return here.','muted'),actions);
  if(this.state.farmCycles?.[live.id])geometry.append(element('p','Harvest or clear the active crop before editing the operating area.','geographic-warning'));
  if(live.region)stats(geometry,[['Centre',coordinate(live.position)],['Designated area',area(regionGeometry(live.position,live.region,this.world.radius).areaM2)]]);
  else stats(geometry,[['Coordinates',coordinate(live.position)]]);
  root.append(geometry);
  let applyTargets,cancelTargets,count;
  const nameChanged=()=>draft.name!==draft.baseName;
  const targetsChanged=()=>!sameTargets(draft.targets,draft.baseTargets);
  const refresh=()=>{
   const edited=nameChanged(),retargeted=targetsChanged(),pending=edited||retargeted;
   saveName.disabled=!edited||!input.value.trim()||input.value.trim()===draft.baseName;
   resetName.disabled=!edited;
   if(applyTargets)applyTargets.disabled=!retargeted;
   if(cancelTargets)cancelTargets.disabled=!retargeted;
   if(count)count.textContent=draft.targets.length+' selected'+(retargeted?' · Unsaved':'')+(!draft.targets.length?' · No harvesting':'');
   // Don't silently carry unapplied edits into another map tool.
   mapEdit.disabled=pending||Boolean(this.state.farmCycles?.[live.id]);
   if(reassign)reassign.disabled=pending;
   if(removeButton)removeButton.disabled=pending;
   mapEdit.title=this.state.farmCycles?.[live.id]?'Harvest or clear the active crop before changing the area.':pending?'Save or cancel the pending edits first.':'';
   if(reassign)reassign.title=pending?'Save or cancel the pending edits first.':'';
  };
  input.oninput=()=>{draft.name=input.value;refresh();};
  form.onsubmit=event=>{
   event.preventDefault();
   const next=current();
   if(!next||next.ownerId!==this.state.playerId)return;
   if(next.name!==draft.baseName){this.api.notify('Name changed while editing; cancel this draft and review the current name.');return;}
   try{
    // Mark clean before the authoritative command refreshes this inspector.
    const previous=draft.name,base=draft.baseName;
    draft.name=draft.baseName=input.value.trim();
    try{this.api.commit({type:'rename-entity',id:next.id,name:input.value});}
    catch(error){draft.name=previous;draft.baseName=base;throw error;}
    input.value=draft.name;refresh();
   }catch(error){this.api.notify(error.message);}
  };
  if(live.region&&definition.resourceGroups&&!definition.cultivation){
   const block=element('div',undefined,'geographic-edit-block');
   const disclosure=element('details',undefined,'geographic-target-editor');disclosure.open=draft.surveyOpen;
   count=element('p',null,'muted');
   const list=element('div'),summary=element('summary','Choose harvest targets');
   const syncRows=()=>{
    const entity=current();if(!entity)return;
    if(!draft.rows){
     const surveyed=worksiteResources(this.state,this.world,definition,entity.position,entity.region);
     draft.rows=surveyed.length?surveyed:eligibleResources(definition).map(resource=>({id:resource.id,name:resource.name,status:'Not surveyed',quantity:0,unit:resource.components.quantity?.unit??resource.unit}));
    }
    this.resourceList(list,draft.rows,draft.targets,id=>{
     const next=new Set(draft.targets);if(next.has(id))next.delete(id);else next.add(id);draft.targets=[...next];refresh();
    },definition.id,{inspector:true});
   };
   disclosure.append(summary,list);
   disclosure.ontoggle=()=>{draft.surveyOpen=disclosure.open;if(disclosure.open)syncRows();};
   if(disclosure.open)syncRows();
   applyTargets=button('Apply targets',()=>{
    const next=current();
    if(!next||next.ownerId!==this.state.playerId)return;
    if(!sameTargets(draft.baseTargets,next.resourceTargets??[])){this.api.notify('Targets changed while editing; cancel this draft and review the current targets.');return;}
    const previous=[...draft.baseTargets],chosen=[...draft.targets];
    draft.baseTargets=chosen;
    try{
     // Keep the current geometry and associations; the existing worksite
     // command validates the selection and reconciles actual harvest activity.
     this.api.commit({type:'edit-worksite',id:next.id,resourceTargets:chosen,associationMode:next.associationMode,settlementId:next.settlementId,supportId:next.supportId??null});
     refresh();
    }catch(error){draft.baseTargets=previous;this.api.notify(error.message);refresh();}
   },'primary');
   cancelTargets=button('Cancel',()=>{draft.targets=draft.baseTargets=[...(current()?.resourceTargets??draft.baseTargets)];delete list.dataset.survey;if(disclosure.open)syncRows();refresh();},'entity-action');
   const resurvey=button('Refresh survey',()=>{draft.rows=null;delete list.dataset.survey;disclosure.open=true;syncRows();},'entity-action');
   const controls=element('div',undefined,'geographic-actions');controls.append(applyTargets,cancelTargets,resurvey);
   block.append(element('h3','Harvest targets','ledger-heading'),count,
    element('p','Changing targets resets unfinished harvest and haul progress. Goods already gathered remain in storage. Survey estimates reflect the last refresh.','muted'),disclosure,controls);
   root.insertBefore(block,geometry);
  }
  if(removeButton){const removal=element('div',undefined,'geographic-edit-block');removal.append(element('h3','Remove','ledger-heading'),removeButton);root.append(removal);}
  refresh();
  return root;
 }

 inspect(entity){
  const section=element('section',undefined,'entity-section geographic-inspection');
  const definition=geographicDefinitions.get(entity.definitionId);
  const state=this.state;
  const owner=state.nations.find(nation=>nation.id===entity.ownerId);
  const jurisdiction=state.nations.find(nation=>nation.id===entity.jurisdictionId);
  const town=state.settlements.find(record=>record.id===entity.settlementId);
  const support=state.facilities.find(record=>record.id===entity.supportId);
  const phase=entity.construction?.phase;
  const status=definition.planningOnly?'Planned only · no production yet':entity.lifecycle==='planned'?
   (!phase||phase==='plan'?'Planned':'Planned · '+facilityPhase[phase]):phase?facilityPhase[phase]:'Established';
  const rows=[['Status',status],['Owner',owner?.name]];
  if(town)rows.push(['Associated settlement',button(town.name,()=>this.api.select(town),'entity-action')]);
  if(support)rows.push(['Supporting building',button(support.name,()=>this.api.select(support),'entity-action')]);
  if(entity.extraterritorial)rows.push(['Protection','Extraterritorial · unprotected']);
  stats(section,rows);
  if(entity.placementWarning)section.append(element('p',entity.placementWarning,'geographic-warning'));
  const type=element('p',undefined,'muted');
  type.append(catalogueLink(entity.definitionId,null,'place'),' · '+definition.capabilities.join(' · '));
  section.append(type);
  // Keep routine overview readable; calculate technical terrain and area
  // checks only when the player asks for that detail.
  const details=element('details',undefined,'geographic-site-details');
  const technical=element('div');
  if(this.inspectDetails?.id!==entity.id)this.inspectDetails={id:entity.id,open:false};
  const preference=this.inspectDetails;
  details.open=preference.open;
  details.append(element('summary','Site details'),technical);
  const showTechnical=()=>{
   if(technical.childElementCount)return;
   const rows=[['Jurisdiction',jurisdiction?.name??'Unclaimed'],['Coordinates',coordinate(entity.position)],['World cell',entity.cell?.toString()??'Unmapped']];
   if(entity.establishedDay!==null)rows.push(['Established','Campaign day '+(entity.establishedDay+1)]);
   if(entity.region&&entity.extraterritorial)rows.push(['Territory',borderLabel(distanceOutsideTerritory(this.state,this.world,entity.ownerId,entity.position))]);
   if(town)rows.push(['Association',entity.associationMode],['Distance to settlement',length(distanceM(entity.position,town.position,this.world.radius))]);
   if(entity.region){
    const report=inspectPlacement(this.state,{type:'edit-worksite',id:entity.id},this.world);
    rows.push(['Designated area',area(report.areaM2)],['Productive area estimate',area(report.productiveM2)],['Intersected cells',report.intersections?.length.toString()]);
    if(report.errors.length)technical.append(element('p',report.errors.join(' '),'geographic-warning'));
   }
   stats(technical,rows);
  };
  details.ontoggle=()=>{if(!details.isConnected)return;preference.open=details.open;if(details.open)showTechnical();};
  if(details.open)showTechnical();
  section.append(details);
  if(definition.resource)section.append(button('Show resource layer',()=>this.api.resource(definition.resource),'entity-action'));
  if(definition.category==='building'){
   const linked=state.facilities.filter(facility=>facility.settlementId===entity.id||facility.supportId===entity.id);
   if(linked.length){
    const associations=element('details');associations.append(element('summary','Associated facilities ('+linked.length+')'));
    for(const facility of linked)associations.append(button(facility.name,()=>this.api.select(facility),'entity-action'));
    section.append(associations);
   }
  }
  return section;
 }
}
