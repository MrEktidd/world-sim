import test from 'node:test';
import assert from 'node:assert/strict';
import {queueSurveyProjection} from '../src/simulation/extraction.js';
import {surveyRateLabel} from '../src/game-ui/nearby-grounds.js';

test('explicit survey jobs complete through the shared forecast queue',async()=>{
 const steps=[];
 function* iterator(){steps.push(1);yield;steps.push(2);return ['survey'];}
 const result=await new Promise((resolve,reject)=>queueSurveyProjection(iterator(),{
  current:()=>true,onComplete:resolve,onDiscard:reason=>reject(Error(reason))
 }));
 assert.deepEqual(steps,[1,2]);
 assert.deepEqual(result,['survey']);
});

test('stale and explicitly cancelled surveys cannot publish results',async()=>{
 let current=true,steps=0;
 function* iterator(){steps++;current=false;yield;steps++;return true;}
 const reason=await new Promise((resolve,reject)=>queueSurveyProjection(iterator(),{
  current:()=>current,onComplete:()=>reject(Error('Stale result published')),onDiscard:resolve
 }));
 assert.equal(reason,'stale');
 assert.equal(steps,1);
 let ran=false;
 const cancelled=queueSurveyProjection((function*(){ran=true;yield;})(),{
  current:()=>true,onComplete:()=>assert.fail('Cancelled result published'),
  onDiscard:()=>assert.fail('Explicit cancellation is not a discard warning')
 });
 cancelled();
 await new Promise(resolve=>setTimeout(resolve,25));
 assert.equal(ran,false);
});

test('forecast queue bounds explicit surveys and reports eviction/errors',async()=>{
 const evicted=[],handles=[];
 for(let i=0;i<17;i++){
  const stop=queueSurveyProjection((function*(){yield;return i;})(),{
   current:()=>true,onComplete:()=>assert.fail('Unexpected survey completion'),
   onDiscard:reason=>evicted.push([i,reason])
  });
  handles.push(stop);
 }
 assert.deepEqual(evicted,[[0,'busy']]);
 handles.forEach(stop=>stop());
 const reason=await new Promise((resolve,reject)=>queueSurveyProjection((function*(){throw Error('test');})(),{
  current:()=>true,onComplete:()=>reject(Error('Unexpected error result')),onDiscard:resolve
 }));
 assert.equal(reason,'error');
});

test('survey quantities use catalogue units and edible surveys use rations',()=>{
 assert.equal(surveyRateLabel('stone',0.625),'0.625 blocks/day (Stone)');
 assert.equal(surveyRateLabel('pine-logs',0.4),'0.4 logs/day (pine logs)');
 assert.equal(surveyRateLabel(null,1.2345),'1.23 rations/day');
});
