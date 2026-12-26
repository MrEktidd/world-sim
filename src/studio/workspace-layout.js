import {clamp} from '../geo.js';
import {researchProgress} from '../definitions/technologies.js';
import {$} from './dialog.js';
import {dockWidths,leftMinimum,rightMinimum} from './dock-widths.js';

import {availableDepartments, pageTree} from '../game-ui/departments.js';
import {button, element, readPreference, savePreference, revealWorkspace} from '../game-ui/ui.js';

const defaultWidth=425, minWidth=300, maxWidth=850;
const preferenceKey='world-sim.management.v1';
const tradeGlidePages=new Set(['barter','caravans']);
const motionQuery='(prefers-reduced-motion: reduce)';
const popovers={'show-layers':'studio-layers','studio-tools-toggle':'studio-tools','studio-resource-toggle':'studio-resource-panel','economic-map-open':'economic-map-controls'};

export class WorkspaceLayout {
 constructor(onChange,inspector) {
  this.app=$('atlas-app');
  this.inspector=inspector;
  this.desktopDocks=matchMedia('(min-width:761px)');
  this.dockPriority='left';
  this.onChange=onChange;
  this.content=$('management-content');
  this.preferences=readPreference(preferenceKey);
  this.lastPages={...this.preferences.pages};
  this.pageWidths={...this.preferences.widths};
  this.history=[];
  this.scroll=new Map();
  this.pages=[...this.content.children];
  $('management-back').onclick=()=>this.goBack();
  for(const link of document.querySelectorAll('[data-page-link]'))
   link.onclick=()=>this.openPage(link.dataset.pageLink);
  $('studio-fold').onclick=()=>this.collapse();
  $('legend-toggle').onclick=()=>{
   const detail=$('legend-detail');
   detail.hidden=!detail.hidden;
   $('legend-toggle').setAttribute('aria-expanded',String(!detail.hidden));
  };
  const narrow=matchMedia('(max-width:760px)');
  narrow.addEventListener('change',()=>{
   if(this.section)this.navigate(this.section,!narrow.matches&&this.desktopOpen,false);
  });
  const mapHeight=new ResizeObserver(entries=>{
   for(const {target} of entries){
    if(target===$('map-chrome'))
     this.app.style.setProperty('--globe-height',target.offsetHeight+'px');
    else {
     this.app.style.setProperty('--mapbar-height',target.offsetHeight+'px');
     this.alignPopover();
    }
   }
  });
  mapHeight.observe($('map-chrome'));
  mapHeight.observe($('studio-mapbar'));
  if(inspector){
   new MutationObserver(()=>this.updateDocks()).observe(inspector.panel,{
    attributes:true,attributeFilter:['hidden','data-collapsed']
   });
   new ResizeObserver(()=>{
    this.app.style.setProperty('--bottom-inspector',this.desktopDocks.matches?'0px':inspector.panel.offsetHeight+'px');
   }).observe(inspector.panel);
   this.desktopDocks.addEventListener('change',()=>this.updateDocks());
   new ResizeObserver(()=>this.updateDocks()).observe(this.app);
   this.updateDocks();
  }
  $('studio-sidebar-resize').title='Drag to resize · Double-click to reset';
  $('studio-sidebar-resize').ondblclick=()=>{
   delete this.pageWidths[this.page];
   this.dockPriority='left';
   this.resize(this.preferredWidth(),false);
   this.remember();
  };
  for(const [id,panel] of Object.entries(popovers))$(id).onclick=()=>this.popover($(panel).hidden?id:null);
  $('studio-tools').addEventListener('click',event=>{if(event.target.closest('button'))this.popover();});
  document.addEventListener('pointerdown',event=>{
   if(this.menu&&!$('studio-mapbar').contains(event.target))this.popover();
  },true);
  window.addEventListener('resize',()=>{
   if(this.page)this.resize(this.preferredWidth(),false);
  });
  this.setupResize();
 }

 mount(context) {
  this.popover();
  this.history=[];
  this.scroll.clear();
  this.section=this.page=null;
  this.desktopOpen=this.preferences.expanded!==false;
  this.setContext(context,true);
  // Project preferences store page IDs. Honor the last page even when a
  // release moves that page to another department.
  const section=this.preferences.section;
  const savedPage=this.lastPages[section];
  const owner=this.departments.find(department=>department.pages.some(page=>page.id===savedPage));
  this.navigate(owner?.id??section,!this.mobile()&&this.desktopOpen,false,savedPage);
 }

 setContext(context,force=false) {
  const available=availableDepartments(context);
  this.researchProgress=context.nation?researchProgress(context.nation.knowledge):null;
  // Learning a technology with no navigation effect must not rebuild the controls.
  const matches=!force&&this.departments?.length===available.length&&available.every((department,i)=>
   department.id===this.departments[i].id&&department.pages.length===this.departments[i].pages.length&&
   department.pages.every((page,j)=>page===this.departments[i].pages[j]));
  if(matches){this.paintResearchProgress();return [];}
  const focusedRail=document.activeElement?.dataset.workspace;
  const focusedPage=document.activeElement?.dataset.managementPage;
  const previous=new Set(this.departments?.flatMap(d=>d.pages.map(p=>p.id))??[]);
  this.departments=available;
  const rail=$('department-navigation');
  const utilities=$('utility-navigation');
  const search=$('global-search-open');
  rail.replaceChildren();
  utilities.querySelectorAll('[data-workspace]').forEach(item=>item.remove());
  this.nav=this.departments.map(department=>{
   const control=button(null,()=>this.navigate(department.id,this.section!==department.id||!this.expanded()),'rail-btn');
   control.dataset.workspace=department.id;
   control.title=department.label;
   control.setAttribute('aria-controls','sidebar');
   if(department.railLabel)control.setAttribute('aria-label',department.label);
   const glyph=element('span',null,'rail-icon');
   glyph.setAttribute('aria-hidden','true');
   control.append(glyph,element('small',department.railLabel??department.label));
   if(department.utility==='before-search')search.before(control);
   else if(department.utility==='after-search')utilities.append(control);
   else rail.append(control);
   return control;
  });
  if(this.section)this.navigate(this.section,this.expanded(),false,this.page);
  if(focusedRail)this.nav.find(control=>control.dataset.workspace===focusedRail)?.focus({preventScroll:true});
  if(focusedPage)[...$('management-pages').querySelectorAll('[data-management-page]')]
   .find(control=>control.dataset.managementPage===focusedPage)?.focus({preventScroll:true});
  return available.flatMap(d=>d.pages.filter(page=>page.requires&&!previous.has(page.id)));
 }

 mobile(){return innerWidth<=760;}

 expanded() {
  return this.mobile()?this.app.classList.contains('sidebar-open'):!this.app.classList.contains('collapsed');
 }

 collapse(){
  this.navigate(this.section,false);
  this.nav.find(control=>control.dataset.workspace===this.section)?.focus();
 }

 openPage(pageId,{fromSubmenu=false}={}) {
  const department=this.departments.find(item=>item.pages.some(page=>page.id===pageId));
  if(!department)return false;
  this.navigate(department.id,true,true,pageId,true,fromSubmenu);
  return true;
 }

 goBack(){
  while(this.history.length){
   const route=this.history.pop();
   if(!this.departments.some(item=>item.id===route.section&&item.pages.some(page=>page.id===route.page)))continue;
   this.navigate(route.section,true,true,route.page,false);
   return;
  }
  $('management-back').disabled=true;
 }

 navigate(section,open=true,remember=true,pageId,pushHistory=remember,fromSubmenu=false) {
  this.popover();
  const department=this.departments.find(item=>item.id===section)??this.departments[0];
  const page=department.pages.find(item=>item.id===(pageId??this.lastPages[department.id]))??department.pages[0];
  if(this.page!==page.id){
   if(this.page)this.scroll.set(this.page,this.content.scrollTop);
   if(this.page&&pushHistory){
    this.history.push({section:this.section,page:this.page});
    if(this.history.length>32)this.history.shift();
   }
  }
  const previousPage=this.page,wasExpanded=this.expanded();
  const tradeGlide=fromSubmenu&&open&&wasExpanded&&this.section==='trade'&&department.id==='trade'&&
   previousPage!==page.id&&tradeGlidePages.has(previousPage)&&tradeGlidePages.has(page.id);
  const from=tradeGlide&&!matchMedia(motionQuery).matches&&!this.app.classList.contains('resizing-dock')?
   this.tradeUnderline?.getBoundingClientRect():null;
  this.section=department.id;
  this.page=page.id;
  $('campaign-actions').hidden=department.id!=='settings';
  this.lastPages[this.section]=this.page;
  if(!this.mobile())this.desktopOpen=open;
  this.app.classList.toggle('sidebar-open',this.mobile()&&open);
  this.app.classList.toggle('collapsed',!open&&!this.mobile());
  this.app.classList.toggle('research-workspace',open&&page.component==='research-page');
  $('management-department').textContent=department.label;
  $('studio-section-title').textContent=page.component==='research-page'?department.label:page.label;
  $('management-back').disabled=!this.history.length;
  if(page.preview){
   $('department-preview-title').textContent=page.label;
   $('department-preview-description').textContent=page.preview;
  }
  if(page.component==='research-page')$('research-page').dataset.category=page.category??'';
  if(page.component==='development-page')$('development-page').dataset.buildGroup=page.buildGroup;
  for(const panel of this.pages)panel.hidden=panel.id!==page.component;
  for(const control of this.nav)control.setAttribute('aria-pressed',String(control.dataset.workspace===this.section&&open));
  this.renderPages(department);
  if(previousPage!==this.page){
   this.pageWidth=page.width??defaultWidth;
   this.resize(this.preferredWidth(),false);
   this.content.scrollTop=this.scroll.get(this.page)??0;
  }
  if(remember)this.remember();
  this.updateDocks();
  this.onChange();
  if(tradeGlide)this.glideTradeUnderline(from);
  else if(remember&&open&&previousPage&&(previousPage!==page.id||!wasExpanded))
   revealWorkspace(this.pages.find(panel=>panel.id===page.component),{shift:page.component!=='research-page'});
 }

 glideTradeUnderline(from){
  const underline=this.tradeUnderline;
  if(!from?.width||!underline?.animate)return;
  const to=underline.getBoundingClientRect();
  // If navigation changed width or scrolled out of view, paint the new state
  // directly rather than sweeping the cue across unrelated controls.
  const viewport=$('management-navigation').getBoundingClientRect();
  const visible=rect=>rect.width>0&&rect.top>=viewport.top&&rect.bottom<=viewport.bottom;
  if(!visible(from)||!visible(to)||Math.abs(from.x-to.x)>2||Math.abs(from.width-to.width)>2)return;
  const offset=from.y-to.y;
  if(Math.abs(offset)<1)return;
  const animation=underline.animate([{transform:`translateY(${offset}px)`},{transform:'translateY(0)'}],
   {duration:150,easing:'cubic-bezier(.2,.7,.25,1)'});
  animation.id='trade-submenu-glide';
 }

 renderPages(department){
  this.tradeUnderline=null;
  const navigation=$('management-pages');
  const branch=pages=>pages.map(page=>{
   const item=element('li');
   const control=button(page.label,()=>{
    this.openPage(page.id,{fromSubmenu:true});
    navigation.querySelector('[aria-current="page"]')?.focus();
   });
   control.dataset.managementPage=page.id;
   control.setAttribute('aria-controls',page.component);
   if(page.id===this.page){
    control.setAttribute('aria-current','page');
    if(department.id==='trade'&&tradeGlidePages.has(page.id)){
     const underline=element('span');
     underline.setAttribute('aria-hidden','true');
     control.style.position='relative';
     underline.style.cssText='position:absolute;left:6px;right:6px;bottom:1px;height:2px;background:var(--accent);pointer-events:none';
     control.append(underline);
     this.tradeUnderline=underline;
    }
   }
   if(department.id==='research'&&page.category){
    control.dataset.researchCategory=page.category;
    control.setAttribute('aria-label',page.label);
    const progress=element('span',null,'research-nav-progress'),track=element('span',null,'research-nav-track');
    track.append(element('span'));
    progress.setAttribute('aria-hidden','true');
    progress.append(element('span',null,'research-nav-count'),track);
    control.append(progress);
   }
   if(page.children.length)control.classList.add('current-branch');
   item.append(control);
   if(page.children.length){
    const list=element('ul');
    list.append(...branch(page.children));
    item.append(list);
   }
   return item;
  });
  navigation.replaceChildren(...branch(pageTree(department.pages,this.page)));
  this.paintResearchProgress();
 }

 paintResearchProgress(){
  if(this.section!=='research'||!this.researchProgress)return;
  for(const control of $('management-pages').querySelectorAll('[data-research-category]')){
   const {known,total}=this.researchProgress.get(control.dataset.researchCategory);
   const progress=control.querySelector('.research-nav-progress');
   const label=total?known+' / '+total+' known':'Planned content only';
   progress.querySelector('.research-nav-track').hidden=!total;
   progress.querySelector('.research-nav-count').textContent=label;
   progress.style.setProperty('--research-completion',String(total?known/total:0));
   control.setAttribute('aria-description',label);
  }
 }

 preferredWidth(){
  const width=this.pageWidths[this.page];
  return Number.isFinite(width)?width:this.pageWidth;
 }

 remember(){
  this.preferences={section:this.section,pages:this.lastPages,widths:this.pageWidths,expanded:this.desktopOpen};
  savePreference(preferenceKey,this.preferences);
 }

 alignPopover() {
  if(!this.menu)return;
  const toolbar=$('studio-mapbar'),trigger=$(this.menu);
  const offset=trigger.getBoundingClientRect().left-toolbar.getBoundingClientRect().left;
  $(popovers[this.menu]).style.setProperty('--dropdown-anchor',offset+'px');
 }

 popover(menu) {
  this.menu=menu;
  this.alignPopover();
  for(const [id,panel] of Object.entries(popovers)){
   $(panel).hidden=id!==menu;
   $(id).setAttribute('aria-expanded',String(id===menu));
  }
 }

 setMode(mode,openFilters=false) {
  $('studio-resource-toggle').hidden=mode!==3;
  if(mode===3&&openFilters)this.popover('studio-resource-toggle');
  else if(this.menu==='studio-resource-toggle')this.popover();
 }


 updateDocks(){
  if(!this.inspector)return;
  const {panel,toolbar}=this.inspector;
  const desktop=this.desktopDocks.matches;
  const host=desktop?this.app:panel;
  if(toolbar.parentElement!==host){
   const active=toolbar.contains(document.activeElement)?document.activeElement:null;
   if(desktop)host.insertBefore(toolbar,host.querySelector('footer'));
   else host.prepend(toolbar);
   active?.focus({preventScroll:true});
  }
  const research=this.app.classList.contains('research-workspace');
  const rightOpen=!research&&!panel.hidden&&panel.dataset.collapsed!=='true';
  const leftOpen=!this.app.classList.contains('collapsed');
  if(!desktop){
   this.app.classList.remove('docks-cover-map');
   return;
  }
  const rail=this.app.querySelector('.rail').offsetWidth;
  const space=this.app.clientWidth-rail;
  // Focus mode only changes the visible tracks, never the stored dock widths.
  const left=leftOpen?(research?space:this.width??defaultWidth):null;
  const widths=dockWidths(space,left,rightOpen?this.inspector.preferredWidth():null,this.dockPriority);
  this.visibleDocks=widths;
  this.app.style.setProperty('--left-dock',widths.left+'px');
  this.app.style.setProperty('--right-dock',widths.right+'px');
  this.app.classList.toggle('docks-cover-map',widths.center===0);
  for(const [side,id] of [['left','studio-sidebar-resize'],['right','entity-resize']]){
   const edge=$(id);
   edge.setAttribute('aria-valuemin',String(widths[side+'Min']));
   edge.setAttribute('aria-valuemax',String(widths[side+'Max']));
   edge.setAttribute('aria-valuenow',String(widths[side]));
  }
  this.onChange();
 }

 resize(width,remember=true) {
  const railWidth=parseFloat(getComputedStyle(this.app).getPropertyValue('--studio-rail-width'))||0;
  const limit=this.desktopDocks.matches&&this.inspector?
   Math.max(leftMinimum,innerWidth-railWidth):
   Math.min(560,Math.max(minWidth,innerWidth-(this.mobile()?railWidth:337)));
  this.width=clamp(Math.round(width??defaultWidth),minWidth,limit);
  this.app.style.setProperty('--studio-sidebar-width',this.width+'px');
  $('studio-sidebar-resize').setAttribute('aria-valuemax',String(limit));
  $('studio-sidebar-resize').setAttribute('aria-valuenow',String(this.width));
  if(remember)this.rememberWidth();
  if(this.inspector)this.updateDocks();
  else this.onChange();
 }

 rememberWidth(){
  this.pageWidths[this.page]=this.width;
  this.remember();
 }

 setupResize() {
  const setup=(id,side)=>{
   const edge=$(id);
   if(!edge)return;
   const left=side==='left';
   const direction=left?1:-1;
   const actual=()=>this.desktopDocks.matches&&this.visibleDocks?
    this.visibleDocks[side]:(left?$('sidebar').offsetWidth:this.inspector.panel.offsetWidth);
   const setWidth=(width,remember)=>{
    this.dockPriority=side;
    if(left)this.resize(Math.min(width,this.desktopDocks.matches&&this.visibleDocks?.leftMax||innerWidth),remember);
    else {
     const limit=this.visibleDocks?.rightMax||innerWidth;
     this.inspector.setWidth(clamp(Math.round(width),rightMinimum,limit),remember);
     this.updateDocks();
    }
   };
   edge.onpointerdown=event=>{
    if(event.button!==0||!event.isPrimary)return;
    event.preventDefault();
    edge.focus({preventScroll:true});
    const {pointerId,clientX}=event;
    const width=actual();
    let moved=false;
    const move=next=>{
     if(next.pointerId!==pointerId)return;
     const delta=next.clientX-clientX;
     if(!moved&&!delta)return;
     moved=true;
     setWidth(width+direction*delta,false);
    };
    const finish=next=>{
     if(next.pointerId!==undefined&&next.pointerId!==pointerId)return;
     window.removeEventListener('pointermove',move,true);
     window.removeEventListener('pointerup',finish,true);
     window.removeEventListener('pointercancel',finish,true);
     window.removeEventListener('blur',finish);
     this.app.classList.remove('resizing-dock');
     if(edge.hasPointerCapture(pointerId))edge.releasePointerCapture(pointerId);
     if(moved){
      if(left)this.rememberWidth();
      else this.inspector.remember();
     }
    };
    window.addEventListener('pointermove',move,true);
    window.addEventListener('pointerup',finish,true);
    window.addEventListener('pointercancel',finish,true);
    window.addEventListener('blur',finish);
    edge.setPointerCapture(pointerId);
    this.app.classList.add('resizing-dock');
   };
   edge.onkeydown=event=>{
    const sizes={ArrowLeft:actual()-16*direction,ArrowRight:actual()+16*direction,
     Home:left?leftMinimum:rightMinimum,End:this.app.clientWidth};
    if(!Object.hasOwn(sizes,event.key))return;
    event.preventDefault();
    setWidth(sizes[event.key],true);
   };
  };
  setup('studio-sidebar-resize','left');
  if(this.inspector){
   setup('entity-resize','right');
   $('entity-resize').title='Drag to resize · Double-click to reset';
   $('entity-resize').ondblclick=()=>{
    this.dockPriority='right';
    this.inspector.setWidth(null);
    this.updateDocks();
   };
  }
 }
}
