import {clamp} from '../geo.js';

const paths = {
 people:'M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM5 20v-2a7 7 0 0 1 14 0v2M4 12a3 3 0 0 1 0-5m16 0a3 3 0 0 1 0 5',
 globe:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3a14 14 0 0 0 0 18m0-18a14 14 0 0 1 0 18',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v6l4 2',
 settings:'M9 4h6l1 3 3 1 2 4-2 4-3 1-1 3H9l-1-3-3-1-2-4 2-4 3-1z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
 article:'M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7m-7 4h7',
 place:'M18 9c0 4-6 10-6 10S6 13 6 9a6 6 0 1 1 12 0Z M14 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
 region:'M4 7 15 4l5 10-8 6-8-5z M4 7h.01M15 4h.01m5 10h.01m-8 6h.01',
 resource:'m3 9 4-5h10l4 5-9 11Zm0 0h18M8 9l4 11 4-11',
 inspect:'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm4.5 10.5 4 4',
 focus:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5m-8-5v4m-2-2h4',
 link:'m11 7 2-2a4 4 0 0 1 6 6l-2 2m-4 4-2 2a4 4 0 0 1-6-6l2-2m2 4 6-6',
 text:'M4 6h16M4 10h12M4 14h16M4 18h10',
 media:'M3 5h18v14H3zm0 11 6-6 4 4 2-2 6 5M16 9h.01',
 table:'M4 5h16v14H4zm0 5h16M4 14h16M10 5v14',
 data:'M5 19V9m7 10V5m7 14V12 M3 21h18',
 back:'m14 5-7 7 7 7',
 close:'m6 6 12 12M18 6 6 18',
 plus:'M12 5v14M5 12h14'
};

export function icon(name) {
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 24 24');
 svg.setAttribute('aria-hidden','true');
 svg.setAttribute('fill','none');
 svg.setAttribute('stroke','currentColor');
 svg.setAttribute('stroke-width','1.55');
 svg.setAttribute('stroke-linecap','round');
 svg.setAttribute('stroke-linejoin','round');
 const path=document.createElementNS(ns,'path');
 path.setAttribute('d',paths[name]??paths.plus);
 svg.append(path);
 return svg;
}

export class RadialMenu {
 constructor() {
  this.root=document.createElement('div');
  this.root.className='studio-radial';
  this.root.setAttribute('role','menu');
  this.root.hidden=true;
  document.body.append(this.root);
  this.root.addEventListener('keydown',event=>this.keydown(event));
  this.root.addEventListener('contextmenu',event=>event.preventDefault());
  document.addEventListener('pointerdown',event=>{
   if(!this.root.hidden&&!this.root.contains(event.target))this.close(false);
  },true);
  for(const type of ['resize','blur'])window.addEventListener(type,()=>this.close(false));
 }

 open(x,y,label,actions,origin) {
  this.stack=[{label,actions}];
  this.origin=origin;
  const radius=innerWidth<420?124:145;
  this.root.style.left=clamp(x,radius,Math.max(radius,innerWidth-radius))+'px';
  this.root.style.top=clamp(y,radius,Math.max(radius,innerHeight-radius))+'px';
  this.root.hidden=false;
  this.render();
 }

 render() {
  const {label,actions}=this.stack.at(-1);
  this.root.setAttribute('aria-label',label);
  this.root.classList.toggle('radial-compact',actions.length>=6);
  this.root.replaceChildren();
  const hub=document.createElement('button');
  hub.type='button';
  hub.className='radial-hub';
  hub.append(icon(this.stack.length>1?'back':'close'));
  hub.setAttribute('role','menuitem');
  hub.setAttribute('aria-label',this.stack.length>1?'Back':'Close menu');
  hub.onclick=()=>this.back();
  const caption=document.createElement('span');
  caption.textContent=label;
  hub.append(caption);
  this.items=actions.map(({name,glyph,children,run},index)=>{
   const button=document.createElement('button');
   button.type='button';
   button.className='radial-choice';
   button.setAttribute('role','menuitem');
   button.tabIndex=-1;
   if(children)button.setAttribute('aria-haspopup','menu');
   const angle=index*2*Math.PI/actions.length+(actions.length===4?Math.PI/4:0);
   button.style.setProperty('--rx',Math.sin(angle).toFixed(4));
   button.style.setProperty('--ry',(-Math.cos(angle)).toFixed(4));
   button.append(icon(glyph));
   const text=document.createElement('span');
   text.textContent=name;
   button.append(text);
   if(children){
    const arrow=document.createElement('i');
    arrow.setAttribute('aria-hidden','true');
    arrow.textContent='›';
    button.append(arrow);
   }
   button.onclick=()=>{
    if(children){
     this.stack.push({label:name,actions:children});
     this.render();
    }else{
     this.close(true);
     run();
    }
   };
   return button;
  });
  this.root.append(hub,...this.items);
  this.items[0]?.focus({preventScroll:true});
 }

 back() {
  if(this.stack.length===1){this.close(true);return;}
  this.stack.pop();
  this.render();
 }

 keydown(event) {
  const key=event.key;
  if(key==='Escape'||key==='Backspace'){
   event.preventDefault();
   event.stopPropagation();
   this.back();
   return;
  }
  if(!['ArrowRight','ArrowDown','ArrowLeft','ArrowUp','Home','End','Tab'].includes(key))return;
  event.preventDefault();
  const list=key==='Tab'?[...this.items,this.root.firstElementChild]:this.items;
  const index=list.indexOf(document.activeElement);
  const step=['ArrowLeft','ArrowUp'].includes(key)||event.shiftKey?-1:1;
  list[key==='Home'?0:key==='End'?list.length-1:(index+step+list.length)%list.length]?.focus();
 }

 close(restore) {
  if(this.root.hidden)return;
  this.root.hidden=true;
  if(restore)this.origin?.focus({preventScroll:true});
 }
}
