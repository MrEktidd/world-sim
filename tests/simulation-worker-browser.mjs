// Native module-worker path (not a mock runtime). Run with an HTTP server,
// WORLDBUILDER_TEST_URL and optional WORLDBUILDER_CHROMIUM.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {foodBenchmarkMap} from '../scripts/benchmark-food-labour.mjs';
const url=process.env.WORLDBUILDER_TEST_URL??'http://127.0.0.1:8080';

export async function checkSimulationWorker(browser,baseUrl=url){
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(baseUrl+'/index.html');
  await page.waitForSelector('#project-library[aria-busy=false]',{timeout:60000});
  const result=await page.evaluate(async map=>{
   const {SimulationWorker}=await import('/src/simulation/worker-host.js');
   const {workerWorldInput}=await import('/src/projects/worker-world.js');
   const {prepareCampaign}=await import('/src/projects/campaign.js');
   const {splitResourceRules}=await import('/src/resource-rules.js');
   const {command,advanceCampaign,restore}=await import('/src/simulation/engine.js');
   const imported=await new Promise((resolve,reject)=>{
    const worker=new Worker('/src/import-worker.js',{type:'module'});
    worker.onmessage=e=>{
     if(e.data.error){worker.terminate();reject(Error(e.data.error));}
     if(e.data.result){worker.terminate();resolve(e.data.result);}
    };
    worker.onerror=e=>{worker.terminate();reject(Error(e.message));};
    worker.postMessage({files:[new File([JSON.stringify(map)],'worker-parity.json',{type:'application/json'})]});
   });
   const record=prepareCampaign({project:{id:'food-labour-6',seed:'6'},surface:imported.surface,
    edits:{planet:{radius:1180},generation:{resources:3,rules:splitResourceRules()}}});
   const world=record.world;
   let main=command(record.edits.simulation,{type:'found',cell:130,nation:'Spring',capital:'Ash',color:'#203040',rivals:10},world);
   main=advanceCampaign(main,30,world);
   const host=new SimulationWorker();
   const eq=(phase,actual)=>{
    if(actual.day!==main.day)throw Error(phase+' day mismatch '+actual.day+' vs '+main.day);
    const bad=Object.keys(main).filter(k=>JSON.stringify(actual[k])!==JSON.stringify(main[k]));
    if(bad.length)throw Error(phase+' state mismatch: '+bad.join(', '));
   };
   let timerCallbacks=0;
   try{
    const before=await host.init({state:main,worldInput:workerWorldInput(record)});
    eq('init',before.state);
    const town=main.settlements.find(t=>t.ownerId===main.playerId&&t.capital);
    const input={type:'set-economic-plan',townId:town.id,foodDays:21};
    main=command(main,input,world);eq('command',(await host.command(input)).state);
    // Observe main thread callbacks while real Worker computations are
    // pending; this is not a whole-globe FPS claim.
    const timer=setInterval(()=>timerCallbacks++,1);
    let elapsed;
    try{
     const start=performance.now();
     const pending=host.advance(5,{foodCrisis:false});
     const response=await pending;
     elapsed=performance.now()-start;
     main=advanceCampaign(main,5,world);eq('advance',response.state);
    }finally{clearInterval(timer);}
    eq('snapshot',(await host.snapshot()).state);
    const invalid={type:'assign-workers',holderId:'not-a-real-workplace',workers:99};
    let rejected=false;try{const response=await host.command(invalid);rejected=Boolean(response.error);}catch{rejected=true;}
    if(!rejected)throw Error('Worker silently accepted an invalid command');
    eq('invalid command atomicity',(await host.snapshot()).state);
    main=advanceCampaign(main,1,world);eq('continued after invalid command',(await host.advance(1,{foodCrisis:false})).state);
    const restored=restore(JSON.parse(JSON.stringify((await host.snapshot()).state)),world);eq('restore',restored);
    return {day:main.day,rivals:main.nations.length-1,timerCallbacks,workerFiveDayRoundTripMs:Math.round(elapsed*100)/100,
     stateBytes:new TextEncoder().encode(JSON.stringify(main)).length};
   }finally{await host.close();}
  },foodBenchmarkMap);
  assert.equal(result.day,36);assert.equal(result.rivals,10);
  assert.ok(result.timerCallbacks>0,'Main browser thread must receive callbacks while worker is processing');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({browserNativeWorkerParity:true,...result}));
  return result;
 }finally{await page.close();}
}

if(process.argv[1]?.endsWith('simulation-worker-browser.mjs')){
 const {chromium}=createRequire(import.meta.url)('playwright');
 const executablePath=process.env.WORLDBUILDER_CHROMIUM;
 const browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{await checkSimulationWorker(browser,url);}finally{await browser.close();}
}
