import {landRecord as r} from './benchmark-food-labour.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import assert from 'node:assert/strict';
const world=r.world;
for(const count of [3,30,100,200]){
 const start=performance.now();
 const initial=command(r.edits.simulation,{type:'found',cell:130,nation:'Spring',capital:'Ash',color:'#203040',rivals:count},world);
 const founded=performance.now();
 const month=advanceCampaign(initial,30,world);
 const end=performance.now();
 restore(JSON.parse(JSON.stringify(month)),world);
 assert.equal(month.nations.length,count+1);
 console.log({rivals:count,foundingMs:Math.round(founded-start),firstMonthMeanDayMs:Math.round((end-founded)/3)/10,
  worksites:month.facilities.length,saveKiB:Math.round(JSON.stringify(month).length/1024)});
}
