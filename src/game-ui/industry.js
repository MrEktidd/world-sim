import {element as el,button} from './ui.js';
import {catalogueLink,catalogueMaterials} from './catalogue.js';
import {processingRecipes,recipeInputGoods,recipeMaterials,siteRecipes} from '../definitions/production.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {registry} from '../resources/registry.js';
import {domesticNeeds} from '../simulation/domestic.js';
import {localInventories} from '../simulation/economy.js';
import {availableQuantity} from '../simulation/inventory.js';
import {formatQuantity as qty,measurement} from '../simulation/quantity.js';
import {orderReport,facilityReport} from '../simulation/production.js';
import {primaryGood} from '../simulation/production-orders.js';

const modes={quantity:'Produce quantity',maintain:'Maintain stock',continuous:'Continuous',surplus:'Process surplus'};
const priorities=['Low','Normal','High'];
const name=id=>registry.definitions.get(id)?.name??id;
const recipes=[...processingRecipes.values()];
const byGood=fn=>Map.groupBy(recipes.flatMap(recipe=>fn(recipe).map(id=>({id,recipe}))),row=>row.id);
const makes=byGood(r=>Object.keys(r.outputs)),uses=byGood(recipeInputGoods);
const field=(text,input)=>{
 const label=el('label',text);
 input.setAttribute('aria-label',text);
 label.append(input);
 return label;
};
function options(input,rows){
 const old=input.value;
 input.replaceChildren(...rows.map(([value,label])=>new Option(label,value)));
 if(rows.some(([id])=>String(id)===old))input.value=old;
}
function meter(value,max){
 const bar=el('progress');
 bar.max=max||1;bar.value=value;
 bar.setAttribute('aria-label',value+' of '+max);
 return bar;
}
function amount(id,value){
 const input=el('input');
 input.type='number';input.min='0';input.step=10**-measurement(id).precision;input.value=value;
 return input;
}

export function industryPanel(host,submit,inspect,open){
 const row=()=>el('div',null,'mill-row');
 const townSelect=el('select'),workshop=el('select'),recipe=el('select'),mode=el('select'),priority=el('select');
 const header=row(),pick=row(),settings=row(),chain=el('div'),queue=el('div'),needs=el('div'),stock=el('div');
 const ledger=el('details'),events=el('div');
 ledger.append(el('summary','Recent movements for this chain'),events);
 ledger.ontoggle=()=>{if(ledger.open)showEvents();};
 function showEvents(){
  const ids=new Set([...recipeInputGoods(current),...Object.keys(current.outputs)]);
  const recent=state.transactions.filter(e=>ids.has(e.resourceId)&&
   [e.source,e.destination].some(scope=>scope?.settlementId===town.id)).slice(-8).reverse();
  events.replaceChildren(...recent.map(e=>{
   const line=row();
   line.append('Day '+(e.day+1),catalogueLink(e.resourceId,null,'good'),qty(e.resourceId,e.amount)+' · '+e.operation+' · '+(e.purpose||e.reason));
   return line;
  }));
  if(!recent.length)events.textContent='No related entries in the recent transaction log.';
 }
 const add=button('Add order',place,'mill-add'),inspectSite=button('Staff & inspect',()=>inspect(site));
 queue.className='mill-orders';chain.className='mill-flow';stock.className='mill-stock';
 const reserves=el('details'),target=el('div'),hint=el('p',null,'quality-note');
 let state,radius,town,site,sites,current,goal,inputs,signature,last=0;
 header.append(field('Settlement',townSelect),button('Supply routes',()=>open('logistics')),button('Workforce',()=>open('workforce')));
 pick.append(field('Workshop',workshop),inspectSite);
 options(mode,Object.entries(modes));options(priority,priorities.map((p,i)=>[i,p]));priority.value='1';
 settings.append(field('Order',mode),target,field('Priority',priority),add);
 host.append(header,el('h3','Workshop orders'),pick,queue,el('h3','Production chain'),field('Recipe',recipe),chain,stock,ledger,settings,reserves,hint,el('h3','Household demand'),needs);
 function place(){
  for(const input of [...(target.hidden?[]:[goal]),...inputs.map(([,control])=>control)]){
   if(!input.validity.valid){
    if(input!==goal)reserves.open=true;
    input.reportValidity();return;
   }
  }
  const values=Object.fromEntries(inputs.filter(([,input])=>input.valueAsNumber>0).map(([id,input])=>[id,input.valueAsNumber]));
  submit({type:'production-order',id:site.id,action:'add',recipeId:current.id,mode:mode.value,
   target:goal.valueAsNumber,priority:Number(priority.value),reserves:values});
 }
 function changeMode(){
  target.hidden=['continuous','surplus'].includes(mode.value);
  if(mode.value==='surplus')reserves.open=true;
  hint.textContent=add.disabled?(!site?'Establish the linked workshop to place orders.':'Research the linked knowledge to unlock this recipe.'):
   mode.value==='surplus'?'Set at least one input reserve below which processing must stop.':'Higher priority runs first. Whole batches may exceed a target. Paid inputs stay in production until the batch finishes.';
 }
 function showRecipe(){
  current=processingRecipes.get(recipe.value);
  const good=primaryGood(current),flow=row(),links=row();
  flow.append(catalogueMaterials(recipeMaterials(current)),' → ',catalogueLink(current.site,null,'place'),' → ',
   catalogueMaterials(Object.entries(current.outputs).map(([id,amount])=>({goods:[id],amount}))));
  links.append(catalogueLink(current.knowledge,null,'knowledge'),current.hours+' worker-hours · '+current.days+' d minimum');
  chain.replaceChildren(flow,links);
  for(const [label,map,goods] of [['Upstream',makes,recipeInputGoods(current)],['Downstream',uses,Object.keys(current.outputs)]]){
   const related=[...new Set(goods.flatMap(id=>map.get(id)??[]).map(item=>item.recipe))].filter(r=>r!==current);
   if(!related.length)continue;
   const jump=el('select');
   options(jump,[['',label+' · '+related.length+' recipes'],...related.map(r=>[r.id,r.name])]);
   jump.setAttribute('aria-label',label);
   jump.onchange=()=>{if(jump.value)navigate(processingRecipes.get(jump.value));};
   links.append(jump);
  }
  goal=amount(good,current.outputs[good]);goal.min=goal.step;goal.required=true;
  target.replaceChildren(field(name(good)+' · '+measurement(good).unit,goal));
  inputs=recipeInputGoods(current).map(id=>[id,amount(id,0)]);
  const fields=row();
  for(const [id,input] of inputs)fields.append(field(name(id)+' · '+measurement(id).unit,input));
  reserves.replaceChildren(el('summary','Protected inputs · '+inputs.length+(inputs.length===1?' material':' materials')),fields);
  add.disabled=!site||!state.nations.find(n=>n.id===state.playerId).knowledge.includes(current.knowledge);
  changeMode();paint();
 }
 function navigate(r){
  workshop.value=sites.find(s=>s.definitionId===r.site)?.id??'';
  chooseSite(r.id);
  recipe.focus({preventScroll:true});recipe.scrollIntoView({block:'nearest'});
 }
 function chooseSite(id){
  site=sites.find(s=>s.id===workshop.value);
  inspectSite.disabled=!site;
  options(recipe,(site?siteRecipes.get(site.definitionId):recipes).map(r=>[r.id,r.name]));
  if(id||site?.recipeId)recipe.value=id||site.recipeId;
  showRecipe();
 }
 function paint(){
  const network=localInventories(state,town.id,radius);
  const free=id=>network.reduce((n,i)=>n+availableQuantity(i,id),0);
  const goods=recipeInputGoods(current).filter(id=>free(id)>0);
  stock.textContent='Available inputs · '+(goods.map(id=>name(id)+' '+qty(id,free(id))).join(', ')||'None in local storage')+'  /  '+name(primaryGood(current))+' in stock · '+qty(primaryGood(current),free(primaryGood(current)));
  if(ledger.open)showEvents();
  queue.replaceChildren();
  if(site){
   const report=facilityReport(state,site,radius);
   queue.append(el('p',report.workers+' crew · '+report.status+(site.batch?' · '+site.batch.hours+' / '+report.requiredHours+' h':'')));
   if(site.batch)queue.append(meter(site.batch.hours,report.requiredHours));
   site.orders?.forEach((order,index)=>{
    const r=orderReport(state,site,index,radius),good=primaryGood(r.recipe),line=row();
    const done=order.mode==='maintain'?r.stock:order.produced;
    line.append(catalogueLink(order.recipeId,null,'recipe'),modes[order.mode]+' · '+priorities[order.priority]+' · '+qty(good,done)+(order.target?' / '+qty(good,order.target):''));
    if(order.target)line.append(meter(done,order.target));
    line.append(el('span',(order.paused&&site.batch?.orderIndex===index?'Pauses after batch':r.status)+(r.expectedDays&&!['Complete','Paused','Stock target met'].includes(r.status)?' · ~'+r.expectedDays+' d/batch':'')));
    if(r.missing.length)line.append(catalogueMaterials(r.missing));
    const held=Object.entries(order.reserves).map(([id,n])=>name(id)+' '+qty(id,n));
    if(held.length)line.append('Keep '+held.join(', '));
    const actions=row();
    actions.classList.add('mill-actions');
    for(const [action,text] of [['up','↑'],['down','↓'],order.paused?['resume','Resume']:['pause','Pause'],['cancel','Cancel']]){
     const control=button(text,()=>submit({type:'production-order',id:site.id,action,index}));
     control.disabled=action==='up'&&!index||action==='down'&&index===site.orders.length-1;
     control.title=action+' · '+r.recipe.name;
     actions.append(control);
    }
    line.append(actions);queue.append(line);
   });
  }
  needs.replaceChildren();
  for(const need of domesticNeeds(state,town)){
   const line=row(),source=makes.get(need.good)?.[0]?.recipe;
   line.append(catalogueLink(need.good,null,'good'),meter(need.equipped,need.required),
    need.active?need.equipped+' / '+need.required+' issued · ':'Dormant · ',free(need.good)+' stored · '+need.months+' mo');
   if(source)line.append(button('Trace',()=>navigate(source)));
   line.append(el('small',need.benefit));needs.append(line);
  }
 }
 townSelect.onchange=()=>{signature=null;update(state,radius);};
 workshop.onchange=()=>chooseSite();recipe.onchange=showRecipe;mode.onchange=changeMode;
 function update(next,size,clock){
  if(clock&&performance.now()-last<500)return;
  last=performance.now();state=next;radius=size;
  const towns=state.settlements.filter(t=>t.ownerId===state.playerId);
  town=towns.find(t=>t.id===townSelect.value)??towns[0];
  if(!town)return;
  sites=state.facilities.filter(s=>s.settlementId===town.id&&siteRecipes.has(s.definitionId)&&s.lifecycle==='established');
  const key=JSON.stringify([town.id,towns.map(t=>[t.id,t.name]),sites.map(s=>s.id),state.nations.find(n=>n.id===state.playerId).knowledge]);
  if(key!==signature){
   signature=key;
   options(townSelect,towns.map(t=>[t.id,t.name]));
   options(workshop,[...sites.map((s,i)=>[s.id,geographicDefinitions.get(s.definitionId).name+' · '+(i+1)]),['','Browse all recipes']]);
   if(sites.length&&!workshop.value)workshop.value=sites[0].id;
   chooseSite();
  }else{
   site=sites.find(s=>s.id===workshop.value);
   if(!clock||!host.contains(document.activeElement)||!document.activeElement.closest('button'))paint();
  }
 }
 return update;
}
