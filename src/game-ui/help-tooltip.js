// Shared contextual help for separate help buttons and inline previews.
let serial=0,active=null,pending=0,watch=null;
const EDGE=8,GAP=7;
const stopTimer=()=>{clearTimeout(pending);pending=0;};

export function dismissHelpTip(){
 stopTimer();
 if(!active)return;
 const {bubble,trigger,native,preview}=active;
 active=null;
 if(native)bubble.hidePopover();
 bubble.hidden=true;
 trigger.classList.remove('help-tip-open');
 if(preview){
  watch?.disconnect();
  const ids=(trigger.getAttribute('aria-describedby')??'').split(/\s+/).filter(id=>id&&id!==bubble.id);
  if(ids.length)trigger.setAttribute('aria-describedby',ids.join(' '));
  else trigger.removeAttribute('aria-describedby');
  bubble.remove();
 }
}

function position(tip){
 const {bubble,trigger,host,native}=tip,anchor=trigger.getBoundingClientRect();
 const viewport=window.visualViewport;
 let left=viewport?.offsetLeft??0,top=viewport?.offsetTop??0;
 let right=left+(viewport?.width??document.documentElement.clientWidth);
 let bottom=top+(viewport?.height??window.innerHeight),originX=0,originY=0;
 if(!native&&host!==document.body){
  const bounds=host.getBoundingClientRect();
  originX=bounds.left+host.clientLeft;
  originY=bounds.top+host.clientTop;
  left=Math.max(left,originX);top=Math.max(top,originY);
  right=Math.min(right,originX+host.clientWidth);bottom=Math.min(bottom,originY+host.clientHeight);
 }
 bubble.style.maxWidth=Math.max(1,right-left-EDGE*2)+'px';
 bubble.style.maxHeight=Math.max(1,bottom-top-EDGE*2)+'px';
 const {width,height}=bubble.getBoundingClientRect();
 if(tip.side){
  const panel=trigger.closest(tip.side)?.getBoundingClientRect()??anchor;
  const leftRoom=panel.left-left-EDGE-GAP,rightRoom=right-panel.right-EDGE-GAP;
  if(Math.max(leftRoom,rightRoom)>=width){
   const x=leftRoom>=width?panel.left-GAP-width:panel.right+GAP;
   const y=Math.max(top+EDGE,Math.min(bottom-height-EDGE,anchor.top));
   bubble.style.left=(x-originX)+'px';
   bubble.style.top=(y-originY)+'px';
   return;
  }
 }
 const below=bottom-anchor.bottom-GAP-EDGE,above=anchor.top-top-GAP-EDGE;
 const placeAbove=height>below&&above>below;
 const room=Math.max(1,placeAbove?above:below);
 if(height>room)bubble.style.maxHeight=room+'px';
 const x=Math.max(left+EDGE,Math.min(right-width-EDGE,(anchor.left+anchor.right-width)/2));
 const y=Math.max(top+EDGE,placeAbove?anchor.top-GAP-Math.min(room,height):anchor.bottom+GAP);
 bubble.style.left=(x-originX)+'px';
 bubble.style.top=(y-originY)+'px';
}

function show(tip,pinned=false){
 stopTimer();
 if(active===tip){tip.pinned||=pinned;return;}
 dismissHelpTip();
 if(!tip.trigger.isConnected||!tip.trigger.getClientRects().length)return;
 if(tip.preview){
  const {trigger}=tip;
  createBubble(tip,trigger.closest('dialog')??document.body);
  describe(trigger,tip.bubble.id);
  watch??=new MutationObserver(()=>{
   if(active?.preview&&(!active.trigger.isConnected||!active.trigger.getClientRects().length))dismissHelpTip();
  });
  watch.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','inert']});
 }
 active=tip;tip.pinned=pinned;
 tip.trigger.classList.add('help-tip-open');
 tip.bubble.hidden=false;
 if(tip.native)tip.bubble.showPopover();
 position(tip);
}

function deferClose(tip){
 if(active!==tip||tip.pinned)return;
 stopTimer();
 pending=setTimeout(()=>{if(active===tip&&!tip.trigger.matches(':focus-visible'))dismissHelpTip();},220);
}

let listening=false;
function listen(){
 if(listening)return;
 listening=true;
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!active)return;
  // Leave an enclosing modal (and its unsaved settings) open.
  event.preventDefault();event.stopImmediatePropagation();
  dismissHelpTip();
 },true);
 document.addEventListener('pointerdown',event=>{
  if(active&&!active.trigger.contains(event.target)&&!active.bubble.contains(event.target))dismissHelpTip();
  else if(!active)stopTimer();
 },true);
 window.addEventListener('scroll',event=>{
  if(active&&!active.bubble.contains(event.target instanceof Node?event.target:null))dismissHelpTip();
 },true);
 window.addEventListener('resize',dismissHelpTip);
 window.visualViewport?.addEventListener('resize',dismissHelpTip);
 window.visualViewport?.addEventListener('scroll',dismissHelpTip);
}

function describe(element,id){
 if(!element)return;
 element.setAttribute('aria-describedby',[element.getAttribute('aria-describedby'),id].filter(Boolean).join(' '));
}

function createBubble(tip,host){
 const bubble=document.createElement('div'),heading=document.createElement('strong'),copy=document.createElement('p');
 const native=typeof bubble.showPopover==='function';
 bubble.id='help-tip-'+ ++serial;bubble.className='help-tooltip';bubble.hidden=true;
 bubble.setAttribute('role','tooltip');
 if(native)bubble.setAttribute('popover','manual');
 else if(host!==document.body)bubble.classList.add('help-tooltip-dialog-fallback');
 if(tip.preview)bubble.classList.add('help-tooltip-preview');
 heading.className='help-tooltip-title';heading.textContent=tip.title;
 const content=tip.content?.()??{};
 copy.textContent=content.text??tip.text??'';
 bubble.append(heading,copy);
 if(content.extra)bubble.append(content.extra);
 if(tip.hint)bubble.append(Object.assign(document.createElement('div'),{
  className:'help-tooltip-hint',textContent:tip.hint,
 }));
 if(tip.color)bubble.style.setProperty('--tip-reference-color',tip.color);
 host.append(bubble);
 Object.assign(tip,{bubble,heading,copy,host,native});
 bubble.addEventListener('pointerenter',stopTimer);
 bubble.addEventListener('pointerleave',()=>deferClose(tip));
}

function bindTip(tip){
 listen();
 const {trigger}=tip;
 trigger.addEventListener('pointerenter',event=>{
  if(event.pointerType==='touch'||active===tip)return;
  stopTimer();pending=setTimeout(()=>{if(trigger.matches(':hover'))show(tip);},260);
 });
 trigger.addEventListener('pointerleave',()=>{
  if(active===tip)deferClose(tip);else stopTimer();
 });
 trigger.addEventListener('focus',()=>{if(trigger.matches(':focus-visible'))show(tip);});
 trigger.addEventListener('blur',()=>{if(active===tip)dismissHelpTip();});
 if(tip.preview&&!tip.inspect){
  // The reference owns activation. Touch taps follow it immediately.
  trigger.addEventListener('click',dismissHelpTip);
 }else trigger.addEventListener('click',()=>{if(active===tip&&tip.pinned)dismissHelpTip();else show(tip,true);});
}

/** Hover or keyboard-focus explanation for an existing action. Lazily mounted. */
export function addHelpPreview(trigger,{title,text,hint,color,content,side,inspect=false}){
 bindTip({trigger,title,text,hint,color,content,side,inspect,preview:true,pinned:false});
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
  if(active===tip)position(tip);
 };
 update(title,text);describe(trigger,tip.bubble.id);describe(control,tip.bubble.id);
 slot.append(trigger);
 bindTip(tip);
 return {trigger,update};
}
