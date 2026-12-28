import {campaignAction} from './campaign-actions.mjs';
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
  await page.locator('#found-suggest').evaluate(button=>{button.click();button.click();});
  assert.match(await page.locator('#starting-sites-status').textContent(),/Comparison cancelled/);
  await click('found-suggest');
  const sites=page.locator('#starting-sites [data-starting-site]');
  await sites.nth(3).waitFor();
  assert.equal(await sites.count(),4);
  await sites.nth(1).click();
  assert.equal(await sites.nth(1).getAttribute('aria-pressed'),'true');
  assert.equal(await sites.first().getAttribute('aria-pressed'),'false');
  await capture('founding');
  await sites.first().click();
  await page.fill('#nation','Soundfolk');
  await page.fill('#capital','Hearth');
  await click('found');
  await page.getByRole('button',{name:'Open capital outlook'}).click();
  const survey=page.getByRole('button',{name:'Survey nearby grounds'});
  await page.getByRole('button',{name:'Survey nearby food grounds',exact:true}).first().click();
  await page.getByRole('button',{name:'Clear survey'}).click();
  assert.equal(await page.locator('#nearby-grounds h3').count(),0);
  await survey.click();
  const review=page.locator('#nearby-grounds button').filter({hasText:/^Review /}).first();
  await review.waitFor();
  await capture('survey');
  await review.click();
  assert.equal(await page.locator('#geographic-confirm').isEnabled(),true);
  await click('geographic-confirm');
  await page.locator('[data-management-page=overview]').click();
  await click('capital-focus');
  await click('entity-workforce-tab');
  const crew=page.getByRole('spinbutton',{name:'Food gathering ground',exact:true});
  await crew.fill('8');
  await crew.locator('xpath=ancestor::form').getByRole('button',{name:'Assign',exact:true}).click();
  await click('entity-close');
  await page.getByRole('button',{name:'Open capital outlook'}).click();
  await survey.click();
  await click('pause');
  const delivered=page.locator('#capital-outlook').getByText(/✓ Food delivered/);
  await delivered.waitFor({state:'attached'});
  await click('pause');
  await page.locator('#nearby-grounds').getByText(/Survey expired/).waitFor();
  await delivered.scrollIntoViewIfNeeded();
  await capture('progress');
  await page.getByRole('button',{name:'Hide First Settlement guide'}).click();
  await campaignAction(page,'projects-back');
  await page.locator('#project-library[aria-busy=false] .project-card .primary').first().click();
  await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
  await page.locator('[data-workspace=atlas]').click();
  await page.locator('[data-management-page=overview]').click();
  await page.getByRole('button',{name:'Open capital outlook'}).click();
  await page.getByRole('button',{name:'Show First Settlement guide'}).click();
  await delivered.waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await capture('mobile');
  assert.deepEqual(errors,[]);
 }catch(error){
  console.log(errors,await page.locator('body').innerText().then(text=>text.slice(0,1200)));
  throw error;
 }finally{await page.close();}
}
