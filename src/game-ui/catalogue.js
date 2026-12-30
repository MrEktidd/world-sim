import {specializations,stockObjectives} from '../definitions/national-economy.js';
import {policies} from "../definitions/civilization.js";
import {capabilities,effectText,categories as techCategories,requiredCount} from '../definitions/technologies.js';
import {crops,cropSeed,cropYield,fieldSystemsAreaLimitM2,maxPlotArea} from '../definitions/cultivation.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {processingRecipes,recipeMaterials,recipeInputGoods,siteRecipes} from '../definitions/production.js';
import {formatQuantity,measurement} from '../simulation/quantity.js';
import {extractionRecipes} from '../definitions/extraction.js';
import {futureTechnologies,inheritedKnowledge,learnedKnowledge,scenarios} from '../definitions/scenarios.js';
import {isPlayerResource,registry} from '../resources/registry.js';
import {starterFood} from '../resources/goods.js';
import {logGoods,billetGoods} from '../resources/timber.js';
import {storageProfiles} from '../simulation/inventory.js';
import {button,element,stats,revealWorkspace} from './ui.js';
import {contentIcon,mapIconManifest,resolveItemIcon} from './content-icons.js';
import {addHelpPreview} from './help-tooltip.js';

const categories=['Items and goods','Geology and resources','Flora and fauna','Buildings and worksites',
 'Infrastructure','Technologies and knowledge','Production recipes','Starting scenarios','Economic planning'];
const sections=[
 ['What goes into storage, meals, and production','items'],
 ['Minerals, deposits, and other natural materials','geology'],
 ['Plants, wildlife, and aquatic species','ecology'],
 ['Settlements, structures, and extraction sites','construction'],
 ['Routes and transport networks','infrastructure'],
 ['Starting knowledge and future discoveries','knowledge'],
 ['Harvest methods and material transformations','production'],
 ['Campaign premise and starting supplies','scenarios'],
 ['Settlement roles and reserve targets','planning']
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
  type==='knowledge'?extra.future?'Future technologies':extra.learned?'Learnable knowledge':'Inherited knowledge':
  type==='recipe'?extra.active?geographicDefinitions.get(definition.site)?.name??'Extraction':'Processing and crafting':
  type==='specialization'?'Settlement specializations':type==='objective'?'Stock objectives':'Playable scenarios';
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
for(const def of learnedKnowledge.values())add('knowledge',5,def,{learned:true});
for(const def of futureTechnologies.values())add('knowledge',5,def,{future:true});
for(const def of scenarios.values())add('scenario',7,def);
for(const def of specializations.values())add('specialization',8,def);
for(const def of stockObjectives)add('objective',8,def);
const activeRecipes=[...extractionRecipes.values()].flatMap(recipes=>[...recipes.values()]);
for(const def of registry.recipes.values())add('recipe',6,def);
for(const def of activeRecipes)add('recipe',6,def,{active:true});
for(const def of processingRecipes.values())add('recipe',6,def,{active:true,processing:true});
const growing=[...crops.values()].map(crop=>{
 const seedScale=10**measurement(crop.seedGood).precision;
 return {
 id:'grow-'+crop.id,name:'Grow '+crop.name.toLowerCase(),site:'farm',knowledge:crop.knowledge,crop,
 inputs:{[crop.seedGood]:cropSeed(crop,maxPlotArea(crop))},outputs:{[crop.harvestGood]:cropYield(crop,maxPlotArea(crop)),
  ...(crop.seedFraction>0?{[crop.seedGood]:Math.floor(cropYield(crop,maxPlotArea(crop))*crop.seedFraction*seedScale+1e-8)/seedScale}:{})},
 description:'Sow '+crop.name.toLowerCase()+' in a field and allow it to mature. Yield depends on usable land and climate.'
 };
});
for(const def of growing)add('recipe',6,def,{active:true,cultivation:true});
const playableRecipes=[...activeRecipes,...processingRecipes.values(),...growing];

// Derive both directions from the catalogue's canonical recipe entries. This
// keeps the live versions of recipes that also exist in the planned registry.
const madeBy=new Map(),usedIn=new Map(),builtWith=new Map();
function indexUses(index,ids,entry){
 for(const id of new Set(ids)){
  if(!index.has(id))index.set(id,[]);
  index.get(id).push(entry);
 }
}
for(const entry of entries.values()){
 const {type,definition}=entry;
 if(type==='recipe'){
  indexUses(madeBy,Object.keys(definition.outputs),entry);
  indexUses(usedIn,recipeInputGoods(definition),entry);
 }else if(type==='place'&&definition.construction){
  indexUses(builtWith,definition.construction.materials.flatMap(req=>
   [...req.goods,...(req.alternative?.goods??[])]),entry);
 }
}
const entryName=entry=>entry.definition.name??pretty(entry.definition.id);
for(const index of [madeBy,usedIn,builtWith])for(const group of index.values()){
 group.sort((a,b)=>Number(!!b.active)-Number(!!a.active)||compare(entryName(a),entryName(b)));
}
const startingGoods=new Set([starterFood,'stone','tools',...logGoods,...billetGoods]);
const researchGoods=new Set([...learnedKnowledge.values()].flatMap(def=>Object.keys(def.starterGoods??{})));
// Describe the production pathway, not whether a particular market has stock.
// Existing or starting goods may still be transported/traded even when no
// repeatable producer is implemented. Do not conflate technology with supply.
export function catalogueProductionStatus(id,nation){
 const def=registry.definitions.get(id);
 if(!def?.components.storage||!isPlayerResource(id))return null;
 const methods=madeBy.get(id)??[],active=methods.filter(method=>method.active);
 if(active.length){
  if(nation&&active.every(({definition})=>definition.knowledge&&!nation.knowledge.includes(definition.knowledge)))
   return {label:'Research required',text:'Research is required for all implemented production methods.'+
    (startingGoods.has(id)?' Starting supplies can already include this good.':researchGoods.has(id)?' Research supplies may include this good.':'')+
    ' Existing stock may still be traded where available.'};
  return null;
 }
 const trade=' Existing stock may still be traded where available.';
 if(startingGoods.has(id))return {label:'Starting supplies',text:'Acquired in starting supplies; no repeatable production method is implemented yet.'+trade};
 if(researchGoods.has(id))return {label:'Research supplies',text:'May be claimed as research supplies; no repeatable production method is implemented yet.'+trade};
 const deposit=registry.definitions.get(id.replace(/-(ore|raw)$/,''));
 if(deposit?.kind==='deposit'&&id!==deposit.id)
  return {label:'Mapped source only',text:'Its deposit can be found on the map, but extraction of this good is not implemented yet.'+trade};
 if(def.kind==='domestic'&&def.components.ancestor)
  return {label:'Wild ancestor only',text:'Its wild ancestor can be found, but obtaining domesticated animals is not implemented yet.'+trade};
 if(id==='food')return {label:'Legacy supplies',text:'Retained provisions from earlier campaigns; no repeatable production method is implemented yet.'+trade};
 if(methods.length)return {label:'Planned production',text:'Only planned recipes are listed; no playable production method is implemented yet.'+trade};
 return {label:'No producer yet',text:'No repeatable production method is implemented for this good yet.'+trade};
}
const itemRelationships=[
 ['made-by','Made by',madeBy],
 ['used-in-recipes','Used in recipes',usedIn],
 ['used-in-construction','Used in construction',builtWith]
];
const recipeMakesMeal=entry=>entry.type==='recipe'&&entry.processing&&
 Object.keys(entry.definition.outputs).some(id=>registry.definitions.get(id)?.components.food);

/** Food-group goods are not necessarily meals. Consult the same food component
 * the simulator consumes, then the indexed, implemented cooking pathways. */
export function catalogueFoodUse(id){
 const def=registry.definitions.get(id);
 if(!def||!['Food','Seafood'].includes(def.group))return null;
 if(def.components.food)return {kind:'edible',text:'Feeds residents directly when delivered to local storage.'};
 const methods=(usedIn.get(id)??[]).filter(recipeMakesMeal);
 if(methods.length)return {kind:'preparation',text:'Does not feed residents as stored. Requires preparation.'};
 return {kind:'unavailable',text:'Does not feed residents as stored. No playable meal recipe for this good yet.'};
}

function relationshipRecord(entry,nation){
 const {definition:def,type}=entry;
 const site=type==='recipe'&&geographicDefinitions.get(def.site);
 const planned=type==='recipe'&&!entry.active;
 const knowledge=type==='recipe'&&entry.active&&def.knowledge?def.knowledge:null;
 const locked=Boolean(nation&&knowledge&&!nation.knowledge.includes(knowledge));
 const researchStatus=planned?'planned':locked?'locked':nation&&knowledge?'known':'neutral';
 return {id:def.id,type,name:entryName(entry),siteId:site?.id??null,siteName:site?.name??null,
  planned,knowledge,locked,researchStatus};
}
function relationshipRecords(index,key,id,nation){
 const group=(index.get(id)??[]).map(entry=>relationshipRecord(entry,nation));
 // In a live campaign, show usable methods first, without implying a building
 // exists, a crew is assigned, or ingredients are available.
 const rank=row=>row.planned?2:row.locked?1:0;
 if(key==='used-in-recipes'&&catalogueFoodUse(id)?.kind==='preparation'){
  const preparation=new Set((usedIn.get(id)??[]).filter(recipeMakesMeal).map(entry=>entry.definition.id));
  return group.sort((a,b)=>Number(preparation.has(b.id))-Number(preparation.has(a.id))||rank(a)-rank(b));
 }
 return group.sort((a,b)=>rank(a)-rank(b));
}
/** Bounded, read-only summaries for compact item previews. Uses the same
 * definitions as the full Catalogue and never advances the simulation. */
export function catalogueGoodRelationships(id,nation,{limit=2}={}){
 return itemRelationships.flatMap(([key,label,index])=>{
  const group=relationshipRecords(index,key,id,nation),rows=group.slice(0,limit);
  return group.length?[{key,label,rows,names:rows.map(row=>row.name+(row.planned?' (planned)':'')),more:group.length-rows.length}]:[];
 });
}
function researchMarker(status){
 const marker=element('span',null,'catalogue-research-marker');
 marker.dataset.researchStatus=status;marker.setAttribute('aria-hidden','true');
 return marker;
}
function relationshipResearchLegend(){
 const legend=element('span',null,'catalogue-research-legend');
 legend.title='Research status only. Actual production still requires appropriate facilities, workers and inputs.';
 legend.append(researchMarker('known'),' Known · ',researchMarker('locked'),' Needed');
 return legend;
}
function relationshipReferences(row,beforeOpen){
 const span=element('span',null,'catalogue-relationship-ref'),status=row.researchStatus;
 span.dataset.researchStatus=status;
 const knowledgeName=row.knowledge?cataloguePreview(row.knowledge,'knowledge')?.title??pretty(row.knowledge):null;
 const description=status==='locked'?'Research required: '+knowledgeName:
  status==='known'?'Research learned: '+knowledgeName+'. Production still requires appropriate facilities, workers and inputs.':
   status==='planned'?'Planned method; not implemented yet.':null;
 const reference=(id,name,type)=>{
  const link=catalogueLink(id,name,type,beforeOpen);
  if(description){
   link.title=description;
   link.setAttribute('aria-label',link.textContent+' · '+description);
  }
  return link;
 };
 if(status==='locked'||status==='known')span.append(researchMarker(status),' ');
 span.append(reference(row.id,row.name,row.type));
 if(row.siteId)span.append(' · ',reference(row.siteId,row.siteName,'place'));
 if(row.locked)span.append(' · ',reference(row.knowledge,knowledgeName,'knowledge'));
 return span;
}
/** Create only the selected good's bounded content; usable in every item
 * preview, including the national stockpile's more detailed snapshot. */
export function catalogueGoodRelationshipPreview(id,nation,beforeOpen){
 const relationships=catalogueGoodRelationships(id,nation);
 if(!relationships.length)return null;
 const uses=element('dl',null,'stockpile-preview-relationships');
 uses.setAttribute('aria-label','Production and uses');
 for(const {key,label,rows,more} of relationships){
  const value=element('dd');
  value.dataset.relationship=key;
  rows.forEach((row,index)=>{
   if(index)value.append(element('br'));
   value.append(relationshipReferences(row,beforeOpen));
   if(row.planned)value.append(' (planned)');
  });
  if(more)value.append(element('br'),element('span','+'+more+' more in Catalogue','catalogue-relationship-status'));
  uses.append(element('dt',label),value);
 }
 if(relationships.some(group=>group.rows.some(row=>['known','locked'].includes(row.researchStatus)))){
  const key=element('div',null,'catalogue-research-key'),legend=element('dd');
  legend.append(relationshipResearchLegend());key.append(element('dt','Research:'),legend);uses.append(key);
 }
 return uses;
}
function relationshipSection(id,label,group){
 const section=element('details',undefined,'catalogue-group catalogue-relationship');
 section.dataset.relationship=id;
 section.open=group.length<=6;
 const summary=element('summary');
 const title=element('span',label,'catalogue-relationship-title');
 const count=element('span',group.length.toLocaleString(),'catalogue-branch-count');
 count.setAttribute('aria-label',group.length+' entries');
 summary.append(title,count);
 const list=element('ul',undefined,'catalogue-relationship-list');
 for(const entry of group){
  const row=element('li');
  row.append(relationshipReferences(entry));
  if(entry.planned)row.append(element('span','Planned','catalogue-relationship-status'));
  list.append(row);
 }
 section.append(summary,list);
 return section;
}


export function catalogueMaterials(requirements){
 const result=element('span');
 function addOption({goods,amount,label}){
  result.append(formatQuantity(goods[0],amount)+' · ');
  if(label&&goods.length>1){
   const info=button(label,null,'catalogue-inline catalogue-compatible-material');
   info.dataset.compatibleMaterial=JSON.stringify(goods);
   addHelpPreview(info,{title:label,text:'Accepts a mix of these local materials: '+goods.map(id=>
    registry.definitions.get(id)?.name??pretty(id)).join(', ')+'.'});
   result.append(info);
   return;
  }
  goods.forEach((id,i)=>{
   if(i)result.append(', ');
   result.append(catalogueLink(id,null,'good'));
  });
 }
 requirements.forEach((requirement,i)=>{
  if(i)result.append(' + ');
  addOption(requirement);
  if(requirement.alternative){
   result.append(' or ');
   addOption(requirement.alternative);
  }
 });
 return result;
}

export function catalogueEntries(){
 return entries;
}
export function catalogueKey(id){
 return entries.has(key('good',id))?key('good',id):entries.has(key('natural',id))?key('natural',id):key('place',id);
}

const typeOrder=['good','natural','place','knowledge','recipe','scenario','specialization','objective'];
const naturalOutputs=new Map(),naturalRecipes=new Map(),harvestedGoods=new Map(),previewCache=new Map();
for(const recipe of activeRecipes){
 if(!naturalRecipes.has(recipe.resourceId))naturalRecipes.set(recipe.resourceId,[]);
 naturalRecipes.get(recipe.resourceId).push(recipe);
 if(!harvestedGoods.has(recipe.resourceId))harvestedGoods.set(recipe.resourceId,new Map());
 const products=harvestedGoods.get(recipe.resourceId);
 for(const id of Object.keys(recipe.outputs)){
  if(!naturalOutputs.has(id))naturalOutputs.set(id,new Set());
  naturalOutputs.get(id).add(recipe.resourceId);
  if(!entries.has(key('good',id))||!registry.definitions.get(id)?.components.storage)continue;
  // Keep the primary harvest first; incidental goods such as hides and seed
  // may be stocked independently and must never be summed with it.
  const priority=Object.hasOwn(recipe.incidental??{},id)?1:0;
  products.set(id,Math.min(priority,products.get(id)??Infinity));
 }
}
const naturalGoodIds=new Map([...harvestedGoods].map(([id,products])=>[
 id,Object.freeze([...products.keys()].sort((a,b)=>products.get(a)-products.get(b)))
]));
const noHarvestGoods=Object.freeze([]);
/** Inventory goods only, derived from implemented extraction, never mapped abundance. */
export const catalogueHarvestGoods=id=>naturalGoodIds.get(id)??noHarvestGoods;
/** A mapped but unextractable deposit may still have a real associated inventory
 * commodity (e.g. existing/starting/imported goods). Never imply a producer. */
export function catalogueDepositGood(id){
 const source=entries.get(key('natural',id))?.definition;
 if(source?.kind!=='deposit')return null;
 const commodity=id+(source.group==='Metals'?'-ore':'-raw');
 const good=entries.get(key('good',commodity))?.definition;
 return good?.kind==='harvest'&&good.components.storage?commodity:null;
}

export function cataloguePreview(id,type){
 const entry=type?entries.get(key(type,id)):typeOrder.map(kind=>entries.get(key(kind,id))).find(Boolean);
 if(!entry)return null;
 if(previewCache.has(entry.key))return previewCache.get(entry.key);
 const {definition:def}=entry;
 const title=def.name??pretty(def.id);
 const sources=naturalOutputs.get(id);
 const sourceId=entry.type==='good'?def.components.ancestor??def.components.source??
  (sources?.size===1?[...sources][0]:id.replace(/-(ore|raw|refined)$/,'')):null;
 const source=sourceId!==id?entries.get(key('natural',sourceId))?.definition:null;
 const color=entry.type==='natural'?def.color:source?.color;
 let copy=def.description;
 if(!copy||copy.toLowerCase()===title.toLowerCase()){
  if(entry.type==='natural'){
   const habitat={sea:'coastal and marine waters',fresh:'freshwater',land:'suitable land habitats'}[def.components.habitat?.medium];
   const sites=[...new Set((naturalRecipes.get(id)??[]).map(r=>geographicDefinitions.get(r.site)?.name).filter(Boolean))];
   copy=habitat?'A wild resource found in '+habitat+'.':
    'A natural '+(def.group==='Metals'?'metal deposit':def.group==='Gemstones'?'gemstone deposit':'geological deposit')+' mapped in the resource view.';
   if(sites.length)copy+=' Gathered at: '+sites.join(', ')+'.';
  }else if(entry.type==='good'){
   const food=def.components.food;
   if(food)copy='Food stored in the stockpile. Provides '+text(food.hunger)+' '+(food.hunger===1?'ration':'rations')+
    ' per '+(def.unit==='rations'?'ration':def.unit)+(food.groups.length?' and counts toward '+food.groups.join(', ')+'.':'.');
   else if(source&&id.endsWith('-ore'))copy='Unrefined ore from '+source.name.toLowerCase()+' deposits. The Catalogue lists its planned refining recipe.';
   else if(source)copy='A stockpile good associated with '+source.name.toLowerCase()+', stored in '+def.unit+'.';
   else copy='A stockpile good in '+entry.subgroup.toLowerCase()+', measured in '+def.unit+'.';
  }else if(entry.type==='recipe'){
   const products=Object.keys(def.outputs).map(id=>registry.definitions.get(id)?.name??pretty(id));
   copy=entry.processing?'A batch at the '+geographicDefinitions.get(def.site).name+' that yields '+products.join(', ')+'.':
    entry.active?'A working harvest method that yields '+products.join(', ')+'.':
    'A planned production recipe for '+products.join(', ')+'.';
  }else if(entry.type==='place'){
   copy=def.capabilities.length?'Used for '+def.capabilities.join(', ')+'.':'A '+def.category+' listed in the World Catalogue.';
   if(def.upcoming)copy+=' Not available to place yet.';
   if(def.planningOnly)copy+=' You can mark a site, but it cannot hire workers or produce goods yet.';
  }else if(entry.type==='knowledge'||entry.type==='specialization')copy=def.description;
  else if(entry.type==='objective')copy='Set this local reserve in Nation → National economy.';
  else copy='A starting scenario for a new campaign.';
 }
 if(entry.type==='natural'){
  copy+=' '+(catalogueHarvestGoods(id).length?
   'Stockpile figures refer to harvested goods, not map abundance.':
   'No playable extraction method produces an inventory good from this mapped resource yet.');
  if(!catalogueHarvestGoods(id).length&&catalogueDepositGood(id))copy+=' Stockpile figures refer to the associated raw commodity, not map abundance.';
 }
 if(entry.type==='good'){
  const use=catalogueFoodUse(id);
  if(use&&use.kind!=='edible')copy+=' '+use.text;
  const production=catalogueProductionStatus(id);
  if(production)copy+=' '+production.text;
 }
 const preview={ref:entry.key,title,text:copy,color,sourceId:source?.id,
  artSrc:['good','natural'].includes(entry.type)?resolveItemIcon(def).src:null};
 previewCache.set(entry.key,preview);
 return preview;
}

let openEntry,previewNation,itemPreviewProvider;
/** One gamebar-owned lazy provider; no dependency on its simulation/UI module. */
export function setCatalogueItemPreviewProvider(provider){itemPreviewProvider=provider;}

function itemPreviewContent(id,natural){
 const harvest=natural?catalogueHarvestGoods(id):[];
 const mapped=natural&&!harvest.length?catalogueDepositGood(id):null;
 const [good,...otherGoods]=natural?(mapped?[mapped]:harvest):[id];
 if(!good)return {};
 const live=itemPreviewProvider?.(good,{natural,otherGoods});
 if(live)return live;
 const relationships=catalogueGoodRelationshipPreview(good,previewNation?.());
 if(!natural)return relationships?{extra:relationships}:{};
 // With no active campaign, the natural reference still explains what it
 // harvests, without creating a fictitious inventory or displayed zeroes.
 const extra=element('div');
 const heading=element('p');
 heading.append(mapped?'Associated inventory good: ':'Harvested good: ',catalogueLink(good,null,'good'));
 if(otherGoods.length){
  heading.append(' · Other products: ');
  otherGoods.forEach((item,i)=>{if(i)heading.append(', ');heading.append(catalogueLink(item,null,'good'));});
 }
 extra.append(heading);
 if(relationships)extra.append(relationships);
 return {extra};
}
/** Style and connect a control with custom markup to an explicit Catalogue ID. */
export function bindCatalogueReference(control,id,type,activate,previewOptions={}){
 const preview=cataloguePreview(id,type);
 if(!preview)return control;
 control.classList.add('catalogue-reference');
 control.dataset.catalogueRef=preview.ref;
 if(preview.color)control.style.setProperty('--catalogue-resource-color',preview.color);
 const natural=preview.ref.startsWith('natural/');
 const content=natural||preview.ref.startsWith('good/')?()=>itemPreviewContent(id,natural):undefined;
 addHelpPreview(control,{...preview,hint:'Open in World Catalogue',content,side:content?'near':undefined,...previewOptions});
 control.addEventListener('click',event=>{
  event.preventDefault();event.stopPropagation();
  if(activate)activate(preview.ref);
  else openEntry?.(preview.ref);
 });
 return control;
}

/** Inline reference: only known entries are interactive. Never match arbitrary prose. */
export function catalogueLink(id,label,type,beforeOpen){
 const preview=cataloguePreview(id,type);
 const name=label??preview?.title??pretty(id);
 const term=element('span',name,'catalogue-term');
 if(!preview)return term;
 const control=element('button',undefined,'catalogue-inline');
 control.type='button';
 if(['About','Method'].includes(label))control.setAttribute('aria-label',label+': '+preview.title);
 control.append(term);
 return bindCatalogueReference(control,id,type,beforeOpen?ref=>{beforeOpen();openEntry?.(ref);}:undefined);
}

export function illustratedLabel(id,label){
 const def=entries.get(catalogueKey(id))?.definition??{id};
 const title=element('span',undefined,'illustrated-label');
 title.append(contentIcon(def,{item:!def.category}),element('span',label??def.name??pretty(id),'catalogue-term'));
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
   const item=element('li');
   if(source){const link=element('a',title);link.href=source;item.append(link,' by '+author);}
   else item.append(title,' — ',author);
   list.append(item);
  }
  const notes=element('a','Map icon credits and third-party license');
  notes.href='./assets/icons/map-nodes/CREDITS.md';
  const sidebarCredits=element('a','Sidebar icon attribution');
  sidebarCredits.href='./assets/icons/sidebar/CREDITS.md';
  const sidebarNote=element('p');
  sidebarNote.append(sidebarCredits);
  details.append(notes,list,sidebarNote);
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
  this.open=open;this.world=world;previewNation=()=>this.world().nation;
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
  this.search.oninput=()=>this.filterChanged();
  this.category.onchange=()=>this.filterChanged({reveal:true});
  openEntry=ref=>{
   if(!entries.has(ref))return;
   this.open();
   if(this.detail.hidden)this.origin=null;
   this.show(ref,true);
  };
  this.resetView();
 }

 filterChanged({reveal=false}={}){
  this.matchesExpanded.clear();
  this.results();
  if(reveal)revealWorkspace(this.list);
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
  const control=element('button',undefined,'catalogue-entry');
  control.type='button';
  bindCatalogueReference(control,def.id,entry.type,()=>{this.origin=entry.key;this.show(entry.key,true);});
  control.dataset.entry=entry.key;
  if(entry.key===this.selected)control.setAttribute('aria-current','true');
  const name=element('span',def.name??pretty(def.id),'catalogue-entry-name catalogue-term');
  const food=def.components?.food;
  const meta=food?text(food.hunger)+' rations / '+(def.unit==='rations'?'ration':def.unit):
   def.upcoming||def.planningOnly||entry.future?'Planned':entry.type==='recipe'&&!entry.active?'Planned':null;
  control.append(contentIcon(def),name);
  if(meta)control.append(element('small',meta,'catalogue-entry-meta'));
  else if(entry.type==='good'){
   const production=catalogueProductionStatus(def.id);
   if(production){
    const badge=element('small',production.label,'catalogue-entry-meta');
    badge.id='catalogue-production-'+def.id;
    control.setAttribute('aria-label',def.name??pretty(def.id));
    control.setAttribute('aria-describedby',badge.id);
    control.append(badge);
   }
  }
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
  const title=element('span',def.name??pretty(def.id));
  const color=cataloguePreview(def.id,type)?.color;
  if(color)title.style.color='color-mix(in srgb,'+color+' 56%, var(--text))';
  head.append(contentIcon(def),title);
  const list=element('dl',undefined,'catalogue-facts');
  const rows=[];
  const related=[];
  const add=(id,label,kind)=>{
   const link=catalogueLink(id,label,kind);
   if(link.dataset.catalogueRef&&!related.some(item=>item.dataset.catalogueRef===link.dataset.catalogueRef))related.push(link);
  };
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
   const use=catalogueFoodUse(def.id);
   if(use&&use.kind!=='edible')rows.push(['Food use',use.text]);
   const production=catalogueProductionStatus(def.id,nation);
   if(production)rows.push(['Production availability',production.text]);
   const source=cataloguePreview(def.id,type)?.sourceId;
   if(source)add(source,null,'natural');
   for(const entry of [...(madeBy.get(def.id)??[]),...(usedIn.get(def.id)??[])]){
    if(entry.active&&geographicDefinitions.has(entry.definition.site))add(entry.definition.site,null,'place');
   }
  }
  if(type==='place'){
   const recipes=extractionRecipes.get(def.id),knowledge=recipes?.values().next().value.knowledge;
   rows.push(['Functionality',def.upcoming?'Planned':def.planningOnly?'Planning only · no staff or production':def.construction?'Playable construction':def.technology?.some(id=>!nation?.knowledge.includes(id))?'Technology-locked':recipes?'Working extraction site':
    def.category==='building'&&def.activation!=='immediate'?'Placement planning available':'Implemented']);
   if(def.capabilities.length)rows.push(['Capabilities',def.capabilities.join(', ')]);
   if(def.technology){
    rows.push(['Requirements',this.references(def.technology.map(id=>[id,null,'knowledge']))]);
    for(const id of def.technology)add(id,futureTechnologies.get(id)?.name??pretty(id),'knowledge');
   }
   if(knowledge)add(knowledge,pretty(knowledge),'knowledge');
   if(def.staffing)rows.push(['Staffing',def.staffing.required+' minimum · '+def.staffing.maximum+' maximum']);
   if(def.limits)rows.push(['Operating area',text(def.limits.maxAreaM2/1e6)+' km² maximum'],['Operating distance',text(def.limits.maxDistanceM/1000)+' km maximum']);
   const storage=storageProfiles[def.storageProfile??(def.category==='worksite'?'field':def.category==='settlement'?'settlement':'')];
   if(storage)rows.push(['Storage',text(storage.massKg)+' kg · '+text(storage.volumeM3)+' m³'+(storage.tags?' · '+storage.tags.join(', '):'')]);
   for(const recipe of recipes?.values()??[])add(recipe.id,recipe.name,'recipe');
   if(def.construction)rows.push(['Construction materials',catalogueMaterials(def.construction.materials)],
    ['Builder labour',text(def.construction.hours)+' worker-hours']);
   for(const recipe of siteRecipes.get(def.id)??[])add(recipe.id,recipe.name,'recipe');
   if(def.cultivation){
    rows.push(['Expanded operating area',this.references([['field-systems','Up to '+text(fieldSystemsAreaLimitM2/10000)+' ha','knowledge']])]);
    for(const recipe of growing)add(recipe.id,recipe.name,'recipe');
   }
  }
  if(type==='knowledge'){
   for(const [name,tech,details] of Object.values(policies))if(tech===def.id)rows.push([name,details]);
   rows.push(['Progression',entry.future?'Defined for a future update':
    nation?.knowledge.includes(def.id)?entry.learned?'Known by your nation':'Inherited by your nation':
    entry.learned?[def.rp&&def.rp+' RP',def.xp&&def.xp+' XP'].filter(Boolean).join(' or '):'Inherited in the early tribe scenario'],
    ['Category',techCategories.get(def.category)],...def.effects.map(e=>['Effect',effectText(e)]),
    ...def.unlocks.filter(unlock=>unlock.type==='capability').map(unlock=>{
     const item=capabilities.get(unlock.id);
     return ['Unlocks',item.label+' · '+item.description];
    }),
    ['Prerequisites · '+requiredCount(def)+' required',def.prerequisites.length?this.references(def.prerequisites.map(id=>[id,null,'knowledge'])):'None']);
   for(const id of def.prerequisites)add(id,futureTechnologies.get(id)?.name??inheritedKnowledge.get(id)?.name??pretty(id),'knowledge');
   for(const place of geographicDefinitions.values())if(place.technology?.includes(def.id))add(place.id,place.name,'place');
   for(const recipe of playableRecipes.filter(row=>row.knowledge===def.id))add(recipe.id,recipe.name,'recipe');
  }
  if(type==='specialization'){
   rows.push(['Designation','A planning choice. Actual roles follow workforce, facilities and operating activity.']);
   if(def.sites.length)rows.push(['Related facilities',this.references(def.sites.map(id=>[id,null,'place']))]);
   if(def.technology.length)rows.push(['Related knowledge',this.references(def.technology.map(id=>[id,null,'knowledge']))]);
  }
  if(type==='objective'){
   rows.push(['Management','Nation → National economy'],['Example target',def.suggested+(def.unit?' '+def.unit:' units')]);
   if(def.unit)rows.push(['Reserve basis','Full daily rations for every local resident']);
   else rows.push(['Good',catalogueLink(def.id,null,'good')]);
  }
  if(type==='scenario'){
   rows.push(['Functionality','Playable'],['Default population',def.defaults.population],
    ['Default food provisions',def.defaults.foodDays+' days'],['Default shelter',def.defaults.shelterPercent+'% of population'],
    ['Default timber',catalogueMaterials([{goods:[def.defaults.timberLog],amount:def.defaults.logs}])]);
   for(const id of def.knowledge)add(id,pretty(id),'knowledge');
  }
  if(type==='recipe'){
   rows.push(['Functionality',entry.processing?'Playable processing':entry.cultivation?'Playable cultivation':entry.active?'Implemented for extraction':'Defined for future production']);
   if(entry.cultivation){
    rows.push(['Facility',catalogueLink(def.site,null,'place')],['Requirement',catalogueLink(def.knowledge,null,'knowledge')],
     ['Growing time',def.crop.days+' days after planting'],['Seed at full plot',this.amounts(def.inputs)]);
    add(def.site,null,'place');add(def.knowledge,null,'knowledge');
   }else if(entry.processing){
    rows.push(['Facility',catalogueLink(def.site,null,'place')],['Requirement',catalogueLink(def.knowledge,null,'knowledge')],
     ['Labour',text(def.hours)+' worker-hours'],['Minimum time',text(def.days)+(def.days===1?' day':' days')],
     ['Inputs',catalogueMaterials(recipeMaterials(def))]);
    add(def.site,null,'place');
    add(def.knowledge,null,'knowledge');
   }else if(entry.active){
    const resource=registry.definitions.get(def.resourceId);
    rows.push(['Natural input per harvest',this.references([[resource.id,resource.name,'natural',text(def.lot)+' '+def.unit+' · ']])],
     ['Base rate',text(def.rate)+' '+def.unit+' per worker day'],['Requirement',catalogueLink(def.knowledge,null,'knowledge')]);
    add(resource.id,resource.name);
    add(def.site,geographicDefinitions.get(def.site).name);
    add(def.knowledge,pretty(def.knowledge),'knowledge');
   }else rows.push(['Inputs',this.amounts(def.inputs)]);
   rows.push([entry.cultivation?'Maximum at '+text(maxPlotArea(def.crop)/10000)+' ha':'Outputs',this.amounts(def.outputs)]);
   for(const id of [...Object.keys(def.inputs??{}),...Object.keys(def.outputs)])add(id,registry.definitions.get(id).name);
  }
  stats(list,rows);
  const hero=element('header',undefined,'catalogue-record-heading');
  hero.append(element('p',entry.category+' / '+entry.subgroup,'catalogue-kicker'),head);
  if(def.description&&def.description!==def.name)hero.append(element('p',def.description,'catalogue-record-description'));
  this.detail.replaceChildren(hero,element('h3','Details','catalogue-record-label'),list);
  if(type==='good'){
   const sections=itemRelationships.flatMap(([id,label,index])=>{
    const group=relationshipRecords(index,id,def.id,nation);
    return group.length?[{id,label,group}]:[];
   });
   if(sections.length){
    const container=element('div',undefined,'catalogue-relationships');
    if(sections.some(({group})=>group.some(row=>['known','locked'].includes(row.researchStatus)))){
     const legend=element('p','Research: ','catalogue-research-key');
     legend.append(relationshipResearchLegend());container.append(legend);
    }
    container.append(...sections.map(({id,label,group})=>relationshipSection(id,label,group)));
    this.detail.append(element('h3','Production & uses','catalogue-record-label'),container);
   }
  }
  if(related.length){
   const links=element('div',undefined,'catalogue-related');
   links.append(...related);
   this.detail.append(element('h3','Related entries','catalogue-record-label'),links);
  }
  if(focus)head.focus();
 }

 amounts(rows){
  return this.references(Object.entries(rows).map(([id,amount])=>{
   const good=registry.definitions.get(id);
   return [id,good.name,'good',text(amount)+' '+good.unit+' '];
  }));
 }
 references(rows){
  const inline=element('span');
  rows.forEach(([id,name,type,before],index)=>{
   if(index)inline.append(' · ');
   if(before)inline.append(before);
   inline.append(catalogueLink(id,name,type));
  });
  return inline;
 }
}
