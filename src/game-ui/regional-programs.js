import {regionalLimits,regionalPrograms} from '../definitions/regional-programs.js';
import {recipeMaterials} from '../definitions/production.js';
import {regionalAuthorityBlocker} from '../simulation/development.js';
import {industrialOptions,regionalIndustryPlan,regionalIndustryReport} from '../simulation/regional-industry.js';
import {primaryGood} from '../simulation/production-orders.js';
import {formatQuantity} from '../simulation/quantity.js';
import {catalogueLink,catalogueMaterials} from './catalogue.js';
import {element} from './ui.js';

export function renderIndustryProgram({app,own,context,refresh,ui,content,keyNode}){
 const id='industry',state=app.state,world=app.record.world;
 const host=keyNode(element('section',null,'civic-rank-promotion'),'regional-industry');
 host.append(element('h3',regionalPrograms[id].name));
 content.append(host);
 const view=ui(host);
 const active=regionalIndustryReport(state,world);
 const blocker=active?.blocker??regionalAuthorityBlocker(state,id);
 const draft=context.regionalIndustry;
 const dispatch=(action,options={})=>{
  if(app.economic({type:'regional-program',id,action,...options})!==true)return;
  draft.preview=null;refresh();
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
  const row=keyNode(element('div',null,'civic-direction-row'),key+':'+town.id);
  row.append(element('h4',town.name));host.append(row);
  return row;
 };
 if(active){
  view.note(active.program.paused?'Paused · funded batches can finish':blocker??'Active · maintains local stock objectives',
   active.program.paused||blocker?'civic-warning':'civic-copy');
  for(const {town,site,recipe,order,quote,policy} of active.rows){
   const row=line(town,'industrial-status'),item=ui(row),good=primaryGood(recipe);
   row.append(catalogueLink(recipe.id,null,'recipe'));
   if(order){
    item.note(formatQuantity(good,quote.stock)+' / '+formatQuantity(good,order.target)+' on hand · '+quote.status+
     ' · '+quote.workers+' / '+policy.workers+' approved workers');
    if(quote.missing.length)row.append(catalogueMaterials(quote.missing));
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
 view.note('Commission an idle, staffed workshop to maintain an existing settlement stock target.');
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
    draft.scope.set(town.id,{townId:town.id,siteId,recipeId,workers:app.state.assignments[siteId].workers,carriers:0,keepFree:0});
   }else draft.scope.delete(town.id);
   draft.preview=null;refresh();
  };
  label.append(select);row.append(label);
  const option=options.find(({site,recipe})=>selected?.siteId===site.id&&selected.recipeId===recipe.id);
  if(option){
   const good=primaryGood(option.recipe);
   ui(row).note((option.target?formatQuantity(good,option.target)+' target':'No stock target')+' · up to '+selected.workers+' existing workers');
   ui(row).actions().addControl('industrial-objective:'+town.id,'Set stock objective',objectives(town,option.recipe));
  }
 }
 const scope=[...draft.scope.values()];
 view.actions().addControl('industrial-preview','Review Industrial Development plan',()=>{
  draft.preview=regionalIndustryPlan(app.state,app.record.world,scope);refresh();
 },!scope.length);
 if(!draft.preview)return;
 const {rows,blocker:quoteBlocker,token}=draft.preview;
 if(quoteBlocker)view.note(quoteBlocker,'civic-warning');
 for(const {town,recipe,stock,good,quote,order,blocker:issue} of rows){
  const row=line(town,'industrial-proposal'),item=ui(row);
  if(recipe)row.append(catalogueLink(recipe.id,null,'recipe'));
  if(issue){item.note(issue,'civic-warning');continue;}
  item.note(formatQuantity(good,stock)+' / '+formatQuantity(good,order.target)+' on hand · '+quote.status+
   (quote.expectedDays?' · '+quote.expectedDays+' days per batch':''));
  row.append(catalogueMaterials(quote.materials.length?quote.materials.map(({id,amount})=>({goods:[id],amount})):recipeMaterials(recipe)));
  if(quote.missing.length)row.append(catalogueMaterials(quote.missing));
 }
 if(rows.length&&!rows.some(row=>row.blocker))view.actions().addControl('industrial-authorize','Authorize Industrial Development',
  ()=>dispatch('authorize',{scope,token}),false,true);
}
