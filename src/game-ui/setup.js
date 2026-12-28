import {logGoods} from '../resources/timber.js';
import {registry} from '../resources/registry.js';
import {installCampaignHelp} from './setup-help.js';
import {dismissHelpTip} from './help-tooltip.js';
import {scenarioSettings,validScenario,earlyTribe,startingSupplyFields} from '../definitions/scenarios.js';
import {seedCohorts} from '../simulation/demographics.js';
import {startingSupplies,validateStartingSupplies} from '../simulation/economy.js';
import {formatScaledQuantity} from '../simulation/quantity.js';
import {demographicChart,startingDemographicsControls} from './economy.js';
import {defaultHydrology,validHydrology} from '../world/hydrology.js';
import {RESOURCES,W,H} from '../resource-model.js';
import {RULE_SLIDERS,splitResourceRules,ecosystemDefaults,defaultResourceRules,RESOURCE_GENERATION_VERSION,validResourceGeneration} from '../resource-rules.js';
import {dimensions,validRadius} from '../planet-model.js';
import {metadata} from '../projects/project-schema.js';
import {mappedBounds,minimumRadius,placementFor,landSolidAngle,resampleSurface} from '../world/world-placement.js';
export {landSolidAngle} from '../world/world-placement.js';

const $=id=>document.getElementById(id);
const goodName=id=>{const name=registry.definitions.get(id).name;return name[0].toUpperCase()+name.slice(1);};
const fmt=n=>n.toLocaleString(undefined,{maximumFractionDigits:1});
function addReadout(list,label,value){
 const item=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
 dt.textContent=label;
 dd.textContent=value;
 item.append(dt,dd);
 list.append(item);
}
const palette=[[36,59,75],[190,155,95],[161,142,119],[163,160,90],[124,156,91],[74,128,75],[78,126,86],[48,106,72],[65,112,91],[79,105,89],[143,153,138],[213,224,228],[89,139,109]];

 export class CampaignSetup {
 constructor(){
  this.dialog=$('campaign-setup');
  this.loading=$('world-creation');
  this.loading.oncancel=e=>e.preventDefault();
  for(const key of ['diversity','isolation','guarantee']){
   const input=$('setup-'+key);
   input.oninput=()=>{
    this.rules.ecosystem[key]=input.type==='checkbox'?input.checked:input.valueAsNumber;
    if(input.type==='range')$('setup-'+key+'-value').value=input.value+'%';
    this.schedule();
   };
  }
  $('setup-global').oninput=()=>{
   this.modifiers().abundance=$('setup-global').valueAsNumber;
   this.refreshRules();this.schedule();
  };
  $('setup-category').oninput=()=>{
   this.modifiers().categories[this.selected().group]=$('setup-category').valueAsNumber;
   this.refreshRules();this.schedule();
  };
  $('setup-local').onclick=()=>{
   const {offsets}=this.modifiers(),id=this.selected().id;
   offsets[id]=((offsets[id]??0)+1)>>>0;
   this.refreshRules();this.schedule();
  };
  this.controls=RULE_SLIDERS.map(({key,label,min,max})=>{
   const row=document.createElement('label'),output=document.createElement('output'),input=document.createElement('input');
   input.type='range';input.min=min;input.max=max;input.step=1;input.id='setup-rule-'+key;
   output.htmlFor=input.id;row.append(label+' ',output,input);$('setup-sliders').append(row);
   input.oninput=()=>{this.profile()[key]=input.valueAsNumber;output.value=input.value+'%';this.schedule();};
   return {key,input,output};
  });
  $('setup-lakes-enabled').onchange=()=>this.refreshHydrologyControls();
  $('setup-radius').oninput=()=>this.metrics();
  $('setup-fixed-land').onchange=()=>this.metrics();
  $('setup-fit').onclick=()=>{
   $('setup-fixed-land').checked=true;
   $('setup-radius').value=Math.ceil(this.fitRadius*100)/100;
   this.metrics();
  };
  $('setup-imported-radius').onclick=()=>{ $('setup-radius').value=this.importedRadius;this.metrics(); };
  $('setup-earth').onclick=()=>{ $('setup-radius').value=6371;this.metrics(); };
  $('setup-resource').onchange=()=>{this.selections[this.step]=$('setup-resource').value;this.refreshRules();this.schedule();};
  $('setup-override').onchange=()=>{
   const id=$('setup-resource').value;
   if($('setup-override').checked)this.stage().overrides[id]={...this.stage().world};
   else delete this.stage().overrides[id];
   this.refreshRules();this.schedule();
  };
  const rollProfile=()=>Object.fromEntries(RULE_SLIDERS.map(({key,min,max})=>
   [key,min+Math.floor(Math.random()*(max-min+1))]));
  $('setup-randomize').onclick=()=>{
   this.stage().world=rollProfile();
   this.stage().overrides={};
   this.refreshRules();
   this.schedule();
  };
  $('setup-randomize-individual').onclick=()=>{
   this.stage().overrides=Object.fromEntries(this.options().map(({id})=>[id,rollProfile()]));
   this.refreshRules();
   this.schedule();
  };
  $('setup-category-roll').onclick=()=>{
   for(const r of this.options().filter(r=>r.group===this.selected().group))this.stage().overrides[r.id]=rollProfile();
   this.refreshRules();this.schedule();
  };
  $('setup-reroll').onclick=()=>{this.stage().layout=(this.stage().layout+1)>>>0;this.refreshRules();this.schedule();};
  $('setup-defaults').onclick=()=>{
   if(this.step===3)this.rules.ecosystem={...ecosystemDefaults(),version:2,profile:defaultResourceRules()};
   else Object.assign(this.rules,defaultResourceRules(),{offsets:{},categories:{},abundance:100});
   this.refreshRules();this.schedule();
  };
  this.demographicInputs=startingDemographicsControls($('setup-age-weights'),()=>this.previewCivilization());
  this.ageBiasInputs=startingDemographicsControls($('setup-age-bias'),()=>this.previewCivilization(),{min:-95,max:95});
  this.setupHelp=installCampaignHelp({weights:this.demographicInputs,bias:this.ageBiasInputs});
  for(const key of startingSupplyFields)
   $('start-'+key).oninput=()=>this.previewCivilization();
  $('start-timberLog').replaceChildren(...logGoods.map(id=>new Option(goodName(id).replace(/ logs$/i,''),id))
   .sort((a,b)=>a.text.localeCompare(b.text)));
  $('start-timberLog').onchange=()=>this.previewCivilization();
  $('setup-back').onclick=()=>this.show(this.step-1);
  $('setup-cancel').onclick=()=>this.finish(null);
  this.dialog.oncancel=e=>{e.preventDefault();this.finish(null);};
  $('setup-form').onsubmit=async e=>{
   e.preventDefault();
   if(this.loading.open)return;
   try{
    const radius=Number($('setup-radius').value);
    if(!validRadius(radius))throw Error('Enter a valid planetary radius.');
    const placement=this.placement(radius);
    const name=metadata($('campaign-name').value,this.record.project.description).name;
    if(this.step<4){this.show(this.step+1);return;}
    const generation={resources:RESOURCE_GENERATION_VERSION,rules:structuredClone(this.rules)};
    generation.rules.ecosystem.species??=Object.fromEntries(RESOURCES.filter(r=>r.kind==='wild').map(r=>[r.id,1]));
    if(!validResourceGeneration(generation))throw Error('Invalid resource rules.');
    const hydrology=this.hydrology();
    if(!validHydrology(hydrology))throw Error('Enter valid lake settings.');
    const scenario=this.startingCivilization();
    validateStartingSupplies(scenario);
    await this.start({name,radius,placement,keepCultures:$('keep-cultures').checked,generation,hydrology,scenario});
   }catch(error){$('setup-error').textContent=error.message;}
  };
 }
 refreshHydrologyControls(){
  const enabled=$('setup-lakes-enabled').checked;
  for(const id of ['setup-lakes-abundance','setup-lakes-size','setup-lakes-seed'])$(id).disabled=!enabled;
 }
 open(record,launch,quick=false){
  if(this.resolve)throw Error('A campaign setup is already open.');
  this.record=record;
  this.launch=launch;
  const {surface,edits,project}=record;
  this.importedRadius=surface.planet?.radiusKm??6371;
  this.bounds=mappedBounds(surface.cellData);
  this.fitRadius=minimumRadius(this.bounds,this.importedRadius);
  $('setup-fixed-land').checked=edits.planet.placement!==undefined?Boolean(edits.planet.placement):edits.planet.radius==null;
  this.step=1;
  this.rules=splitResourceRules(edits.generation.rules);
  $('campaign-name').value=project.name;
  const initialRadius=edits.planet.radius??this.importedRadius;
  $('setup-radius').value=$('setup-fixed-land').checked?
   Math.max(initialRadius,Math.ceil(this.fitRadius*100)/100):initialRadius;
  $('setup-radius-source').textContent=surface.planet?.radiusKm?'Inferred from the Azgaar distance scale.':'The map has no usable distance scale; Earth is the default.';
  $('keep-cultures').checked=project.keepCultures===true;
  const hydrology=edits.planet.hydrology??defaultHydrology;
  $('setup-lakes-enabled').checked=hydrology.enabled;
  $('setup-lakes-abundance').value=hydrology.abundance;
  $('setup-lakes-size').value=hydrology.size;
  $('setup-lakes-seed').value=hydrology.seed;
  this.refreshHydrologyControls();
  const starting=edits.simulation.scenario??scenarioSettings();
  for(const key of startingSupplyFields)$('start-'+key).value=starting[key];
  $('start-timberLog').value=starting.timberLog;
  this.demographicInputs.forEach((input,i)=>{input.value=starting.weights[i];});
  this.ageBiasInputs.forEach((input,i)=>{input.value=starting.ageBias[i];});
  this.selections={};
  this.show(quick?4:1);
  this.dialog.showModal();
  if(quick)queueMicrotask(()=>$('setup-form').requestSubmit());
  return new Promise(resolve=>{this.resolve=resolve;});
 }
 async start(config){
  dismissHelpTip();
  this.stopPreview();
  const next=$('setup-next');
  next.disabled=true;
  $('setup-error').textContent='';
  const stage=$('world-creation-stage');
  stage.textContent='Applying campaign settings…';
  this.loading.showModal();
  try{
   // Give the loading screen time to reach the display before blocking work.
   await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,100)));
   await this.launch(config,message=>{stage.textContent=message;});
   this.finish(true);
  }catch(error){
   $('setup-error').textContent='Could not create your world. '+(error.message||'World loading failed.')+' Select Enter campaign to retry.';
  }finally{
   this.loading.close();
   next.disabled=false;
   (this.dialog.open?next:$('globe')).focus({preventScroll:true});
  }
 }
 stopPreview(){
  clearTimeout(this.timer);this.sequence=(this.sequence??0)+1;
  this.worker?.terminate();this.worker=null;
 }
 finish(value){
  dismissHelpTip();
  this.stopPreview();
  this.dialog.close();const resolve=this.resolve;
  this.resolve=null;this.launch=null;this.record=null;this.base=null;resolve?.(value);
 }
 show(step){
  this.step=step;
  this.setupHelp(step);
  const positionStage=()=>{
   this.dialog.querySelector('.setup-body').scrollTop=0;
   if(this.dialog.open)$('setup-title').focus({preventScroll:true});
  };
  for(const [i,item] of [...this.dialog.querySelectorAll('.setup-progress li')].entries()){
   if(i+1===step)item.setAttribute('aria-current','step');
   else item.removeAttribute('aria-current');
   item.toggleAttribute('data-complete',i+1<step);
  }
  $('setup-review').hidden=step!==4;
  $('setup-scale-readout').hidden=step!==1;
  $('setup-preview-resource').hidden=step===1;
  $('setup-step').textContent='Step '+step+' of 5 · Campaign setup';
  $('setup-civilization').hidden=step!==4;
  $('setup-map-sidebar').hidden=step===4;
  if(step===4){
   $('setup-title').textContent='Starting Civilization';
   $('setup-scale').hidden=$('setup-resources').hidden=true;
   $('setup-back').hidden=false;
   $('setup-next').disabled=false;
   $('setup-next').textContent='Enter campaign';
   $('setup-error').textContent='';
   this.sequence=(this.sequence??0)+1;
   clearTimeout(this.timer);
   this.previewCivilization();
   positionStage();
   return;
  }
  $('setup-title').textContent=step===1?'Set your world scale':step===2?'Geological resources':'Ecosystems';
  $('setup-ecosystem').hidden=step!==3;
  $('setup-resource-label').textContent=step===3?'Preview species':'Preview deposit';
  $('setup-resource-advanced').open=false;
  $('setup-randomize').textContent=step===3?'Randomize ecosystems together':'Randomize geology together';
  $('setup-randomize-individual').textContent=step===3?'Randomize each species independently':'Randomize each geological resource independently';
  $('setup-reroll').textContent=step===3?'Reroll ecosystem distribution':'Reroll geological distribution';
  const options=this.options();
  $('setup-resource').replaceChildren(...options.map(r=>new Option(r.name,r.id)));
  $('setup-resource').value=this.selections[step]??options[0].id;
  this.refreshRules();
  $('setup-scale').hidden=step!==1;$('setup-resources').hidden=step===1;
  $('setup-back').hidden=step===1;
  $('setup-next').textContent=step===1?'Continue to resources':step===2?'Continue to ecosystems':'Continue to starting civilization';
  $('setup-error').textContent='';
  $('setup-preview-title').textContent=step===1?'Imported geography':'Resource potential preview';
  $('setup-legend').textContent=step===1?'Imported land and water. Generated lakes appear after setup.':'Brighter color means higher modeled potential, not harvestable quantity. Imported and painted resources are kept separate.';
  $('setup-preview-status').textContent='';
  this.sequence=(this.sequence??0)+1;clearTimeout(this.timer);
  this.metrics();
  if(step>1&&!$('setup-next').disabled)this.schedule();
  positionStage();
 }
 startingCivilization(){
  const settings={id:earlyTribe.id,weights:this.demographicInputs.map(input=>input.valueAsNumber),ageBias:this.ageBiasInputs.map(input=>input.valueAsNumber)};
  for(const key of startingSupplyFields)
   settings[key]=$('start-'+key).valueAsNumber;
  settings.timberLog=$('start-timberLog').value;
  return settings;
 }
 previewCivilization(){
  const settings=this.startingCivilization(),summary=$('setup-civilization-preview');
  summary.replaceChildren();
  $('setup-error').textContent='';
  if(!validScenario(settings)){
   const empty=document.createElement('p');
   empty.className='setup-group setup-note';
   empty.textContent='Enter valid population, age and supply values to see the starting preview.';
   summary.append(empty);
   return;
  }
  summary.append(demographicChart(seedCohorts(settings.population,settings.weights,settings.ageBias)));
  const supplies=document.createElement('section'),heading=document.createElement('h3'),list=document.createElement('dl');
  supplies.className='setup-group setup-supplies';
  heading.textContent='Starting stock';
  const goods=startingSupplies(settings);
  for(const [id,amount] of Object.entries(goods))addReadout(list,goodName(id),formatScaledQuantity(id,amount));
  addReadout(list,'Food provisions',(settings.population*settings.foodDays).toLocaleString()+' rations');
  supplies.append(heading,list);
  summary.append(supplies);
  try{validateStartingSupplies(settings);}
  catch(error){$('setup-error').textContent=error.message;}
 }
 hydrology(){
  return {version:defaultHydrology.version,enabled:$('setup-lakes-enabled').checked,
   abundance:$('setup-lakes-abundance').valueAsNumber,size:$('setup-lakes-size').value,
   seed:$('setup-lakes-seed').value.trim()};
 }
 placement(radius){
  return $('setup-fixed-land').checked?placementFor(this.bounds,this.importedRadius,radius):null;
 }
 metrics(){
  const radius=Number($('setup-radius').value),list=$('setup-metrics');
  list.replaceChildren();
  $('setup-fit-note').textContent='Smallest non-clipping radius: '+fmt(Math.ceil(this.fitRadius*100)/100)+' km (includes polar ocean buffers; outer ocean margins compress if necessary).';
  $('setup-polar-note').hidden=!$('setup-fixed-land').checked;
  $('setup-error').textContent='';
  $('setup-next').disabled=true;
  try{
   if(!validRadius(radius))throw Error('Enter a radius between 10 and 10,000,000 km.');
   const p=this.placement(radius);
   const land=landSolidAngle(this.record.surface.cellData,p),d=dimensions(radius);
   this.base=this.makeBase(this.record.surface,p);
   this.draw();
   $('setup-preview-status').textContent='';
   for(const [name,value] of [['Land / planet surface',(land/(4*Math.PI)*100).toLocaleString(undefined,{maximumFractionDigits:4})+'%'],['Diameter',fmt(d.diameter)+' km'],['Circumference',fmt(d.circumference)+' km'],['Planet surface',fmt(d.area)+' km²'],['Mapped land area',fmt(land*radius**2)+' km²'],['Earth radius',fmt(radius/6371*100)+'%']])
    addReadout(list,name,value);
   $('setup-next').disabled=false;
  }catch(error){
   $('setup-error').textContent=error.message;
   this.base=this.makeBase(this.record.surface,null);this.draw();
   $('setup-preview-status').textContent='Original map shown until a valid radius is selected.';
  }
 }
 options(){return RESOURCES.filter(r=>r.kind===(this.step===3?'wild':'deposit'));}
 stage(){return this.step===3?this.rules.ecosystem.profile:this.rules;}
 modifiers(){return this.step===3?this.rules.ecosystem:this.rules;}
 profile(){return this.stage().overrides[$('setup-resource').value]??this.stage().world;}
 selected(){return RESOURCES.find(r=>r.id===$('setup-resource').value);}
 refreshRules(){
  const {group,id,name,color}=this.selected(),eco=this.rules.ecosystem;
  const badge=$('setup-preview-resource');
  badge.textContent=name;
  badge.style.setProperty('--preview-resource-color',color);
  $('setup-guarantee').checked=eco.guarantee;
  $('setup-isolation').value=eco.isolation;
  $('setup-diversity').value=eco.diversity;
  $('setup-isolation-value').value=eco.isolation+'%';
  $('setup-diversity-value').value=eco.diversity+'%';
  $('setup-global').value=this.modifiers().abundance??100;
  $('global-value').value=$('setup-global').value+'%';
  $('setup-category').value=this.modifiers().categories[group]??100;
  $('category-label').textContent=group+' abundance';
  $('setup-category-value').value=$('setup-category').value+'%';
  const custom=Object.hasOwn(this.stage().overrides,$('setup-resource').value);
  $('setup-override').checked=custom;
  $('setup-scope').textContent=custom?'Selected resource rules':'Stage defaults';
  $('setup-layout').textContent='Stage distribution seed: '+this.stage().layout+' · Selected: '+(this.modifiers().offsets[id]??0);
  for(const {key,input,output} of this.controls){input.value=this.profile()[key];output.value=input.value+'%';}
 }
 makeBase(surface,placement){
  const {width,height}= $('setup-map'),pixels=new Uint8ClampedArray(width*height*4);
  surface=resampleSurface(surface,placement,width,height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const i=(y*width+x)*4,j=(Math.floor((y+.5)*surface.height/height)*surface.width+Math.floor((x+.5)*surface.width/width))*4;
   const land=surface.data[j+2]===1,c=land?(palette[surface.data[j+1]]??palette[4]):surface.data[j+2]===2?[69,105,125]:palette[0];
   const shade=land ? .72+surface.data[j]/180 : 1;
   for(let k=0;k<3;k++)pixels[i+k]=c[k]*shade;pixels[i+3]=255;
  }
  return pixels;
 }
 draw(field=null,id=null,lines=[],lakes=[]){
  const canvas=$('setup-map'),{width,height}=canvas,pixels=new Uint8ClampedArray(this.base);
  if(field){
   const color=RESOURCES.find(r=>r.id===id).color;
   const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
   for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4,fx=Math.floor((x+.5)*W/width),fy=Math.floor((y+.5)*H/height);
    const a=Math.min(1,field[fy*W+fx]/255*1.6),gray=.25*pixels[i]+.55*pixels[i+1]+.2*pixels[i+2];
    for(let k=0;k<3;k++)pixels[i+k]=gray*(1-a)+rgb[k]*a;
   }
  }
  const ctx=canvas.getContext('2d');
  ctx.putImageData(new ImageData(pixels,width,height),0,0);
  if(!id)return;
  const point=([lon,lat])=>[(lon+180)/360*width,(90-lat)/180*height];
  ctx.strokeStyle=ctx.fillStyle=RESOURCES.find(r=>r.id===id).color;
  for(const [a,b,value] of lines){
   ctx.globalAlpha=Math.max(.25,value);
   for(const shift of [-width,0,width]){
    const [x,y]=point(a),[ex,ey]=point(b);
    ctx.beginPath();ctx.moveTo(x+shift,y);ctx.lineTo(ex+shift,ey);ctx.stroke();
   }
  }
  for(const [lon,lat,value] of lakes){
   ctx.globalAlpha=Math.max(.3,value);
   const [x,y]=point([lon,lat]);
   ctx.fillRect(x-1,y-1,2,2);
  }
  ctx.globalAlpha=1;
 }
 schedule(){
  if(this.step===1||this.step===4)return;
  clearTimeout(this.timer);
  const sequence=this.sequence=(this.sequence??0)+1;
  $('setup-preview-status').textContent='Updating preview…';
  this.timer=setTimeout(()=>this.request(sequence),250);
 }
 request(sequence){
  if(sequence!==this.sequence||!this.record||this.step===1||this.step===4)return;
  if(!this.worker){
   const worker=this.worker=new Worker(new URL('./setup-preview-worker.js',import.meta.url),{type:'module'});
   worker.onmessage=({data})=>{
    if(worker!==this.worker||data.sequence!==this.sequence||this.step===1||this.step===4)return;
    if(data.error){$('setup-preview-status').textContent=data.error;return;}
    this.draw(data.field,data.id,data.lines,data.lakes);
    $('setup-preview-status').textContent=RESOURCES.find(r=>r.id===data.id).name+' · '+fmt(data.coverage)+'% of planet samples show notable potential (area-weighted).'+(data.lines.length||data.lakes.length?' Narrow waterways are drawn separately.':'');
   };
   worker.onerror=()=>{if(worker===this.worker){worker.terminate();this.worker=null;$('setup-preview-status').textContent='Preview unavailable. Settings can still be saved.';}};
   const {width,height,data,temperature,name,source,planet,riverModel,cellData,notes}=this.record.surface;
   worker.postMessage({surface:{width,height,data,temperature,name,source,planet,riverModel,cellData,notes}});
  }
  this.worker.postMessage({sequence,hydrology:this.hydrology(),id:$('setup-resource').value,radius:Number($('setup-radius').value),placement:this.placement(Number($('setup-radius').value)),generation:{resources:RESOURCE_GENERATION_VERSION,rules:this.rules}});
 }
}
