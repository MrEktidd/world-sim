import {icon} from './radial.js';
import {clamp} from '../geo.js';
import {$} from './dialog.js';

import {availableDepartments} from '../game-ui/departments.js';
import {button, element, readPreference, savePreference} from '../game-ui/ui.js';

const preferenceKey='world-sim.management.v1';
const popovers={'show-layers':'studio-layers','studio-tools-toggle':'studio-tools','studio-resource-toggle':'studio-resource-panel'};

export class WorkspaceLayout {
 constructor(onChange) {
  this.app=$('atlas-app');
  this.onChange=onChange;
  this.content=$('management-content');
  this.preferences=readPreference(preferenceKey);
  this.lastPages={...this.preferences.pages};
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
    const property=target===$('map-chrome')?'--globe-height':'--mapbar-height';
    $('viewport').style.setProperty(property,target.offsetHeight+'px');
   }
  });
  mapHeight.observe($('map-chrome'));
  mapHeight.observe($('studio-mapbar'));
  $('studio-sidebar-resize').title='Drag to resize · Double-click to reset';
  $('studio-sidebar-resize').ondblclick=()=>this.resize(274);
  for(const [id,panel] of Object.entries(popovers))$(id).onclick=()=>this.popover($(panel).hidden?id:null);
  $('studio-tools').addEventListener('click',event=>{if(event.target.closest('button'))this.popover();});
  document.addEventListener('pointerdown',event=>{
   if(this.menu&&!$('studio-mapbar').contains(event.target))this.popover();
  },true);
  window.addEventListener('resize',()=>{
   if(this.width&&!this.mobile())this.resize(this.width,false);
  });
  this.setupResize();
 }

 mount(context) {
  this.popover();
  this.history=[];
  this.scroll.clear();
  this.section=this.page=null;
  this.desktopOpen=this.preferences.expanded!==false;
  this.setContext(context);
  this.navigate(this.preferences.section,!this.mobile()&&this.desktopOpen,false);
  this.resize(Number.isFinite(this.preferences.width)?this.preferences.width:274,false);
 }

 setContext(context) {
  this.departments=availableDepartments(context);
  const rail=$('department-navigation');
  const utilities=$('utility-navigation');
  rail.replaceChildren();
  utilities.querySelectorAll('[data-workspace]').forEach(item=>item.remove());
  this.nav=this.departments.map(department=>{
   const control=button(null,()=>this.navigate(department.id,this.section!==department.id||!this.expanded()),'rail-btn');
   control.dataset.workspace=department.id;
   control.title=department.label;
   control.setAttribute('aria-controls','sidebar');
   control.append(icon(department.icon),element('small',department.label));
   if(department.utility)utilities.prepend(control);
   else rail.append(control);
   return control;
  });
  if(this.section)this.navigate(this.section,this.expanded(),false,this.page);
 }

 mobile(){return innerWidth<=760;}

 expanded() {
  return this.mobile()?this.app.classList.contains('sidebar-open'):!this.app.classList.contains('collapsed');
 }

 collapse(){
  this.navigate(this.section,false);
  this.nav.find(control=>control.dataset.workspace===this.section)?.focus();
 }

 openPage(pageId) {
  const department=this.departments.find(item=>item.pages.some(page=>page.id===pageId));
  if(department)this.navigate(department.id,true,true,pageId);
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

 navigate(section,open=true,remember=true,pageId,pushHistory=remember) {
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
  const previousPage=this.page;
  this.section=department.id;
  this.page=page.id;
  this.lastPages[this.section]=this.page;
  if(!this.mobile())this.desktopOpen=open;
  this.app.classList.toggle('sidebar-open',this.mobile()&&open);
  this.app.classList.toggle('collapsed',!open&&!this.mobile());
  $('studio-section-title').textContent=department.label;
  $('management-back').disabled=!this.history.length;
  for(const panel of this.pages)panel.hidden=panel.id!==page.component;
  for(const control of this.nav)control.setAttribute('aria-pressed',String(control.dataset.workspace===this.section&&open));
  this.pageNav=$('management-pages');
  this.pageNav.replaceChildren(...department.pages.map(item=>{
   const control=button(item.label,()=>{
    this.openPage(item.id);
    this.pageNav.querySelector('[aria-current="page"]')?.focus();
   });
   if(item.id===this.page)control.setAttribute('aria-current','page');
   return control;
  }));
  if(previousPage!==this.page)this.content.scrollTop=this.scroll.get(this.page)??0;
  if(remember)this.remember();
  this.onChange();
 }

 remember(){
  this.preferences={section:this.section,pages:this.lastPages,width:this.width,expanded:this.desktopOpen};
  savePreference(preferenceKey,this.preferences);
 }

 popover(menu) {
  this.menu=menu;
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


 resize(width,remember=true) {
  this.width=clamp(width,220,this.mobile()?420:Math.min(420,innerWidth*.52));
  this.app.style.setProperty('--studio-sidebar-width',this.width+'px');
  $('studio-sidebar-resize').setAttribute('aria-valuenow',String(Math.round(this.width)));
  if(remember)this.remember();
  this.onChange();
 }

 setupResize() {
  const edge=$('studio-sidebar-resize');
  edge.onpointerdown=event=>{
   if(event.button!==0)return;
   const x=event.clientX,w=$('sidebar').offsetWidth;
   edge.setPointerCapture(event.pointerId);
   edge.onpointermove=move=>this.resize(w+move.clientX-x,false);
  };
  edge.onlostpointercapture=()=>{edge.onpointermove=null;this.remember();};
  edge.onkeydown=event=>{
   const sizes={ArrowLeft:this.width-16,ArrowRight:this.width+16,Home:220,End:420};
   if(!Object.hasOwn(sizes,event.key))return;
   event.preventDefault();
   this.resize(sizes[event.key]);
  };
 }
}
