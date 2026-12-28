import {claim,settlementPosition} from '../simulation/foundation.js';
import {worksiteResources} from '../simulation/geographic.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {extractionRecipes} from '../definitions/extraction.js';
import {inheritedKnowledge} from '../definitions/technologies.js';
import {registry} from '../resources/registry.js';
import {destination,distanceM} from '../world/operating-region.js';
import {contentIcon} from './content-icons.js';
import {button,element} from './ui.js';

const families=[['food-gathering','Forage'],['wood-gathering','Timber'],['stone-gathering','Stone & soil']];
export const sampleRegion={type:'circle',radiusM:790};
export function edibleRecipe(recipe){
 return Object.keys(recipe.outputs).some(id=>registry.definitions.get(id)?.components.food?.hunger>0);
}
function sample(state,world,position){
 const points=[position,...[0,1,2,3].map(i=>destination(position,1700,i*Math.PI/2,world.radius))];
 return families.map(([id,label])=>{
  const recipes=extractionRecipes.get(id);
  const rows=points.flatMap((point,i)=>worksiteResources(state,world,geographicDefinitions.get(id),point,sampleRegion)
   .filter(row=>row.quantity>0&&recipes.has(row.id)&&(id!=='food-gathering'||edibleRecipe(recipes.get(row.id))))
   .map(row=>({...row,near:i===0,available:inheritedKnowledge.has(recipes.get(row.id).knowledge)})));
  const best=rows.sort((a,b)=>Number(b.near)-Number(a.near)||b.quantity-a.quantity)[0];
  return {label,best};
 });
}

export function startingSites(state,world){
 const {cells,radius}=world,{data}=cells;
 const pool=[];
 for(let row=0;row<data.ids.length;row++){
  const id=data.ids[row];
  if(data.kinds[row]!==1||Object.hasOwn(state.owners,id))continue;
  const water=cells.neighbors(row).map(n=>data.kinds[cells.row(n)]);
  const coast=water.includes(0),river=cells.value(row,'river')>0;
  const terrain=coast?'Coast':river?'River':water.includes(2)?'Lakeside':cells.value(row,'elevation')>=55?'Highland':'Inland';
  const score=(cells.value(row,'suitability')??0)-Math.abs(data.centers[row*2+1]||0)/90;
  pool.push({id,terrain,score});
 }
 pool.sort((a,b)=>b.score-a.score);
 const sites=[],deferred=[];
 function consider(site,distinct){
  if(distinct&&sites.some(s=>s.terrain===site.terrain)){deferred.push(site);return;}
  let position;
  try{
   position=settlementPosition(cells,site.id);
   claim(world,site.id,state.rules,state.owners);
  }catch{return;}
  if(sites.some(s=>distanceM(position,s.position,radius)<1000))return;
  const resources=sample(state,world,position);
  const value=resources.reduce((n,{best},i)=>n+(best?.available?(i?1:3)*(best.near?2:1):0),0);
  sites.push({...site,position,resources,value});
 }
 for(const site of pool){if(sites.length===4)break;consider(site,true);}
 for(const site of deferred){if(sites.length===4)break;consider(site,false);}
 return sites.sort((a,b)=>b.value-a.value);
}

export function compareSites(root,sites,select){
 root.replaceChildren(element('p','Best patches sampled at the capital and 1.7 km away. Stocks are estimates. Check trails and delivery after founding, or pick other land on the map.'));
 for(const {id,terrain,resources} of sites){
  const card=element('section');
  card.append(button('Focus '+terrain+' · Cell '+id,()=>select(id)));
  for(const {label,best} of resources){
   const line=element('div');
   if(best)line.append(contentIcon(registry.definitions.get(best.id)));
   line.append(label+' · '+(best?best.name+' '+best.quantity.toLocaleString(undefined,{maximumSignificantDigits:3})+' '+best.unit+
    (best.available?(best.near?' nearby':' at 1.7 km'):' needs knowledge'):'none sampled'));
   line.className=best?.available?'patch-present':'patch-muted';
   card.append(line);
  }
  if(terrain==='Highland')card.append(element('small','Steep trails may slow hauling.'));
  if(['Coast','River','Lakeside'].includes(terrain))card.append(element('small','Water may block trails. Fishing needs Fishing Methods and suitable stocks.'));
  root.append(card);
 }
}
