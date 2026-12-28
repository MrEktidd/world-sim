import {claim,settlementPosition} from '../simulation/foundation.js';
import {worksiteResources} from '../simulation/geographic.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {extractionRecipes} from '../definitions/extraction.js';
import {graph,inheritedKnowledge} from '../definitions/technologies.js';
import {registry} from '../resources/registry.js';
import {destination,distanceM} from '../world/operating-region.js';
import {contentIcon} from './content-icons.js';
import {button,element} from './ui.js';

const families=[['food-gathering','Forage'],['wood-gathering','Timber'],['stone-gathering','Stone & soil']];
export const sampleRegion={type:'circle',radiusM:790};
export function edibleRecipe(recipe){
 return Object.keys(recipe.outputs).some(id=>registry.definitions.get(id)?.components.food?.hunger>0);
}
// Sample only four finalists, yielding between individual stock queries.
function* sample(state,world,position){
 const points=[position,...[0,1,2,3].map(i=>destination(position,1700,i*Math.PI/2,world.radius))];
 const resources=[];
 for(const [id,label] of families){
  const recipes=extractionRecipes.get(id),rows=[];
  for(let i=0;i<points.length;i++){
   yield;
   for(const row of worksiteResources(state,world,geographicDefinitions.get(id),points[i],sampleRegion)){
    const recipe=recipes.get(row.id);
    if(!(row.quantity>0)||!recipe||(id==='food-gathering'&&!edibleRecipe(recipe)))continue;
    rows.push({...row,near:i===0,knowledge:recipe.knowledge,available:inheritedKnowledge.has(recipe.knowledge)});
   }
  }
  rows.sort((a,b)=>Number(b.near)-Number(a.near)||b.quantity-a.quantity);
  const accessible=rows.find(row=>row.available),locked=rows.find(row=>!row.available);
  resources.push({label,best:accessible??locked,locked:accessible?locked:null});
 }
 return resources;
}

// Keep a bounded shortlist per terrain rather than sorting every cell on a
// large planet. The full scan itself yields to UI after each small batch.
const shortlistLimit=32;
const bySuitability=(a,b)=>b.score-a.score||a.row-b.row;
export function* startingSiteSteps(state,world){
 const {cells,radius}=world,{data}=cells,buckets=new Map(),tiles=new Map();
 for(let row=0;row<data.ids.length;row++){
  if(row%128===0)yield;
  const id=data.ids[row];
  if(data.kinds[row]!==1||Object.hasOwn(state.owners,id))continue;
  const water=cells.neighbors(row).map(n=>data.kinds[cells.row(n)]);
  const coast=water.includes(0),river=cells.value(row,'river')>0;
  const terrain=coast?'Coast':river?'River':water.includes(2)?'Lakeside':cells.value(row,'elevation')>=55?'Highland':'Inland';
  const score=(cells.value(row,'suitability')??0)-Math.abs(data.centers[row*2+1]||0)/90;
  // A coarse spatial fallback prevents a contiguous high-suitability patch
  // from consuming every candidate on very dense or uneven maps.
  const lon=data.centers[row*2],lat=data.centers[row*2+1];
  if(Number.isFinite(lon)&&Number.isFinite(lat)){
   const tile=Math.min(11,Math.max(0,Math.floor((lon+180)/30)))+'/'+Math.min(5,Math.max(0,Math.floor((lat+90)/30)));
   if(!tiles.has(tile)||score>tiles.get(tile).score)tiles.set(tile,{id,row,terrain,score});
  }
  let bucket=buckets.get(terrain);
  if(!bucket)buckets.set(terrain,bucket=[]);
  if(bucket.length===shortlistLimit&&score<=bucket.at(-1).score)continue;
  bucket.push({id,row,terrain,score});bucket.sort(bySuitability);
  if(bucket.length>shortlistLimit)bucket.pop();
 }
 const pool=[...new Map([...buckets.values()].flat().concat([...tiles.values()]).map(site=>[site.id,site])).values()].sort(bySuitability),sites=[],tested=new Set();
 function* consider(site){
  if(tested.has(site.id))return;
  tested.add(site.id);
  yield;
  let position;
  try{
   position=settlementPosition(cells,site.id);
   claim(world,site.id,state.rules,state.owners);
  }catch{return;}
  if(sites.some(s=>distanceM(position,s.position,radius)<1000))return;
  const resources=yield* sample(state,world,position);
  const value=resources.reduce((n,{best},i)=>n+(best?.available?(i?1:3)*(best.near?2:1):0),0);
  sites.push({...site,position,resources,value});
 }
 for(const site of pool){
  if(sites.length===4)break;
  if(!sites.some(s=>s.terrain===site.terrain))yield* consider(site);
 }
 for(const site of pool){if(sites.length===4)break;yield* consider(site);}
 return sites.sort((a,b)=>b.value-a.value||bySuitability(a,b));
}

export function startingSites(state,world){
 const steps=startingSiteSteps(state,world);
 let step;
 do{step=steps.next();}while(!step.done);
 return step.value;
}

const quantity=row=>row.quantity.toLocaleString(undefined,{maximumSignificantDigits:3})+' '+row.unit;
const distance=row=>row.near?'At the capital sample':'1.7 km away';
const needs=row=>graph.get(row.knowledge)?.name??'further knowledge';
export function compareSites(root,sites,select){
 root.replaceChildren(element('p','Sampled natural stocks near candidate centres and 1.7 km away. Routes and deliveries are not yet verified. You may also choose your own land.','starting-sites-help'));
 for(const {id,terrain,resources} of sites){
  const card=element('section',null,'starting-site-card');
  const choose=button('Choose '+terrain+' · Cell '+id,()=>select(id),'starting-site-choice');
  choose.dataset.startingSite=id;
  choose.setAttribute('aria-pressed','false');
  const badge=element('span','Selected','starting-site-badge');
  badge.setAttribute('aria-hidden','true');
  choose.append(badge);card.append(choose);
  for(const {label,best,locked} of resources){
   const line=element('div',null,'starting-site-resource');
   const name=element('div',null,'starting-site-resource-name');
   if(best)name.append(contentIcon(registry.definitions.get(best.id)));
   name.append(element('span',label+(best?' · '+best.name:'')));
   line.append(name,element('strong',best?quantity(best):'None sampled',best?.available?'patch-present':'patch-muted'));
   card.append(line);
   if(best)card.append(element('small',distance(best)+(best.available?' · Known method':' · Needs '+needs(best)),'starting-site-note'));
   if(locked)card.append(element('small','Future: '+locked.name+' · Needs '+needs(locked),'starting-site-note'));
  }
  if(terrain==='Highland')card.append(element('small','Steep trails may slow hauling.','starting-site-risk'));
  if(['Coast','River','Lakeside'].includes(terrain))card.append(element('small','Water may block trails. Fishing needs Fishing Methods and suitable stocks.','starting-site-risk'));
  root.append(card);
 }
}

export function selectStartingSite(root,id){
 let selected=false;
 for(const choice of root.querySelectorAll('[data-starting-site]')){
  const active=id!=null&&choice.dataset.startingSite===String(id);
  choice.setAttribute('aria-pressed',String(active));
  choice.parentElement.toggleAttribute('data-selected',active);
  selected ||= active;
 }
 return selected;
}
