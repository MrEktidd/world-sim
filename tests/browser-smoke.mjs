import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
import {checkGeographic} from './geographic-smoke.mjs';
import {checkWorksiteRecovery} from './worksite-recovery-smoke.mjs';
import {checkProduction} from './production-smoke.mjs';
import {checkSupply} from './supply-smoke.mjs';
import {checkCampaign} from './campaign-smoke.mjs';
import {checkMapRendering} from './map-rendering-smoke.mjs';
const baseUrl=process.env.WORLDBUILDER_TEST_URL??'http://localhost:8080';
const executablePath=process.env.WORLDBUILDER_CHROMIUM;
const browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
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
 await checkCampaign(browser,baseUrl);
 await checkGeographic(browser,baseUrl);
 await checkWorksiteRecovery(browser,baseUrl);
 await checkProduction(browser,baseUrl);
 await checkSupply(browser,baseUrl);
}finally{await browser.close();}
