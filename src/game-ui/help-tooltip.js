// Shared contextual help for form controls, commands and other UI. The trigger
// stays distinct from the action so the explanation never runs that action.
let serial=0,active=null,pending=0;
const EDGE=8,GAP=7;
const stopTimer=()=>{clearTimeout(pending);pending=0;};

export function dismissHelpTip(){
 stopTimer();
 if(!active)return;
 const {bubble,trigger,native}=active;
 active=null;
 if(native)bubble.hidePopover();
 bubble.hidden=true;
 trigger.classList.remove('help-tip-open');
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
 if(!tip.trigger.getClientRects().length)return;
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
 if(!active?.bubble.contains(event.target instanceof Node?event.target:null))dismissHelpTip();
},true);
window.addEventListener('resize',dismissHelpTip);
window.visualViewport?.addEventListener('resize',dismissHelpTip);
window.visualViewport?.addEventListener('scroll',dismissHelpTip);

function describe(element,id){
 if(!element)return;
 element.setAttribute('aria-describedby',[element.getAttribute('aria-describedby'),id].filter(Boolean).join(' '));
}

/**
 * Insert a help button in slot (beside, never inside, a label or action).
 * Optionally name a related control to expose the same description to AT.
 * Returns the trigger and an update method for labels/copy shared across views.
 */
export function addHelpTip(slot,{title,text,control}){
 const host=slot.closest('dialog')??document.body;
 const trigger=document.createElement('button'),icon=document.createElement('span');
 const bubble=document.createElement('div'),heading=document.createElement('strong'),copy=document.createElement('p');
 const native=typeof bubble.showPopover==='function';
 trigger.type='button';trigger.className='help-tip-trigger';
 icon.textContent='?';icon.setAttribute('aria-hidden','true');trigger.append(icon);
 bubble.id='help-tip-'+ ++serial;bubble.className='help-tooltip';bubble.hidden=true;
 bubble.setAttribute('role','tooltip');
 if(native)bubble.setAttribute('popover','manual');
 else if(host!==document.body)bubble.classList.add('help-tooltip-dialog-fallback');
 heading.className='help-tooltip-title';bubble.append(heading,copy);host.append(bubble);
 const tip={trigger,bubble,host,native,pinned:false};
 const update=(label,message)=>{
  trigger.setAttribute('aria-label','Help: '+label);
  heading.textContent=label;copy.textContent=message;
  if(active===tip)position(tip);
 };
 update(title,text);describe(trigger,bubble.id);describe(control,bubble.id);
 slot.append(trigger);
 trigger.addEventListener('pointerenter',event=>{
  if(event.pointerType==='touch'||active===tip)return;
  stopTimer();pending=setTimeout(()=>show(tip),260);
 });
 trigger.addEventListener('pointerleave',()=>{
  if(active===tip)deferClose(tip);else stopTimer();
 });
 trigger.addEventListener('focus',()=>{if(trigger.matches(':focus-visible'))show(tip);});
 trigger.addEventListener('blur',()=>{if(active===tip)dismissHelpTip();});
 trigger.addEventListener('click',()=>{if(active===tip&&tip.pinned)dismissHelpTip();else show(tip,true);});
 bubble.addEventListener('pointerenter',stopTimer);
 bubble.addEventListener('pointerleave',()=>deferClose(tip));
 return {trigger,update};
}
