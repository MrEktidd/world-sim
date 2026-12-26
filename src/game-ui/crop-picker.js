import {crops,cropUnlocked} from '../definitions/cultivation.js';
import {farmPlot} from '../simulation/cultivation.js';
import {localCropStock} from '../simulation/seed-reserves.js';
import {nearestSeedSources,seedStocks} from '../simulation/seed-sources.js';
import {formatQuantity} from '../simulation/quantity.js';
import {registry} from '../resources/registry.js';
import {addHelpPreview,dismissHelpTip} from './help-tooltip.js';
import {button,element} from './ui.js';
import {catalogueLink} from './catalogue.js';

// Approximate the badge; use exact inventory units in the tooltip.
export function compactSeedCount(value){
 if(!(value>0))return '0';
 if(value<1)return '<1';
 if(value<1000)return String(Math.floor(value));
 if(value<1e6){
  const step=value<1e4?100:value<1e5?10000:1000;
  const rounded=Math.round(value/step)*step;
  return rounded<1e6?rounded/1000+'k':'1m';
 }
 if(value<1e9){
  const step=value<1e7?100000:1e6;
  const rounded=Math.round(value/step)*step;
  return rounded<1e9?rounded/1e6+'m':'1b';
 }
 const rounded=Math.round(value/(value<1e10?1e8:1e9))* (value<1e10?1e8:1e9);
 return rounded<1e12?rounded/1e9+'b':Math.round(rounded/1e11)/10+'t';
}

const ordered=[...crops.values()].sort((a,b)=>a.name.localeCompare(b.name));
const distanceFormat=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const distanceText=meters=>meters<1000?Math.round(meters)+' m':distanceFormat.format(meters/1000)+' km';
const colour=def=>registry.definitions.get(def.resourceId)?.color;
const tag=(label,klass)=>element('span',label,klass);

export function farmCropPicker(getState,getFarm,world,choose){
 const root=element('details',undefined,'crop-picker');
 const trigger=element('summary',undefined,'crop-picker-trigger');
 const selected=tag('', 'crop-picker-name'),badge=tag('','crop-picker-badge');
 trigger.append(tag('Crop','crop-picker-label'),selected,badge);
 const menu=element('div',undefined,'crop-picker-menu');
 menu.dataset.dropdownReveal='';
 menu.setAttribute('role','group');menu.setAttribute('aria-label','Crop choices');
 const entries=element('div',undefined,'crop-picker-scroll');
 const note=element('p','Stored nationwide. Sowing uses only the supporting settlement’s stock.','crop-picker-note muted');
 menu.append(note,entries);root.append(trigger,menu);
 let context,pending=false;
 const read=(def)=>{
  const state=getState(),farm=getFarm(),stock=farm&&seedStocks(state,farm.ownerId).get(def.seedGood);
  return {state,farm,stock};
 };
 function details(def){
  const {state,farm,stock}=read(def),id=def.seedGood;
  const contents=element('div',undefined,'crop-seed-details');
  if(!farm)return {text:'This farm is no longer available.'};
  const seedLink=element('p');seedLink.append('Seed good: ',catalogueLink(id,null,'good'));contents.append(seedLink);
  const town=state.settlements.find(row=>row.id===farm.settlementId);
  const local=localCropStock(state,town,world.radius,id);
  const plot=farmPlot(state,world,farm,def.id);
  contents.append(element('p','Local for sowing: '+formatQuantity(id,local)+(plot?.valid?' · '+formatQuantity(id,plot.seed)+' needed':' · unsuitable plot')));
  if(stock?.stored!==stock?.available)contents.append(element('p','Unreserved nationwide: '+formatQuantity(id,stock?.available??0)));
  const {rows,hidden}=nearestSeedSources(state,world,farm,id);
  if(rows.length){
   contents.append(element('strong','Nearest storage · straight-line distance'));
   const list=element('ol',undefined,'crop-seed-list');
   for(const row of rows){
    const li=element('li');
    li.append(tag(row.name,'crop-seed-location'),tag(formatQuantity(id,row.amount)+(row.free<row.amount?' ('+formatQuantity(id,row.free)+' free)':'')+' · '+distanceText(row.distance),'crop-seed-amount'));
    list.append(li);
   }
   contents.append(list);
   if(hidden)contents.append(element('p','+'+hidden+' more storage '+(hidden===1?'location':'locations')));
  }else contents.append(element('p','None in storage. Collect from a wild stand to get started.'));
  return {text:formatQuantity(id,stock?.stored??0)+' stored nationwide · '+registry.definitions.get(id).name,extra:contents};
 }
 const choices=ordered.map(def=>{
  const row=element('div',undefined,'crop-picker-row');
  const pick=button(undefined,async()=>{
   if(pending||pick.getAttribute('aria-disabled')==='true')return;
   pending=true;pick.setAttribute('aria-busy','true');repaint();
   try{
    if(await choose(def.id,context.state)!==false&&root.isConnected&&root.open){
     dismissHelpTip();root.open=false;trigger.focus();
    }
   }finally{pending=false;pick.removeAttribute('aria-busy');repaint();}
  },'crop-picker-choice');
  const name=tag(def.name,'crop-picker-name'),count=tag('0','crop-picker-badge');
  const info=button(null,null,'help-tip-trigger crop-picker-info');
  info.append(tag('?'));
  info.setAttribute('aria-label','Seed locations for '+def.name);
  pick.dataset.crop=def.id;
  const color=colour(def);if(color)pick.style.setProperty('--crop-color',color);
  const tip={title:def.name+' · Seed sources',color,side:'.crop-picker',content:()=>details(def)};
  addHelpPreview(pick,tip);
  addHelpPreview(info,{...tip,inspect:true});
  pick.append(name,count);row.append(pick,info);entries.append(row);
  return {def,pick,count};
 });
 function repaint(){
  if(!root.open||!context)return;
  const {crop,nation,active,stocks}=context;
  for(const {def,pick,count} of choices){
   const row=stocks.get(def.seedGood),stored=row?.stored??0;
   count.textContent=compactSeedCount(stored);
   const disabled=pending||!cropUnlocked(def,nation)||active||!(row?.available>0);
   pick.setAttribute('aria-disabled',String(disabled));
   pick.setAttribute('aria-current',def.id===crop.id?'true':'false');
   pick.setAttribute('aria-label',def.name+', '+formatQuantity(def.seedGood,stored)+' stored'+
    (!cropUnlocked(def,nation)?', missing research':active?', finish current crop before switching':!(row?.available>0)?', no unreserved seed':''));
  }
 }
 root.addEventListener('toggle',repaint);
 root.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&root.open){event.stopPropagation();root.open=false;trigger.focus();}
  if(!root.open||!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  const index=choices.findIndex(({pick})=>pick===document.activeElement);
  const next=event.key==='Home'?0:event.key==='End'?choices.length-1:
   (index+(event.key==='ArrowDown'?1:index<0?0:-1)+choices.length)%choices.length;
  event.preventDefault();choices[next].pick.focus();
 });
 function update(state,farm,crop,nation,active){
  const stocks=seedStocks(state,farm.ownerId);
  context={state,crop,nation,active,stocks};
  selected.textContent=crop.name;
  const color=colour(crop);if(color)trigger.style.setProperty('--crop-color',color);
  badge.textContent=compactSeedCount(stocks.get(crop.seedGood)?.stored??0);
  badge.title='Stored nationwide';
  repaint();
 }
 return {root,update};
}
