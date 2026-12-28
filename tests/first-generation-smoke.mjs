import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

export async function checkGeneration(browser,url){
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.setDefaultTimeout(180000);
 const click=id=>page.locator('#'+id).click();
 const capture=async name=>{
  const folder=process.env.WORLD_SIM_SCREENSHOTS;
  if(folder){await mkdir(folder,{recursive:true});await page.screenshot({path:folder+'/'+name+'.png'});}
 };
 try{
  await page.goto(url);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await click('quick-start');
  await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
  await click('found-suggest');
  const sites=page.locator('#starting-sites button');
  assert.equal(await sites.count(),4);
  await sites.nth(1).click();
  await capture('founding');
  await sites.first().click();
  await page.fill('#nation','Soundfolk');
  await page.fill('#capital','Hearth');
  await click('found');
  await page.getByRole('button',{name:'Open capital outlook'}).click();
  await page.getByRole('button',{name:'Survey nearby grounds'}).click();
  const review=page.locator('#nearby-grounds button').filter({hasText:/^Review /}).first();
  await review.waitFor();
  await capture('survey');
  await review.click();
  assert.equal(await page.locator('#geographic-confirm').isEnabled(),true);
  assert.deepEqual(errors,[]);
 }catch(error){
  console.log(errors,await page.locator('body').innerText().then(text=>text.slice(0,1200)));
  throw error;
 }finally{await page.close();}
}
