import {AzgaarOverlay} from './azgaar-overlay.js';
import {CivilizationEditor} from './civilization-editor.js';
import {GROUPS} from '../world/civilization.js';
import {BIOMES} from '../geo.js';
import {PLAYER_RESOURCES} from '../resources/registry.js';
import {articleImage} from './storage.js';
import {ArticleLibrary} from './library.js';
import {ArticleEditor} from './article-editor.js';
import {StudioDialog,$,button,entryButton,node} from './dialog.js';
import {RadialMenu} from './radial.js';
import {MapOverlay,regionCenter} from './map-overlay.js';
import {WorldDatabase} from './world-database.js';
import {SettlementEditor} from './settlement-editor.js';
import {WorkspaceLayout} from './workspace-layout.js';
import {ARTICLE_ICONS,emptyStudio,ENTITY_NAMES,MAX_REGION_POINTS,relatedArticles,validateArticle,validateStudio} from './model.js';

const uuid=()=>crypto.randomUUID();
const count=value=>Math.round(value).toLocaleString();
const setRow=(rows,id,next)=>rows.some(row=>row.id===id)?rows.map(row=>row.id===id?next:row):[...rows,next];
const newOverride=id=>({id,name:null,population:null,notes:'',related:[]});
const field=(label,name,value='',max=120)=>({label,name,value,max});
const populationField=value=>({label:'Population',name:'population',type:'number',value:value??''});
const required=property=>({...property,required:true});
const articleTitle=article=>article?.title??'Untitled article';
const cleanName=value=>{if(!value)throw Error('Enter a name.');return value;};
const visibleLimit=100;

export class Studio {
 constructor(api) {
  this.api=api;
  this.notify=api.notify;
  this.dialog=new StudioDialog();
  this.radial=new RadialMenu();
  this.layout=new WorkspaceLayout(()=>this.remember());
  this.editor=new ArticleEditor(this);
  this.imported=new AzgaarOverlay($('azgaar-overlay'),()=>{this.api.redraw();this.remember();});
  this.overlay=new MapOverlay($('studio-map-overlay'));
  this.data=emptyStudio();
  this.articlePins=new Map();
  this.articleText=new WeakMap();
  this.entries=[];
  this.byId=new Map();
  this.history=[];
  this.future=[];
  this.library=new ArticleLibrary(this);
  $('studio-new-entity').onclick=()=>this.entityForm();
  $('studio-new-event').onclick=()=>this.eventForm();
  this.database=new WorldDatabase(this);
  this.civilizationEditor=new CivilizationEditor(this);
  for(const action of ['undo','redo'])$('studio-data-'+action).onclick=()=>this.replay(action==='redo');
  this.settlementEditor=new SettlementEditor(this);
  $('studio-markers').onchange=()=>{this.api.redraw();this.remember();};
  for(const [key,name] of Object.entries(ENTITY_NAMES))$('studio-data-kind').add(new Option(name,key));
  for(const control of document.querySelectorAll('[data-search]'))control.onclick=()=>this.search();
  $('studio-select-tool').onclick=()=>{this.cancelRegion();this.api.selectTool();this.layout.popover();};
  $('studio-draw-region').onclick=()=>{this.layout.popover();this.beginRegion();};
  $('studio-draw-cancel').onclick=()=>this.cancelRegion();
  $('studio-draw-undo').onclick=()=>{this.draft?.pop();this.regionStatus();};
  $('studio-draw-finish').onclick=()=>this.finishRegion();
  $('studio-map-actions').onclick=event=>this.api.openMapCenter(event.currentTarget);
  document.addEventListener('keydown',event=>this.keydown(event));
  window.addEventListener('pagehide',()=>this.saveLayout());
 }

 mount(record) {
  this.world=record;
  this.data=record.edits.studio;
  this.history=[];
  this.future=[];
  this.group=null;
  this.activePlace=null;

  $('studio-library-filter').value=$('studio-data-filter').value=$('studio-data-kind').value='';
  this.database.reset();
  let layout={};
  try{layout=JSON.parse(localStorage.getItem(this.layoutKey())??'{}')??{};}catch{}
  this.layout.mount(layout);
  this.library.reset(layout.expandedArticles);
  this.library.index(this.data.articles);
  this.reindex();
  this.imported.bind(this.api.sources().directory,layout.imported);
  this.api.namesChanged();
  this.updateArticlePins();
  this.editor.mount(layout);
  this.refresh();
  this.api.redraw();
  return layout.camera;
 }

 unmount() {
  this.saveLayout();
  clearTimeout(this.layoutTimer);
  this.world=null;
  this.imported.release();
  this.byId=new Map();
  this.entries=[];
  this.radial.close(false);
  this.dialog.dialog.close();
  this.editor.minimize(false);
  this.editor.active=null;
  this.editor.rendered=null;
  this.editor.releaseImages();
  $('studio-resume').hidden=true;
  this.layout.popover();
  this.cancelRegion();
  this.settlementEditor.cancel();
 }

 layoutKey(id=this.world.project.id){return 'worldbuilder.studio.layout.'+id;}

 remember() {
  if(!this.world)return;
  clearTimeout(this.layoutTimer);
  this.layoutTimer=setTimeout(()=>this.saveLayout(),300);
 }

 saveLayout(id) {
  if(!this.world)return;
  const {section,opacity,width}=this.layout;
  const editor=this.editor;
  try{
   localStorage.setItem(this.layoutKey(id),JSON.stringify({
    section,opacity,width,expanded:this.layout.desktopOpen,presentation:editor.root.dataset.mode,
    tabs:editor.tabs,active:editor.active,minimized:editor.root.hidden,pinned:editor.pinned,dockWidth:editor.dockWidth,window:editor.windowPosition,size:editor.windowSize,
    expandedArticles:[...this.library.expanded],markers:$('studio-markers').checked,imported:this.imported.settings(),camera:this.api.camera()
   }));
  }catch{}
 }

 article(id){return this.library.byId.get(id);}
 entry(id){return this.byId.get(id)??this.articlePins.get(id);}
 override(id){return this.api.sources().directory.override(id);}

 change(patch,{group,editing=false,article}={}) {
  const next={...this.data,...patch};
  try{if(article)validateArticle(article);else validateStudio(next);}
  catch(error){
   if(this.dialog.dialog.open)throw error;
   this.notify(error.message);
   return false;
  }
  const now=performance.now();
  if(!group||this.group!==group||now-this.changedAt>800||!this.history.length){
   this.history.push(this.data);
   if(this.history.length>55)this.history.shift();
  }
  this.group=group;
  this.changedAt=now;
  this.future=[];
  this.apply(next,editing,article);
  return true;
 }

 apply(data,editing=false,article) {
  const old=this.data;
  this.data=data;
  if(editing==='content'&&article)this.library.updateContent(data.articles,article);
  else this.library.index(data.articles);
  this.api.save(data);
  this.api.sources().directory.data=data;
  if((old.articles!==data.articles&&editing!=='content')||old.places!==data.places){
   this.updateArticlePins();
   this.api.redraw();
  }
  const civilizations=old.civilizations!==data.civilizations||old.territory!==data.territory||old.sourceMask!==data.sourceMask;
  if(civilizations||old.places!==data.places||old.entities!==data.entities||old.overrides!==data.overrides||old.settlements!==data.settlements){
   this.reindex();
   if(civilizations||old.overrides!==data.overrides||old.settlements!==data.settlements)this.api.namesChanged();
   this.api.redraw();
  }
  this.refresh(editing,old.articles===data.articles);
 }

 replay(redo=false) {
  if(this.api.discardTerritoryDraft())return;
  const from=redo?this.future:this.history, to=redo?this.history:this.future;
  if(!from.length)return;
  to.push(this.data);
  this.group=null;
  this.apply(from.pop());
 }

 refresh(editing=false,referencesOnly=false) {
  for(const prefix of ['studio-','studio-data-','territory-']){
   $(prefix+'undo').disabled=!this.history.length;
   $(prefix+'redo').disabled=!this.future.length;
  }
  if(editing==='content')return;
  this.renderLibrary();
  const {editor}=this;
  editor.renderTabs();
  if(editor.active&&!editor.current)editor.close();
  else if(editor.current&&!editing){
   if(referencesOnly)editor.refreshReferences();
   else editor.render();
  }
  if(editing)return;
  this.renderDirectory();
  this.renderPlaces();
  this.renderTimeline($('studio-events'),true);
  this.api.refreshInspector();
 }

 patchArticle(id,patch,group,editing) {
  const article=this.article(id);
  if(!article)return false;
  const next={...article,...patch};
  return this.change({articles:setRow(this.data.articles,id,next)},
   {group:group?id+':'+group:undefined,editing:editing?(group==='title'?'title':'content'):false,article:patch.parent===undefined?next:undefined});
 }

 layersChanged(){
  this.reindex();
  this.imported.bind(this.api.sources().directory,this.imported.settings());
  this.api.namesChanged();
  this.refresh(false,true);
  this.api.redraw();
  this.remember();
 }

 reindex() {
  if(!this.world)return;
  const {surface,directory,goods}=this.api.sources();
  directory.update(surface,this.data,goods,this.world.mapLayers);
  this.byId=directory.entries;
  this.entries=[...this.byId.values()];
  $('studio-removed-settlements').hidden=!directory.removed.size;
 }

 updateArticlePins() {
  const places=new Set(this.data.places.map(place=>place.type+':'+place.id));
  this.articlePins=new Map(this.data.articles.filter(article=>article.position&&!places.has(article.entity)).map(article=>{
   const id='article:'+article.id;
   return [id,{id,type:'article',position:article.position,name:article.title,record:article}];
  }));
 }

 articleEntries(fullText=false) {
  return this.data.articles.map(article=>({
   id:article.id,name:article.title,kind:'Article',
   search:[this.article(article.parent)?.title,this.entry(article.entity)?.name,...(article.tags??[]),
    fullText?this.searchableText(article.blocks):''].join(' '),
   open:()=>this.editor.open(article.id)
  }));
 }

 searchableText(blocks) {
  if(!this.articleText.has(blocks)){
   this.articleText.set(blocks,blocks.flatMap(block=>block.content??[]).join(' ').replace(/<[^>]*>/g,' '));
  }
  return this.articleText.get(blocks);
 }

 search() {
  const eventEntries=this.data.events.map(event=>({name:event.title,kind:'Event',search:event.date+' '+event.notes,open:()=>this.eventForm(event.id)}));
  this.dialog.pick('Search world',[
   ...this.articleEntries(true),...this.entries.map(entry=>({...entry,open:()=>this.openEntity(entry,true)})),...eventEntries
  ],entry=>entry.open(),'Search by name, tag or text…',true);
 }

 renderLibrary() {this.library.render();}

 renderPlaces() {
  this.list($('studio-places'),this.entries.filter(entry=>entry.type==='marker'||entry.type==='region'),
   entry=>this.openEntity(entry,true),'Right-click the globe to add a location or draw a region.');
 }

 renderDirectory() {
  this.database.render();
 }

 list(container,entries,open,empty) {
  const items=entries.slice(0,visibleLimit).map(entry=>entryButton(entry,()=>open(entry)));
  container.replaceChildren(...items);
  if(!entries.length)container.append(node('p','studio-empty',empty));
  if(entries.length>visibleLimit)container.append(node('p','studio-empty','Refine your search to see more results.'));
 }

 articleForm(id,context={}) {
  const article=this.article(id);
  const entry=this.entry(context.entity??article?.entity);
  const fields=[
   required(field('Title','title',article?.title??context.title)),
   {label:'Icon',name:'icon',value:article?.icon??ARTICLE_ICONS[0],choices:ARTICLE_ICONS.map(icon=>[icon,icon])},
   field('Tags (comma separated)','tags',article?.tags?.join(', '),500),
   {label:'Cover image',name:'cover',type:'file',accept:'image/png,image/jpeg,image/webp,image/gif'}
  ];
  if(!article)fields.push({label:'Template',name:'template',value:'',choices:[
   ['','Blank'],['place','Place'],['person','Person'],['faction','Faction']
  ]});
  if(article?.cover)fields.push({label:'Current cover',name:'keepCover',value:'keep',choices:[['keep','Keep'],['clear','Remove']]});
  if(entry||article?.position)fields.push({label:'Map and entity links',name:'anchor',value:'keep',choices:[['keep','Keep current links'],['clear','Remove links']]});
  this.dialog.form(article?'Article properties':'New article',fields,({title,tags,icon,cover,keepCover,anchor,template})=>{
   const next={...article,id:id??uuid(),title:cleanName(title),parent:article?.parent??context.parent??null,
    icon,tags:[...new Set(tags.split(',').map(tag=>tag.trim()).filter(Boolean))],
    entity:anchor==='clear'?null:article?.entity??context.entity??null,
    position:anchor==='clear'?null:article?.position??context.position??null,
    blocks:article?.blocks??this.template(template)};
   if(cover?.[0])next.cover=articleImage(cover[0]);
   else if(keepCover==='clear')delete next.cover;
   if(this.change({articles:setRow(this.data.articles,next.id,next)},{article:article?next:undefined})){
    this.dialog.dialog.close();
    this.editor.open(next.id,!article);
   }
  },article?'Save':'Create article',article?{
   label:'Delete article',
   run:()=>this.change({articles:this.data.articles.filter(item=>item.id!==id)
    .map(item=>item.parent===id?{...item,parent:article.parent}:item)})
  }:null);
 }

 template(kind) {
  const headings={
   place:['Overview','Geography','People','History'],
   person:['Background','Relationships','Motivations'],
   faction:['Overview','Organization','Economy','Relationships']
  }[kind];
  const text=()=>({id:uuid(),type:'text',content:['']});
  return headings?headings.flatMap(title=>[{id:uuid(),type:'heading',content:[title]},text()]):[text()];
 }

 entityForm(id) {
  const entry=this.entry(id);
  if(entry&&Object.hasOwn(GROUPS,entry.type)){this.civilizationEditor.open(entry.type,id);return;}
  if(entry?.type==='burg'){this.settlementEditor.open(id);return;}
  const previous=this.override(id)??newOverride(id??'custom:'+uuid());
  const entity=entry?.type==='custom'?entry.record:null;
  const fields=[required(field('Name','name',entry?.name)),populationField(previous.population??this.population(entry)),
   {...field('Notes','notes',previous.notes,5000),type:'textarea'}];
  if(entry?.record.layer)fields.splice(1,1);
  if(!entry||entity)fields.splice(1,0,field('Type','kind',entity?.kind,70));
  this.dialog.form(entry?'Edit '+entry.kind.toLowerCase():'New entity',fields,({name,kind,population,notes})=>{
   cleanName(name);
   const patch={};
   if(!entry||entity){
    const key=previous.id.slice('custom:'.length);
    patch.entities=setRow(this.data.entities,key,{id:key,name,kind,position:entity?.position??null});
   }
   const sourcePopulation=this.population(entry,true);
   const edited=population==null||population===''?null:Number(population);
   patch.overrides=setRow(this.data.overrides,previous.id,{
    ...previous,name:entry&&!entity?name:null,
    population:previous.population==null&&edited===sourcePopulation?null:edited,notes
   });
   this.change(patch);
  },entry?'Save':'Create entity',entity?{
   label:'Delete entity',run:()=>this.change({entities:this.data.entities.filter(item=>item.id!==entity.id),
    overrides:this.data.overrides.filter(item=>item.id!==entry.id)})
  }:null);
 }

 eventForm(id) {
  const event=this.data.events.find(event=>event.id===id);
  this.dialog.form(event?'Edit event':'New event',[
   required(field('Title','title',event?.title)),field('World date','date',event?.date,80),
   {...field('Description','notes',event?.notes,5000),type:'textarea'},
   {label:'Linked article',name:'article',value:event?.article??'',choices:[['','None'],...this.data.articles.map(item=>[item.id,item.title])]}
  ],({title,date,notes,article})=>{
   const next={id:id??uuid(),title:cleanName(title),date,notes,article:article||null};
   this.change({events:setRow(this.data.events,next.id,next)});
  },event?'Save':'Create event',event?{label:'Delete event',run:()=>this.change({events:this.data.events.filter(item=>item.id!==id)})}:null);
 }

 renderTimeline(container,editable) {
  const events=this.data.events.slice().sort((a,b)=>a.date.localeCompare(b.date,undefined,{numeric:true}));
  const list=node('div','studio-timeline');
  for(const event of events){
   const row=node('div','studio-event');
   if(event.date)row.append(node('small','',event.date));
   row.append(editable?button(event.title,()=>this.eventForm(event.id),'studio-event-title'):node('strong','',event.title));
   if(event.notes)row.append(node('p','',event.notes));
   const article=this.article(event.article);
   if(article)row.append(button(article.title,()=>this.editor.open(article.id),'studio-chip'));
   else if(event.article)row.append(node('span','studio-missing','Linked article unavailable'));
   list.append(row);
  }
  if(!events.length)list.append(node('p','studio-empty','No events in this world yet.'));
  if(editable)container.replaceChildren(list);
  else container.append(list);
 }

 population(entry,source=false) {
  if(!entry)return null;
  const directory=this.api.sources().directory;
  const place=directory.get(entry.id);
  if(place)return directory.population(place,source);
  return source?null:this.override(entry.id)?.population??null;
 }

 openEntity(entry,focus=false) {
  if(!entry)return;
  if(entry.type==='article'){this.editor.open(entry.record.id);return;}
  if(this.layout.mobile()&&this.layout.expanded()&&(focus||['state','burg','resource','good'].includes(entry.type))){
   this.layout.navigate(this.layout.section,false);
  }
  if(entry.type==='state'||entry.type==='burg'){
   this.api.openImported(entry.id,focus);
   return;
  }
  if(entry.type==='resource'||entry.type==='good'){
   this.api.showResource(entry.record.id,entry.type==='good'?'imported':'generated');
   if(focus&&entry.position)this.focusLocation(entry.position);
   return;
  }
  const {record}=entry;
  const focusEntry=()=>{
   if(record.layer)this.imported.reveal(record);
   this.focusLocation(entry.position,record.layer?Math.min(.5,Math.max(.055,record.radius*3))+1:undefined);
  };
  if(focus&&entry.position)focusEntry();
  this.activePlace=entry.id;
  this.api.redraw();
  const body=node('div','studio-entity-dialog');
  body.append(node('p','studio-kicker',entry.kind));
  if(entry.position)body.append(button('Show on globe',()=>{this.dialog.dialog.close();focusEntry();},'studio-chip'));
  if(record.layer){
   const {planet}=this.api.sources();
   const facts=['Azgaar #'+record.id,record.type];
   if(record.layer==='routes')facts.push(planet.length(record.radians*planet.radius));
   if(record.layer==='zones'){
    facts.push(planet.area(record.area*planet.radius**2));
    if(record.cells)facts.push(count(record.cells.length)+' cells');
    if(record.polygons.length>1)facts.push(record.polygons.length+' parts');
   }
   if(record.layer==='markers')facts.push(this.coordinateLabel(record.position));
   body.append(node('p','',facts.filter(Boolean).join(' · ')));
   if(record.note)body.append(node('p','studio-entity-notes',record.note));
  }
  const population=this.population(entry);
  if(population!==null)body.append(node('p','',count(population)+' inhabitants'));
  if(Object.hasOwn(GROUPS,entry.type)){
   const {directory,planet}=this.api.sources();
   const size=directory.cells.coverage(entry.type,entry.record.id??entry.record.i);
   if(size)body.append(node('p','',count(size.count)+(size.count===1?' cell · ':' cells · ')+planet.area(size.area*planet.radius**2)));
   if(entry.type==='province'){
    const seat=directory.entry('burg:'+(entry.record.capitalSettlement??entry.record.burg));
    if(seat)body.append(button('Administrative seat · '+seat.name,()=>{this.dialog.dialog.close();this.openEntity(seat);},'studio-chip'));
   }
  }
  this.entityLore(entry.id,body, true);
  this.dialog.show(entry.name,body);
 }

 openEntityArticle(entry) {
  const main=this.data.articles.find(article=>article.entity===entry.id);
  if(main)this.editor.open(main.id);
  else this.articleForm(null,{title:entry.name,entity:entry.id,position:entry.type==='burg'||entry.record.layer?null:entry.position});
 }

 entityLore(key,container,inDialog=false) {
  const entry=this.entry(key);
  if(!entry)return container;
  const dismiss=()=>{if(inDialog)this.dialog.dialog.close();};
  const override=this.override(key);
  const notes=entry.type==='burg'?entry.record.notes:entry.record.source?.description??entry.record.description??override?.notes;
  if(notes)container.append(node('p','studio-entity-notes',notes));
  const actions=node('div','studio-actions');
  const main=this.data.articles.find(article=>article.entity===key);
  actions.append(button(main?'Open article':'Create linked article',()=>{
   dismiss();
   this.openEntityArticle(entry);
  },'primary'));
  if(entry.type!=='burg'||inDialog)actions.append(button('Edit '+entry.kind.toLowerCase(),()=>{
   dismiss();
   if(entry.type==='marker'||entry.type==='region')this.placeForm(entry.type,entry.position,entry.record.points,entry.record);
   else this.entityForm(key);
  }));
  actions.append(button('Link entity',()=>{
   dismiss();
   this.dialog.pick('Link an entity',this.entries.filter(item=>item.id!==key&&!override?.related.includes(item.id)),item=>{
    const previous=this.override(key)??newOverride(key);
    this.change({overrides:setRow(this.data.overrides,key,{...previous,related:[...previous.related,item.id]})});
    if(inDialog)this.openEntity(this.entry(key));
   });
  }));
  if(Object.hasOwn(GROUPS,entry.type)&&this.api.sources().directory.cells.data)
   actions.append(button('Paint territory',()=>{dismiss();this.api.paintTerritory(key);}));
  container.append(actions);
  if(entry.properties&&Object.keys(entry.properties).length){
   const detail=node('dl','studio-civilization-properties');
   for(const [name,value] of Object.entries(entry.properties))detail.append(node('dt','',name),node('dd','',String(value)));
   container.append(detail);
  }
  const articles=relatedArticles(this.data.articles,key);
  if(articles.length){
   const group=node('div','studio-backlinks');
   group.append(node('h3','','Related articles'));
   for(const article of articles)group.append(button(articleTitle(article),()=>{dismiss();this.editor.open(article.id);},'studio-chip'));
   container.append(group);
  }
  if(override?.related.length){
   const group=node('div','studio-backlinks');
   group.append(node('h3','','Related entities'));
   for(const id of override.related){
    const related=this.entry(id);
    const row=node('div','studio-relation');
    if(related)row.append(button(related.name,()=>{dismiss();this.openEntity(related);},'studio-chip'));
    else row.append(node('span','studio-missing','Unresolved entity · '+id));
    const remove=button('×',()=>{
     this.change({overrides:setRow(this.data.overrides,key,{...override,related:override.related.filter(ref=>ref!==id)})});
     if(inDialog)this.openEntity(this.entry(key));
    },'studio-icon');
    remove.setAttribute('aria-label','Remove link to '+(related?.name??id));
    row.append(remove);
    group.append(row);
   }
   container.append(group);
  }
  return container;
 }

 liveValue(type,entry) {
  if(!entry)return 'Linked entity unavailable.';
  if(type==='population'){
   const population=this.population(entry);
   return population===null?'No population recorded.':count(population)+' inhabitants';
  }
  if(type==='geography'){
   const {directory,planet}=this.api.sources();
   const record=directory.geography.get(entry.record.id);
   if(!record)return 'No territory data available.';
   const biome=record.biomes.reduce((best,area,index)=>area>record.biomes[best]?index:best,0);
   const relief=record.minHeight===null?'':' · Relative elevation '+record.minHeight+'–'+record.maxHeight+' / 100';
   return '≈ '+planet.area(record.area*planet.radius**2)+' · '+BIOMES[biome]+relief;
  }
  return this.api.resourceReport(entry.record.id).then(report=>{
   if(!report)return 'No resource report available.';
   const {generated,painted,imported}=report;
   const catalog=new Map(PLAYER_RESOURCES.map(resource=>[resource.id,resource.name]));
   const goods=this.api.sources().goods;
   const shares=generated.slice(0,4).map(({id,share})=>catalog.get(id)+' '+Math.round(share*100)+'%');
   const counts=(rows,names,label)=>[...rows].sort((a,b)=>b[1]-a[1]).slice(0,4)
    .map(([id,total])=>(names.get(id)?.name??names.get(id)??id)+' · '+total+' '+label+(total===1?'':'s'));
   const parts=[];
   if(shares.length)parts.push('Potential · '+shares.join(', '));
   if(painted.size)parts.push('Painted · '+counts(painted,catalog,'stroke').join(', '));
   if(imported.size)parts.push('Azgaar deposits · '+counts(imported,goods,'site').join(', '));
   return parts.join('\n')||'No resources recorded.';
  });
 }

 coordinateLabel([lon,lat]) {
  return Math.abs(lat).toFixed(2)+'° '+(lat<0?'S':'N')+' · '+Math.abs(lon).toFixed(2)+'° '+(lon<0?'W':'E');
 }

 focusLocation(position,distance) {
  if(this.layout.mobile())this.layout.navigate(this.layout.section,false);
  this.api.focusLocation(position,distance);
 }

 draw(view,terrain,enabled,terrainAvailable) {
  this.imported.draw(view,terrain,this.activePlace,enabled,terrainAvailable);
  this.overlay.draw(this.data.places,this.articlePins.values(),this.draft,view,$('studio-markers').checked||Boolean(this.draft),terrain,this.activePlace);
 }

 mapEntry(x,y) {
  if(!$('studio-markers').checked)return null;
  const rect=$('globe').getBoundingClientRect();
  return this.entry(this.overlay.hit(x-rect.left,y-rect.top));
 }

 mapMenu(x,y,position,origin,key) {
  if(!this.world)return;
  if(!position){this.notify('Choose a point on the globe.');return;}
  const target=this.mapEntry(x,y)??this.entry(key);
  const entity=target?.type==='article'?target.record.entity:target?.id;
  const linked=target?.type==='article'?target.record:entity?this.data.articles.find(article=>article.entity===entity):null;
  const articleActions=[
   {name:'New linked article',glyph:'plus',run:()=>this.articleForm(null,{title:target?.name,entity,position})}
  ];
  if(linked)articleActions.unshift({name:'Open '+linked.title,glyph:'article',run:()=>this.editor.open(linked.id)});
  if(this.editor.current)articleActions.push({name:'Link open article here',glyph:'link',run:()=>{
   this.patchArticle(this.editor.active,{position,entity:entity??this.editor.current.entity});
  }});
  const groups=[...new Set(PLAYER_RESOURCES.map(resource=>resource.group))].map(group=>{
   const items=PLAYER_RESOURCES.filter(resource=>resource.group===group).map(resource=>({
    name:resource.name,glyph:'resource',run:()=>this.api.paintResource(resource.id,position)
   }));
   if(items.length<=6)return {name:group,glyph:'resource',children:items};
   items.sort((a,b)=>a.name.localeCompare(b.name));
   const middle=Math.ceil(items.length/2);
   const children=[items.slice(0,middle),items.slice(middle)].map(set=>({
    name:set[0].name+'–'+set.at(-1).name,glyph:'resource',children:set
   }));
   return {name:group,glyph:'resource',children};
  });
  const placeActions=[
   {name:'Create settlement',glyph:'plus',run:()=>{if(this.api.startPlacement())this.settlementEditor.open(null,position);}},
   {name:'Add location',glyph:'place',run:()=>this.placeForm('marker',position)},
   {name:'Draw region',glyph:'region',run:()=>this.beginRegion(position)}
  ];
  if(target?.type==='burg')placeActions.push({name:'Edit settlement',glyph:'inspect',run:()=>this.settlementEditor.open(target.id)});
  if(target?.type==='marker'||target?.type==='region'){
   placeActions.push({name:'Edit '+target.kind.toLowerCase(),glyph:'inspect',run:()=>this.placeForm(target.type,target.position,target.record.points,target.record)});
  }
  this.layout.popover();
  this.radial.open(x,y,target?.name??this.coordinateLabel(position),[
   {name:'Articles',glyph:'article',children:articleActions},
   {name:'Civilization',glyph:'data',children:[
    ...Object.entries(GROUPS).map(([kind,label])=>({name:'Create '+label.toLowerCase(),glyph:'plus',
     run:()=>this.civilizationEditor.open(kind,null,position)})),
    {name:'Paint territory',glyph:'region',run:()=>this.api.paintTerritory(target?.id)}
   ]},
   {name:'Places',glyph:'place',children:placeActions},
   {name:'Resources',glyph:'resource',children:groups},
   {name:'Inspect',glyph:'inspect',run:()=>{
    const selected=target?.type==='article'?this.entry(entity):target;
    if(selected)this.openEntity(selected);else this.api.inspect(position);
   }},
   {name:'Inspect cell',glyph:'inspect',run:()=>this.api.inspect(position)},
   {name:'Center here',glyph:'focus',run:()=>this.focusLocation(position)}
  ],origin);
 }

 placeForm(type,position,points,place) {
  const name=ENTITY_NAMES[type].toLowerCase();
  this.dialog.form(place?'Edit '+name:'New '+name,[required(field('Name','name',place?.name))],({name})=>{
   const next={id:place?.id??uuid(),type,name:cleanName(name),position};
   if(points)next.points=points;
   this.activePlace=type+':'+next.id;
   if(this.change({places:setRow(this.data.places,next.id,next)}))this.cancelRegion();
  },place?'Save':'Save '+name,place?{
   label:'Delete '+name,run:()=>this.change({places:this.data.places.filter(item=>item.id!==place.id)})
  }:null);
 }

 beginRegion(position) {
  if(!this.api.startRegion())return;
  this.settlementEditor.cancel();
  this.draft=position?[position]:[];
  $('studio-markers').checked=true;
  $('globe').focus({preventScroll:true});
  this.regionStatus();
 }

 addRegionPoint(point) {
  if(!this.draft)return false;
  if(point&&this.draft.length<MAX_REGION_POINTS){
   const last=this.draft.at(-1);
   if(!last||Math.hypot(point[0]-last[0],point[1]-last[1])>.00001)this.draft.push(point);
  }
  this.regionStatus();
  return true;
 }

 regionStatus() {
  const size=this.draft?.length??0;
  $('studio-drawbar').hidden=!this.draft;
  $('studio-draw-undo').disabled=!size;
  $('studio-draw-finish').disabled=size<3;
  $('studio-draw-status').textContent='Draw region · '+size+' '+(size===1?'point':'points');
  $('globe').classList.toggle('drawing-region',Boolean(this.draft));
  this.api.redraw();
 }

 finishRegion() {
  if(this.draft.length<3)return;
  const points=this.draft.slice();
  if(new Set(points.map(point=>point.map(value=>value.toFixed(5)).join(','))).size<3){
   this.notify('Add three distinct points to draw a region.');
   return;
  }
  this.placeForm('region',regionCenter(points),points);
 }

 cancelRegion() {
  if(!this.draft)return;
  this.draft=null;
  this.regionStatus();
 }

 keydown(event) {
  if(!this.world||event.defaultPrevented)return;
  if(event.key==='Escape'&&!this.dialog.dialog.open&&this.radial.root.hidden){
   if(this.settlementEditor.pick){event.preventDefault();this.settlementEditor.cancel(true);}
   else if(this.draft){event.preventDefault();this.cancelRegion();}
   else if(this.layout.menu){
    event.preventDefault();
    const trigger=$(this.layout.menu);
    this.layout.popover();
    trigger.focus();
   }else if(this.layout.expanded()&&$('sidebar').contains(event.target)&&
    !event.target.closest('input,textarea,select,[contenteditable]')){
    event.preventDefault();
    this.layout.collapse();
   }
   return;
  }
  if(!(event.ctrlKey||event.metaKey)||document.querySelector('dialog[open]'))return;
  const key=event.key.toLowerCase();
  if(key==='k'){event.preventDefault();this.radial.close(false);this.search();}
  const editing=event.target.closest?.('input, textarea, [contenteditable],select,.studio-article[data-editing=true]');
  if(!editing&&(key==='z'||key==='y')){
   event.preventDefault();
   if(this.draft&&key==='z'&&!event.shiftKey){this.draft.pop();this.regionStatus();}
   else if(!this.draft)this.replay(key==='y'||event.shiftKey);
  }
 }
}
