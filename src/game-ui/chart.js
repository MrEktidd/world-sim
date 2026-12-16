import {dataTable,element} from './ui.js';

const compact=new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:2});
const fractions=new Intl.NumberFormat(undefined,{maximumSignificantDigits:4});
export function chartNumber(value){
 const size=Math.abs(value);
 if(size&&size<.001)return value.toExponential(1);
 if(size&&size<1)return fractions.format(value);
 return compact.format(value);
}
let nextChartId=0;

// Zero-anchored, readable ticks for positive-only, mixed and negative data.
export function chartScale(values){
 const low=Math.min(0,...values), high=Math.max(0,...values);
 const target=(high-low||1)/4, magnitude=10**Math.floor(Math.log10(target));
 const integer=values.every(Number.isInteger);
 const step=Math.max(integer?1:0,[1,2,5,10].find(n=>n>=target/magnitude)*magnitude);
 const first=Math.floor(low/step),last=Math.ceil((high||(!low?step:0))/step);
 const ticks=Array.from({length:last-first+1},(_,i)=>Number(((first+i)*step).toPrecision(12)));
 const min=ticks[0],max=ticks.at(-1);
 return {ticks,min,max,position:value=>100*(value-min)/(max-min)};
}

const svg=(tag,attributes)=>{
 const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [name,value] of Object.entries(attributes))node.setAttribute(name,value);
 return node;
};
const cssNumber=(node,name,value)=>node.style.setProperty(name,value+'%');

// Equally spaced {label,value,tone?} points. Leave missing observations null.
// "columns" suits distributions; "line" suits ordered samples (e.g. one per month).
// Formatters and optional breakdown/table copy belong to the caller, not the renderer.
export function dataChart({
 title,points,kind='columns',xLabel,yLabel,exploreLabel,defaultReadout,
 initialIndex=0,xTicks,formatValue=chartNumber,formatTick=chartNumber,
 formatPoint=point=>point.label+' · '+(Number.isFinite(point.value)?formatValue(point.value):'No data'),
 breakdown=[],emptyMessage='No observations yet.',table,
}){
 const figure=element('figure',undefined,'data-chart');
 const id='data-chart-'+ ++nextChartId;
 const caption=element('figcaption',title);
 caption.id=id;
 figure.setAttribute('aria-labelledby',id);
 figure.append(caption);
 const values=points.map(({value})=>value).filter(Number.isFinite);
 if(!values.length){
  figure.append(element('p',emptyMessage,'data-chart-empty'));
  return figure;
 }

 const {ticks,position}=chartScale(values);
 const last=points.length-1,center=i=>100*(i+.5)/points.length;
 const preferred=Math.min(last,Math.max(0,initialIndex));
 const resting=defaultReadout??'Explore values';
 const toolbar=element('div',undefined,'data-chart-toolbar');
 const readout=element('span',resting,'data-chart-readout');
 toolbar.append(element('span',yLabel),readout);
 const layout=element('div',undefined,'data-chart-layout');
 const yAxis=element('div',undefined,'data-chart-y');
 const plot=element('div',undefined,'data-chart-plot');
 const graphics=element('div',undefined,'data-chart-graphics');
 const cursor=element('span',undefined,'data-chart-cursor');
 for(const node of [yAxis,graphics])node.setAttribute('aria-hidden','true');
 plot.tabIndex=0;
 plot.setAttribute('role','slider');
 plot.setAttribute('aria-label',exploreLabel??'Explore '+title);
 plot.setAttribute('aria-valuemin','0');
 plot.setAttribute('aria-valuemax',last);
 for(const tick of ticks){
  const label=element('span',formatTick(tick));
  const rule=element('span',undefined,'data-chart-rule');
  if(tick===0)rule.dataset.baseline='';
  for(const node of [label,rule])cssNumber(node,'--y',position(tick));
  yAxis.append(label);
  graphics.append(rule);
 }

 const marks=[];
 if(kind==='line'){
  let path='',connected=false;
  const line=svg('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none',class:'data-chart-line'});
  for(const [index,{value}] of points.entries()){
   if(!Number.isFinite(value)){connected=false;continue;}
   const x=center(index),y=100-position(value);
   path+=(connected?'L':'M')+x+' '+y+' ';
   if(!connected&&!Number.isFinite(points[index+1]?.value)){
    const dot=element('span',undefined,'data-chart-dot');
    cssNumber(dot,'--x',x);cssNumber(dot,'--y',100-y);
    graphics.append(dot);
   }
   connected=true;
  }
  line.append(svg('path',{d:path,'vector-effect':'non-scaling-stroke'}));
  graphics.append(line);
 }else{
  const columns=element('div',undefined,'data-chart-columns');
  columns.style.setProperty('--columns',points.length);
  for(const {value,tone} of points){
   const bar=element('span',undefined,'data-chart-bar');
   const height=Number.isFinite(value)?position(value):position(0);
   cssNumber(bar,'--y',Math.min(position(0),height));
   cssNumber(bar,'--size',Math.abs(height-position(0)));
   if(tone!=null)bar.dataset.tone=tone;
   marks.push(bar);
   columns.append(bar);
  }
  graphics.append(columns);
 }

 let active=preferred,pinned=null,painted=null;
 function inspect(index,show=true){
  const point=points[index];
  active=index;
  const value=formatPoint(point,index);
  plot.setAttribute('aria-valuenow',index);
  plot.setAttribute('aria-valuetext',value);
  if(painted!==null)marks[painted]?.removeAttribute('data-active');
  painted=show?index:null;
  readout.textContent=show?value:resting;
  cursor.hidden=!show;
  if(show){
   marks[index]?.setAttribute('data-active','');
   cssNumber(cursor,'--x',center(index));
  }
 }
 const atPointer=event=>{
  const bounds=plot.getBoundingClientRect();
  return Math.min(last,Math.max(0,Math.floor((event.clientX-bounds.left)*points.length/(bounds.width||1))));
 };
 const reset=()=>inspect(pinned??preferred,pinned!==null||document.activeElement===plot);
 plot.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')inspect(atPointer(event));});
 plot.addEventListener('pointerleave',reset);
 plot.addEventListener('click',event=>{if(event.detail){pinned=atPointer(event);inspect(pinned);}});
 plot.addEventListener('focus',()=>inspect(pinned??active));
 plot.addEventListener('blur',reset);
 plot.addEventListener('keydown',event=>{
  const offsets={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageDown:-10,PageUp:10};
  const next=event.key==='Home'?0:event.key==='End'?last:Object.hasOwn(offsets,event.key)?active+offsets[event.key]:null;
  if(next===null)return;
  event.preventDefault();
  pinned=Math.max(0,Math.min(last,next));inspect(pinned);
 });
 inspect(preferred,false);
 graphics.append(cursor);
 plot.append(graphics);
 const xAxis=element('div',undefined,'data-chart-x');
 xAxis.setAttribute('aria-hidden','true');
 const stops=xTicks??[...new Set(Array.from({length:5},(_,i)=>Math.round(last*i/4)))];
 for(const [order,index] of stops.entries()){
  if(!points[index])continue;
  const label=element('span',points[index].label);
  label.title=points[index].label;
  if(index===0&&last!==0)label.dataset.edge='start';
  if(index===last&&last!==0)label.dataset.edge='end';
  if(order%2&&order!==stops.length-1)label.dataset.minor='';
  cssNumber(label,'--x',center(index));
  xAxis.append(label);
 }
 layout.append(yAxis,plot,xAxis);
 figure.append(toolbar,layout);
 if(xLabel)figure.append(element('div',xLabel,'data-chart-axis-label'));

 if(breakdown.length){
  const list=element('ul',undefined,'data-chart-breakdown');
  for(const {label,detail,value,share,tone} of breakdown){
   const row=element('li');
   if(tone!=null)row.dataset.tone=tone;
   const title=element('span',label,'data-chart-group');
   if(detail) title.append(element('small',detail));
   const amount=element('span',undefined,'data-chart-amount');
   amount.append(element('strong',value));
   if(share!=null)amount.append(element('small',share));
   row.append(title,amount);
   list.append(row);
  }
  figure.append(list);
 }

 if(table){
  const {label,columns,rows}=table;
  const detail=element('details',undefined,'data-chart-detail');
  detail.append(element('summary',label));
  detail.addEventListener('toggle',()=>{
   if(!detail.open||detail.querySelector('table'))return;
   const grid=element('table',undefined,'ui-table');
   grid.setAttribute('aria-label',label);
   dataTable(grid,columns,rows?.()??points.map(point=>[point.label,Number.isFinite(point.value)?formatValue(point.value):'No data']));
   detail.append(grid);
  });
  figure.append(detail);
 }
 return figure;
}
