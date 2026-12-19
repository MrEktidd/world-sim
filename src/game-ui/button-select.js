import {button,element} from './ui.js';

// Small game-owned pickers use the same action buttons as project menus.
// Preserve the select as the value and option source for existing controllers.
const bindings=new WeakMap();
export function syncButtonSelect(select){bindings.get(select)?.();}

export function bindButtonSelect(select,{onOpen}={}){
 if(!select||bindings.has(select))return;
 const host=element('div',null,'button-select');
 const trigger=button('',()=>{if(menu.hidden)open();else close(true);},'button-select-trigger');
 const label=element('span',null,'button-select-label');
 const arrow=element('span','▾','button-select-arrow');
 arrow.setAttribute('aria-hidden','true');
 trigger.id=select.id+'-trigger';
 trigger.append(label,arrow);
 trigger.setAttribute('aria-haspopup','menu');
 trigger.setAttribute('aria-expanded','false');
 const menu=element('div',null,'button-select-menu');
 menu.id=select.id+'-menu';
 menu.dataset.dropdownReveal='';
 menu.setAttribute('role','menu');
 menu.setAttribute('aria-labelledby',trigger.id);
 trigger.setAttribute('aria-controls',menu.id);
 menu.hidden=true;
 let options=[],optionSignature='';
 let outside;
 function sync(){
  const next=Array.from(select.options).filter(option=>!option.hidden);
  const signature=JSON.stringify(next.map(option=>[option.value,option.label,option.matches(':disabled')]));
  if(signature!==optionSignature){
   const focusedValue=menu.contains(document.activeElement)?document.activeElement.dataset.value:null;
   optionSignature=signature;
   options=next.map(option=>{
    const control=button('',()=>choose(option.value),'button-select-option');
    control.dataset.value=option.value;
    control.tabIndex=-1;
    control.disabled=option.matches(':disabled');
    control.setAttribute('role','menuitemradio');
    control.append(element('span',option.label),element('span','✓','button-select-check'));
    control.lastChild.setAttribute('aria-hidden','true');
    return control;
   });
   menu.replaceChildren(...options);
   if(focusedValue!==null)focusOption(options.find(control=>control.dataset.value===focusedValue&&!control.disabled));
  }
  const value=select.value;
  const title=select.selectedOptions[0]?.label??select.getAttribute('aria-label')??'Choose';
  label.textContent=title;
  trigger.setAttribute('aria-label',(select.getAttribute('aria-label')||'Choose')+': '+title);
  trigger.disabled=select.disabled;
  for(const control of options)control.setAttribute('aria-checked',String(control.dataset.value===value));
  if(trigger.disabled)close(false);
 }
 const enabled=()=>options.filter(control=>!control.disabled);
 function focusOption(preferred){
  const control=preferred??enabled()[0];
  control?.focus();
 }
 function open(atEnd=false){
  sync();
  if(trigger.disabled||!enabled().length)return;
  onOpen?.();
  menu.hidden=false;
  trigger.setAttribute('aria-expanded','true');
  menu.dataset.align=trigger.getBoundingClientRect().left+menu.offsetWidth>innerWidth-8?'end':'start';
  focusOption(atEnd?enabled().at(-1):enabled().find(control=>control.getAttribute('aria-checked')==='true'));
  outside=new AbortController();
  document.addEventListener('pointerdown',event=>{if(!host.contains(event.target))close(false);},{capture:true,signal:outside.signal});
  window.addEventListener('resize',()=>close(false),{signal:outside.signal});
 }
 function close(restoreFocus){
  if(menu.hidden)return;
  if(restoreFocus&&!trigger.disabled)trigger.focus({preventScroll:true});
  menu.hidden=true;
  trigger.setAttribute('aria-expanded','false');
  outside?.abort();
 }
 function choose(value){
  if(select.value!==value){
   select.value=value;
   select.dispatchEvent(new Event('input',{bubbles:true}));
   select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  sync();
  close(true);
 }
 trigger.addEventListener('keydown',event=>{
  if(!['ArrowDown','ArrowUp'].includes(event.key))return;
  event.preventDefault();event.stopPropagation();
  if(menu.hidden)open(event.key==='ArrowUp');
 });
 menu.addEventListener('keydown',event=>{
  const items=enabled(),index=items.indexOf(document.activeElement);
  if(event.key==='Tab'){close(true);return;}
  if(event.key==='Escape'){
   event.preventDefault();event.stopPropagation();close(true);return;
  }
  let next;
  if(event.key==='ArrowDown')next=items[(index+1)%items.length];
  else if(event.key==='ArrowUp')next=items[(index-1+items.length)%items.length];
  else if(event.key==='Home')next=items[0];
  else if(event.key==='End')next=items.at(-1);
  else if(event.key.length===1&&event.key!==' '&&!event.altKey&&!event.ctrlKey&&!event.metaKey){
   const key=event.key.toLocaleLowerCase();
   next=[...items.slice(index+1),...items.slice(0,index+1)].find(control=>control.firstChild.textContent.toLocaleLowerCase().startsWith(key));
  }
  if(next){event.preventDefault();event.stopPropagation();focusOption(next);}
 });
 host.addEventListener('focusout',event=>{
  if(!host.contains(event.relatedTarget))close(false);
 });
 select.addEventListener('change',sync);
 new MutationObserver(sync).observe(select,{subtree:true,childList:true,characterData:true,attributes:true,
  attributeFilter:['disabled','hidden','label','selected','value']});
 bindings.set(select,sync);
 host.append(trigger,menu);
 select.after(host);
 sync();
 select.hidden=true;
}
