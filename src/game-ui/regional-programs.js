import {regionalLimits,regionalPrograms} from '../definitions/regional-programs.js';
import {recipeMaterials} from '../definitions/production.js';
import {roadLevels} from '../definitions/exchange.js';
import {economicIndex} from '../simulation/economy.js';
import {regionalAuthorityBlocker} from '../simulation/development.js';
import {industrialOptions,regionalIndustryPlan,regionalIndustryReport} from '../simulation/regional-industry.js';
import {regionalRoadOptions,regionalWorksPlan,regionalWorksReport} from '../simulation/regional-works.js';
import {primaryGood} from '../simulation/production-orders.js';
import {addQuantity,formatQuantity,measurement} from '../simulation/quantity.js';
import {catalogueLink,catalogueMaterials,illustratedLabel} from './catalogue.js';
import {element,progress} from './ui.js';
import {governmentProgramStatus} from './government-program-status.js';

// Keep compatible choices and their real catalogue tooltips together, with
// one requirement per line instead of long repeated lists at narrow widths.
function compactMaterials(materials,heading){
 const list=element('div',null,'civic-project-cost civic-material-list');
 if(heading)list.append(element('small',heading));
 const compact=({goods,amount,label,alternative})=>({goods,amount,
  ...(goods.length>1?{label:label??'Compatible materials'}:{}),
  ...(alternative?{alternative:compact(alternative)}:{})});
 for(const material of materials)list.append(catalogueMaterials([compact(material)]));
 return list;
}
function combinedAllocation(commitment){
 const totals=new Map();
 for(const {id,amount} of commitment)totals.set(id,addQuantity(id,totals.get(id)??0,amount));
 return [...totals].map(([id,amount])=>({goods:[id],amount}));
}

export function programProgress(host,label,value,target){
 const bar=progress(label);
 bar.max=Math.max(1,target||0);bar.value=Math.min(bar.max,Math.max(0,value||0));
 bar.classList.add('civic-program-progress');bar.dataset.covered=String(value>=target);
 host.append(bar);return bar;
}
export function programNotice(view,draft){
 if(draft.notice)view.note(draft.notice,'civic-warning civic-review-notice');
}
export function reviewProgramConsent(app,draft,options,plan,refresh){
 const fresh=plan(app.state,app.record.world,options);
 if(fresh.token===options.token&&!fresh.blocker)return true;
 draft.preview=fresh;draft.notice='Conditions changed. Review the updated proposal and authorize again.';refresh();return false;
}
export function programSection(id,{app,context,refresh,content,keyNode}){
 const definition=regionalPrograms[id],program=app.state.regionalPrograms?.[id];
 const blocker=regionalAuthorityBlocker(app.state,id);
 const shell=keyNode(element('details',null,'civic-program'),'regional-'+id);
 shell.open=context.openRegionalProgram===id;
 const summary=element('summary'),heading=element('span',null,'civic-program-heading');
 const projection=governmentProgramStatus(app.state,app.record.world,id);
 const status=projection?({'needs-attention':'Needs attention','operating':'Operating','covered':'Covered','fulfilled':'Fulfilled','waiting':'Waiting','paused':'Paused','awaiting-authority':'Awaiting authority'}[projection.status]??projection.status):blocker?'Locked':'Available';
 const label=element('span',status,'civic-development-status');label.dataset.status=status;
 if(projection)label.dataset.authorization=projection.authorization;
 heading.append(illustratedLabel(definition.icon,definition.name),label);
 summary.append(heading);shell.append(summary);content.append(shell);
 shell.ontoggle=event=>{
  const open=event.currentTarget.open;
  if(open===(context.openRegionalProgram===id))return;
  context.openRegionalProgram=open?id:null;
  refresh();
 };
 if(!shell.open)return null;
 const panel=element('div',null,'civic-program-body');
 panel.dataset.program=id;shell.append(panel);
 return panel;
}

export function renderIndustryProgram({app,own,context,refresh,ui,content,keyNode}){
 const id='industry',state=app.state,world=app.record.world;
 const host=programSection(id,{app,context,refresh,content,keyNode});
 if(!host)return;
 const view=ui(host);
 const active=regionalIndustryReport(state,world);
 const blocker=active?.blocker??regionalAuthorityBlocker(state,id);
 const draft=context.regionalIndustry;
 const projection=governmentProgramStatus(state,world,id);
 const dispatch=(action,options={})=>{
  if(action==='authorize'&&!reviewProgramConsent(app,draft,options,(state,world,arg)=>regionalIndustryPlan(state,world,arg.scope),refresh))return;
  if(app.economic({type:'regional-program',id,action,...options})!==true)return;
  draft.notice='';draft.preview=null;refresh();
 };
 const objectives=(town,recipe)=>()=>{
  if(app.api.layout.openPage('national-economy')===false)return;
  app.refreshNationalPlanning();
  app.nationalPlanning.focusObjectives(town.id,primaryGood(recipe));
 };
 const inspect=(town,site,recipe)=>()=>{
  if(app.api.layout.openPage('industry')===false)return;
  app.industry.focusRecipe(app.state,world.radius,town.id,recipe.id,site.id);
 };
 const line=(town,key)=>{
  const row=keyNode(element('div',null,'civic-direction-row civic-program-entry'),key+':'+town.id);
  row.append(element('h4',town.name));host.append(row);
  return row;
 };
 if(active){
  view.note(active.program.paused?'Paused · funded batches can finish':projection?.label??blocker??'Authorized',
   active.program.paused||blocker?'civic-warning':'civic-copy');
  for(const {town,site,recipe,order,quote,policy} of active.rows){
   const row=line(town,'industrial-status'),item=ui(row),good=primaryGood(recipe);
   row.append(catalogueLink(recipe.id,null,'recipe'));
   const status=projection?.rows.find(entry=>entry.townId===town.id);
   if(status)item.note(status.label+' · '+status.detail,'civic-program-status');
   if(order){
    item.note(formatQuantity(good,quote.stock)+' / '+formatQuantity(good,order.target)+' on hand · '+quote.status+
     ' · '+quote.workers+' / '+policy.workers+' approved workers');
    programProgress(row,'Stock target',quote.stock,order.target);
    if(quote.missing.length)row.append(compactMaterials(quote.missing,'Unmet material requirements'));
    item.actions().addControl('industrial-workshop:'+site.id,'Inspect production order',inspect(town,site,recipe));
   }else item.note('The workshop has no program order.','civic-warning');
   item.actions().addControl('industrial-target:'+town.id,'Inspect stock objective',objectives(town,recipe));
  }
  const actions=view.actions();
  actions.addControl('industrial-pause',active.program.paused?'Resume program':'Pause program',()=>dispatch(active.program.paused?'resume':'pause'),active.program.paused&&Boolean(blocker));
  actions.addControl('industrial-revoke','Revoke program',()=>dispatch('revoke'));
  return;
 }
 if(blocker){view.note(blocker,'civic-warning');return;}
 view.note('Commission a staffed workshop against a local stock target. An export buffer adds surplus that approved routes can collect.');
 const eligible=own.map(town=>({town,options:industrialOptions(state,town)})).filter(row=>row.options.length);
 if(!eligible.length){view.note('Staff an idle workshop with a learned manufacturing recipe.','civic-warning');return;}
 for(const {town,options} of eligible){
  const row=line(town,'industrial-scope'),selected=draft.scope.get(town.id);
  const label=element('label','Workshop recipe','civic-picker'),select=element('select');
  select.append(new Option('No commission',''));
  for(const {site,recipe} of options)select.append(new Option(site.name+' · '+recipe.name,JSON.stringify([site.id,recipe.id])));
  select.value=selected?JSON.stringify([selected.siteId,selected.recipeId]):'';
  select.disabled=!selected&&draft.scope.size>=regionalLimits.towns;
  select.onchange=event=>{
   const value=event.currentTarget.value;
   if(value){
    const [siteId,recipeId]=JSON.parse(value);
    draft.scope.set(town.id,{townId:town.id,siteId,recipeId,workers:app.state.assignments[siteId].workers,carriers:0,keepFree:0,exportBuffer:0});
   }else draft.scope.delete(town.id);
   draft.notice='';draft.preview=null;refresh();
  };
  label.append(select);row.append(label);
  const option=options.find(({site,recipe})=>selected?.siteId===site.id&&selected.recipeId===recipe.id);
  if(option){
   const good=primaryGood(option.recipe);
   ui(row).note((option.target?formatQuantity(good,option.target)+' target':'No stock target')+' · up to '+selected.workers+' existing workers');
   const {unit,precision}=measurement(good),label=element('label','Export buffer ('+unit+')','civic-picker');
   const input=element('input');input.type='number';input.min=0;input.step=10**-precision;input.value=selected.exportBuffer;
   input.onchange=event=>{selected.exportBuffer=Number(event.currentTarget.value);draft.notice='';draft.preview=null;refresh();};
   label.append(input);row.append(label);
   ui(row).actions().addControl('industrial-objective:'+town.id,'Set stock objective',objectives(town,option.recipe));
  }
 }
 const scope=[...draft.scope.values()];
 view.actions().addControl('industrial-preview','Review Industrial Development plan',()=>{
  draft.notice='';draft.preview=regionalIndustryPlan(app.state,app.record.world,scope);refresh();
 },!scope.length);
 programNotice(view,draft);
 if(!draft.preview)return;
 const {rows,blocker:quoteBlocker,token}=draft.preview;
 if(quoteBlocker)view.note(quoteBlocker,'civic-warning');
 for(const {town,recipe,stock,good,quote,order,policy,reserve,blocker:issue} of rows){
  const row=line(town,'industrial-proposal'),item=ui(row);
  if(recipe)row.append(catalogueLink(recipe.id,null,'recipe'));
  if(issue){item.note(issue,'civic-warning');continue;}
  item.note(formatQuantity(good,stock)+' / '+formatQuantity(good,order.target)+' on hand · '+quote.status+
   (quote.expectedDays?' · '+quote.expectedDays+' days per batch':''));
  programProgress(row,'Stock target',stock,order.target);
  if(policy.exportBuffer)item.note(formatQuantity(good,reserve)+' protected locally · '+formatQuantity(good,policy.exportBuffer)+' for export');
  const materials=quote.missing.length?quote.missing:quote.materials.length?
   combinedAllocation(quote.materials):recipeMaterials(recipe);
  row.append(compactMaterials(materials,quote.missing.length?'Unmet material requirements':'Estimated material requirements'));
 }
 if(!quoteBlocker&&rows.length&&!rows.some(row=>row.blocker))view.actions().addControl('industrial-authorize','Authorize Industrial Development',
  ()=>dispatch('authorize',{scope,token}),false,true);
}

export function renderWorksProgram({app,own,context,refresh,ui,content,keyNode}){
 const id='works',state=app.state,world=app.record.world;
 const host=programSection(id,{app,context,refresh,content,keyNode});
 if(!host)return;
 const view=ui(host),draft=context.regionalWorks,active=regionalWorksReport(state,world);
 const blocker=active?.blocker??regionalAuthorityBlocker(state,id);
 const projection=governmentProgramStatus(state,world,id);
 const dispatch=(action,options={})=>{
  if(action==='authorize'&&!reviewProgramConsent(app,draft,options,(state,world,arg)=>regionalWorksPlan(state,world,arg.scope),refresh))return;
  if(app.economic({type:'regional-program',id,action,...options})!==true)return;
  draft.notice='';draft.preview=null;refresh();
 };
 const line=(town,key)=>{
  const row=keyNode(element('div',null,'civic-direction-row civic-program-entry'),key+':'+town.id);
  row.append(element('h4',town.name));host.append(row);
  return row;
 };
 const draw=(row,key)=>{
  const {town,site,policy,quote,status,workers,progress,hours,issue}=row;
  const node=line(town,key),item=ui(node),shelter=policy.kind==='housing';
  node.classList.add('civic-project-summary');
  if(shelter)item.note(town.housing+' / '+policy.target+' shelter places');
  else if(policy.kind==='road'){
   const destination=own.find(town=>town.id===policy.destinationId);
   item.note(roadLevels[policy.level-1].name+' toward '+(destination?.name??'former settlement'));
  }
  else if(site)node.append(catalogueLink(site.definitionId,null,'place'));
  item.note(issue??status+(progress!==undefined?' · '+progress+' / '+hours+' labour-hours':''),issue||status.startsWith('Waiting')?'civic-warning':'civic-copy');
  if(active){const state=projection?.rows.find(entry=>entry.townId===town.id);if(state)item.note(state.label+' · '+state.detail,'civic-program-status');}
  if(progress!==undefined&&hours)programProgress(node,'Project labour-hours',progress,hours);
  if(quote){
   item.note(quote.hours+' labour-hours per project · '+workers+' / '+policy.workers+' builders · '+policy.keepFree+' workers kept free');
   const materials=quote.missing?.length?quote.materials:quote.commitment?.length?
    combinedAllocation(quote.commitment):quote.materials;
   node.append(compactMaterials(materials,quote.missing?.length?'Total project material requirements':'Estimated materials per project'));
  }
  if(shelter||site)item.actions().addControl('works-site:'+town.id,'Inspect '+(shelter?'housing':'plan'),()=>{
   if(shelter)app.api.selectSettlement(town,'housing');else app.api.selectFacility(site);
  });
  if(row.route)item.actions().addControl('works-road:'+town.id,'Inspect corridor',()=>{
   app.api.layout.openPage('logistics');app.refreshLogistics();app.logistics.focusRoute(row.route.id);
  });
  if(active&&quote?.demand?.length)item.actions().addControl('works-supply:'+town.id,'Find material supply',()=>{
   if(app.api.layout.openPage('national-economy')===false)return;
   app.refreshNationalPlanning();app.nationalPlanning.focusSupply(town.id);
  });
 };
 if(active){
  view.note(active.program.paused?'Paused · queued projects may finish':projection?.label??blocker??'Authorized',
   active.program.paused||blocker?'civic-warning':'civic-copy');
  for(const row of active.rows)draw(row,'works-status');
  const actions=view.actions();
  actions.addControl('works-pause',active.program.paused?'Resume program':'Pause program',()=>dispatch(active.program.paused?'resume':'pause'),active.program.paused&&Boolean(blocker));
  actions.addControl('works-revoke','Revoke program',()=>dispatch('revoke'));
  return;
 }
 if(blocker){view.note(blocker,'civic-warning');return;}
 view.note('Select a placed plan, road upgrade or shelter goal. Builders and materials come from local stores and workforce.');
 const {bySettlement}=economicIndex(state);
 for(const town of own.filter(town=>!town.placementWarning)){
  const row=line(town,'works-scope'),selected=draft.scope.get(town.id);
  const label=element('label','Project','civic-picker'),select=element('select');
  select.setAttribute('aria-label','Project for '+town.name);
  select.append(new Option('No project',''),new Option('Shelter target','housing'));
  for(const site of bySettlement.get(town.id)??[]){
   if(!site.placementWarning&&site.construction?.phase==='plan')select.append(new Option(site.name,site.id));
  }
  for(const {route,level} of regionalRoadOptions(state,town.id)){
   const destination=own.find(town=>town.id===route.destinationId);
   select.append(new Option(roadLevels[level-1].name+' toward '+destination?.name,'road:'+level+':'+route.id));
  }
  select.value=selected?.kind==='road'?'road:'+selected.level+':'+selected.routeId:selected?.kind==='housing'?'housing':selected?.siteId??'';
  select.disabled=!selected&&draft.scope.size>=regionalLimits.towns;
  select.onchange=event=>{
   const value=event.currentTarget.value;
   if(value){
    const base={townId:town.id,workers:2,keepFree:4,carriers:0};
    if(value.startsWith('road:')){
     const [,level,routeId]=value.split(':');
     draft.scope.set(town.id,{...base,kind:'road',routeId,level:Number(level)});
    }else if(value==='housing')draft.scope.set(town.id,{...base,kind:'housing',target:town.housing+12});
    else draft.scope.set(town.id,{...base,kind:'site',siteId:value});
   }
   else draft.scope.delete(town.id);
   draft.notice='';draft.preview=null;refresh();
  };
  label.append(select);row.append(label);
  if(!selected)continue;
  const fields=[['workers','Builder cap',1,4],['keepFree','Workers kept free',0,regionalLimits.keepFree]];
  if(selected.kind==='housing')fields.unshift(['target','Shelter places',town.housing+1,town.housing+120]);
  for(const [key,name,minimum,maximum] of fields){
   const label=element('label',name,'civic-picker'),input=element('input');
   input.type='number';input.min=minimum;input.max=maximum;input.value=selected[key];
   input.setAttribute('aria-label',town.name+' '+name.toLowerCase());
   input.onchange=event=>{
    selected[key]=Math.min(maximum,Math.max(minimum,Math.trunc(Number(event.currentTarget.value))));draft.notice='';draft.preview=null;refresh();
   };
   label.append(input);row.append(label);
  }
 }
 const scope=[...draft.scope.values()];
 view.actions().addControl('works-preview','Review Public Works plan',()=>{
  draft.notice='';draft.preview=regionalWorksPlan(app.state,app.record.world,scope);refresh();
 },!scope.length);
 programNotice(view,draft);
 if(!draft.preview)return;
 const {rows,blocker:quoteBlocker,token}=draft.preview;
 if(quoteBlocker)view.note(quoteBlocker,'civic-warning');
 for(const row of rows)draw(row,'works-proposal');
 if(!quoteBlocker&&rows.length&&!rows.some(row=>row.issue))view.actions().addControl('works-authorize','Authorize Public Works',
  ()=>dispatch('authorize',{scope,token}),false,true);
}
