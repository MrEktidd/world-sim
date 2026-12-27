import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {prepared,regionalSeatMap,world} from './fixtures/regional-seat-campaign.mjs';
import {APP_VERSION,defaultEdits,newProject,sourceFoundation} from '../src/projects/project-schema.js';
import {exportArchive} from '../src/projects/project-archive.js';
import {prepareCampaign} from '../src/projects/campaign.js';

const next=APP_VERSION.replace(/\d+$/,last=>Number(last)+1);
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json',
 '.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
const versioned=new Set(['index.html','offline-worker.js','src/main.js','src/projects/project-schema.js']);
async function archive(){
 const fixture=prepared();
 const source=new File([JSON.stringify(regionalSeatMap)],'Update Cells.geojson',{type:'application/geo+json'});
 globalThis.self??={};
 await import('../src/import-worker.js');
 let surface;
 const post=globalThis.postMessage;
 try{
  globalThis.postMessage=message=>{if(message.error)throw Error(message.error);if(message.result)surface=message.result.surface;};
  await self.onmessage({data:{files:[source]}});
 }finally{globalThis.postMessage=post;}
 const foundation=sourceFoundation([source],surface);
 const project=newProject({surface,foundation,name:'Update test'});
 const edits={...defaultEdits(),planet:{radius:world.radius},simulation:{...fixture.state,id:project.id}};
 const file=await exportArchive(prepareCampaign({project,foundation,surface,edits}));
 return {name:'update-test.world',mimeType:'application/zip',buffer:Buffer.from(await file.arrayBuffer())};
}
export async function checkReleaseUpdates(browser){
 let published=APP_VERSION,mixed=false;
 const root=process.cwd(),server=createServer(async(req,res)=>{
  try{
   const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
   const relative=pathname==='/'?'index.html':pathname.slice(1);
   const path=resolve(root,relative);
   if(!path.startsWith(root+sep)){res.writeHead(403).end();return;}
   let content=await readFile(path);
   if(versioned.has(relative))content=Buffer.from(content.toString().replaceAll(APP_VERSION,mixed&&relative==='index.html'?APP_VERSION:published));
   res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream','Cache-Control':'no-store'});
   res.end(content);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port+'/';
 const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
 const page=await context.newPage();
 page.setDefaultTimeout(90000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(url);
  const library=page.locator('#project-library[aria-busy=false]');
  await library.waitFor();
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null,null,{timeout:90000});
  assert.ok(await page.locator('#launcher-update').isHidden(),'first install is not an update');
  // A newly published worker plus stale HTML must not become ready.
  published=next;mixed=true;
  const invalid=await page.evaluate(async()=>{
   const registration=await navigator.serviceWorker.ready;
   const status=new Promise(resolve=>{
    registration.addEventListener('updatefound',()=>{
     const worker=registration.installing;
     worker.addEventListener('statechange',()=>{
      if(['redundant','installed'].includes(worker.state))resolve(worker.state);
     });
    },{once:true});
   });
   await registration.update();
   return status;
  });
  assert.equal(invalid,'redundant','mixed deployment does not install');
  assert.ok(await page.locator('#launcher-update').isHidden(),'failed install never offers restart');
  mixed=false;
  await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update();});
  await page.locator('#launcher-update').filter({hasText:'Update ready'}).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-world-sim-release'),APP_VERSION,'ready never reloads automatically');
  await page.setInputFiles('#world-archive-file',await archive());
  await page.waitForSelector('#atlas-app:not([hidden]):not([inert])');
  const update=page.locator('#game-update');
  assert.equal(await update.innerText(),'Update ready');
  // A second open tab has not consented to activation.
  const other=await context.newPage();
  await other.goto(url);await other.locator('#project-library[aria-busy=false]').waitFor();
  await update.click();
  await page.locator('#toast').filter({hasText:/Close the other World Sim tabs/}).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-world-sim-release'),APP_VERSION);
  assert.ok(await update.isEnabled());
  await other.close();
  await page.bringToFront();
  await page.setViewportSize({width:360,height:800});
  const bounds=await update.boundingBox();
  assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=360&&await update.evaluate(el=>el.getBoundingClientRect().right<=el.parentElement.getBoundingClientRect().right),'update button is not clipped offscreen');
  await page.setViewportSize({width:1280,height:800});
  // A real unsaved simulation day plus an injected storage write failure.
  const before=await page.locator('#date').innerText();
  await page.locator('#pause').click();
  await page.waitForFunction(date=>document.getElementById('date').textContent!==date,before);
  await page.evaluate(()=>{
   window.__originalPut=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(...args){
    if(this.name==='projects')throw Error('Test disk full');
    return window.__originalPut.apply(this,args);
   };
   document.getElementById('game-update').click();
  });
  await page.locator('#toast').filter({hasText:/Test disk full/}).waitFor();
  assert.equal(await page.locator('#pause').innerText(),'Resume','simulation paused before save');
  assert.equal(await page.locator('html').getAttribute('data-world-sim-release'),APP_VERSION,'save failure must not activate');
  assert.ok(await update.isEnabled(),'safe retry is available');
  const savedDate=await page.locator('#date').innerText();
  assert.notEqual(savedDate,before);
  await page.evaluate(()=>{IDBObjectStore.prototype.put=window.__originalPut;});
  await update.click();
  await page.waitForFunction(expected=>document.documentElement.dataset.worldSimRelease===expected,next,{timeout:90000});
  await library.waitFor();
  assert.ok(await page.locator('#launcher-update').isHidden(),'new version is current');
  await page.getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForSelector('#atlas-app:not([hidden]):not([inert])');
  assert.equal(await page.locator('#date').innerText(),savedDate,'last unsaved day has survived controlled restart');
  assert.equal(await page.locator('#pause').innerText(),'Resume');
  await context.setOffline(true);
  await page.reload();
  await library.waitFor();
  await page.getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForSelector('#atlas-app:not([hidden]):not([inert])');
  assert.equal(await page.locator('#date').innerText(),savedDate,'new shell and campaign remain available offline');
  assert.equal(await page.locator('html').getAttribute('data-world-sim-release'),next);
  assert.deepEqual(errors,[]);
  console.log('PASS: actual waiting worker, launcher/game update notice, other-tab block, save failure, controlled restart, latest campaign day and offline reload.');
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
}
