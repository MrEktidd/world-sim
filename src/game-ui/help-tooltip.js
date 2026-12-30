// Shared, bounded contextual previews. A root surface may own one transient
// child preview; roots and their children survive pointer/focus transit.
let serial=0,stack=[],pending=null,watch=null;
const EDGE=8,GAP=7,GRACE=280;
const cancelOpen=tip=>{
 if(!pending||tip&&pending.tip!==tip)return;
 clearTimeout(pending.timer);pending=null;
};
const stopClose=tip=>{clearTimeout(tip.closeTimer);tip.closeTimer=0;};
const active=tip=>stack.includes(tip);
const visible=el=>el?.isConnected&&el.getClientRects().length>0;
const owns=(tip,node)=>!!node&&(tip.trigger.contains(node)||tip.bubble?.contains(node));
const focused=tip=>tip.trigger.matches(':focus-visible')||tip.bubble?.contains(document.activeElement);
const hovered=tip=>tip.trigger.matches(':hover')||tip.bubble?.matches(':hover');
const childOf=(surface,tip)=>tip.parentSurface===surface||surface.contains(tip.trigger);
const emit=surface=>surface?.dispatchEvent(new CustomEvent('help-tip-change'));
const parentTipOf=tip=>stack.find(candidate=>candidate.bubble===tip.parentSurface);

/** The surface keeps its own lifetime, including transit into a body/popover child. */
export const hasHelpTipWithin=surface=>stack.some(t=>childOf(surface,t));
export const helpTipContains=(surface,node)=>stack.some(t=>childOf(surface,t)&&owns(t,node));

function removeFrom(index){
 if(index<0||index>=stack.length)return;
 const removed=stack.splice(index),affected=new Set();
 for(const tip of removed.reverse()){
  stopClose(tip);
  const {bubble,trigger,native,preview,parentSurface}=tip;
  if(parentSurface)affected.add(parentSurface);
  if(native&&bubble.matches(':popover-open'))bubble.hidePopover();
  bubble.hidden=true;
  trigger.classList.remove('help-tip-open');
  if(preview){
   const ids=(trigger.getAttribute('aria-describedby')??'').split(/\s+/).filter(id=>id&&id!==bubble.id);
   if(ids.length)trigger.setAttribute('aria-describedby',ids.join(' '));
   else trigger.removeAttribute('aria-describedby');
   bubble.remove();
  }
 }
 for(const surface of affected){
  emit(surface);
  const parent=stack.find(t=>t.bubble===surface);
  if(parent)deferClose(parent);
 }
 if(!stack.length)watch?.disconnect();
}
function dismiss(tip){removeFrom(stack.indexOf(tip));}
export function dismissHelpTip(){cancelOpen();removeFrom(0);}
export function dismissHelpTipWithin(surface){
 if(pending&&surface.contains(pending.tip.trigger))cancelOpen();
 removeFrom(stack.findIndex(t=>childOf(surface,t)));
}

function position(tip){
 const {bubble,trigger,host,native}=tip,anchor=trigger.getBoundingClientRect(),viewport=window.visualViewport;
 let left=viewport?.offsetLeft??0,top=viewport?.offsetTop??0;
 let right=left+(viewport?.width??document.documentElement.clientWidth);
 let bottom=top+(viewport?.height??window.innerHeight),originX=0,originY=0;
 if(!native&&host!==document.body){
  const bounds=host.getBoundingClientRect();
  originX=bounds.left+host.clientLeft;originY=bounds.top+host.clientTop;
  left=Math.max(left,originX);top=Math.max(top,originY);
  right=Math.min(right,originX+host.clientWidth);bottom=Math.min(bottom,originY+host.clientHeight);
 }
 bubble.style.maxWidth=Math.max(1,right-left-EDGE*2)+'px';
 bubble.style.maxHeight=Math.max(1,bottom-top-EDGE*2)+'px';
 const {width,height}=bubble.getBoundingClientRect();
 // Nested previews use the immediate reference, not the whole ledger. A
 // four-column tooltip can fill the screen: a nearby side placement still
 // leaves the hovered link reachable and avoids its scroll clipping.
 if(tip.side||tip.parentSurface){
  const panel=tip.side&&tip.side!=='near'?trigger.closest(tip.side)?.getBoundingClientRect()??anchor:anchor;
  const leftRoom=panel.left-left-EDGE-GAP,rightRoom=right-panel.right-EDGE-GAP;
  if(Math.max(leftRoom,rightRoom)>=width){
   const x=rightRoom>=width?panel.right+GAP:panel.left-GAP-width;
   const y=Math.max(top+EDGE,Math.min(bottom-height-EDGE,anchor.top));
   bubble.style.left=(x-originX)+'px';bubble.style.top=(y-originY)+'px';
   return;
  }
 }
 const below=bottom-anchor.bottom-GAP-EDGE,above=anchor.top-top-GAP-EDGE;
 const placeAbove=height>below&&above>below;
 const room=Math.max(1,placeAbove?above:below);
 if(height>room)bubble.style.maxHeight=room+'px';
 const x=Math.max(left+EDGE,Math.min(right-width-EDGE,(anchor.left+anchor.right-width)/2));
 const y=Math.max(top+EDGE,placeAbove?anchor.top-GAP-Math.min(room,height):anchor.bottom+GAP);
 bubble.style.left=(x-originX)+'px';bubble.style.top=(y-originY)+'px';
}

function show(tip,pinned=false){
 cancelOpen();
 if(active(tip)){stopClose(tip);tip.pinned||=pinned;return;}
 if(!visible(tip.trigger))return;
 const parentSurface=tip.trigger.closest('[data-help-surface]');
 const parentIndex=stack.findIndex(t=>t.bubble===parentSurface);
 // Root and one child only, including when a root lives outside this module.
 if(parentIndex>=0&&stack[parentIndex].parentSurface)return;
 tip.parentSurface=parentSurface;
 if(parentIndex>=0){removeFrom(parentIndex+1);stopClose(stack[parentIndex]);}
 else removeFrom(0);
 if(tip.preview){
  createBubble(tip,tip.trigger.closest('dialog')??document.body);
  describe(tip.trigger,tip.bubble.id);
 }
 stack.push(tip);tip.pinned=pinned;
 tip.trigger.classList.add('help-tip-open');
 tip.bubble.hidden=false;
 if(tip.native)tip.bubble.showPopover();
 position(tip);
 emit(parentSurface);
 watch??=new MutationObserver(()=>{
  const invalid=stack.findIndex(t=>!visible(t.trigger)||t.parentSurface&&!visible(t.parentSurface));
  if(invalid>=0)removeFrom(invalid);
 });
 watch.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','inert']});
}

function deferClose(tip){
 if(!active(tip)||tip.pinned)return;
 stopClose(tip);
 tip.closeTimer=setTimeout(()=>{
  if(!active(tip)||hovered(tip)||focused(tip)||stack.some(t=>t.parentSurface===tip.bubble))return;
  dismiss(tip);
 },GRACE);
}

let listening=false;
function listen(){
 if(listening)return;
 listening=true;
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!stack.length)return;
  // The child is a distinct level; leave its parent and the modal beneath.
  event.preventDefault();event.stopImmediatePropagation();
  const tip=stack.at(-1),focusInBubble=tip.bubble.contains(document.activeElement);
  dismiss(tip);
  if(focusInBubble&&visible(tip.trigger)){tip.suppressFocus=true;tip.trigger.focus({preventScroll:true});tip.suppressFocus=false;}
 },true);
 document.addEventListener('pointerdown',event=>{
  cancelOpen();
  const index=stack.findIndex(t=>owns(t,event.target)||t.parentSurface?.contains(event.target));
  if(index<0)removeFrom(0);
  else if(!owns(stack[index],event.target))removeFrom(index);
  else if(index<stack.length-1&&!owns(stack[index+1],event.target))removeFrom(index+1);
 },true);
 window.addEventListener('scroll',event=>{
  if(!stack.length)return;
  const target=event.target instanceof Node?event.target:null;
  const inside=stack.findIndex(t=>t.bubble.contains(target));
  if(inside>=0)removeFrom(inside+1);
  else dismissHelpTip();
 },true);
 window.addEventListener('resize',dismissHelpTip);
 window.visualViewport?.addEventListener('resize',dismissHelpTip);
 window.visualViewport?.addEventListener('scroll',dismissHelpTip);
}

function describe(element,id){
 if(!element)return;
 element.setAttribute('aria-describedby',[element.getAttribute('aria-describedby'),id].filter(Boolean).join(' '));
}

function focusable(surface){
 return [...surface.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(visible);
}
function createBubble(tip,host){
 const bubble=document.createElement('div'),heading=document.createElement('strong'),copy=document.createElement('p');
 const native=typeof bubble.showPopover==='function';
 bubble.id='help-tip-'+ ++serial;bubble.className='help-tooltip';bubble.hidden=true;
 bubble.setAttribute('role','tooltip');bubble.dataset.helpSurface='';
 if(native)bubble.setAttribute('popover','manual');
 else if(host!==document.body)bubble.classList.add('help-tooltip-dialog-fallback');
 if(tip.preview)bubble.classList.add('help-tooltip-preview');
 if(tip.parentSurface)bubble.classList.add('help-tooltip-secondary');
 heading.className='help-tooltip-title';heading.textContent=tip.title;
 const content=tip.content?.()??{};
 copy.textContent=content.text??tip.text??'';
 bubble.append(heading,copy);
 if(content.extra)bubble.append(content.extra);
 if(tip.hint)bubble.append(Object.assign(document.createElement('div'),{
  className:'help-tooltip-hint',textContent:tip.hint,
 }));
 if(tip.color)bubble.style.setProperty('--tip-reference-color',tip.color);
 // Reuse the catalogue's resolved item art. CSS paints it behind the data,
 // without adding an interactive or accessible element to the preview.
 if(tip.artSrc){
  bubble.classList.add('help-tooltip-item-art');
  bubble.style.setProperty('--tip-item-art',`url(${JSON.stringify(tip.artSrc)})`);
 }
 if(bubble.querySelector('button,a[href],input,select,[tabindex="0"]')){
  bubble.setAttribute('role','region');bubble.setAttribute('aria-label',tip.title+' details');
 }
 host.append(bubble);
 Object.assign(tip,{bubble,heading,copy,host,native});
 bubble.addEventListener('pointerenter',()=>{stopClose(tip);const parent=parentTipOf(tip);if(parent)stopClose(parent);});
 bubble.addEventListener('pointerleave',()=>deferClose(tip));
 bubble.addEventListener('focusin',()=>stopClose(tip));
 bubble.addEventListener('focusout',()=>deferClose(tip));
 bubble.addEventListener('keydown',event=>{
  if(event.key!=='Tab'||!event.shiftKey||focusable(bubble)[0]!==event.target)return;
  event.preventDefault();tip.trigger.focus({preventScroll:true});
 });
}

function bindTip(tip){
 listen();
 const {trigger}=tip;
 trigger.addEventListener('pointerenter',event=>{
  if(event.pointerType==='touch')return;
  if(active(tip)){stopClose(tip);return;}
  cancelOpen();
  pending={tip,timer:setTimeout(()=>{pending=null;if(trigger.matches(':hover'))show(tip);},260)};
 });
 trigger.addEventListener('pointerleave',()=>{
  if(active(tip))deferClose(tip);
  else cancelOpen(tip);
 });
 trigger.addEventListener('focus',()=>{if(!tip.suppressFocus&&trigger.matches(':focus-visible'))show(tip);});
 trigger.addEventListener('blur',()=>{if(active(tip))deferClose(tip);});
 trigger.addEventListener('keydown',event=>{
  if(event.key!=='ArrowDown'&&!(event.key==='Tab'&&!event.shiftKey))return;
  if(!active(tip)&&event.key==='ArrowDown')show(tip);
  if(!active(tip))return;
  const first=focusable(tip.bubble)[0];
  if(first){event.preventDefault();first.focus();}
 });
 if(tip.preview&&!tip.inspect){
  // The reference owns activation. Touch taps follow it immediately.
  trigger.addEventListener('click',dismissHelpTip);
 }else trigger.addEventListener('click',()=>{if(active(tip)&&tip.pinned)dismiss(tip);else show(tip,true);});
}

/** Hover or keyboard-focus explanation for an existing action. Lazily mounted. */
export function addHelpPreview(trigger,{title,text,hint,color,content,side,artSrc,inspect=false}){
 bindTip({trigger,title,text,hint,color,content,side,artSrc,inspect,preview:true,pinned:false});
}

/** The shared compact help control. Set a meaningful accessible name. */
export function helpTrigger(label){
 const trigger=document.createElement('button'),icon=document.createElement('span');
 trigger.type='button';trigger.className='help-tip-trigger';
 icon.textContent='?';icon.setAttribute('aria-hidden','true');trigger.append(icon);
 trigger.setAttribute('aria-label',label);
 return trigger;
}

/** Insert a separate help button beside a setting/action, not inside it. */
export function addHelpTip(slot,{title,text,control}){
 const trigger=helpTrigger('Help: '+title);
 const tip={trigger,title,text,pinned:false};
 createBubble(tip,slot.closest('dialog')??document.body);
 const update=(label,message)=>{
  trigger.setAttribute('aria-label','Help: '+label);
  tip.heading.textContent=label;tip.copy.textContent=message;
  if(active(tip))position(tip);
 };
 update(title,text);describe(trigger,tip.bubble.id);describe(control,tip.bubble.id);
 slot.append(trigger);
 bindTip(tip);
 return {trigger,update};
}
