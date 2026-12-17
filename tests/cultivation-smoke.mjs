import {createRequire} from 'node:module';
import {checkProduction} from './production-smoke.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const executablePath=process.env.WORLDBUILDER_CHROMIUM;
const browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),
 headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 await checkProduction(browser,process.env.WORLDBUILDER_TEST_URL??'http://localhost:8080',{cultivation:true});
}finally{await browser.close();}
