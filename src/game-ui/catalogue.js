import {geographicDefinitions} from '../definitions/geographic.js';
import {extractionRecipes} from '../definitions/extraction.js';
import {futureTechnologies,inheritedKnowledge,scenarios} from '../definitions/scenarios.js';
import {isPlayerResource,registry} from '../resources/registry.js';
import {storageProfiles} from '../simulation/inventory.js';
import {button,element,stats} from './ui.js';
import {contentIcon,mapIconManifest} from './content-icons.js';

const categories=['Items and goods','Geology and resources','Flora and fauna','Buildings and worksites',
 'Infrastructure','Technologies and knowledge','Production recipes','Starting scenarios'];
const text=value=>value.toLocaleString(undefined,{maximumSignificantDigits:5});
const pretty=id=>id?.replaceAll('-',' ');
const key=(type,id)=>type+'/'+id;
const entries=new Map();
function add(type,category,definition,extra={}){
 const entry={type,key:key(type,definition.id),category:categories[category],definition,...extra};
 entries.set(entry.key,entry);
}
for(const def of registry.definitions.values()){
 if(!isPlayerResource(def.id))continue;
 const natural=['wild','deposit'].includes(def.kind);
 add(natural?'natural':'good',natural?def.kind==='wild'?2:1:0,def);
}
for(const def of geographicDefinitions.values())add('place',def.category==='infrastructure'?4:3,def);
for(const def of inheritedKnowledge.values())add('knowledge',5,def);
for(const def of futureTechnologies.values())add('knowledge',5,def,{future:true});
for(const def of scenarios.values())add('scenario',7,def);
const activeRecipes=[...extractionRecipes.values()].flatMap(recipes=>[...recipes.values()]);
for(const def of registry.recipes.values())add('recipe',6,def);
for(const def of activeRecipes)add('recipe',6,def,{active:true});

export function catalogueEntries(){
 return entries;
}
export function catalogueKey(id){
 return entries.has(key('good',id))?key('good',id):entries.has(key('natural',id))?key('natural',id):key('place',id);
}

let openEntry;
export function catalogueLink(id,label,type){
 const ref=type?key(type,id):catalogueKey(id);
 return button(label,()=>openEntry?.(ref),'entity-action catalogue-link');
}
export function illustratedLabel(id,label){
 const def=entries.get(catalogueKey(id))?.definition??{id};
 const title=element('span',undefined,'illustrated-label');
 title.append(contentIcon(def,{item:!def.category}),document.createTextNode(label??def.name??pretty(id)));
 return title;
}

function creditsPanel(root){
 const details=element('details',undefined,'catalogue-credits');
 details.append(element('summary','Icon credits'));
 details.ontoggle=async()=>{
  if(!details.open||details.childElementCount>1)return;
  const manifest=await mapIconManifest();
  if(details.childElementCount>1)return;
  const list=element('ul');
  for(const {title,author,source} of Object.values(manifest?.icons??{})){
   const item=element('li'),link=element('a',title);
   link.href=source;item.append(link,' by '+author);list.append(item);
  }
  const notes=element('a','Full Game-icons attribution and license');
  notes.href='./assets/icons/map-nodes/CREDITS.md';
  details.append(notes,list);
 };
 root.append(details);
}

export class Catalogue {
 constructor(root,open,world){
  this.root=root;this.open=open;this.world=world;
  const controls=element('div',undefined,'inventory-filters');
  this.search=element('input');
  this.search.type='search';
  this.search.placeholder='Search the World Catalogue';
  this.search.setAttribute('aria-label','Search the World Catalogue');
  this.category=element('select');
  this.category.setAttribute('aria-label','Catalogue category');
  this.category.append(new Option('All categories',''),...categories.map(name=>new Option(name,name)));
  controls.append(this.search,this.category);
  this.list=element('ul',undefined,'catalogue-results');
  this.count=element('span');
  this.count.setAttribute('aria-live','polite');
  this.previous=button('Previous',()=>{this.page--;this.results();});
  this.next=button('Next',()=>{this.page++;this.results();});
  const paging=element('div',undefined,'geographic-actions');
  paging.append(this.previous,this.count,this.next);
  this.detail=element('article',undefined,'catalogue-detail');
  this.back=button('Back to results',()=>{
   this.resetView();
   (this.list.querySelector('[aria-current="true"]')??this.search).focus();
  },'entity-action');
  this.browse=element('section',undefined,'catalogue-browse');
  this.browse.append(controls,this.list,paging);
  root.append(this.browse,this.back,this.detail);
  creditsPanel(root);
  this.search.oninput=this.category.onchange=()=>{this.page=0;this.results();};
  this.page=0;
  openEntry=ref=>{
   this.open();
   this.show(ref,true);
  };
  this.resetView();
 }

 resetView(){
  this.detail.hidden=this.back.hidden=true;
  this.browse.hidden=false;
  this.results();
 }

 results(){
  const query=this.search.value.toLowerCase().trim();
  const matches=[...entries.values()].filter(({category,definition:def})=>
   (!this.category.value||category===this.category.value)&&
   [def.id,def.name,def.description,def.group,category,...def.tags??[]].some(value=>value?.toLowerCase().includes(query)))
   .sort((a,b)=>(a.definition.name??a.definition.id).localeCompare(b.definition.name??b.definition.id));
  const start=this.page*22;
  this.list.replaceChildren(...matches.slice(start,start+22).map(entry=>{
   const item=element('li'),def=entry.definition;
   const control=button(null,()=>this.show(entry.key,true),'catalogue-entry');
   if(entry.key===this.selected)control.setAttribute('aria-current','true');
   control.append(contentIcon(def),element('span',def.name??pretty(def.id)),element('small',entry.category));
   item.append(control);
   return item;
  }));
  this.count.textContent=matches.length?(start+1)+'–'+Math.min(start+22,matches.length)+' of '+matches.length:'No catalogue entries match';
  this.previous.disabled=!this.page;
  this.next.disabled=start+22>=matches.length;
  this.previous.hidden=this.next.hidden=matches.length<=22;
 }

 show(ref,focus=false){
  const entry=entries.get(ref);
  if(!entry){this.resetView();return;}
  this.selected=ref;
  const {definition:def,type}=entry;
  this.browse.hidden=true;
  this.detail.hidden=this.back.hidden=false;
  const head=element('h2');
  head.tabIndex=-1;
  head.append(contentIcon(def),document.createTextNode(def.name??pretty(def.id)));
  const list=element('dl',undefined,'catalogue-facts');
  const rows=[['Category',entry.category]];
  const related=[];
  const add=(id,label,kind)=>related.push(catalogueLink(id,label,kind));
  const {available,nation}=this.world();
  if(def.tags?.length)rows.push(['Tags',def.tags.join(', ')]);
  if(type==='natural'){
   const model=def.components.quantity,habitat=def.components.habitat;
   rows.push(['Current world',available.has(def.id)?'Enabled in world generation · local availability varies':'Unavailable with current world generation settings'],
    ['Resource measure',model?.unit??def.unit]);
   if(model)rows.push(['Reference density',text(model.density)+' '+model.unit+'/km²']);
   if(habitat)rows.push(['Habitat',habitat.medium],['Preferred temperature',habitat.temperature+' °C']);
   for(const recipe of activeRecipes.filter(row=>row.resourceId===def.id))add(recipe.id,recipe.name,'recipe');
  }
  if(type==='good'){
   const storage=def.components.storage;
   rows.push(['Inventory unit',def.unit],['Mass per unit',storage?text(storage.massKg)+' kg':'5 kg'],
    ['Bulk volume per unit',storage?text(storage.volumeM3)+' m³':'0.012 m³']);
   if(def.components.ancestor)add(def.components.ancestor,registry.definitions.get(def.components.ancestor).name);
   for(const recipe of activeRecipes.filter(row=>def.id in row.outputs))add(recipe.id,recipe.name,'recipe');
  }
  if(type==='place'){
   const recipes=extractionRecipes.get(def.id),knowledge=recipes?.values().next().value.knowledge;
   rows.push(['Functionality',def.upcoming?'Planned':def.technology?.length?'Technology-locked':recipes?'Working extraction site':
    def.category==='building'&&def.activation!=='immediate'?'Placement planning available':'Implemented']);
   if(def.capabilities.length)rows.push(['Capabilities',def.capabilities.join(', ')]);
   if(def.technology){
    rows.push(['Requirements',def.technology.map(id=>futureTechnologies.get(id)?.name??pretty(id)).join(', ')]);
    for(const id of def.technology)add(id,futureTechnologies.get(id)?.name??pretty(id),'knowledge');
   }
   if(knowledge)add(knowledge,pretty(knowledge),'knowledge');
   if(def.staffing)rows.push(['Staffing',def.staffing.required+' minimum · '+def.staffing.maximum+' maximum']);
   if(def.limits)rows.push(['Operating area',text(def.limits.maxAreaM2/1e6)+' km² maximum'],['Operating distance',text(def.limits.maxDistanceM/1000)+' km maximum']);
   const storage=storageProfiles[def.storageProfile??(def.category==='worksite'?'field':def.category==='settlement'?'settlement':'')];
   if(storage)rows.push(['Storage',text(storage.massKg)+' kg · '+text(storage.volumeM3)+' m³'+(storage.tags?' · '+storage.tags.join(', '):'')]);
   for(const recipe of recipes?.values()??[])add(recipe.id,recipe.name,'recipe');
  }
  if(type==='knowledge'){
   rows.push(['Progression',entry.future?'Defined for a future update':
    nation?.knowledge.includes(def.id)?'Inherited by your nation':'Inherited in the early tribe scenario'],
    ['Prerequisites',def.prerequisites.map(pretty).join(', ')||'None']);
   for(const id of def.prerequisites)add(id,futureTechnologies.get(id)?.name??inheritedKnowledge.get(id)?.name??pretty(id),'knowledge');
   for(const place of geographicDefinitions.values())if(place.technology?.includes(def.id))add(place.id,place.name,'place');
   for(const recipe of activeRecipes.filter(row=>row.knowledge===def.id))add(recipe.id,recipe.name,'recipe');
  }
  if(type==='scenario'){
   rows.push(['Functionality','Playable'],['Default population',def.defaults.population],
    ['Default food provisions',def.defaults.foodDays+' days'],['Default shelter',def.defaults.shelterPercent+'% of population']);
   for(const id of def.knowledge)add(id,pretty(id),'knowledge');
  }
  if(type==='recipe'){
   rows.push(['Functionality',entry.active?'Implemented for extraction':'Defined for future production']);
   if(entry.active){
    const resource=registry.definitions.get(def.resourceId);
    rows.push(['Natural input per harvest',text(def.lot)+' '+def.unit+' · '+resource.name],
     ['Base rate',text(def.rate)+' '+def.unit+' per worker day'],['Requirement',pretty(def.knowledge)]);
    add(resource.id,resource.name);
    add(def.site,geographicDefinitions.get(def.site).name);
    add(def.knowledge,pretty(def.knowledge),'knowledge');
   }else rows.push(['Inputs',this.amounts(def.inputs)]);
   rows.push(['Outputs',this.amounts(def.outputs)]);
   for(const id of [...Object.keys(def.inputs??{}),...Object.keys(def.outputs)])add(id,registry.definitions.get(id).name);
  }
  stats(list,rows);
  this.detail.replaceChildren(head);
  if(def.description&&def.description!==def.name)this.detail.append(element('p',def.description));
  this.detail.append(list);
  if(related.length){
   const links=element('div',undefined,'catalogue-related');
   links.append(...related);
   this.detail.append(element('h3','Related entries'),links);
  }
  if(focus)head.focus();
 }

 amounts(rows){
  return Object.entries(rows).map(([id,amount])=>{
   const good=registry.definitions.get(id);
   return text(amount)+' '+good.unit+' '+good.name;
  }).join(' · ');
 }
}
