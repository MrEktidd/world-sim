import {sampleRegion,edibleRecipe} from './starting-sites.js';
import {command} from '../simulation/engine.js';
import {inventoryId,inventoryUsage} from '../simulation/inventory.js';
import {workforceSummary} from '../simulation/economy.js';
import {worksiteResources} from '../simulation/geographic.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {extractionRecipes} from '../definitions/extraction.js';
import {registry} from '../resources/registry.js';
import {surveyDelivery} from '../simulation/extraction.js';
import {destination,distanceM} from '../world/operating-region.js';
import {element,button} from './ui.js';
import {contentIcon} from './content-icons.js';

export function* nearbyGrounds(state,world,town,definitionId){
 const def=geographicDefinitions.get(definitionId);
 const free=workforceSummary(state,town).unassigned;
 const workers=Math.max(def.staffing.required,Math.min(8,free));
 const knowledge=state.nations.find(n=>n.id===town.ownerId).knowledge;
 const food=def.labourCategory==='food';
 const sites=state.facilities.filter(s=>s.definitionId===definitionId&&s.ownerId===town.ownerId);
 const candidates=[];
 for(let i=0;i<24;i++){
  yield;
  const metres=[950,1700,3200][i%3];
  const position=destination(town.position,metres,i*Math.PI/12,world.radius);
  const overlap=sites.some(s=>distanceM(position,s.position,world.radius)<(s.region?.radiusM??790)+790);
  const rows=worksiteResources(state,world,def,position,sampleRegion);
  for(const row of rows){
   const recipe=extractionRecipes.get(definitionId).get(row.id);
   if(!recipe||!(row.quantity>0)||!knowledge.includes(recipe.knowledge)||food&&!edibleRecipe(recipe))continue;
   const good=food?null:Object.keys(recipe.outputs)[0];
   const score=row.quantity/(1+metres/3000)*(overlap ? .25 : 1);
   candidates.push({row,position,metres,score,good,overlap});
  }
 }
 // Retain contrasting targets when uniform terrain would otherwise
 // fill every slot with the same species at the same distance.
 candidates.sort((a,b)=>b.score-a.score);
 const species=new Set(),diverse=[],rest=[];
 for(const candidate of candidates){
  if(species.has(candidate.row.id)||diverse.some(c=>c.position===candidate.position))rest.push(candidate);
  else{species.add(candidate.row.id);diverse.push(candidate);}
 }
 const choices=[],seen=new Set();
 for(const candidate of [...diverse,...rest]){
  if(seen.size===5||choices.length===3)break;
  const {position,row,good}=candidate;
  if(choices.some(c=>distanceM(c.position,position,world.radius)<1580))continue;
  if(seen.has(position))continue;
  seen.add(position);
  yield;
  const input={type:'place-entity',definitionId,position,region:{...sampleRegion},resourceTargets:[row.id]};
  let preview;
  try{preview=command(state,input,world);}catch{continue;}
  const site=preview.facilities.at(-1);
  if(site.settlementId!==town.id)continue;
  if(free>=workers){
   try{preview=command(preview,{type:'assign-workers',holderId:site.id,workers},world);}catch{continue;}
  }
  const forecast=yield* surveyDelivery(preview,world,site,town,workers,good);
  if(forecast)choices.push({...candidate,...forecast,input,workers,free});
 }
 return choices.sort((a,b)=>a.first-b.first||a.hours-b.hours);
}

export function nearbyPanel(root,game){
 const select=element('select');
 select.setAttribute('aria-label','Supply to survey');
 for(const id of ['food-gathering','hunting','wood-gathering','stone-gathering','fishing']){
  select.append(new Option(geographicDefinitions.get(id).name,id));
 }
 const output=element('div');
 output.setAttribute('aria-live','polite');
 const cancel=button('Clear survey',()=>clear());
 let timer,snapshot,world,surface;
 function clear(message=''){
  clearTimeout(timer);snapshot=null;cancel.hidden=true;output.textContent=message;
 }
 function current(){
  if(!snapshot)return false;
  if(game.state!==snapshot||game.record?.world!==world||world.cells.placementSurface!==surface||root.parentElement.hidden){
   clear('Survey expired. Survey again for current conditions.');return false;
  }
  return true;
 }
 function start(){
  clear();
  snapshot=game.state;world=game.record.world;surface=world.cells.placementSurface;
  const nation=snapshot.nations.find(n=>n.id===snapshot.playerId);
  const town=snapshot.settlements.find(t=>t.id===nation.capitalId);
  const def=geographicDefinitions.get(select.value);
  if(def.placementKnowledge&&!nation.knowledge.includes(def.placementKnowledge)){
   clear('Research Fishing Methods before surveying fishing grounds.');return;
  }
  const survey=nearbyGrounds(snapshot,world,town,def.id);
  output.textContent='Checking nearby stocks and trails… Pause time to keep this comparison.';
  cancel.hidden=false;
  function step(){
   if(!current())return;
   const until=performance.now()+6;
   do{
    const result=survey.next();
    if(result.done){render(result.value);return;}
   }while(performance.now()<until);
   timer=setTimeout(step,8);
  }
  timer=setTimeout(step,0);
 }
 function render(rows){
  if(!rows.length){clear('No delivery found in this sample. Check storage, depleted reserves and trails, or try another resource or location.');return;}
  const town=snapshot.nations.find(n=>n.id===snapshot.playerId).capitalId;
  const usage=inventoryUsage(snapshot.inventories[inventoryId(town)]);
  const fill=Math.max(usage.massKg/(usage.capacity.massKg??Infinity),usage.volumeM3/(usage.capacity.volumeM3??Infinity));
  output.replaceChildren(element('p','Estimates assume one crew. Long-run rates use fresh reserves, regrowth and room in storage. Overlapping crews can reduce yields.'));
  if(fill>0)output.append(element('small','Capital store · '+Math.round(fill*100)+'% of limiting capacity used. '+(fill>=.8?'Make room before increasing deliveries.':''),fill>=.8?'geographic-warning':'muted'));
  for(const {row,good,workers,free,first,rate,metres,position,hours,input,overlap} of rows){
   const title=element('h3',row.name+' · '+metres+' m');
   title.prepend(contentIcon(registry.definitions.get(row.id)));
   const unit=good?registry.definitions.get(good).name:'rations';
   const focus=()=>{if(current())game.api.focusGround(position);};
   output.append(title,element('small',position.map(v=>v.toFixed(4)+'°').join(', ')+' · '+hours.toFixed(1)+' h round trip'),
    element('p',workers+' workers ('+free+' free'+(workers>free?', reassignment needed':'')+') · first arrival ~day +'+first+' · long-run ~'+Number(rate.toPrecision(3))+' '+unit+'/day'),
    element('small',row.status+' · '+Number(row.quantity.toPrecision(3))+' '+row.unit+(overlap?' · Possible overlap':'')+(rate===0?' · Finite supply':'')),
    button('Focus '+row.name,focus),button('Review '+row.name,()=>{
     if(!current())return;
     try{command(game.state,input,world);}catch{clear('Placement changed. Survey again.');return;}
     focus();game.api.reviewGround(input,workers);
    }));
  }
 }
 select.onchange=()=>clear();
 root.append(select,button('Survey nearby grounds',start),cancel,output);
 clear();
 return {clear,current};
}
