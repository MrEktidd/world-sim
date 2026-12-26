import test from 'node:test';
import assert from 'node:assert/strict';
import {landRecord as record} from '../scripts/benchmark-food-labour.mjs';
import {createNodeWorkerClient} from '../scripts/simulation-worker-node-client.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {commandReceipt,executeSimulationCommand} from '../src/simulation/worker-command.js';
import {captureCommandTarget} from '../src/simulation/worker-command-guard.js';
import {explorationFrontier} from '../src/simulation/council.js';
import {destination} from '../src/world/operating-region.js';

test('native worker acknowledges exact geographic and dispatch outcomes; stale intent does not poison session',async()=>{
 const {world}=record;
 let main=command(record.edits.simulation,{type:'found',cell:130,nation:'Receipt parity',capital:'Haven',color:'#203040',rivals:3},world);
 const worker=await createNodeWorkerClient(main,record);
 try{
  const place={type:'place-entity',definitionId:'stockpile',position:destination(main.settlements[0].position,200,0,world.radius)};
  const previous=main;main=command(main,place,world);
  const placed=await worker.command(place);
  assert.deepEqual(placed.state,main);
  assert.deepEqual(placed.receipt,commandReceipt(previous,main,place));
  assert.equal(placed.receipt.entityId,main.facilities.at(-1).id);
  assert.equal(placed.receipt.eventIndex,main.events.length-1);
  assert.deepEqual(placed.receipt.event,main.events.at(-1));
  const toggle={type:'council',action:'policy',key:'reserves'};
  const expectedTarget=captureCommandTarget(main,toggle);
  const accepted=await worker.command(toggle,{expectedTarget});
  main=executeSimulationCommand(main,toggle,world,expectedTarget).state;
  assert.deepEqual(accepted.state,main);
  const revision=accepted.revision;
  await assert.rejects(worker.command(toggle,{expectedTarget}),/target changed/);
  const afterRejection=await worker.snapshot();
  assert.equal(afterRejection.revision,revision);
  assert.deepEqual(afterRejection.state,main);
  await assert.rejects(worker.command(toggle),/target changed/);
  assert.equal((await worker.snapshot()).revision,revision);
  // A real successful scout mission, deliberately selected using the
  // existing command and world rules rather than injecting a fake mission.
  let dispatch,next;
  for(const cell of explorationFrontier(main,world)){
   const input={type:'council',action:'scout',cell};
   try{next=command(main,input,world);dispatch=input;break;}catch{}
  }
  assert.ok(dispatch,'fixture must support a lawful scout dispatch');
  const sent=await worker.command(dispatch);
  assert.equal(sent.revision,revision+1);
  assert.deepEqual(sent.state,next);
  assert.equal(sent.receipt.missionIndex,next.council.missions.length-1);
  assert.deepEqual(sent.receipt.mission,next.council.missions.at(-1));
  assert.equal(sent.receipt.mission.cell,dispatch.cell);
  assert.equal(sent.receipt.mission.action,'scout');
  main=advanceCampaign(next,1,world);
  assert.deepEqual((await worker.advance(1)).state,main);
  assert.deepEqual(restore(JSON.parse(JSON.stringify((await worker.snapshot()).state)),world),main);
 }finally{await worker.close();}
});
