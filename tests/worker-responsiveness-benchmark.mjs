// Optional real-globe observational comparison, NOT a CI timing gate.
// Serve the checkout over HTTP; use the same browser and fixed renderer setting.
// WORLDBUILDER_CHROMIUM=/path/to/chromium node tests/worker-responsiveness-benchmark.mjs --rivals=30 --seconds=12 --speed=5 --warmup=360
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {foodBenchmarkMap as map,landRecord as fixture} from '../scripts/benchmark-food-labour.mjs';
import {advanceCampaign,command} from '../src/simulation/engine.js';
const option=(key,value)=>Number(process.argv.find(x=>x.startsWith('--'+key+'='))?.split('=')[1]??value);
const rivals=option('rivals',30),seconds=option('seconds',12),speed=option('speed',5),warmup=option('warmup',360),base=option('base',1);
const modes=(process.argv.find(x=>x.startsWith('--order='))?.split('=')[1]??'main,worker').split(',');
assert.ok(modes.length===2&&new Set(modes).size===2&&modes.every(x=>['main','worker'].includes(x)));
assert.ok([1,2,5].includes(base));
assert.ok(Number.isInteger(rivals)&&rivals>=1&&rivals<=200&&seconds>=5&&[1,2,5,10].includes(speed)&&Number.isInteger(warmup)&&warmup>=0);
console.error('Building matched mature campaign', {rivals,warmup});
const start=advanceCampaign(command(fixture.edits.simulation,{type:'found',cell:130,nation:'Spring',capital:'Ash',color:'#203040',rivals},fixture.world),warmup,fixture.world);
const {chromium}=createRequire(import.meta.url)('playwright');
const hardware=process.argv.includes('--gpu=hardware');
const executablePath=process.env.WORLDBUILDER_CHROMIUM,url=process.env.WORLDBUILDER_TEST_URL??'http://localhost:8080';
const browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage',...(hardware?['--enable-gpu']:['--use-angle=swiftshader','--enable-unsafe-swiftshader'])]});
const request=async(mode)=>{
 const page=await browser.newPage({viewport:{width:1140,height:760},locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
 page.setDefaultTimeout(120000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  console.error('Opening',mode);await page.goto(url);await page.waitForSelector('#project-library[aria-busy=false]');
  await page.evaluate(async({map,start})=>{
   const {importGeography}=await import('/src/projects/project-manager.js');
   const {defaultEdits,sourceFoundation,newProject}=await import('/src/projects/project-schema.js');
   const {splitResourceRules}=await import('/src/resource-rules.js');
   const store=await import('/src/projects/project-store.js');
   const file=new File([JSON.stringify(map)],'mature-benchmark.json',{type:'application/json'});
   const {surface}=await importGeography([file]);
   const foundation=sourceFoundation([file],surface),project=newProject({surface,foundation,name:'Mature worker responsiveness'});
   project.planet={radiusKm:1180};project.simulationVersion=start.version;
   const edits={...defaultEdits(),planet:{radius:1180},generation:{resources:3,rules:splitResourceRules()},simulation:start};
   await store.createProject({project,foundation,edits});await store.cacheSurface(foundation.id,surface);
  },{map,start});
  await page.reload();await page.waitForSelector('#project-library[aria-busy=false]');
  const click=async selector=>{const el=page.locator(selector);await el.waitFor({state:'visible'});await el.evaluate(node=>node.click());};
  await click('.project-card button:has-text("Open")');
  await page.waitForSelector('#atlas-app:not([hidden]):not([inert])');console.error('Atlas ready',mode);
  await page.locator('#quality').evaluate(el=>{el.value='performance';el.dispatchEvent(new Event('change'));});
  await click('[data-workspace=settings]');await click('[data-management-page=gameplay]');
  await page.locator('#pause-food-crisis').evaluate(el=>{if(el.checked)el.click();});
  await page.locator('#simulation-day-duration').selectOption(String(base*1000));
  if(mode==='worker')await page.locator('#simulation-worker-enabled').evaluate(el=>el.click());
  await page.locator('#speed').evaluate((el,speed)=>{el.value=String(speed);el.dispatchEvent(new Event('change'));},speed);
  await click('[data-workspace=atlas]');await click('#spin');
  // Both start with the identical paused state. Keep the same active rendering path.
  const readDay=()=>page.locator('#date').evaluate(el=>{const [d,m,y]=el.textContent.match(/\d+/g).map(Number);return d-1+(m-1)*30+(y-1)*360;});
  assert.equal(await readDay(),warmup);
  await click('#pause');
  if(mode==='worker')await page.waitForFunction(()=>['running','advancing'].includes(document.getElementById('simulation-worker-status').dataset.state));
  console.error('Sampling',mode);const metrics=await page.evaluate(seconds=>new Promise(resolve=>{
   const intervals=[],longTasks=[],latencies=[];const start=performance.now();let prev=start,frame,observer;
   const snapshot=()=>{const [d,m,y]=document.getElementById('date').textContent.match(/\d+/g).map(Number);return d-1+(m-1)*30+(y-1)*360;};
   const startDay=snapshot();
   if(PerformanceObserver.supportedEntryTypes.includes('longtask')){observer=new PerformanceObserver(list=>longTasks.push(...list.getEntries().map(e=>e.duration)));observer.observe({entryTypes:['longtask']});}
   const render=now=>{intervals.push(now-prev);prev=now;frame=requestAnimationFrame(render);};frame=requestAnimationFrame(render);
   let due=performance.now()+100;const probe=setInterval(()=>{const now=performance.now();latencies.push(Math.max(0,now-due));due=now+100;},100);
   // A pair of real zoom-control actions exercises the UI during simulation.
   let zoomed=false;const action=setInterval(()=>{document.getElementById(zoomed?'zoom-out':'zoom-in').click();zoomed=!zoomed;},2000);
   setTimeout(()=>{clearInterval(probe);clearInterval(action);cancelAnimationFrame(frame);if(observer){longTasks.push(...observer.takeRecords().map(e=>e.duration));observer.disconnect();}
    const p95=xs=>xs.length?xs.slice().sort((a,b)=>a-b)[Math.ceil(xs.length*.95)-1]:null;
    const elapsed=performance.now()-start,days=snapshot()-startDay;
    resolve({elapsedMs:elapsed,days,actualDaysPerSecond:days/(elapsed/1000),frames:intervals.length,rafP95Ms:p95(intervals),rafOver50ms:intervals.filter(x=>x>50).length,eventLoopP95Ms:p95(latencies),longTasks:longTasks.filter(x=>x>50).length});
   },seconds*1000);
  }),seconds);
  if(await page.locator('#pause').textContent()==='Pause')await click('#pause');
  await page.waitForFunction(()=>document.getElementById('pause').textContent==='Resume'&&!document.getElementById('pause').disabled);
  assert.deepEqual(errors,[]);return {...metrics,mode,rivals,warmup,speed,base,renderer:hardware?'performance / hardware requested (verify driver)':'performance / software WebGL'};
 }finally{await page.close();}
};
try{for(const mode of modes)console.log(JSON.stringify(await request(mode)));}finally{await browser.close();}
