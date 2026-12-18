import test from 'node:test';
import assert from 'node:assert/strict';
import {compileGraph,reachableTechnologies} from '../src/definitions/technologies.js';

const discovery=(event)=>({id:'discovery',category:'science',xp:10,scale:24,sources:[{event,weight:1}]});

test('experience definitions require a real simulation evidence producer',()=>{
 for(const event of ['hours:farm','hours:wood-gathering','completed:fishing','output:barley-crop','output:carrots-seed','output:oak-logs']){
  const {sources}=compileGraph([discovery(event)]);
  assert.equal(sources.get(event).length,1,event);
 }
 for(const event of ['hours:typo-farm','hours:logging-camp','completed:worker-camp','output:oak-planks','milestone:unimplemented']){
  assert.throws(()=>compileGraph([discovery(event)]),/Invalid experience source/,event);
 }
});

test('placement requirements reject conflicting gates without rejecting shared inherited references',()=>{
 const place=(id,inherited=false)=>({
  id,category:'engineering',inherited,rp:inherited?null:50,unlocks:[{type:'place',id:'woodworking-shelter'}]
 });
 assert.doesNotThrow(()=>compileGraph([place('a',true),place('b',true)]));
 assert.doesNotThrow(()=>compileGraph([place('a',true),place('b')]));
 assert.throws(()=>compileGraph([place('a'),place('b')]),/Duplicate placement requirement: woodworking-shelter/);
});

test('research reachability follows prerequisite order and excludes planned technologies',()=>{
 const row=(id,extra={})=>({id,category:'science',rp:50,...extra});
 const compiled=compileGraph([
  row('future',{planned:true}),
  row('second',{prerequisites:['third','first'],condition:'atLeast',minimum:2}),
  row('third',{prerequisites:['first']}),
  row('first'),
  row('inherited',{inherited:true}),
  row('alternative',{planned:true,prerequisites:['future','first'],condition:'any'})
 ]);
 assert.deepEqual(reachableTechnologies(new Set(['inherited','future']),compiled),new Set(['inherited','first','third','second']));
});
