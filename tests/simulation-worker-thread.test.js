import test from 'node:test';
import assert from 'node:assert/strict';
import {landRecord as record} from '../scripts/benchmark-food-labour.mjs';
import {createNodeWorkerClient} from '../scripts/simulation-worker-node-client.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {foodCrisisMonitor} from '../src/simulation/food-security.js';

test('native worker thread preserves campaign state, command ordering and crisis pause',async()=>{
 const {world}=record;
 let main=command(record.edits.simulation,{type:'found',cell:130,nation:'Thread parity',capital:'Haven',color:'#203040',rivals:3},world);
 const worker=await createNodeWorkerClient(main,record);
 try{
  const town=main.settlements.find(t=>t.ownerId===main.playerId&&t.capital);
  const input={type:'set-economic-plan',townId:town.id,foodDays:21};
  main=command(main,input,world);
  assert.deepEqual((await worker.command(input)).state,main);
  const busy=worker.advance(2);
  await assert.rejects(worker.command(input),/already processing/);
  main=advanceCampaign(main,2,world);
  assert.deepEqual((await busy).state,main);
  const invalid={type:'assign-workers',holderId:'no-such-workplace',workers:99};
  await assert.rejects(worker.command(invalid));
  assert.deepEqual((await worker.snapshot()).state,main,'Invalid command is atomic and the session remains usable');
  const monitor=foodCrisisMonitor();let expectedAlerts=[];
  const stopAfterDay=s=>(expectedAlerts=monitor(s,world.radius)).length>0;
  main=advanceCampaign(main,30,world,{stopAfterDay});
  const actual=await worker.advance(30,{foodCrisis:true});
  assert.ok(expectedAlerts.length,'Fixture must hit a real food warning before all requested days');
  assert.ok(main.day<32,'Do not advance past the first warning in a batch');
  assert.deepEqual(actual.alerts,expectedAlerts);
  assert.deepEqual(actual.state,main);
  const saved=JSON.parse(JSON.stringify((await worker.snapshot()).state));
  assert.deepEqual(restore(saved,world),main);
  main=advanceCampaign(main,1,world);
  assert.deepEqual((await worker.advance(1,{foodCrisis:false})).state,main);
 }finally{await worker.close();}
});
