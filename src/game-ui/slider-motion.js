// Native ranges own the value, the filled track, and mouse/keyboard behavior.
// One decorative readout follows the active control. Its geometry is measured
// once per adjustment, not on each input event.
const keys=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown']);
const range=event=>{
 const target=event.target;
 return target instanceof HTMLInputElement&&target.type==='range'&&!target.matches(':disabled,[aria-disabled=true]')?target:null;
};
const badge=document.createElement('span');
badge.className='range-value-badge';
badge.setAttribute('aria-hidden','true');
badge.hidden=true;
let active,pointer,box,rtl,output,timer;

function clear(){
 clearTimeout(timer);
 active?.classList.remove('range-adjusting');
 active=pointer=box=output=undefined;
 badge.hidden=true;
}
function show(el){
 if(active!==el){
  clear();
  active=el;
  box=el.getBoundingClientRect();
  rtl=getComputedStyle(el).direction==='rtl';
  output=[...el.labels??[]].map(label=>label.querySelector('output')).find(Boolean)||
   (el.id?document.getElementById(el.id+'-value'):null);
  const host=el.closest('dialog[open]')??document.body;
  if(badge.parentNode!==host)host.append(badge);
  const above=box.bottom+25>innerHeight;
  badge.toggleAttribute('data-above',above);
  badge.style.top=(above?Math.max(25,box.top-3):box.bottom+3)+'px';
  el.classList.add('range-adjusting');
 }
 const value=el.value+(el.dataset.sliderUnit??'');
 badge.textContent=el.getAttribute('aria-valuetext')||output?.textContent.trim()||value;
 const min=el.min===''?0:Number(el.min),max=el.max===''?100:Number(el.max);
 const fraction=max>min?Math.min(1,Math.max(0,(el.valueAsNumber-min)/(max-min))):0;
 // The native handle has a small inset at each end. Alignment is approximate,
 // but the underlying control and readout always use the real current value.
 const inset=Math.min(8,box.width/2),progress=rtl?1-fraction:fraction;
 const x=box.left+inset+progress*(box.width-2*inset);
 badge.style.left=Math.max(39,Math.min(innerWidth-39,x))+'px';
 badge.hidden=false;
}

document.addEventListener('pointerdown',event=>{
 if(!event.isPrimary||event.button!==0)return;
 const el=range(event);
 if(!el){if(active)clear();return;}
 clearTimeout(timer);
 show(el);
 pointer=event.pointerId;
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])
 window.addEventListener(type,event=>{if(event.pointerId===pointer)clear();},true);
document.addEventListener('keydown',event=>{
 const el=range(event);
 if(!el||!keys.has(event.key)||pointer!==undefined)return;
 show(el);
 clearTimeout(timer);
 timer=setTimeout(clear,750);
});
document.addEventListener('input',event=>{if(active&&event.target===active)show(active);});
document.addEventListener('focusout',event=>{if(event.target===active&&pointer===undefined)clear();});
window.addEventListener('blur',clear);
window.addEventListener('resize',clear);
window.addEventListener('scroll',clear,true);
