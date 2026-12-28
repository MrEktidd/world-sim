import {checkCommerceUI} from './commerce-ui-smoke.mjs';
import {checkCouncil} from './council-smoke.mjs';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {checkGeographic} from './geographic-smoke.mjs';
import {checkWorksiteRecovery} from './worksite-recovery-smoke.mjs';
import {checkProduction} from './production-smoke.mjs';
import {checkPopulation} from './population-smoke.mjs';
import {checkSupply} from './supply-smoke.mjs';
import {checkCampaign} from './campaign-smoke.mjs';
import {checkGamebarStockpile} from './gamebar-stockpile-smoke.mjs';
import {checkMapRendering} from './map-rendering-smoke.mjs';
const baseUrl=process.env.WORLDBUILDER_TEST_URL??'http://localhost:8080';
const executablePath=process.env.WORLDBUILDER_CHROMIUM;
async function checkRendering(browser,baseUrl){
 await checkMapRendering(browser,baseUrl);
 const page=await browser.newPage({viewport:{width:780,height:493}});
 page.on('console',msg=>console.log('[browser]',msg.type(),msg.text()));
 page.on('pageerror',err=>console.error('[pageerror]',err));
 // Preview hosts require the same session on every material request.
 await page.context().addCookies([{name:'terrainTest',value:'active',url:baseUrl}]);
 await page.route('**/assets/materials/**',async route=>{
  const cookie=await route.request().headerValue('cookie');
  if(cookie?.includes('terrainTest=active'))await route.continue();
  else await route.fulfill({status:401});
 });
 await page.goto(baseUrl+'/tests/terrain-webgl.html',{waitUntil:'load',timeout:60000});
 // Real wall-clock timeout: image decoding and GPU commands must finish.
 await page.waitForFunction(()=>['pass','fail'].includes(document.documentElement.dataset.result),{},{timeout:240000,polling:250});
 const {state,message}=await page.evaluate(()=>({state:document.documentElement.dataset.result,message:document.getElementById('result').textContent}));
 console.log(message);
 const preview=await page.evaluate(()=>window.forestPreview||null);
 if(preview){const {writeFile,mkdir}=await import('node:fs/promises');await mkdir('test-results',{recursive:true});await writeFile('test-results/local-forest.jpg',Buffer.from(preview.split(',')[1],'base64'));console.log('Forest preview saved');}
 if(state!=='pass')throw Error(message);
 await page.close();
}

const suites=new Map([
 ['rendering',checkRendering],
 ['campaign',checkCampaign],
 ['gamebar',async(browser,url)=>{
  const captureDir=process.env.WORLDSIM_GAMEBAR_SCREENSHOTS;
  if(captureDir)await mkdir(captureDir,{recursive:true});
  await checkGamebarStockpile(browser,url,{captureDir});
 }],
 ['council',async(browser,url)=>{await checkCouncil(browser,url);await checkCommerceUI(browser,url); }],
 ['first-generation',async(browser,url)=>{const {checkGeneration}=await import('./first-generation-smoke.mjs');await checkGeneration(browser,url);}],
 ['geography',async(browser,url)=>{
  await checkGeographic(browser,url);
  await checkWorksiteRecovery(browser,url);
 }],
 ['production',checkProduction],
 ['population',checkPopulation],
 ['logistics',checkSupply],
 ['regional',async(browser,url)=>{
  const {checkRegionalPrograms}=await import('./regional-programs-smoke.mjs');
  await checkRegionalPrograms(browser,url);
 }],
 ['regional-seats',async(browser,url)=>{
  const {checkRegionalSeats}=await import('./regional-seats-smoke.mjs');
  await checkRegionalSeats(browser,url);
 }],
 ['government-gamebar',async(browser,url)=>{
  const captureDir=process.env.WORLDSIM_GOVERNMENT_SCREENSHOTS;
  if(captureDir)await mkdir(captureDir,{recursive:true});
  const {checkGovernmentHeaderFit,checkGovernmentGamebar}=await import('./government-gamebar-smoke.mjs');
  await checkGovernmentHeaderFit(browser,url,{captureDir});
  await checkGovernmentGamebar(browser,url,{captureDir});
 }],
 ['delegation-draft',async(browser,url)=>{
  const {checkDelegationDraft}=await import('./delegation-draft-smoke.mjs');
  await checkDelegationDraft(browser,url);
 }],
 ['cultivation',(browser,url)=>checkProduction(browser,url,{cultivation:true})],
 ['release-updates',async browser=>{const {checkReleaseUpdates}=await import('./release-update-smoke.mjs');await checkReleaseUpdates(browser);}]
]);
const requested=process.argv.slice(2);
if(requested.length===1&&requested[0]==='--list'){
 console.log([...suites.keys()].join('\n'));
}else{
 const names=requested.length?requested:[...suites.keys()];
 const unknown=names.find(name=>!suites.has(name));
 if(unknown)throw Error('Unknown browser suite "'+unknown+'". Use --list to see available suites.');
 const {chromium}=createRequire(import.meta.url)('playwright');
 for(const name of names){
  // Fresh browser state per suite, even when running them together locally.
  const start=performance.now();
  console.log('[browser suite] '+name+' started');
  const browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,
   args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
   await suites.get(name)(browser,baseUrl);
   console.log('[browser suite] '+name+' passed in '+((performance.now()-start)/1000).toFixed(1)+'s');
  }catch(error){
   console.error('[browser suite] '+name+' failed after '+((performance.now()-start)/1000).toFixed(1)+'s');
   throw error;
  }finally{await browser.close();}
 }
}
