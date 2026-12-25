import {campaignAction} from './campaign-actions.mjs';
import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';

export async function checkStudio(browser,baseUrl='http://localhost:8080') {
 const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const $=id=>page.locator('#'+id);
 const menu=name=>page.getByRole('menuitem',{name,exact:true});
 const control=name=>page.getByRole('button',{name,exact:true});
 const action=async(...names)=>{
  for(const name of names)await menu(name).click();
 };
 const globe=async(x=0,y=0,button='left')=>{
  const box=await $('globe').boundingBox();
  await page.mouse.click(box.x+box.width/2+x,box.y+box.height/2+y,{button});
 };
 const insert=async(...names)=>{
  await $('studio-insert').click();
  await action(...names);
 };
 const input=label=>$('studio-dialog').getByLabel(label,{exact:true});
 const ready=()=>page.waitForFunction(()=>!document.getElementById('atlas-app').hidden &&
  document.getElementById('status').textContent==='Atlas ready' &&
  !document.getElementById('projects-back').disabled,null,{timeout:60000});
 try{
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'studio.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(inspectorFixture))});
  await ready();

  const box=await $('globe').boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down({button:'right'});
  await page.mouse.move(box.x+box.width/2+32,box.y+box.height/2,{steps:5});
  await page.mouse.up({button:'right'});
  assert.equal(await menu('Articles').count(),0,'Right-drag does not open the radial menu');
  await globe(-40,-10,'right');
  await menu('Articles').waitFor();
  await page.keyboard.press('Enter');
  await menu('New linked article').waitFor();
  await page.keyboard.press('Escape');
  await menu('Articles').waitFor();
  await action('Articles','New linked article');
  await input('Title').fill('Westmark handbook');
  await control('Create article').click();
  const text=page.getByRole('textbox',{name:'Text',exact:true});
  await text.press('/');
  await action('World data','Live population');
  await input('Insert live population').fill('Westmark');
  await $('studio-dialog').getByRole('button',{name:'Kingdom of Westmark Nation',exact:true}).click();
  await page.getByText('25,000 inhabitants',{exact:true}).waitFor();
  await text.fill('Wind, stone, and salt.');
  await insert('World data','Resource report');
  await input('Insert resource report').fill('Westmark');
  await $('studio-dialog').getByRole('button',{name:'Kingdom of Westmark Nation',exact:true}).click();
  await $('studio-blocks').getByText(/Azgaar deposits.*Moonstone/s).waitFor({timeout:60000});
  await text.evaluate(el=>{
   const data=new DataTransfer();
   data.setData('text/html','<b>Clean text</b><img src="/studio-untrusted" onerror="throw Error(1)"><script>throw Error(1)</script>');
   el.focus();
   el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  });
  await text.locator('b').getByText('Clean text').waitFor();
  assert.equal(await text.locator('img,script').count(),0);

  await page.locator('[data-workspace=library]').click();
  await control('Add subarticle to Westmark handbook').click();
  await input('Title').fill('Coastal dispatch');
  await input('Tags (comma separated)').fill('coast, dispatch');
  await input('Cover image').setInputFiles({name:'cover.png',mimeType:'image/png',
   buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3eUAAAAASUVORK5CYII=','base64')});
  await control('Create article').click();
  await $('studio-article-cover').locator('img').waitFor();
  await $('studio-article-meta').getByRole('button',{name:'Westmark handbook',exact:true}).waitFor();
  await text.press('@');
  await input('Insert mention').fill('Westmark');
  await $('studio-dialog').getByRole('button',{name:'Westmark handbook Article',exact:true}).click();
  await text.locator('[data-wb-kind="article"]').getByText('Westmark handbook').waitFor();
  await control('Move Coastal dispatch').click();
  await $('studio-dialog').getByRole('button',{name:'Library root Top level',exact:true}).click();
  const tree=$('studio-library');
  const parent=tree.locator('.studio-library-row').filter({hasText:'Westmark handbook'});
  const child=tree.locator('.studio-library-row').filter({hasText:'Coastal dispatch'});
  await child.dragTo(parent);
  await $('studio-article-meta').getByRole('button',{name:'Westmark handbook',exact:true}).waitFor();
  await insert('Links','Article link');
  await input('Insert article link').fill('Westmark');
  await $('studio-dialog').getByRole('button',{name:'Westmark handbook Article',exact:true}).click();
  await $('studio-blocks').getByRole('button',{name:'Westmark handbook',exact:true}).click();
  await $('studio-backlinks').getByRole('button',{name:'Coastal dispatch',exact:true}).waitFor();
  assert.equal(await $('studio-tabs').locator('.studio-tab').count(),2);
  const initialWidth=(await $('studio-article').boundingBox()).width;
  await page.getByRole('separator',{name:'Resize docked article'}).press('ArrowLeft');
  assert.ok((await $('studio-article').boundingBox()).width>initialWidth);
  await $('studio-presentation').selectOption('floating');
  await control('Pin window position').click();
  await control('Unpin window position').waitFor();
  await $('studio-presentation').selectOption('focus');
  await text.getByText('Clean text').waitFor();
  await $('studio-presentation').selectOption('docked');
  await control('Minimize article').click();
  await $('studio-resume').waitFor();
  await globe(-40,-10,'right');
  await action('Articles','Open Westmark handbook');
  await text.getByText('Clean text').waitFor();
  await control('Minimize article').click();

  await page.keyboard.press('Control+k');
  await input('Search world').fill('Westmark');
  await $('studio-dialog').getByRole('button',{name:'Kingdom of Westmark Nation',exact:true}).click();
  await $('entity-article-tab').click();
  await $('entity-content').getByRole('button',{name:'Open article',exact:true}).waitFor();
  await $('entity-content').getByRole('button',{name:'Edit nation',exact:true}).click();
  await input('Name').fill('Westmark Crownlands');
  await input('Population').fill('42000');
  await $('studio-dialog').getByRole('button',{name:'Save',exact:true}).click();
  await $('entity-name').getByText('Westmark Crownlands').waitFor();
  await page.locator('[data-workspace=atlas]').click();
  await $('place-search').fill('Crownlands');
  assert.match(await $('place-results').textContent(),/Westmark Crownlands/);
  await $('entity-content').getByRole('button',{name:'Open article',exact:true}).click();
  await page.getByText('42,000 inhabitants',{exact:true}).waitFor();
  await control('Undo studio change').click();
  await page.getByText('25,000 inhabitants',{exact:true}).waitFor();
  await control('Redo studio change').click();
  await page.getByText('42,000 inhabitants',{exact:true}).waitFor();
  await control('Minimize article').click();
  await $('entity-close').click();
  await $('reset').click();

  await globe(-40,-10,'right');
  await action('Places','Add location');
  await input('Name').fill('Saltwatch');
  await control('Save location').click();
  await globe(-115,35,'right');
  await action('Places','Draw region');
  await globe(-60,80);
  await globe(-150,100);
  await control('Finish').click();
  await input('Name').fill('The Bleeding Coast');
  await control('Save region').click();
  await $('studio-map-overlay').waitFor();

  await globe(-45,30,'right');
  await action('Resources','Metals','Bauxite–Lead','Copper');
  await page.waitForFunction(()=>document.getElementById('mode-label').textContent==='RESOURCES');
  await $('studio-resume').click();
  await page.getByText(/Painted · Copper · 1 stroke/).waitFor({timeout:60000});
  await campaignAction(page,'project-save');
  await $('project-save-state').getByText('All changes saved locally',{exact:true}).waitFor();
  const [download]=await Promise.all([page.waitForEvent('download'),campaignAction(page,'project-backup')]);
  const archive=await download.path();

  await campaignAction(page,'projects-back');
  await $('world-list').getByRole('button',{name:'Open',exact:true}).first().click();
  await ready();
  await $('studio-article-title').waitFor();
  assert.equal(await $('studio-article-title').inputValue(),'Westmark handbook');
  await page.getByText('42,000 inhabitants',{exact:true}).waitFor();
  await campaignAction(page,'projects-back');
  await $('world-archive-file').setInputFiles(archive);
  await ready();
  await page.keyboard.press('Control+k');
  await input('Search world').fill('Coastal dispatch');
  await $('studio-dialog').getByRole('button',{name:'Coastal dispatch Article',exact:true}).click();
  await $('studio-article-meta').getByRole('button',{name:'Westmark handbook',exact:true}).waitFor();
  await $('studio-article-cover').locator('img').waitFor();
  await text.locator('[data-wb-kind="article"]').getByText('Westmark handbook').waitFor();
  await page.keyboard.press('Control+k');
  await input('Search world').fill('Saltwatch');
  await $('studio-dialog').getByRole('button',{name:'Saltwatch Location',exact:true}).click();
  await $('studio-dialog-title').getByText('Saltwatch',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS: nested radials, anchored lore, live data, links, editing history, saved layout and portable studio data.');
 }finally{await page.close();}
}
