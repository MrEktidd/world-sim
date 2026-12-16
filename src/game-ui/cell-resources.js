import {contentIcon} from './content-icons.js';
import {catalogueLink} from './catalogue.js';
import {element as make,button} from './ui.js';
import {registry,isPlayerResource} from '../resources/registry.js';

const amount=new Intl.NumberFormat(undefined,{maximumSignificantDigits:3});
const percent=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1});
const density=(value,unit)=>amount.format(value)+' '+unit+'/km²';
const natural=(detail,id,source)=>{
 const resource=registry.definitions.get(id);
 return {id,source,detail,name:resource.name,group:source==='painted'?'Painted marks':resource.group,
  color:resource.color,icon:resource.icon,iconGroup:resource.group};
};

export function cellResourceGroups(rows,paint,imported){
 const entries=rows.filter(row=>isPlayerResource(row.id)).map(row=>natural(row,row.id,'generated'));
 for(const [id,value] of paint)if(value>=.01&&isPlayerResource(id))entries.push(natural(value,id,'painted'));
 if(imported)entries.push({...imported,source:'imported',group:'Imported map goods'});
 const mapOnly=group=>group==='Painted marks'||group==='Imported map goods';
 return [...Map.groupBy(entries,row=>row.group)].sort(([a],[b])=>Number(mapOnly(a))-Number(mapOnly(b))||a.localeCompare(b))
  .map(([group,items])=>[group,items.sort((a,b)=>a.name.localeCompare(b.name))]);
}

function metric(label,value){
 const item=make('div');
 item.append(make('dt',label),make('dd',value));
 return item;
}

function disclosure(title,klass,key,count,isOpen){
 const details=make('details',undefined,klass);
 details.dataset.cellOpen=key;
 details.open=isOpen;
 const summary=make('summary'),arrow=make('span','›','cell-chevron');
 arrow.setAttribute('aria-hidden','true');
 summary.append(arrow,make('strong',title));
 if(count!==undefined)summary.append(make('span',String(count),'cell-resource-count'));
 details.append(summary);
 return details;
}

function resourceCard(row,open,onResource){
 const {id,name,source,detail}=row;
 const key='resource:'+source+':'+id;
 const card=disclosure(name,'cell-resource-row',key,undefined,open.get(key)??false);
 const title=card.firstElementChild,value=make('span',undefined,'cell-resource-value');
 card.dataset.resourceId=id;
 card.dataset.source=source;
 if(source!=='imported')title.querySelector('strong').replaceChildren(catalogueLink(id,name,'natural'));
 if(/^#[0-9a-f]{6}$/i.test(row.color??''))card.style.setProperty('--cell-resource-color',row.color);
 title.insertBefore(contentIcon({id,group:row.iconGroup,icon:row.icon},{item:true}),title.children[1]);
 const headline=source==='generated'?density(detail.density,detail.unit):source==='painted'?percent.format(detail):'Map record';
 value.append(make('strong',headline),make('small',source==='generated'?'Est. remaining':source==='painted'?'Painted intensity':'Azgaar source'));
 title.append(value);
 const body=make('div',undefined,'cell-resource-detail');
 if(source==='generated'){
  const values=make('dl',undefined,'cell-resource-metrics');
  values.append(metric('Est. extractable',density(detail.extractableDensity,detail.unit)),
   metric('Modeled capacity',density(detail.capacityDensity,detail.unit)),
   metric('Local suitability',percent.format(detail.suitability)),
   metric('Current index',amount.format(detail.current)+' '+detail.abundanceUnit),
   metric('Capacity index',amount.format(detail.potential)+' '+detail.abundanceUnit));
  if(detail.current!==detail.procedural)values.append(metric('Initial index',amount.format(detail.procedural)+' '+detail.abundanceUnit));
  body.append(values);
 }else{
  body.append(make('p',source==='painted'?'Painted intensity describes the map mark. It is not a reserve or a stockpile.':
   'A good recorded in the imported map. It is separate from simulated reserves.','quality-note'));
 }
 const show=button('Show on resource map',()=>onResource(id,source),'cell-resource-map');
 show.setAttribute('aria-label','Show '+name+' on resource map'+(source==='painted'?' (painted)':source==='imported'?' (imported)':''));
 body.append(show);
 card.append(body);
 return card;
}

export function cellResources(rows,paint,imported,open,onResource){
 const groups=cellResourceGroups(rows,paint,imported);
 const count=groups.reduce((sum,[,items])=>sum+items.length,0);
 const section=make('section',undefined,'cell-resource-panel');
 section.setAttribute('aria-label','Resources at this location');
 const header=make('header');
 header.append(make('span','Local survey','cell-resource-kicker'),make('h3','Resources at this location'),
  make('span',count+' '+(count===1?'entry':'entries'),'cell-resource-count'));
 section.append(header,make('p','Estimates are sampled where you clicked. They show density, not the total in this cell or goods in storage.','cell-resource-intro'));
 if(!count)section.append(make('p','No resources were found at this point.','cell-resource-empty'));
 for(const [group,items] of groups){
  const key='category:'+group;
  const details=disclosure(group,'cell-resource-category',key,items.length,open.get(key)??group===groups[0][0]);
  const list=make('div',undefined,'cell-resource-list');
  list.append(...items.map(row=>resourceCard(row,open,onResource)));
  details.append(list);
  section.append(details);
 }
 return section;
}
