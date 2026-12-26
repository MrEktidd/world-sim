import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';
import {campaignAction} from './campaign-actions.mjs';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';

// Uses the actual game and actual native Worker. The deterministic test-only
// wrapper holds one outbound advance request, and can raise an ErrorEvent or
// replay a previously received genuine reply after the old worker is retired.
// No production hooks, invented simulation snapshots, or fast-forward clocks.
function workerProbe(){
 const Native=window.Worker;
 const probe=window.workerProbe={workers:[],holdNext:false,held:null};
 window.Worker=class extends Native{
  constructor(url,options){
   super(url,options);
   if(!String(url).includes('/simulation/simulation-worker.js'))return;
   const record={worker:this,url:String(url),requests:[],listeners:[],lastAdvance:null,terminated:false};
   this.probeRecord=record;probe.workers.push(record);
   Native.prototype.addEventListener.call(this,'message',event=>{
    if(record.requests.some(r=>r.id===event.data?.id&&r.type==='advance'))record.lastAdvance=event;
   });
  }
  addEventListener(type,handler,...args){
   if(this.probeRecord&&type==='message')this.probeRecord.listeners.push(handler);
   return super.addEventListener(type,handler,...args);
  }
  postMessage(message,...args){
   const record=this.probeRecord;
   if(record){
    record.requests.push({type:message.type,id:message.id});
    if(message.type==='advance'&&probe.holdNext){
     probe.holdNext=false;
     probe.held=()=>{probe.held=null;Native.prototype.postMessage.call(this,message,...args);};
     return;
    }
   }
   return super.postMessage(message,...args);
  }
  terminate(){
   if(this.probeRecord)this.probeRecord.terminated=true;
   return super.terminate();
  }
 };
 probe.release=()=>probe.held?.();
 probe.fail=()=>{
  const r=probe.workers.findLast(w=>!w.terminated);
  if(!r)throw Error('No live simulation worker');
  r.worker.dispatchEvent(new ErrorEvent('error',{message:'Injected browser worker failure',cancelable:true}));
 };
 probe.replayOld=()=>{
  const r=probe.workers.find(w=>w.terminated&&w.lastAdvance);
  if(!r)throw Error('No retired worker with a genuine advance reply');
  for(const fn of r.listeners){
   if(typeof fn==='function')fn.call(r.worker,r.lastAdvance);
   else fn.handleEvent(r.lastAdvance);
  }
  // A Worker using onmessage rather than addEventListener is covered too.
  r.worker.onmessage?.call(r.worker,r.lastAdvance);
 };
}

const DAY=/^Day (\d+) · Month (\d+) · Year (\d+)$/;
const campaignDay=text=>{
 const result=String(text).match(DAY);
 assert.ok(result,'Unrecognized campaign date '+text);
 return Number(result[1])-1+(Number(result[2])-1)*30+(Number(result[3])-1)*360;
};
const delay=(ms)=>new Promise(resolve=>setTimeout(resolve,ms));
async function uiSample(page,seconds=5){
 // Observational only: same active globe, renderer, speed and panel state.
 return page.evaluate(seconds=>new Promise(resolve=>{
  const start=performance.now(),frames=[],tasks=[],probes=[];
  let prior=start,id,observer;
  const supported=PerformanceObserver.supportedEntryTypes.includes('longtask');
  if(supported){observer=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(e=>e.duration)));observer.observe({entryTypes:['longtask']});}
  const tick=now=>{frames.push(now-prior);prior=now;if(now-start<seconds*1000)id=requestAnimationFrame(tick);};
  id=requestAnimationFrame(tick);
  // A real event-loop callback lag sample, not a claim of browser hardware
  // click latency. Keep cadence constant across both modes.
  let due=performance.now()+100;
  const timer=setInterval(()=>{const now=performance.now();probes.push(Math.max(0,now-due));due=now+100;},100);
  setTimeout(()=>{
   clearInterval(timer);cancelAnimationFrame(id);if(observer){tasks.push(...observer.takeRecords().map(e=>e.duration));observer.disconnect();}
   const p95=rows=>rows.length?rows.slice().sort((a,b)=>a-b)[Math.ceil(rows.length*.95)-1]:null;
   resolve({elapsedMs:performance.now()-start,frames:frames.length,rafP95Ms:p95(frames),
    rafOver50ms:frames.filter(v=>v>50).length,longTaskSupported:supported,longTasksOver50ms:supported?tasks.filter(v=>v>50).length:null,
    eventLoopProbeP95Ms:p95(probes),eventLoopProbeOver50Ms:probes.filter(v=>v>50).length});
  },seconds*1000);
 }),seconds);
}
export async function checkSimulationWorker(browser,url,{observe=false}={}){
 const page=await browser.newPage({viewport:{width:1140,height:760},locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
 page.setDefaultTimeout(60000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(workerProbe);
 const $=id=>page.locator('#'+id);
 const stage=name=>console.log('WORKER QA:',name);
 const activate=async control=>{await control.waitFor({state:'visible'});assert.ok(await control.isEnabled(),await control.textContent()+' disabled');await control.evaluate(button=>button.click());};
 const click=id=>activate($(id));
 const toggle=async(id,checked)=>{const control=$(id);await control.waitFor({state:'visible'});assert.ok(await control.isEnabled(),id+' disabled');if(await control.isChecked()!==checked)await control.evaluate(el=>el.click());assert.equal(await control.isChecked(),checked);};
 const ready=()=>page.locator('#atlas-app:not([hidden]):not([inert])').waitFor({timeout:120000});
 const date=async()=>campaignDay(await $('date').textContent());
 const read=async()=>JSON.parse(await $('snapshot').textContent());
 const diagnostics=()=>$('developer').evaluate(box=>{box.checked=true;box.dispatchEvent(new Event('change'));});
 const setting=async()=>{if(!await $('simulation-worker-enabled').isVisible()){if(!await page.locator('[data-management-page=gameplay]').isVisible())await activate(page.locator('[data-workspace=settings]'));await activate(page.locator('[data-management-page=gameplay]'));}await $('simulation-worker-enabled').waitFor({state:'visible'});};
 const state=()=> $('simulation-worker-status').getAttribute('data-state');
 const waitState=states=>page.waitForFunction(states=>states.includes(document.getElementById('simulation-worker-status').dataset.state),states,{polling:100});
 const pause=async()=>{await activate($('pause'));await page.waitForFunction(()=>document.querySelector('#pause').textContent==='Resume'&&!document.querySelector('#pause').disabled);};
 const resume=async()=>{assert.equal(await $('pause').textContent(),'Resume');await activate($('pause'));};
 const save=async()=>{await campaignAction(page,'project-save',activate);await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='All changes saved locally');};
 const saved=async(name)=>page.evaluate(async name=>{
  const store=await import('/src/projects/project-store.js');
  const p=(await store.listProjects()).find(row=>row.name===name);
  if(!p)throw Error('Campaign missing: '+name);
  return (await store.openProject(p.id)).edits.simulation;
 },name);
 const library=async()=>{await campaignAction(page,'projects-back',activate);await page.locator('#project-launcher:not([hidden]) #project-library[aria-busy=false]').waitFor();};
 const open=async(name)=>{await page.locator('.project-card').filter({has:page.getByRole('heading',{name,exact:true})}).getByRole('button',{name:'Open',exact:true}).click();await ready();await diagnostics();};
 const workerCount=()=>page.evaluate(()=>window.workerProbe.workers.length);
 const speed=async value=>$('speed').evaluate((el,value)=>{el.value=String(value);el.dispatchEvent(new Event('change'));},value);
 try{
  const fixture=structuredClone(inspectorFixture);
  fixture.info.mapName='Worker QA';fixture.settings.distanceUnit='km';fixture.settings.distanceScale=Math.PI/9;
  fixture.pack.cells[0].c=[11];fixture.pack.cells[1].c=[10];
  stage('loading campaign launcher');await page.goto(url);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'worker-qa.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await $('campaign-setup').waitFor();
  await $('campaign-name').fill('Worker QA A');
  await $('setup-lakes-enabled').uncheck();
  for(let i=0;i<4;i++)await click('setup-next');
  stage('setup complete; awaiting atlas');await ready();stage('atlas ready');
  await $('quality').evaluate(el=>{el.value='performance';el.dispatchEvent(new Event('change'));});
  await click('found-suggest');stage('founding site selected');await $('nation').fill('Vale');await $('capital').fill('Hearth');await click('found');stage('campaign founded');
  await diagnostics();
  await save();
  stage('initial campaign saved');const initial=await read();
  assert.equal(initial.day,0);
  // Two separate local campaign records, both produced by actual game setup.
  await page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   const [a]=await store.listProjects();await store.duplicateProject(a.id,'Worker QA B');
  });
  stage('second campaign created');await setting();
  assert.equal(await $('simulation-worker-enabled').isChecked(),false,'experimental mode off by default');
  assert.equal(await workerCount(),0);
  await speed(1);
  if(observe){
   await page.locator('[data-workspace=atlas]').click();
   const syncStart=await date();
   await resume();const sync=await uiSample(page);await pause();
   console.log('OBS sync',JSON.stringify({...sync,days:(await date())-syncStart}));
   await setting();
  }
  await toggle('simulation-worker-enabled',true);
  await waitState(['ready']);stage('worker setting ready');
  // Delay a genuine first request so pending is deterministic and the
  // displayed day cannot jump before a committed reply has arrived.
  const before=await date();
  await page.evaluate(()=>window.workerProbe.holdNext=true);
  await resume();await page.waitForFunction(()=>Boolean(window.workerProbe.held),null,{polling:100});stage('held native worker advance');
  await waitState(['advancing']);
  assert.match(await $('simulation-worker-status').textContent(),/worker clock running|advanc|pending|process|calculat/i);
  assert.equal(await date(),before);
  // While a real day request is held, submit a legitimate research order.
  // It must queue behind that day without optimistic success, then commit
  // while the clock remains running (not force the player to pause).
  await activate(page.locator('#gamebar-stats [data-stat=research]'));
  await $('research-page').waitFor();
  await activate(page.locator('#research-page [data-tech=fishing]'));
  const researchButton=page.getByRole('button',{name:'Research Fishing Methods',exact:true});
  await activate(researchButton);
  await page.waitForFunction(()=>document.getElementById('simulation-worker-status').dataset.commandPending==='true');
  await page.locator('#research-page .tech-detail[aria-busy=true]').waitFor();
  const messages=()=>page.evaluate(()=>window.workerProbe.workers.at(-1).requests.map(r=>r.type));
  assert.equal((await messages()).filter(type=>type==='command').length,0,'order waits behind held day');
  assert.doesNotMatch(await page.locator('#gamebar-stats [data-stat=research]').textContent(),/Fishing Methods/,'no optimistic research result');
  assert.equal(await date(),before);
  // Hold the next day too, so we can observe the exact command ACK before
  // any additional simulated time changes the state.
  await page.evaluate(()=>{window.workerProbe.holdNext=true;window.workerProbe.release();});
  await page.waitForFunction(()=>document.querySelector('#gamebar-stats [data-stat=research]').textContent.includes('Fishing Methods'),null,{polling:100});
  await page.locator('#research-page .tech-detail[aria-busy=false]').waitFor();
  assert.equal(await $('pause').textContent(),'Pause','order accepted without pausing the clock');
  assert.deepEqual((await messages()).slice(0,3),['init','advance','command']);
  assert.equal((await messages()).filter(type=>type==='command').length,1,'no duplicate command');
  const commanded=await read();assert.equal(commanded.day,before+1);
  stage('live research command acknowledged');
  // Queue a second actual research control while the following day is held,
  // then pause before releasing the day. The accepted command must drain
  // before persistence, rather than disappear or mutate a later campaign.
  await page.waitForFunction(()=>Boolean(window.workerProbe.held),null,{polling:100});
  const pauseResearch=page.getByRole('button',{name:'Pause research',exact:true});
  await activate(pauseResearch);
  await page.waitForFunction(()=>document.getElementById('simulation-worker-status').dataset.commandPending==='true');
  assert.equal((await messages()).filter(type=>type==='command').length,1);
  assert.match(await page.locator('#gamebar-stats [data-stat=research]').textContent(),/Fishing Methods/);
  await activate($('pause'));
  await waitState(['pausing']);
  assert.notEqual(await $('pause').textContent(),'Resume');
  await page.evaluate(()=>window.workerProbe.release());
  await page.waitForFunction(()=>document.querySelector('#pause').textContent==='Resume'&&!document.querySelector('#pause').disabled);
  const paused=await date();
  assert.equal(paused,commanded.day+1);
  assert.equal((await messages()).filter(type=>type==='command').length,2,'accepted queued command drained before pause/save');
  assert.equal((await read()).research[initial.playerId].project.paused,true,'queued research pause committed');
  await delay(1350);assert.equal(await date(),paused,'pause is a committed-state barrier');stage('pause barrier passed');
  if(observe)await activate(page.locator('[data-workspace=atlas]'));
  await resume();await page.waitForFunction(n=>{const el=document.getElementById('snapshot');return el.textContent&&JSON.parse(el.textContent).day>n;},paused);
  if(observe){const begin=await date();const worker=await uiSample(page);console.log('OBS worker',JSON.stringify({...worker,days:(await date())-begin}));}
  await pause();
  await save();
  stage('worker resume and save complete');const persisted=await saved('Worker QA A');
  assert.deepEqual(persisted,await read(),'manual save stores exactly committed state');
  assert.ok(persisted.day>commanded.day);
  await library();await open('Worker QA A');
  stage('original reopened');const reopened=await read();
  assert.deepEqual(reopened,persisted,'reopened campaign matches saved worker state exactly');
  assert.equal(await $('pause').textContent(),'Resume');
  await setting();
  assert.equal(await $('simulation-worker-enabled').isChecked(),false,'reopened campaign defaults to safe main thread');
  // A real campaign switch while an authoritative request is pending must
  // wait for the same commit barrier before opening the library.
  await toggle('simulation-worker-enabled',true);await waitState(['ready']);
  await page.evaluate(()=>window.workerProbe.holdNext=true);
  await resume();await page.waitForFunction(()=>Boolean(window.workerProbe.held),null,{polling:100});stage('held native worker advance');
  await campaignAction(page,'projects-back',activate);
  await waitState(['pausing']);
  assert.equal(await $('project-launcher').isVisible(),false);
  await page.evaluate(()=>window.workerProbe.release());
  await page.locator('#project-launcher:not([hidden]) #project-library[aria-busy=false]').waitFor();
  const afterSwitch=await saved('Worker QA A');
  assert.equal(afterSwitch.day,persisted.day+1,'campaign switch commits the one accepted in-flight day');
  await open('Worker QA B');
  stage('pending campaign switch committed');const other=await read();
  assert.equal(other.day,0,'other campaign remains at its founding state');
  await page.evaluate(()=>window.workerProbe.replayOld());
  await delay(1200);
  assert.deepEqual(await read(),other,'late old-worker response cannot mutate another campaign');stage('retired worker reply ignored');
  // Fallback is explicit after worker error, never a silent mode switch.
  await setting();
  assert.equal(await $('simulation-worker-enabled').isChecked(),false);
  await toggle('simulation-worker-enabled',true);await waitState(['ready']);
  await page.evaluate(()=>window.workerProbe.holdNext=true);
  await resume();await page.waitForFunction(()=>Boolean(window.workerProbe.held),null,{polling:100});stage('held native worker advance');
  await page.evaluate(()=>window.workerProbe.fail());
  await waitState(['error']);stage('worker failure acknowledged');
  await page.waitForFunction(()=>document.querySelector('#pause').textContent==='Resume'&&!document.querySelector('#pause').disabled);
  const failed=await date();await delay(1350);assert.equal(await date(),failed);
  assert.equal(failed,other.day,'uncommitted advance is not treated as a successful day');
  assert.match(await $('simulation-worker-status').textContent(),/fail|error|stop|main thread/i);
  await toggle('simulation-worker-enabled',false);
  await waitState(['disabled']);
  await resume();await page.waitForFunction(n=>{const el=document.getElementById('snapshot');return el.textContent&&JSON.parse(el.textContent).day>n;},failed);
  await pause();await save();
  assert.deepEqual(await saved('Worker QA B'),await read());
  stage('explicit main-thread recovery saved');assert.deepEqual(errors,[]);
  console.log('PASS actual game: experimental worker, live acknowledged research, committed pending/pause, save/reopen, stale reply and explicit main-thread recovery.');
 }finally{await page.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {chromium}=createRequire(import.meta.url)('playwright');
 const executablePath=process.env.WORLDBUILDER_CHROMIUM;
 const browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{await checkSimulationWorker(browser,process.env.WORLDBUILDER_TEST_URL??'http://localhost:8080',{observe:process.argv.includes('--observe')});}
 finally{await browser.close();}
}
