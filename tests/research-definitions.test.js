import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {capabilities,compileGraph,graph,hasCapability,reachableTechnologies} from '../src/definitions/technologies.js';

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


test('capabilities validate grant IDs and resolve alternative learned paths',()=>{
 const id='settlement-records';
 const row=(tech,grant=id,extra={})=>({id:tech,category:'society',rp:100,
  unlocks:[{type:'capability',id:grant}],...extra});
 assert.equal(capabilities.get(id).label,'Settlement trends');
 assert.equal(hasCapability(null,id),false);
 assert.equal(hasCapability({knowledge:[]},id),false);
 assert.equal(hasCapability({knowledge:['record-keeping']},id),true);
 assert.equal(hasCapability({knowledge:['record-keeping']},'unknown'),false);
 assert.throws(()=>compileGraph([row('bad','imaginary-records')]),/Unknown capability/);
 const {capabilitySources}=compileGraph([row('first'),row('second'),row('future',id,{planned:true})]);
 assert.equal(hasCapability({knowledge:['first']},id,capabilitySources),true);
 assert.equal(hasCapability({knowledge:['second']},id,capabilitySources),true);
 assert.equal(hasCapability({knowledge:['future']},id,capabilitySources),false);
});

test('each built-in technology has its own offline research glyph',()=>{
 const sheet=readFileSync(new URL('../assets/icons/research.svg',import.meta.url),'utf8');
 const shell=readFileSync(new URL('../offline-files.js',import.meta.url),'utf8');
 const ids=[...sheet.matchAll(/<symbol id="([^"]+)"/g)].map(match=>match[1]);
 const icons=[...graph.values()].map(d=>d.iconId);
 assert.equal(new Set(icons).size,graph.size);
 assert.equal(new Set(ids).size,ids.length);
 assert.deepEqual(new Set(icons),new Set(ids));
 assert.match(shell,/assets\/icons\/research\.svg/);
});
