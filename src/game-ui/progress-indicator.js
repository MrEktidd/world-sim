import {element} from './ui.js';

// Determinate progress component: visual motion represents an observed change,
// never elapsed wall time. A key distinguishes different tasks or campaigns.
export function progressFraction(value,max){
 return Number.isFinite(value)&&Number.isFinite(max)&&max>0?
  Math.min(1,Math.max(0,value/max)):0;
}

export function progressIndicator(label,{decorative=false}={}){
 const root=element('span',null,'ui-progress-indicator');
 const fill=element('span',null,'ui-progress-indicator-fill');
 const light=element('span',null,'ui-progress-indicator-light');
 fill.append(light);root.append(fill);
 if(decorative)root.setAttribute('aria-hidden','true');
 else{
  root.setAttribute('role','progressbar');
  root.setAttribute('aria-label',label);
 }
 let previous,previousKey,animation,active=false;

 function update(value,max,{key,animate=true}={}){
  const fraction=progressFraction(value,max);
  const percent=fraction*100;
  const sameTask=previousKey===key&&previous!==undefined;
  const advanced=sameTask&&fraction>previous&&animate;
  if(!decorative){
   root.setAttribute('aria-valuemin','0');
   root.setAttribute('aria-valuemax',String(Number.isFinite(max)&&max>0?max:100));
   root.setAttribute('aria-valuenow',String(Number.isFinite(max)&&max>0?fraction*max:percent));
   root.setAttribute('aria-valuetext',Math.round(percent)+'%');
  }
  if(previous===fraction&&sameTask&&active===animate)return;
  // No spurious movement when switching tasks, showing a paused project,
  // or moving backwards after loading a saved campaign.
  const reduce=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  root.dataset.motion=String(advanced&&!reduce);
  fill.style.transform='scaleX('+fraction+')';
  active=animate;
  animation?.cancel();
  animation=null;
  if(advanced&&!reduce&&typeof light.animate==='function'){
   animation=light.animate([
    {transform:'translateX(-100%)',opacity:0},
    {transform:'translateX(0)',opacity:.7,offset:.28},
    {transform:'translateX(145%)',opacity:0}
   ],{duration:900,easing:'ease-out'});
   animation.id='progress-indicator-light';
  }
  previous=fraction;previousKey=key;
 }
 return {root,update};
}
