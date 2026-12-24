import assert from 'node:assert/strict';
import {landRecord,found} from './benchmark-food-labour.mjs';
import {registry} from '../src/resources/registry.js';
import {legacyStockModel,newStockModel} from '../src/resources/stocks.js';
import {advanceCampaign,command} from '../src/simulation/engine.js';
import {worksiteStockAccess} from '../src/simulation/extraction.js';
import {worksiteResources} from '../src/simulation/geographic.js';
import {geographicDefinitions} from '../src/definitions/geographic.js';
import {destination} from '../src/world/operating-region.js';

const {world}=landRecord;
const region={type:'circle',radiusM:870};
const original=found(landRecord,130);
const town=original.settlements[0];
const definition=geographicDefinitions.get('wood-gathering');
const forest=Array.from({length:12},(_,i)=>destination(town.position,950,i*Math.PI/6,world.radius))
 .flatMap(position=>worksiteResources(original,world,definition,position,region)
  .filter(row=>registry.definitions.get(row.id)?.group==='Trees'&&row.quantity>0)
  .map(row=>({position,id:row.id,quantity:row.quantity})))
 .sort((a,b)=>b.quantity-a.quantity)[0];
assert.ok(forest);
let ready=original;
for(let i=0;i<4;i++){
 ready=command(ready,{type:'place-entity',definitionId:definition.id,position:forest.position,region,resourceTargets:[forest.id]},world);
 ready=command(ready,{type:'assign-workers',holderId:ready.facilities.at(-1).id,workers:6},world);
}
const pilot={...newStockModel,groups:['Trees']};
const runs=[
 ['fine-first',legacyStockModel],['timber-first',pilot],['timber-repeat',pilot],['fine-repeat',legacyStockModel]
];
for(const [label,stockModel] of runs){
 let state=advanceCampaign({...structuredClone(ready),stockModel},3,world);
 const timings=[];
 let logs=0;
 for(let i=0;i<20;i++){
  state=advanceCampaign(state,1,world,{profileStage:(name,ms)=>{if(name==='extraction')timings.push(ms);}});
  for(const activity of Object.values(state.worksiteActivity))
   logs+=Object.values(activity.output).reduce((sum,amount)=>sum+amount,0);
 }
 assert.ok(logs>0);
 const links=state.facilities.flatMap(site=>Object.values(worksiteStockAccess(state,world,site)))
  .reduce((sum,count)=>sum+count,0);
 const sorted=timings.toSorted((a,b)=>a-b);
 console.log(JSON.stringify({label,timber:forest.id,worksites:ready.facilities.length,logs,siteStockLinks:links,
  changedStocks:Object.keys(state.stocks).length,mean:timings.reduce((sum,ms)=>sum+ms,0)/timings.length,
  p95:sorted[Math.ceil(sorted.length*.95)-1]}));
}
