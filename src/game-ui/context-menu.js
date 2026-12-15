import {button, element} from './ui.js';
import {icon} from '../studio/radial.js';

// Actions declare availability against a snapshot of the clicked site.
// The map supplies commands, so menu rendering never changes game state.
export const planetActions = [
 {id:'inspect', label:'Inspect location', icon:'inspect', run:({location,api})=>api.inspect(location)},
 {id:'settlement', label:'Inspect settlement', icon:'place', available:site=>site.settlement,
  run:({settlement,api})=>api.entity(settlement)},
 {id:'facility', label:'Inspect facility', icon:'inspect', available:site=>site.facility,
  run:({facility,api})=>api.inspectFacility(facility)},
 {id:'correct-entity', label:'Correct position', icon:'place', available:site=>site.canCorrect,
  run:({facility,settlement,api})=>api.correct(facility??settlement.record)},
 {id:'edit-worksite', label:'Edit operating region', icon:'region', available:site=>site.canEditRegion,
  run:({facility,api})=>api.editRegion(facility)},
 {id:'remove-entity', label:site=>site.removalLabel, icon:'close', available:site=>Boolean(site.removalLabel),
  run:({facility,settlement,api})=>api.remove(facility??settlement.record)},
 {id:'plan-building', label:'Plan building here', icon:'plus', available:site=>site.canBuild,
  run:({location,api})=>api.place('stockpile',location)},
 {id:'designate-worksite', label:'Designate worksite here', icon:'region', available:site=>site.canDesignate,
  run:({location,land,api})=>api.place(land?'food-gathering':'fishing',location)},
 {id:'nation', label:'Inspect nation', icon:'region', available:site=>site.nation,
  run:({nation,api})=>api.entity(nation)},
 {id:'resources', label:'Inspect resources', icon:'resource', available:()=>true,
  run:({location,api})=>api.resources(location)},
 {id:'founding-site', label:'Preview founding site', icon:'plus', available:site=>site.canPreview,
  run:({location,api})=>api.preview(location)},
 {id:'focus', label:'Center globe here', icon:'focus', run:({location,api})=>api.focus(location)},
 {id:'measure', label:'Measure from here', icon:'link', run:({location,api})=>api.measure(location)},
 {id:'coordinates', label:'Copy coordinates', icon:'text', run:({location,api})=>api.copy(location)}
];

export class PlanetContextMenu {
 constructor(canvas, actions, context) {
  this.canvas=canvas;
  this.root=document.getElementById('globe-context-menu');
  this.actions=actions;
  canvas.addEventListener('contextmenu',event=>{
   event.preventDefault();
   if(event.pointerType==='touch')return;
   const bounds=canvas.getBoundingClientRect();
   const keyboard=event.clientX===0&&event.clientY===0;
   const x=keyboard?bounds.left+bounds.width/2:event.clientX;
   const y=keyboard?bounds.top+bounds.height/2:event.clientY;
   const site=context(x,y);
   if(site)this.open(x,y,site);
   else this.close();
  });
  document.addEventListener('pointerdown',event=>{
   if(!this.root.contains(event.target))this.close();
  },true);
  document.addEventListener('focusin',event=>{
   if(!this.root.contains(event.target))this.close();
  });
  for(const event of ['resize','blur'])window.addEventListener(event,()=>this.close());
  canvas.addEventListener('wheel',()=>this.close(),{passive:true});
  this.root.addEventListener('keydown',event=>this.keydown(event));
 }

 open(x,y,site) {
  this.items=this.actions.filter(action=>!action.available||action.available(site)).map(action=>{
   const control=button(null,()=>{
    this.close(true);
    action.run(site);
   });
   control.append(icon(action.icon),element('span',typeof action.label==='function'?action.label(site):action.label));
   control.setAttribute('role','menuitem');
   control.dataset.action=action.id;
   control.tabIndex=-1;
   return control;
  });
  this.root.replaceChildren(element('div',site.label,'section-title'),...this.items);
  this.root.hidden=false;
  const edge=8;
  this.root.style.left=Math.max(edge,Math.min(x,innerWidth-this.root.offsetWidth-edge))+'px';
  this.root.style.top=Math.max(edge,Math.min(y,innerHeight-this.root.offsetHeight-edge))+'px';
  this.items[0]?.focus({preventScroll:true});
 }

 close(restoreFocus=false) {
  if(this.root.hidden)return;
  this.root.hidden=true;
  if(restoreFocus)this.canvas.focus({preventScroll:true});
 }

 keydown(event) {
  if(event.key==='Escape'){event.preventDefault();this.close(true);return;}
  const index=this.items.indexOf(document.activeElement);
  const count=this.items.length;
  const next={ArrowDown:(index+1)%count,ArrowUp:(index+count-1)%count,Home:0,End:count-1}[event.key];
  if(next===undefined)return;
  event.preventDefault();
  this.items[next]?.focus({preventScroll:true});
 }
}
