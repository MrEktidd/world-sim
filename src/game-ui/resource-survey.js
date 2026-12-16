import {contentIcon} from './content-icons.js';
import {catalogueLink} from './catalogue.js';
import {element as make} from './ui.js';

const amount=new Intl.NumberFormat(undefined,{maximumSignificantDigits:3});
const whole=new Intl.NumberFormat();
const compact=new Intl.NumberFormat(undefined,{notation:'compact',maximumSignificantDigits:3});
const percent=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1});
const formatQuantity=(value,unit,short=false)=>(short&&value>=1000?compact:amount).format(value)+' '+unit;
const coverage=share=>share>0&&share<.001?'<'+percent.format(.001):percent.format(share);
const byName=(a,b)=>a.name.localeCompare(b.name);

export function surveyRows(result,resources,importedGoods){
 const land=new Map();
 const collect=(row,source,catalog)=>{
  const definition=catalog.get(row.id);
  return {
   ...row,source,name:row.name??definition?.name??row.id,group:definition?.group??'Other resources',
   color:definition?.color,icon:definition?.icon,iconGroup:definition?.group
  };
 };
 for(const row of result.generated)land.set(row.id,collect(row,'generated',resources));
 for(const row of result.quantities)land.set(row.id,collect({...land.get(row.id),...row},'generated',resources));
 const sources=[
  ...[...result.imported].map(([id,count])=>({...collect({id,count},'imported',importedGoods),group:'Imported sites'})),
  ...[...result.painted].map(([id,count])=>({...collect({id,count},'painted',resources),group:'Painted marks'}))
 ];
 return {
  land:[...land.values()].sort(byName),
  water:result.accessible.map(row=>collect(row,'generated',resources)).sort(byName),
  sources:sources.sort((a,b)=>a.group.localeCompare(b.group)||byName(a,b))
 };
}

export function groupSurveyRows(rows){
 const groups=new Map();
 for(const row of rows){
  if(!groups.has(row.group))groups.set(row.group,[]);
  groups.get(row.group).push(row);
 }
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([name,items])=>[name,items.sort(byName)]);
}

function metric(label,value){
 const block=make('div');
 block.append(make('dt',label),make('dd',value));
 return block;
}

function surveyRow(row,state,onResource){
 const key=state.scope+':'+row.source+':'+row.id;
 const {id,name,source,group,count,quantity,unit,extractable,carryingCapacity,share,suitability}=row;
 const entry=make('li'),details=make('details',undefined,'survey-resource');
 details.open=state.open.has(key);
 const summary=make('summary');
 const title=make('span',undefined,'survey-resource-title');
 const nameLabel=make('strong',name);
 if(source!=='imported')nameLabel.replaceChildren(catalogueLink(id,name,'natural'));
 if(/^#[0-9a-f]{6}$/i.test(row.color??''))nameLabel.style.setProperty('--survey-resource-color',row.color);
 title.append(nameLabel,make('small',group));
 const icon=contentIcon({id,group:row.iconGroup,icon:row.icon},{item:true});
 icon.classList.add('survey-resource-icon');
 let value;
 if(count!==undefined){
  const noun=source==='imported'?'site':'mark';
  value=whole.format(count)+' '+noun+(count===1?'':'s');
 }else value=quantity!==undefined?formatQuantity(quantity,unit,true):'Map signal only';
 summary.append(icon,title,make('span',value,'survey-resource-value'),make('span','›','survey-resource-chevron'));
 summary.lastElementChild.setAttribute('aria-hidden','true');

 const detail=make('div',undefined,'survey-resource-detail');
 const metrics=make('dl',undefined,'survey-metrics');
 if(quantity!==undefined){
  metrics.append(
   metric('Estimated remaining',formatQuantity(quantity,unit)),
   metric('Estimated extractable',formatQuantity(extractable,unit)),
   metric('Modeled capacity',formatQuantity(carryingCapacity,unit)),
   metric('Average suitability',percent.format(suitability))
  );
 }
 if(share!==undefined)metrics.append(metric('Land coverage',coverage(share)));
 if(metrics.childElementCount)detail.append(metrics);
 if(quantity===undefined&&count===undefined)detail.append(make('p','The map shows a resource signal, but this survey couldn’t estimate a quantity.','survey-note'));
 if(count!==undefined)detail.append(make('p',source==='imported'?'Site markers from the imported Azgaar map. Not counted as stock.':'Manually painted marks. Not counted as stock.','survey-note'));
 const map=make('button','Show on resource map','survey-map-button');
 map.type='button';
 map.setAttribute('aria-label',name+' · '+value+' · Show on map');
 map.onclick=()=>onResource(id,source);
 detail.append(map);
 details.append(summary,detail);
 details.addEventListener('toggle',()=>{
  if(details.isConnected){
   if(details.open)state.open.add(key);
   else state.open.delete(key);
  }
 });
 entry.append(details);
 return entry;
}

function surveyCategory(name,rows,state,defaultOpen,filtering,onResource){
 const key=state.scope+':'+name;
 const block=make('details',undefined,'survey-category');
 block.open=filtering||(state.categories.get(key)??defaultOpen);
 const summary=make('summary');
 const arrow=make('span','›','survey-category-chevron');
 arrow.setAttribute('aria-hidden','true');
 summary.append(arrow,make('strong',name),make('span',whole.format(rows.length),'survey-category-count'));
 const items=make('ul',undefined,'survey-resources');
 items.append(...rows.map(row=>surveyRow(row,state,onResource)));
 block.append(summary,items);
 block.addEventListener('toggle',()=>{
  if(!filtering&&block.isConnected)state.categories.set(key,block.open);
 });
 return block;
}

export function resourceSurvey(result,resources,importedGoods,onResource,state){
 state.categories??=new Map();
 const panel=make('section',undefined,'resource-survey');
 panel.setAttribute('aria-label','Resource survey');
 const data=surveyRows(result,resources,importedGoods);
 const radius=result.capitalKm;
 const scopes={
  land:{name:'Territory',description:'Resource estimates across mapped land inside this nation’s borders. These are not stockpile goods.',label:'Est. remaining',empty:'No modeled land resources were found.'},
  water:{name:'Capital waters',description:radius==null?'Found a capital to survey nearby waters.':'Fish and other aquatic resources within '+amount.format(radius)+' km of the capital. This survey can extend beyond this nation’s borders.',label:'Est. remaining',empty:radius==null?'No capital survey available.':'No aquatic resources appeared in this survey.'},
  sources:{name:'Map sources',description:'Imported Azgaar sites and manually painted marks. These are separate from simulated quantities.',label:'Map records',empty:'No imported sites or painted marks in this territory.'}
 };
 panel.append(make('h3','Resource survey','survey-heading'));
 const switcher=make('div',undefined,'survey-switcher');
 switcher.setAttribute('role','group');
 switcher.setAttribute('aria-label','Survey area');
 const description=make('p',undefined,'survey-intro');
 const filters=make('div',undefined,'entity-filters survey-filters');
 const search=make('input'),group=make('select');
 search.type='search';
 search.placeholder='Find a resource…';
 search.value=state.query;
 search.setAttribute('aria-label','Find a surveyed resource');
 group.setAttribute('aria-label','Survey resource category');
 filters.append(search,group);

 const tableHeader=make('div',undefined,'survey-table-heading');
 const resultCount=make('span'), valueHeader=make('span');
 resultCount.setAttribute('role','status');
 tableHeader.append(resultCount,valueHeader);
 const list=make('div',undefined,'survey-categories');
 const help=make('details',undefined,'survey-method');
 help.append(make('summary','How to read these numbers'));
 const glossary=make('dl');
 glossary.append(
  metric('Estimated remaining','The modeled amount still in the environment, not what you have stored. Broad surveys use samples and can miss small pockets.'),
  metric('Estimated extractable','The estimated reserve accessible to current methods. Actual output depends on worksites, technology and labour.'),
  metric('Modeled capacity','The amount the resource model estimates under full local stock. It is not storage capacity.'),
  metric('Land coverage','The share of the nation’s mapped land where the resource map shows at least about 10 out of 100. It is not a stock percentage.'),
  metric('Average suitability','The average of the model’s suitability scores across the sampled area where it finds the resource. It is not land coverage.')
 );
 help.append(glossary);
 panel.append(switcher,description,filters,tableHeader,list,help);
 const controls=new Map(Object.entries(scopes).map(([id,{name}])=>{
  const button=make('button',name);
  button.type='button';
  button.onclick=()=>{
   if(state.scope===id)return;
   state.scope=id;
   state.group='';
   changeScope();
  };
  switcher.append(button);
  return [id,button];
 }));
 function renderRows(){
  const query=state.query.trim().toLocaleLowerCase();
  const rows=data[state.scope].filter(row=>(!state.group||row.group===state.group)&&
   (!query||row.name.toLocaleLowerCase().includes(query)||row.group.toLocaleLowerCase().includes(query)));
  resultCount.textContent=rows.length+' '+(state.scope==='sources'?(rows.length===1?'entry':'entries'):(rows.length===1?'resource':'resources'));
  const filtering=Boolean(query||state.group);
  list.replaceChildren(...(rows.length?groupSurveyRows(rows).map(([name,items],i)=>
   surveyCategory(name,items,state,i===0,filtering,onResource)):
   [make('p',data[state.scope].length?'No matches. Try another search or category.':scopes[state.scope].empty,'survey-empty')]));

 }
 function changeScope(){
  const scope=scopes[state.scope],rows=data[state.scope];
  for(const [id,button] of controls)button.setAttribute('aria-pressed',String(id===state.scope));
  description.textContent=scope.description;
  valueHeader.textContent=scope.label;
  const categories=[...new Set(rows.map(row=>row.group))].sort((a,b)=>a.localeCompare(b));
  if(!categories.includes(state.group))state.group='';
  group.replaceChildren(new Option('All types',''),...categories.map(name=>new Option(name,name)));
  group.value=state.group;
  group.disabled=categories.length<2;
  filters.hidden=rows.length===0;
  renderRows();
 }
 search.oninput=()=>{state.query=search.value;renderRows();};
 group.onchange=()=>{state.group=group.value;renderRows();};
 changeScope();
 return panel;
}
