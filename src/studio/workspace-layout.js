import {icon} from './radial.js';
import {clamp} from '../geo.js';
import {$} from './dialog.js';

const names={atlas:'Nation',library:'Library',data:'World Data',history:'Chronicle',settings:'Settings'};
const popovers={'show-layers':'studio-layers','studio-tools-toggle':'studio-tools','studio-resource-toggle':'studio-resource-panel'};

export class WorkspaceLayout {
 constructor(onChange) {
  this.app=$('atlas-app');
  this.onChange=onChange;
  this.nav=[...document.querySelectorAll('[data-workspace]')];
  const glyphs={atlas:'globe',library:'article',data:'data',history:'clock',settings:'settings'};
  for(const button of this.nav){
   const placeholder=button.querySelector('[aria-hidden]');
   if(placeholder)placeholder.replaceChildren(icon(glyphs[button.dataset.workspace]));
  }
  this.panels=[...$('sidebar').querySelectorAll('[data-panel]')];
  for (const control of this.nav) {
   control.onclick=()=>this.navigate(control.dataset.workspace,
    this.section===control.dataset.workspace&&this.expanded()?false:true);
  }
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

 mount(layout) {
  this.popover();
  this.desktopOpen=layout.expanded!==false;
  this.navigate(Object.hasOwn(names,layout.section)?layout.section:'atlas',!this.mobile()&&layout.expanded!==false,false);
  this.resize(Number.isFinite(layout.width)?layout.width:274,false);
 }

 mobile(){return innerWidth<=760;}

 expanded() {
  return this.mobile()?this.app.classList.contains('sidebar-open'):!this.app.classList.contains('collapsed');
 }

 collapse(){
  this.navigate(this.section,false);
  this.nav.find(control=>control.dataset.workspace===this.section)?.focus();
 }

 navigate(section,open=true,remember=true) {
  this.popover();
  if(!this.mobile())this.desktopOpen=open;
  if(this.section!==section)$('sidebar').scrollTop=0;
  this.section=section;
  this.app.classList.toggle('sidebar-open',this.mobile()&&open);
  this.app.classList.toggle('collapsed',!open&&!this.mobile());
  $('studio-section-title').textContent=names[section];
  for(const panel of this.panels)panel.hidden=panel.dataset.panel!==section;
  for(const control of this.nav)control.setAttribute('aria-pressed',String(control.dataset.workspace===section&&open));
  if(remember)this.onChange();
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
  if(remember)this.onChange();
 }

 setupResize() {
  const edge=$('studio-sidebar-resize');
  edge.onpointerdown=event=>{
   if(event.button!==0)return;
   const x=event.clientX,w=$('sidebar').offsetWidth;
   edge.setPointerCapture(event.pointerId);
   edge.onpointermove=move=>this.resize(w+move.clientX-x,false);
  };
  edge.onlostpointercapture=()=>{edge.onpointermove=null;this.onChange();};
  edge.onkeydown=event=>{
   const sizes={ArrowLeft:this.width-16,ArrowRight:this.width+16,Home:220,End:420};
   if(!Object.hasOwn(sizes,event.key))return;
   event.preventDefault();
   this.resize(sizes[event.key]);
  };
 }
}
