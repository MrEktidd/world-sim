import {command,totals} from '../simulation/engine.js';
import {advance,Clock,calendar} from '../simulation/clock.js';
import {claim,settlementPosition} from '../simulation/foundation.js';
import {goods} from '../definitions/dawn.js';

const $=id=>document.getElementById(id);
const format=value=>value.toLocaleString(undefined,{maximumFractionDigits:2});
function date(day){
 const d=calendar(day);
 return 'Day '+d.day+' · Month '+d.month+' · Year '+d.year;
}
function rows(id,values){
 $(id).replaceChildren();
 for(const [key,value] of values){
  const label=document.createElement('dt'),amount=document.createElement('dd');
  label.textContent=key;
  amount.textContent=format(value);
  $(id).append(label,amount);
 }
}

export class Campaign {
 constructor(api){
  this.api=api;
  $('founding').onsubmit=e=>{e.preventDefault();this.found();};
  $('capital-focus').onclick=()=>api.focus(this.state);
  $('developer').onchange=()=>this.debug();
  $('speed').onchange=()=>{
   this.tick();
   this.clock.setSpeed(Number($('speed').value));
  };
  $('pause').onclick=()=>{
   if(this.clock.last!==null){this.tick();return this.pause();}
   this.clock.resume(performance.now());
   $('pause').textContent='Pause';
   this.timer=setInterval(()=>this.tick(),100);
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.pause();});
 }
 mount(record){
  this.record=record;
  this.state=record.edits.simulation;
  this.clock=new Clock(this.state.rules.millisecondsPerDay);
  $('speed').value='1';
  $('founding').reset();
  $('developer').checked=false;
  this.cell=null;
  $('site').textContent='';
  $('found').disabled=true;
  this.api.layout.mount({});
  this.render();
  if(this.state.playerId)this.api.political();
  else if(this.api.layout.mobile())this.api.toast('Tap land, then open Nation to found your capital.');
 }
 close(){this.pause();this.record=this.state=this.clock=null;}
 pause(){
  clearInterval(this.timer);
  this.clock?.pause();
  $('pause').textContent='Resume';
 }
 tick(){
  if(document.hidden)return this.pause();
  const days=this.clock.poll(performance.now());
  if(!days)return;
  this.state=advance(this.state,days);
  this.api.projects.update({simulation:this.state});
  $('date').textContent=date(this.state.day);
  this.debug();
 }
 debug(){
  $('snapshot').hidden=!$('developer').checked;
  $('snapshot').textContent=$('developer').checked?JSON.stringify(this.state,null,2):'';
 }
 radius(radius){
  this.record.world.radius=radius;
  if(this.cell!=null)this.preview();
 }
 pick(location){
  if(this.state.playerId)return;
  const {cells}=this.record.world;
  this.cell=location?cells.data.ids[cells.pick(location.lon,location.lat)]:null;
  this.preview();
  if(!this.api.layout.expanded()||this.api.layout.section!=='atlas')
   this.api.toast($('site').textContent+' · Open Nation');
 }
 preview(){
  try{
   const {ids,area}=claim(this.record.world,this.cell,this.state.rules,this.state.owners);
   settlementPosition(this.record.world.cells,this.cell);
   $('site').textContent='Cell '+this.cell+' · '+ids.length+(ids.length===1?' cell':' cells')+' · '+format(area)+' km²';
   $('found').disabled=false;
  }catch(error){
   $('site').textContent=error.message;
   $('found').disabled=true;
  }
 }
 found(){
  try{
   this.state=command(this.state,{type:'found',cell:this.cell,nation:$('nation').value,
    capital:$('capital').value,color:$('color').value},this.record.world);
  }catch(error){this.api.toast(error.message);return;}
  this.api.projects.update({simulation:this.state});
  this.render();
  this.api.political();
  this.api.toast(this.state.events[0].text);
 }
 inventory(id){
  const town=this.state?.settlements.find(t=>t.id===id);
  return town?Object.entries(town.inventory).map(([key,value])=>[goods[key],value]):[];
 }
 render(){
  const state=this.state,active=Boolean(state.playerId);
  this.api.project(this.record);
  $('hud').hidden=$('overview').hidden=!active;
  $('founding').hidden=active;
  $('planet-open').hidden=$('resource-rules-open').hidden=active;
  $('planet-panel').hidden=true;
  $('planet-open').setAttribute('aria-expanded','false');
  for(const id of ['planet-apply','planet-restore','planet-units','planet-radius','planet-relief'])
   $(id).disabled=active;
  $('chronicle').textContent=state.events.map(e=>date(e.day)+'\n'+e.text).join('\n\n')||'Found your nation to begin its chronicle.';
  this.debug();
  if(!active)return;
  const nation=state.nations[0],capital=state.settlements[0];
  const stats=totals(state,this.record.world);
  $('date').textContent=date(state.day);
  $('nation-summary').textContent=nation.name+' · '+format(stats.population)+' people · '+format(stats.available)+' workers';
  $('nation-title').style.borderLeft='6px solid '+nation.color;
  $('nation-title').textContent=nation.name;
  $('capital-focus').textContent='Capital · '+capital.name;
  rows('statistics',[['Population',stats.population],['Workforce',stats.available],
   ['Assigned',stats.assigned],['Unassigned',stats.unassigned],['Territory (km²)',stats.area],['Settlements',stats.count]]);
  rows('inventory',this.inventory(capital.id));
 }
}
