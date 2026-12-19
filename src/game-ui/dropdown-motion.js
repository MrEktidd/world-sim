// Keep the OS picker. Acknowledge only a player-committed value, not a refresh.
const motion=matchMedia('(prefers-reduced-motion:no-preference) and (forced-colors:none)');
const feedback=new WeakMap();
document.addEventListener('change',event=>{
 const select=event.target;
 if(!motion.matches||!event.isTrusted||!(select instanceof HTMLSelectElement)||
  !select.isConnected||select.matches(':disabled,[aria-disabled=true]')||typeof select.animate!=='function')return;
 feedback.get(select)?.cancel();
 const shadow=getComputedStyle(select).boxShadow;
 const base=shadow==='none'?'':', '+shadow;
 const animation=select.animate([
  {boxShadow:'inset 0 0 0 2px var(--focus)'+base},
  {boxShadow:'inset 0 0 0 2px transparent'+base}
 ],{duration:190,easing:'ease-out'});
 animation.id='dropdown-choice-feedback';
 feedback.set(select,animation);
});
