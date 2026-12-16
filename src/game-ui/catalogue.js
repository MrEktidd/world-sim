import {geographicDefinitions} from '../definitions/geographic.js';
import {extractionRecipes} from '../definitions/extraction.js';
import {futureTechnologies,inheritedKnowledge,scenarios} from '../definitions/scenarios.js';
import {isPlayerResource,registry} from '../resources/registry.js';
import {storageProfiles} from '../simulation/inventory.js';
import {button,element,stats} from './ui.js';
import {contentIcon,mapIconManifest} from './content-icons.js';

const categories=['Items and goods','Geology and resources','Flora and fauna','Buildings and worksites',
 'Infrastructure','Technologies and knowledge','Production recipes','Starting scenarios'];
const sections=[
 ['What goes into storage, meals, and production','items'],
 ['Minerals, deposits, and other natural materials','geology'],
 ['Plants, wildlife, and aquatic species','ecology'],
 ['Settlements, structures, and extraction sites','construction'],
 ['Routes and transport networks','infrastructure'],
 ['Starting knowledge and future discoveries','knowledge'],
 ['Harvest methods and material transformations','production'],
 ['Campaign premise and starting supplies','scenarios']
];
const sectionByName=new Map(categories.map((name,i)=>[name,sections[i]]));
const compare=(a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
const normal=value=>String(value??'').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[-_]/g,' ');
const text=value=>value.toLocaleString(undefined,{maximumSignificantDigits:5});
const pretty=id=>id?.replaceAll('-',' ');
const key=(type,id)=>type+'/'+id;
const entries=new Map();
function add(type,category,definition,extra={}){
 const {id,name,description,group,category:place,tags,capabilities,components}=definition;
 const heading=categories[category];
 const subgroup=type==='good'||type==='natural'?group??'Other':
  type==='place'?({building:'Buildings',worksite:'Worksites',settlement:'Settlements',infrastructure:'Transport'}[place]??'Other'):
  type==='knowledge'?extra.future?'Future technologies':'Inherited knowledge':
  type==='recipe'?extra.active?geographicDefinitions.get(definition.site)?.name??'Extraction':'Processing and crafting':
  'Playable scenarios';
 const search=normal([id,name??pretty(id),description,heading,subgroup,...tags??[],...capabilities??[],
  ...components?.food?.groups??[]].filter(Boolean).join(' '));
 const entry={type,key:key(type,id),category:heading,subgroup,definition,search,...extra};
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

function subhead(label,count,description){
 const line=element('span',undefined,'catalogue-tree-label');
 line.append(element('strong',label));
 if(description)line.append(element('span',description,'catalogue-section-description'));
 const total=element('span',count.toLocaleString(),'catalogue-branch-count');
 total.setAttribute('aria-label',count+' entries');
 return [line,total];
}

export class Catalogue {
 constructor(root,open,world){
  this.open=open;this.world=world;
  this.expanded=new Set();
  this.matchesExpanded=new Set();
  this.browse=element('section',undefined,'catalogue-browse');
  const intro=element('header',undefined,'catalogue-intro');
  const lead=element('div');
  lead.append(element('span','World reference','catalogue-kicker'),
   element('h2','The World Catalogue'),
   element('p','Browse your world’s resources, goods, and ways to build.'));
  const tally=element('div',undefined,'catalogue-tally');
  tally.append(element('strong',entries.size.toLocaleString()),element('span','Entries'));
  intro.append(lead,tally);
  const controls=element('div',undefined,'catalogue-controls');
  this.search=element('input');
  this.search.type='search';
  this.search.placeholder='Search entries…';
  this.search.setAttribute('aria-label','Search the World Catalogue');
  this.category=element('select');
  this.category.setAttribute('aria-label','Catalogue category');
  this.category.append(new Option('All categories',''),...categories.map(name=>new Option(name,name)));
  controls.append(this.search,this.category);
  const status=element('div',undefined,'catalogue-status');
  this.count=element('span');
  this.count.setAttribute('role','status');
  this.clear=button('Clear filters',()=>{
   this.search.value=this.category.value='';
   this.filterChanged();
   this.search.focus();
  },'catalogue-clear');
  status.append(this.count,this.clear);
  this.list=element('div',undefined,'catalogue-tree');
  this.browse.append(intro,controls,status,this.list);
  this.detail=element('article',undefined,'catalogue-detail');
  this.back=button('Back to results',()=>{
   this.resetView();
   (this.list.querySelector('[data-entry="'+this.origin+'"]')??this.search).focus();
  },'entity-action catalogue-back');
  root.append(this.browse,this.back,this.detail);
  creditsPanel(root);
  this.search.oninput=this.category.onchange=()=>this.filterChanged();
  openEntry=ref=>{
   this.open();
   if(this.detail.hidden)this.origin=null;
   this.show(ref,true);
  };
  this.resetView();
 }

 filterChanged(){
  this.matchesExpanded.clear();
  this.results();
 }

 resetView(){
  this.detail.hidden=this.back.hidden=true;
  this.browse.hidden=false;
  this.results();
 }

 results(){
  const terms=normal(this.search.value).trim().split(/\s+/).filter(Boolean);
  const filtered=terms.length>0||Boolean(this.category.value);
  const matches=[...entries.values()].filter(entry=>
   (!this.category.value||entry.category===this.category.value)&&terms.every(term=>entry.search.includes(term)));
  this.clear.hidden=!filtered;
  const grouped=new Map();
  for(const entry of matches){
   if(!grouped.has(entry.category))grouped.set(entry.category,new Map());
   const section=grouped.get(entry.category);
   if(!section.has(entry.subgroup))section.set(entry.subgroup,[]);
   section.get(entry.subgroup).push(entry);
  }
  this.count.textContent=filtered?matches.length.toLocaleString()+' of '+entries.size.toLocaleString()+' entries':
   categories.length+' categories';
  const nodes=[];
  for(const name of categories){
   const groups=grouped.get(name);
   if(!groups)continue;
   const [description,style]=sectionByName.get(name);
   const count=[...groups.values()].reduce((sum,rows)=>sum+rows.length,0);
   const category=this.branch('catalogue-category',name,subhead(name,count,description),filtered,()=>{
    const children=element('div',undefined,'catalogue-groups');
    for(const [group,rows] of [...groups].sort(([a],[b])=>compare(a,b))){
     children.append(this.branch('catalogue-group',name+'/'+group,subhead(group,rows.length),filtered,()=>{
      const list=element('ul',undefined,'catalogue-results');
      const byName=rows.sort((a,b)=>compare(a.definition.name??pretty(a.definition.id),b.definition.name??pretty(b.definition.id)));
      for(const entry of byName)list.append(this.row(entry));
      return list;
     },terms.length>0));
    }
    return children;
   },filtered);
   category.dataset.section=style;
   nodes.push(category);
  }
  if(!nodes.length){
   const empty=element('div',undefined,'catalogue-empty');
   empty.append(element('strong','No entries match'),element('p','Try a shorter search or choose a different category.'));
   nodes.push(empty);
  }
  this.list.replaceChildren(...nodes);
 }

 branch(className,id,caption,filtered,content,defaultOpen){
  const branch=element('details',undefined,className);
  const summary=element('summary');
  summary.append(...caption);
  branch.append(summary);
  branch.open=filtered?Boolean(defaultOpen)!==this.matchesExpanded.has(id):this.expanded.has(id);
  const load=()=>{if(branch.open&&branch.childElementCount===1)branch.append(content());};
  const remember=()=>{
   if(!branch.isConnected)return;
   if(filtered){
    if(branch.open===Boolean(defaultOpen))this.matchesExpanded.delete(id);
    else this.matchesExpanded.add(id);
   }else if(branch.open)this.expanded.add(id);
   else this.expanded.delete(id);
   load();
  };
  // Save a user toggle immediately; the native toggle event is deferred and
  // can arrive after a quick search has already replaced this branch.
  summary.addEventListener('click',event=>{
   event.preventDefault();
   branch.open=!branch.open;
   remember();
  });
  branch.addEventListener('toggle',remember);
  load();
  return branch;
 }

 row(entry){
  const item=element('li'),def=entry.definition;
  const control=button(null,()=>{this.origin=entry.key;this.show(entry.key,true);},'catalogue-entry');
  control.dataset.entry=entry.key;
  if(entry.key===this.selected)control.setAttribute('aria-current','true');
  const name=element('span',def.name??pretty(def.id),'catalogue-entry-name');
  if(entry.type==='natural')name.style.color='color-mix(in srgb,'+def.color+' 56%, var(--text))';
  const food=def.components?.food;
  const meta=food?text(food.hunger)+' rations / '+(def.unit==='rations'?'ration':def.unit):
   def.upcoming||entry.future?'Planned':entry.type==='recipe'&&!entry.active?'Planned':null;
  control.append(contentIcon(def),name);
  if(meta)control.append(element('small',meta,'catalogue-entry-meta'));
  item.append(control);
  return item;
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
  const rows=[];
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
   const food=def.components.food;
   if(food){
    rows.unshift(['Food value',text(food.hunger)+(food.hunger===1?' ration per ':' rations per ')+(def.unit==='rations'?'ration':def.unit)],
     ['Food groups',food.groups.map(group=>group[0].toUpperCase()+group.slice(1)).join(', ')||'Unclassified']);
   }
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
  const hero=element('header',undefined,'catalogue-record-heading');
  hero.append(element('p',entry.category+' / '+entry.subgroup,'catalogue-kicker'),head);
  if(def.description&&def.description!==def.name)hero.append(element('p',def.description,'catalogue-record-description'));
  this.detail.replaceChildren(hero,element('h3','Details','catalogue-record-label'),list);
  if(related.length){
   const links=element('div',undefined,'catalogue-related');
   links.append(...related);
   this.detail.append(element('h3','Related entries','catalogue-record-label'),links);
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
