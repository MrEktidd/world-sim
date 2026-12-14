import {defaultHydrology,validHydrology} from '../world/hydrology.js';
import {RESOURCES,W,H} from '../resource-model.js';
import {RULE_SLIDERS,ecosystemDefaults,defaultResourceRules,RESOURCE_GENERATION_VERSION,validResourceGeneration} from '../resource-rules.js';
import {dimensions,validRadius} from '../planet-model.js';
import {metadata} from '../projects/project-schema.js';
import {mappedBounds,minimumRadius,placementFor,landSolidAngle,resampleSurface} from '../world/world-placement.js';
export {landSolidAngle} from '../world/world-placement.js';

const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString(undefined,{maximumFractionDigits:1});
const palette=[[36,59,75],[190,155,95],[161,142,119],[163,160,90],[124,156,91],[74,128,75],[78,126,86],[48,106,72],[65,112,91],[79,105,89],[143,153,138],[213,224,228],[89,139,109]];

 export class CampaignSetup {
 constructor(){
  this.dialog=$('campaign-setup');
  for(const key of ['diversity','isolation','guarantee']){
   const input=$('setup-'+key);
   input.oninput=()=>{
    this.rules.ecosystem[key]=input.type==='checkbox'?input.checked:input.valueAsNumber;
    this.schedule();
   };
  }
  $('setup-global').oninput=()=>{
   this.rules.ecosystem.abundance=$('setup-global').valueAsNumber;
   this.refreshRules();this.schedule();
  };
  $('setup-category').oninput=()=>{
   this.rules.ecosystem.categories[this.selected().group]=$('setup-category').valueAsNumber;
   this.refreshRules();this.schedule();
  };
  $('setup-local').onclick=()=>{
   const {offsets}=this.rules.ecosystem,id=this.selected().id;
   offsets[id]=((offsets[id]??0)+1)>>>0;
   this.refreshRules();this.schedule();
  };
  this.controls=RULE_SLIDERS.map(({key,label,min,max,hint})=>{
   const row=document.createElement('label'),output=document.createElement('output'),input=document.createElement('input');
   input.type='range';input.min=min;input.max=max;input.step=1;input.id='setup-rule-'+key;input.title=hint;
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
  $('setup-resource').onchange=()=>{this.refreshRules();this.schedule();};
  $('setup-override').onchange=()=>{
   const id=$('setup-resource').value;
   if($('setup-override').checked)this.rules.overrides[id]={...this.rules.world};
   else delete this.rules.overrides[id];
   this.refreshRules();this.schedule();
  };
  const rollProfile=()=>Object.fromEntries(RULE_SLIDERS.map(({key,min,max})=>
   [key,min+Math.floor(Math.random()*(max-min+1))]));
  $('setup-randomize').onclick=()=>{
   this.rules.world=rollProfile();
   this.rules.overrides={};
   this.refreshRules();
   this.schedule();
  };
  $('setup-randomize-individual').onclick=()=>{
   this.rules.overrides=Object.fromEntries(RESOURCES.filter(r=>r.kind!=="legacy").map(({id})=>[id,rollProfile()]));
   this.refreshRules();
   this.schedule();
  };
  $('setup-reroll').onclick=()=>{this.rules.layout=(this.rules.layout+1)>>>0;this.refreshRules();this.schedule();};
  $('setup-defaults').onclick=()=>{this.rules={...defaultResourceRules(),ecosystem:ecosystemDefaults()};this.refreshRules();this.schedule();};
  $('setup-back').onclick=()=>this.show(this.step-1);
  $('setup-cancel').onclick=()=>this.finish(null);
  this.dialog.oncancel=e=>{e.preventDefault();this.finish(null);};
  $('setup-form').onsubmit=e=>{
   e.preventDefault();
   try{
    const radius=Number($('setup-radius').value);
    if(!validRadius(radius))throw Error('Enter a valid planetary radius.');
    const placement=this.placement(radius);
    const name=metadata($('campaign-name').value,this.record.project.description).name;
    if(this.step<3){this.show(this.step+1);return;}
    const generation={resources:RESOURCE_GENERATION_VERSION,rules:structuredClone(this.rules)};
    generation.rules.ecosystem.species??=Object.fromEntries(RESOURCES.filter(r=>r.kind==='wild').map(r=>[r.id,1]));
    if(!validResourceGeneration(generation))throw Error('Invalid resource rules.');
    const hydrology={version:defaultHydrology.version,enabled:$('setup-lakes-enabled').checked,
     abundance:$('setup-lakes-abundance').valueAsNumber,size:$('setup-lakes-size').value,
     seed:$('setup-lakes-seed').value.trim()};
    if(!validHydrology(hydrology))throw Error('Enter valid lake settings.');
    this.finish({name,radius,placement,keepCultures:$('keep-cultures').checked,generation,hydrology});
   }catch(error){$('setup-error').textContent=error.message;}
  };
 }
 refreshHydrologyControls(){
  const enabled=$('setup-lakes-enabled').checked;
  for(const id of ['setup-lakes-abundance','setup-lakes-size','setup-lakes-seed'])$(id).disabled=!enabled;
 }
 open(record){
  if(this.resolve)throw Error('A campaign setup is already open.');
  this.record=record;
  const {surface,edits,project}=record;
  this.importedRadius=surface.planet?.radiusKm??6371;
  this.bounds=mappedBounds(surface.cellData);
  this.fitRadius=minimumRadius(this.bounds,this.importedRadius);
  $('setup-fixed-land').checked=edits.planet.placement!==undefined?Boolean(edits.planet.placement):edits.planet.radius==null;
  this.step=1;
  this.rules=structuredClone(edits.generation.rules??defaultResourceRules());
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
  this.rules.ecosystem??=ecosystemDefaults();
  this.show(1);
  this.dialog.showModal();
  return new Promise(resolve=>{this.resolve=resolve;});
 }
 finish(value){
  clearTimeout(this.timer);this.sequence=(this.sequence??0)+1;
  this.worker?.terminate();this.worker=null;
  this.dialog.close();const resolve=this.resolve;
  this.resolve=null;this.record=null;this.base=null;resolve?.(value);
 }
 show(step){
  this.step=step;
  $('setup-step').textContent='Step '+step+' of 4 · World creation';
  $('setup-title').textContent=step===1?'Set your world scale':step===2?'Geological resources':'Ecosystems';
  $('setup-ecosystem').hidden=step!==3;
  const options=RESOURCES.filter(r=>r.kind===(step===3?'wild':'deposit'));
  $('setup-resource').replaceChildren(...options.map(r=>new Option(r.name,r.id)));
  this.refreshRules();
  $('setup-scale').hidden=step!==1;$('setup-resources').hidden=step===1;
  $('setup-back').hidden=step===1;
  $('setup-next').textContent=step===1?'Continue to resources':step===2?'Continue to ecosystems':'Continue to nation founding';
  $('setup-error').textContent='';
  $('setup-preview-title').textContent=step===1?'Imported geography':'Resource potential preview';
  $('setup-legend').textContent=step===1?'Land, inland water and ocean · equirectangular map':'Gray terrain · brighter resource color indicates richer potential.';
  $('setup-preview-status').textContent='';
  this.sequence=(this.sequence??0)+1;clearTimeout(this.timer);
  this.metrics();
  if(step>1&&!$('setup-next').disabled)this.schedule();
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
   for(const [name,value] of [['Diameter',fmt(d.diameter)+' km'],['Circumference',fmt(d.circumference)+' km'],['Planet surface',fmt(d.area)+' km²'],['Mapped land area',fmt(land*radius**2)+' km²'],['Land / planet surface',(land/(4*Math.PI)*100).toLocaleString(undefined,{maximumFractionDigits:4})+'%'],['Earth radius',fmt(radius/6371*100)+'%']]){
    const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=name;dd.textContent=value;list.append(dt,dd);
   }
   $('setup-next').disabled=false;
  }catch(error){
   $('setup-error').textContent=error.message;
   this.base=this.makeBase(this.record.surface,null);this.draw();
   $('setup-preview-status').textContent='Original map shown until a valid radius is selected.';
  }
 }
 profile(){return this.rules.overrides[$('setup-resource').value]??this.rules.world;}
 selected(){return RESOURCES.find(r=>r.id===$('setup-resource').value);}
 refreshRules(){
  const {group,id}=this.selected(),eco=this.rules.ecosystem;
  $('setup-guarantee').checked=eco.guarantee;
  $('setup-isolation').value=eco.isolation;
  $('setup-diversity').value=eco.diversity;
  $('setup-global').value=eco.abundance??100;
  $('global-value').value=$('setup-global').value+'%';
  $('setup-category').value=eco.categories[group]??100;
  $('category-label').textContent=group+' abundance · '+$('setup-category').value+'%';
  const custom=Object.hasOwn(this.rules.overrides,$('setup-resource').value);
  $('setup-override').checked=custom;
  $('setup-scope').textContent=custom?'Selected resource rules':'World defaults';
  $('setup-layout').textContent='Distribution seed offset: '+this.rules.layout+' · Selected: '+(eco.offsets[id]??0);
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
 draw(field=null,id=null){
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
  canvas.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
 }
 schedule(){
  if(this.step===1)return;
  clearTimeout(this.timer);
  const sequence=this.sequence=(this.sequence??0)+1;
  $('setup-preview-status').textContent='Updating preview…';
  this.timer=setTimeout(()=>this.request(sequence),250);
 }
 request(sequence){
  if(sequence!==this.sequence||!this.record||this.step===1)return;
  if(!this.worker){
   const worker=this.worker=new Worker(new URL('./setup-preview-worker.js?v=0.2.1',import.meta.url),{type:'module'});
   worker.onmessage=({data})=>{
    if(worker!==this.worker||data.sequence!==this.sequence||this.step===1)return;
    if(data.error){$('setup-preview-status').textContent=data.error;return;}
    this.draw(data.field,data.id);
    $('setup-preview-status').textContent=RESOURCES.find(r=>r.id===data.id).name+' · '+fmt(data.coverage)+'% of planet samples show notable potential (area-weighted).';
   };
   worker.onerror=()=>{if(worker===this.worker){worker.terminate();this.worker=null;$('setup-preview-status').textContent='Preview unavailable. Settings can still be saved.';}};
   const {width,height,data,temperature,name,source,planet,riverModel}=this.record.surface;
   worker.postMessage({surface:{width,height,data,temperature,name,source,planet,riverModel}});
  }
  this.worker.postMessage({sequence,id:$('setup-resource').value,radius:Number($('setup-radius').value),placement:this.placement(Number($('setup-radius').value)),generation:{resources:RESOURCE_GENERATION_VERSION,rules:this.rules}});
 }
}
