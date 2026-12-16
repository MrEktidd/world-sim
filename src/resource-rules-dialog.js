import {changedResourceFields,defaultResourceRules,RESOURCE_GENERATION_VERSION,RULE_SLIDERS} from './resource-rules.js?v=0.1.77-r2';

const $=id=>document.getElementById(id);
const listNames=new Intl.ListFormat('en',{type:'conjunction'});

// Draft settings stay in the dialog until the user regenerates.
export class ResourceRulesDialog {
 constructor(resources,apply){
  this.dialog=$('resource-rules-dialog');
  this.confirmation=$('resource-rules-confirm');
  this.resource=$('resource-rules-target');
  this.override=$('resource-rules-override');
  this.mode=$('resource-rules-mode');
  this.previousButton=$('resource-rules-previous');
  this.world=this.sliders($('resource-rules-world'),'world',()=>this.draft.world);
  this.local=this.sliders($('resource-rules-local'),'local',()=>this.draft.overrides[this.resource.value]);
  const groups=new Map();
  for(const {id,name,group} of resources){
   if(!groups.has(group)){
    const options=document.createElement('optgroup');
    options.label=group;
    groups.set(group,options);
    this.resource.append(options);
   }
   groups.get(group).append(new Option(name,id));
  }
  this.resource.onchange=()=>this.refreshOverride();
  this.override.onchange=()=>{
   const id=this.resource.value;
   if(this.override.checked)this.draft.overrides[id]={...this.draft.world};
   else delete this.draft.overrides[id];
   this.markOverrides();
   this.refreshOverride();
  };
  $('resource-rules-defaults').onclick=()=>this.load(defaultResourceRules());
  this.previousButton.onclick=()=>this.load(this.previous);
  $('resource-rules-cancel').onclick=()=>this.close();
  $('resource-rules-confirm-back').onclick=()=>this.confirmation.close();
  const handleEscape=e=>{if(e.key==='Escape')e.stopPropagation();};
  this.dialog.onkeydown=handleEscape;
  this.confirmation.onkeydown=handleEscape;
  $('resource-rules-form').onsubmit=e=>{
   e.preventDefault();
   const clearPaint=this.mode.value==='replace';
   const currentLayout=this.start.rules?.layout??0;
   const layout=this.mode.value==='keep'?this.draft.layout:(currentLayout+1)>>>0;
   const generation={resources:RESOURCE_GENERATION_VERSION,rules:{...this.draft,layout}};
   const target=$('resource-rules-advanced').open?this.resource.value:null;
   const commit=()=>{
    if(apply(generation,target,clearPaint))this.previous=this.start.rules??defaultResourceRules();
    this.close();
   };
   const affected=changedResourceFields(resources,this.start,generation);
   if(!affected.length&&!clearPaint){commit();return;}
   let scope=affected.length+' resource types in this world';
   if(clearPaint||affected.length===resources.length)scope='all resource types in this world';
   else if(affected.length<=3)scope=listNames.format(affected.map(({name})=>name));
   $('resource-rules-confirm-scope').textContent='This will replace the current generated resource fields for '+scope+'.';
   $('resource-rules-confirm-kept').textContent=clearPaint
    ? 'This will delete all painted resource strokes in this world. Original Azgaar deposits will be kept.'
    : 'Painted resources and original Azgaar deposits will be kept.';
   $('resource-rules-confirm-title').textContent=clearPaint?'Clear paint and regenerate?':'Replace generated resources?';
   const confirm=$('resource-rules-confirm-apply');
   confirm.textContent=clearPaint?'Clear paint and regenerate':'Replace generated resources';
   confirm.onclick=commit;
   this.confirmation.showModal();
  };
 }
 sliders(container,scope,values){
  return RULE_SLIDERS.map(({key,label,min,max,hint})=>{
   const id='resource-rule-'+scope+'-'+key;
   const control=document.createElement('div');
   const title=document.createElement('label');
   title.htmlFor=id;
   title.textContent=label;
   const output=document.createElement('output');
   output.htmlFor=id;
   const slider=document.createElement('input');
   Object.assign(slider,{id,type:'range',min,max,step:1});
   const description=document.createElement('small');
   description.id=id+'-hint';
   description.textContent=hint;
   slider.setAttribute('aria-describedby',description.id);
   const showValue=()=>{
    output.value=slider.value+'%';
    slider.setAttribute('aria-valuetext',output.value);
   };
   slider.oninput=()=>{
    values()[key]=slider.valueAsNumber;
    showValue();
    if(scope==='world'&&!this.override.checked)this.refreshOverride();
   };
   control.append(title,output,slider,description);
   container.append(control);
   return profile=>{
    slider.value=profile[key];
    showValue();
   };
  });
 }
 load(rules){
  this.draft=structuredClone(rules);
  this.mode.value='keep';
  for(const update of this.world)update(this.draft.world);
  this.markOverrides();
  this.refreshOverride();
 }
 markOverrides(){
  let count=0;
  for(const option of this.resource.options){
   const custom=Object.hasOwn(this.draft.overrides,option.value);
   if(custom)count++;
   option.label=option.textContent+(custom?' (custom)':'');
  }
  $('resource-rules-count').textContent=count?count+(count===1?' override':' overrides'):'';
 }
 refreshOverride(){
  const id=this.resource.value;
  const custom=Object.hasOwn(this.draft.overrides,id);
  this.override.checked=custom;
  $('resource-rules-local').disabled=!custom;
  for(const update of this.local)update(custom?this.draft.overrides[id]:this.draft.world);
 }
 open(generation,selected,hasPaint){
  this.start=generation;
  this.resource.value=selected??'copper';
  if(!this.resource.value)this.resource.selectedIndex=0;
  this.mode.options.namedItem('resource-rules-replace').disabled=!hasPaint;
  $('resource-rules-advanced').open=false;
  this.previousButton.hidden=!this.previous;
  this.load(generation.rules??defaultResourceRules());
  this.dialog.showModal();
  $('resource-rules-settings').scrollTop=0;
 }
 close(){
  if(this.confirmation.open)this.confirmation.close();
  if(this.dialog.open)this.dialog.close();
 }
 clear(){
  this.close();
  this.previous=null;
 }
}
