import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron } from 'playwright';
import { inspectorFixture } from './world-inspector-smoke.mjs';

const profile=await mkdtemp(join(tmpdir(),'world-sim-desktop-'));
const executablePath=process.env.WORLD_SIM_DESKTOP_EXE;
const fixture=structuredClone(inspectorFixture);
fixture.settings.distanceUnit='km';
fixture.settings.distanceScale=Math.PI/9;
fixture.pack.cells[0].c=[11];
fixture.pack.cells[1].c=[10];
const sandboxArgs=process.platform==='linux'&&process.env.WORLD_SIM_HEADLESS?
 ['--no-sandbox','--ozone-platform=headless']:[];
let app;
async function launch(){
 app=await electron.launch({...(executablePath?{executablePath}:{}),args:[
  ...(!executablePath?['.']:[]),'--user-data-dir='+profile,'--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',...sandboxArgs
 ],timeout:60000});
 // Block public network requests, not the app's bundled-resource scheme.
 const controller=await app.context().newCDPSession(await app.firstWindow());
 await controller.send('Network.enable');
 await controller.send('Network.setBlockedURLs',{urls:['http://*','https://*']});
 const page=await app.firstWindow();
 page.setDefaultTimeout(60000);
 await page.locator('#project-library[aria-busy=false]').waitFor();
 assert.equal(new URL(page.url()).host,'game');
 assert.equal(new URL(page.url()).protocol,'worldsim:');
 assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
 return page;
}
try{
 let page=await launch();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.locator('#create-world-files').setInputFiles({name:'Desktop smoke.json',mimeType:'application/json',
  buffer:Buffer.from(JSON.stringify(fixture))});
 await page.locator('#campaign-setup[open]').waitFor();
 await page.locator('#setup-lakes-enabled').uncheck();
 for(let i=0;i<4;i++)await page.locator('#setup-next').click();
 await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
 await page.locator('#quality').evaluate(control=>{
  control.value='performance';
  control.dispatchEvent(new Event('change'));
 });
 await page.locator('#found-suggest').click();
 await page.locator('#nation').fill('Desktop Nation');
 await page.locator('#capital').fill('Desktop Harbour');
 await page.locator('#found').click();
 const firstDay=await page.locator('#date').innerText();
 await page.locator('#pause').click();
 await page.waitForFunction(day=>document.querySelector('#date').textContent!==day,firstDay);
 await page.locator('#pause').click();
 const savedDate=await page.locator('#date').innerText();
 await page.locator('#project-save').click();
 await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='All changes saved locally');
 // Electron hands blob downloads to its native save flow, not Playwright's
 // Chromium download helper. Supply a test directory instead of a save dialog.
 const exportPath=join(profile,'smoke-export.world');
 await app.evaluate(({BrowserWindow},destination)=>{
  const session=BrowserWindow.getAllWindows()[0].webContents.session;
  globalThis.smokeDownload=new Promise(resolve=>{
   const timeout=setTimeout(()=>resolve({state:'timed out'}),20000);
   session.once('will-download',(_event,item)=>{
    const name=item.getFilename();
    item.setSavePath(destination);
    item.once('done',(_event,state)=>{clearTimeout(timeout);resolve({name,state});});
   });
  });
 },exportPath);
 await page.locator('#project-backup').click();
 const download=await app.evaluate(()=>globalThis.smokeDownload);
 assert.equal(download.state,'completed');
 assert.match(download.name,/\.world$/i);
 const archive=await readFile(exportPath);
 assert.ok(archive.length>100);
 assert.deepEqual(errors,[]);
 await app.close();

 page=await launch();
 await page.getByRole('button',{name:'Open',exact:true}).click();
 await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
 assert.equal(await page.locator('#date').innerText(),savedDate);
 assert.match(await page.locator('#overview').innerText(),/Desktop Harbour/);
 await page.locator('#projects-back').click();
 await page.locator('#project-launcher:not([hidden]) #project-library[aria-busy=false]').waitFor();
 await page.locator('#world-archive-file').setInputFiles({name:'Desktop smoke.world',mimeType:'application/octet-stream',buffer:archive});
 await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
 assert.equal(await page.locator('#date').innerText(),savedDate);
 assert.equal(await page.evaluate(async()=>{
  const {listProjects}=await import('/src/projects/project-store.js');
  return (await listProjects()).length;
 }),2);
 console.log('Desktop: offline map import, founding and clock, IndexedDB restart, and .world round-trip passed.');
}finally{
 await app?.close();
 await rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:250});
}
