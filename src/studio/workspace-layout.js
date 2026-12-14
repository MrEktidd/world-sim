import {icon} from './radial.js';
import {clamp} from '../geo.js';
import {$} from './dialog.js';

import {availableDepartments, pageTree} from '../game-ui/departments.js';
import {button, element, readPreference, savePreference} from '../game-ui/ui.js';

const defaultWidth=425, minWidth=300, maxWidth=850;
const preferenceKey='world-sim.management.v1';
const popovers={'show-layers':'studio-layers','studio-tools-toggle':'studio-tools','studio-resource-toggle':'studio-resource-panel'};

export class WorkspaceLayout {
 constructor(onChange) {
  this.app=$('atlas-app');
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
    if(target===$('map-chrome')){
     this.app.style.setProperty('--globe-height',target.offsetHeight+'px');
     this.app.style.setProperty('--map-chrome-width',target.clientWidth+'px');
    }else{
     this.app.style.setProperty('--mapbar-height',target.offsetHeight+'px');
    }
   }
  });
  mapHeight.observe($('map-chrome'));
  mapHeight.observe($('studio-mapbar'));
  $('studio-sidebar-resize').title='Drag to resize · Double-click to reset';
  $('studio-sidebar-resize').ondblclick=()=>{
   delete this.pageWidths[this.page];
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
  this.setContext(context);
  this.navigate(this.preferences.section,!this.mobile()&&this.desktopOpen,false);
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
  $('management-department').textContent=department.label;
  $('studio-section-title').textContent=page.label;
  $('management-back').disabled=!this.history.length;
  for(const panel of this.pages)panel.hidden=panel.id!==page.component;
  for(const control of this.nav)control.setAttribute('aria-pressed',String(control.dataset.workspace===this.section&&open));
  this.renderPages(department);
  if(previousPage!==this.page){
   this.pageWidth=page.width??defaultWidth;
   this.resize(this.preferredWidth(),false);
   this.content.scrollTop=this.scroll.get(this.page)??0;
  }
  if(remember)this.remember();
  this.onChange();
 }

 renderPages(department){
  const navigation=$('management-pages');
  const branch=pages=>pages.map(page=>{
   const item=element('li');
   const control=button(page.label,()=>{
    this.openPage(page.id);
    navigation.querySelector('[aria-current="page"]')?.focus();
   });
   control.setAttribute('aria-controls',page.component);
   if(page.id===this.page)control.setAttribute('aria-current','page');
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
 }

 preferredWidth(){
  const width=this.pageWidths[this.page];
  return Number.isFinite(width)?width:this.pageWidth;
 }

 remember(){
  this.preferences={section:this.section,pages:this.lastPages,widths:this.pageWidths,expanded:this.desktopOpen};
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
  const limit=innerWidth>960?maxWidth:Math.min(560,Math.max(minWidth,innerWidth-(this.mobile()?54:337)));
  this.width=clamp(Math.round(width),minWidth,limit);
  this.app.style.setProperty('--studio-sidebar-width',this.width+'px');
  $('studio-sidebar-resize').setAttribute('aria-valuemax',String(limit));
  $('studio-sidebar-resize').setAttribute('aria-valuenow',String(this.width));
  if(remember)this.rememberWidth();
  this.onChange();
 }

 rememberWidth(){
  this.pageWidths[this.page]=this.width;
  this.remember();
 }

 setupResize() {
  const edge=$('studio-sidebar-resize');
  edge.onpointerdown=event=>{
   if(event.button!==0)return;
   const x=event.clientX;
   const w=this.content.offsetWidth+$('management-navigation').offsetWidth;
   edge.setPointerCapture(event.pointerId);
   edge.onpointermove=move=>this.resize(w+move.clientX-x,false);
  };
  edge.onlostpointercapture=()=>{edge.onpointermove=null;this.rememberWidth();};
  edge.onkeydown=event=>{
   const sizes={ArrowLeft:this.width-16,ArrowRight:this.width+16,Home:minWidth,End:maxWidth};
   if(!Object.hasOwn(sizes,event.key))return;
   event.preventDefault();
   this.resize(sizes[event.key]);
  };
 }
}
