import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';

export async function checkGeographic(browser,url){
 const page=await browser.newPage({viewport:{width:1600,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.setDefaultTimeout(30000);
 const $=id=>page.locator('#'+id);
 const click=id=>$(id).click();
 const department=id=>page.locator('[data-workspace="'+id+'"]').click();
 const action=name=>page.getByRole('button',{name,exact:true});
 const mapPoint=async(dx=0,dy=0)=>{
  const {x,y,width,height}=await $('globe').boundingBox();
  return [x+width/2+dx,y+height/2+dy];
 };
 const mapClick=async(dx,dy,button='left')=>page.mouse.click(...await mapPoint(dx,dy),{button});
 const assertValid=async()=>{
  await page.waitForFunction(()=>!document.getElementById('geographic-confirm').disabled);
  assert.match(await $('geographic-validation').innerText(),/Placement valid/);
 };
 const save=async()=>{
  await click('project-save');
  await page.waitForFunction(()=>document.getElementById('project-save-state').textContent==='All changes saved locally');
 };
 const state=()=>page.evaluate(async()=>{
  const store=await import('/src/projects/project-store.js');
  const [record]=await store.listProjects();
  return (await store.openProject(record.id)).edits.simulation;
 });
 try{
  const fixture=structuredClone(inspectorFixture);
  fixture.settings.distanceUnit='km';
  fixture.settings.distanceScale=Math.PI/9;
  fixture.pack.cells[0].c=[11];
  fixture.pack.cells[1].c=[10];
  await page.goto(url);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'Geography.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await page.locator('#campaign-setup[open]').waitFor();
  await $('setup-lakes-enabled').uncheck();
  for(let i=0;i<4;i++)await click('setup-next');
  await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
  await $('quality').evaluate(control=>{
   control.value='performance';
   control.dispatchEvent(new Event('change'));
  });
  assert.equal(await $('mode-label').innerText(),'SATELLITE');
  await click('show-layers');
  await $('cell-boundaries').uncheck();
  await click('show-layers');
  await page.locator('[data-mode="2"]').click();
  await click('found-suggest');
  await $('nation').fill('Westmark');
  await $('capital').fill('Harbour');
  await click('found');
  assert.equal(await $('mode-label').innerText(),'BIOMES');
  assert.equal(await $('cell-boundaries').isChecked(),false);
  await click('capital-focus');
  await save();
  const original=(await state()).settlements[0];

  // The map toolbar and both titles are independent of the resizable bodies.
  const toolbar=page.locator('#studio-mapbar'), leftTitle=page.locator('.studio-side-header');
  const rightTitle=$('entity-toolbar'), left=$('sidebar'), right=$('world-inspector');
  const leftGrip=$('studio-sidebar-resize'), rightGrip=$('entity-resize');
  const bounds=async()=>{
   const [l,r,app,rail]=await Promise.all([left.boundingBox(),right.boundingBox(),
    $('atlas-app').boundingBox(),page.locator('.rail').boundingBox()]);
   return {l,r,app,rail};
  };
  assert.equal(await $('world-name').isVisible(),true);
  assert.equal(await $('world-name').evaluate(el=>el.parentElement.classList.contains('top')),true);
  assert.equal(await page.locator('#viewport #view-name').count(),0);
  const fixed=await toolbar.boundingBox(), fixedLeft=await leftTitle.boundingBox();
  const fixedRight=await rightTitle.boundingBox();
  // Aim slightly outside the inspector's painted edge, where an ordinary user
  // sees the panel boundary rather than the separator element.
  const edgeDrag=async(delta)=>{
   const before=await right.boundingBox();
   const pt={x:before.x-3,y:before.y+before.height/2};
   assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id,pt),'entity-resize');
   await page.mouse.move(pt.x,pt.y);
   await page.mouse.down();
   await page.mouse.move(pt.x-delta,pt.y,{steps:4});
   await page.mouse.up();
   const after=await right.boundingBox();
   assert.ok(Math.abs(after.width-before.width-delta)<=1,JSON.stringify({viewport:page.viewportSize(),before:before.width,after:after.width,delta}));
   assert.equal(await page.locator('#atlas-app').evaluate(el=>el.classList.contains('resizing-dock')),false);
  };
  await edgeDrag(28);
  assert.deepEqual(await toolbar.boundingBox(),fixed);
  await page.setViewportSize({width:900,height:900});
  await rightGrip.waitFor();
  await leftGrip.press('Home');
  const compactToolbar=await toolbar.boundingBox();
  await edgeDrag(20);
  assert.deepEqual(await toolbar.boundingBox(),compactToolbar);
  await page.setViewportSize({width:1600,height:900});
  await leftGrip.dblclick();
  await rightGrip.dblclick();
  await page.getByRole('tab',{name:'Inventory & storage',exact:true}).click();
  const stock=page.locator('#entity-content .stock-ledger');
  const row=stock.getByRole('row').filter({has:page.getByRole('button',{name:'Stone',exact:true})});
  const rowStyle=await row.evaluate(el=>{
   const rect=selector=>el.querySelector(selector).getBoundingClientRect();
   const link=el.querySelector('.ledger-item-link'), cat=el.querySelector('.inventory-category');
   return {display:getComputedStyle(link).display,categorySize:getComputedStyle(cat).fontSize,
    itemLeft:rect('.content-icon').left-el.cells[0].getBoundingClientRect().left,
    valueRight:el.cells[3].getBoundingClientRect().right-rect('.ledger-quantity[data-field="reserved"] strong').right,
    catAbove:rect('.inventory-category').top<rect('.ledger-item-name').top,
    catRight:rect('.inventory-category').right>rect('.ledger-item-name').left,
    height:el.getBoundingClientRect().height};
  });
  assert.equal(rowStyle.display,'grid');
  assert.equal(rowStyle.categorySize,'9px');
  assert.ok(rowStyle.catAbove&&rowStyle.catRight);
  assert.ok(rowStyle.itemLeft>=10&&rowStyle.valueRight>=10&&rowStyle.height<50,JSON.stringify(rowStyle));
  if(process.env.WORLDSIM_STOCK_VISUAL)await stock.screenshot({path:process.env.WORLDSIM_STOCK_VISUAL});
  await page.getByRole('tab',{name:'Overview',exact:true}).click();
  await leftGrip.press('End');
  let dock=await bounds();
  assert.ok(Math.abs(dock.l.x+dock.l.width-dock.r.x)<1);
  assert.deepEqual(await toolbar.boundingBox(),fixed);
  assert.deepEqual(await leftTitle.boundingBox(),fixedLeft);
  assert.deepEqual(await rightTitle.boundingBox(),fixedRight);
  assert.ok(dock.l.y<fixed.y&&dock.r.y>=fixed.y+fixed.height);
  const half=(dock.app.width-dock.rail.width)/2;
  const start=await rightGrip.boundingBox();
  await page.mouse.move(start.x+4,start.y+start.height/2);
  await page.mouse.down();
  await page.mouse.move(start.x+4-(half-dock.r.width),start.y+start.height/2,{steps:4});
  await page.mouse.up();
  dock=await bounds();
  assert.ok(Math.abs(dock.l.width-half)<=1&&Math.abs(dock.r.width-half)<=1);
  assert.deepEqual(await toolbar.boundingBox(),fixed);
  if(process.env.WORLDSIM_DOCKS_VISUAL)await page.screenshot({path:process.env.WORLDSIM_DOCKS_VISUAL+'/split.png'});
  await click('studio-fold');
  await rightGrip.press('End');
  dock=await bounds();
  assert.equal(dock.l,null);
  assert.ok(Math.abs(dock.r.x-dock.rail.x-dock.rail.width)<1);
  assert.ok(Math.abs(dock.r.x+dock.r.width-dock.app.width)<1);
  assert.deepEqual(await rightTitle.boundingBox(),fixedRight);
  await page.getByRole('button',{name:'Collapse world inspector',exact:true}).click();
  assert.equal((await bounds()).r,null);
  assert.deepEqual(await toolbar.boundingBox(),fixed);
  await page.getByRole('button',{name:'Expand world inspector',exact:true}).click();
  await rightGrip.dblclick();
  await click('entity-close');
  await department('atlas');
  await leftGrip.press('End');
  dock=await bounds();
  assert.equal(dock.r,null);
  assert.ok(Math.abs(dock.l.x+dock.l.width-dock.app.width)<1);
  assert.deepEqual(await toolbar.boundingBox(),fixed);
  await leftGrip.dblclick();
  await click('capital-focus');

  await department('catalogue');
  const catalogueSearch=page.getByRole('searchbox',{name:'Search the World Catalogue'});
  const catalogue=page.locator('#catalogue-page');
  const chapter=catalogue.locator('[data-section="geology"]');
  const chapterTheme=await catalogue.evaluate(el=>{
   const heading=el.querySelector('.catalogue-intro'),kicker=heading.querySelector('.catalogue-kicker');
   const branch=el.querySelector('[data-section=geology]'), summary=branch.querySelector('summary');
   const sample=()=>[
    getComputedStyle(heading).borderTopColor,getComputedStyle(heading).backgroundImage,
    getComputedStyle(kicker).color,getComputedStyle(branch).borderInlineStartColor,
    getComputedStyle(summary).backgroundImage,
   ];
   const root=document.documentElement.style,original=root.getPropertyValue('--highlight'),before=sample();
   root.setProperty('--highlight','#426dd9');
   const after=sample();
   root.setProperty('--highlight',original);
   return {before,after};
  });
  for(const [index,before] of chapterTheme.before.entries())assert.notEqual(before,chapterTheme.after[index]);
  const metals=chapter.locator('.catalogue-group').filter({has:page.locator('summary strong',{hasText:/^Metals$/})});
  assert.equal(await chapter.evaluate(el=>el.open),false);
  await chapter.locator(':scope > summary').focus();
  await page.keyboard.press('Enter');
  const metalToggle=metals.locator('summary');
  await metalToggle.click();
  await metals.getByRole('button',{name:'Gold',exact:true}).waitFor();
  const metalNames=await metals.locator('.catalogue-entry-name').allTextContents();
  assert.ok(metalNames.includes('Gold'));
  assert.deepEqual(metalNames,[...metalNames].sort((a,b)=>a.localeCompare(b)));
  await metalToggle.click();
  assert.equal(await metals.getByRole('button',{name:'Gold',exact:true}).count(),0);
  await metalToggle.click();
  await chapter.locator(':scope > summary').click();
  await chapter.locator(':scope > summary').click();
  assert.equal(await metals.evaluate(el=>el.open),true);
  const filter=catalogue.getByRole('combobox',{name:'Catalogue category'});
  await filter.selectOption('Geology and resources');
  assert.equal(await catalogue.locator('.catalogue-category').count(),1);
  await catalogueSearch.fill('not a real entry');
  await catalogue.getByText('No entries match',{exact:true}).waitFor();
  await catalogue.getByRole('button',{name:'Clear filters',exact:true}).click();
  assert.equal(await catalogueSearch.inputValue(),'');
  assert.equal(await filter.inputValue(),'');
  assert.equal(await metals.evaluate(el=>el.open),true);
  if(process.env.WORLDBUILDER_VISUAL_DIR){
   await metals.locator('summary').click();
   const gems=chapter.locator('.catalogue-group').filter({has:page.locator('summary strong',{hasText:/^Gemstones$/})});
   await gems.locator('summary').click();
   await gems.getByRole('button',{name:'Amethyst',exact:true}).waitFor();
   await page.mouse.move(640,95);
   await page.locator('#management-content').evaluate(el=>el.scrollTo(0,0));
   await page.evaluate(()=>document.fonts.ready);
   await page.screenshot({clip:{x:0,y:0,width:900,height:900},path:process.env.WORLDBUILDER_VISUAL_DIR+'/world-sim-0.3.45-catalogue.png'});
  }
  for(const name of ['Fish','Timber']){
   await catalogueSearch.fill(name);
   assert.equal(await catalogue.getByRole('button',{name,exact:true}).count(),0);
  }
  await catalogueSearch.fill('salmon');
  await catalogue.getByRole('button',{name:'Salmon',exact:true}).waitFor();
  await page.route('**/assets/icons/01-materials/oak_logs.png',route=>route.abort());
  await page.getByRole('searchbox',{name:'Search the World Catalogue'}).fill('oak logs');
  await page.locator('#catalogue-page').getByRole('button',{name:/oak logs/i}).click();
  await page.locator('.catalogue-detail h2').filter({hasText:'oak logs'}).waitFor();
  assert.equal(await page.locator('.catalogue-detail h2 img').count(),0);
  assert.match(await page.locator('.catalogue-facts').innerText(),/Mass per unit/);
  await catalogue.locator('[data-relationship=made-by]').getByRole('button',{name:'Harvest oak',exact:true}).click();
  assert.match(await page.locator('.catalogue-facts').innerText(),/Implemented for extraction/);
  await action('Back to results').click();
  assert.equal(await catalogueSearch.inputValue(),'oak logs');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.entry),'good/oak-logs');
  const relationship=id=>catalogue.locator('[data-relationship="'+id+'"]');
  const openGood=async name=>{
   await catalogueSearch.fill(name);
   await catalogue.getByRole('button',{name,exact:true}).click();
  };
  await openGood('birch planks');
  const sawBirch=relationship('made-by').getByRole('button',{name:'Saw birch',exact:true});
  assert.equal(await sawBirch.count(),1);
  assert.equal(await relationship('made-by').getByText('Planned',{exact:true}).count(),0);
  assert.equal(await relationship('used-in-recipes').count(),0);
  await relationship('used-in-construction').getByRole('button',{name:'Plank Storehouse',exact:true}).waitFor();
  await sawBirch.click();
  await catalogue.locator('.catalogue-facts').getByRole('button',{name:'birch logs',exact:true}).click();
  await relationship('used-in-recipes').getByRole('button',{name:'Saw birch',exact:true}).waitFor();
  await action('Back to results').click();
  await openGood('flour');
  await relationship('made-by').getByRole('button',{name:'mill',exact:true}).waitFor();
  await relationship('used-in-recipes').getByRole('button',{name:'bake',exact:true}).waitFor();
  assert.equal(await catalogue.locator('.catalogue-relationships').getByText('Planned',{exact:true}).count(),2);
  await action('Back to results').click();
  await catalogueSearch.fill('dried apples');
  await catalogue.getByRole('button',{name:/^Dried apples\b/i}).click();
  assert.match(await page.locator('.catalogue-facts').innerText(),/12 rations per kg[\s\S]*Fruit/);
  if(process.env.WORLDBUILDER_VISUAL_DIR){
   await action('Back to results').click();
   await catalogueSearch.fill('salmon catch');
   await catalogue.getByRole('button',{name:/^salmon catch 10 rations/i}).click();
   await page.mouse.move(640,95);
   await page.screenshot({clip:{x:0,y:0,width:900,height:900},path:process.env.WORLDBUILDER_VISUAL_DIR+'/world-sim-0.3.45-item-details.png'});
  }
  await action('Back to results').click();
  await catalogueSearch.fill('apple');
  await catalogue.getByRole('button',{name:'Apples',exact:true}).click();
  assert.match(await page.locator('.catalogue-facts').innerText(),/Current world/);
  await page.locator('.catalogue-credits summary').click();
  await page.getByRole('link',{name:'Huts village',exact:true}).waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.locator('#atlas-app:not(.sidebar-open)').waitFor();
  await department('catalogue');
  await page.locator('#atlas-app.sidebar-open').waitFor();
  assert.equal(await catalogue.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  const drawer=await left.boundingBox(), bottomDock=await right.boundingBox();
  if(bottomDock)assert.ok(drawer.y+drawer.height<=bottomDock.y+1);
  await action('Back to results').click();
  assert.equal(await catalogueSearch.inputValue(),'apple');
  assert.equal(await catalogue.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await page.setViewportSize({width:1600,height:900});

  await department('development');
  const buildMenu=$('management-pages');
  assert.deepEqual(await buildMenu.locator('button').allTextContents(),[
   'All options','Settlements & Camps','Storage','Workshops','Worksites','Infrastructure'
  ]);
  await buildMenu.getByRole('button',{name:'Infrastructure',exact:true}).click();
  await action('Road').waitFor();
  assert.ok(await action('Road').isDisabled());
  await buildMenu.getByRole('button',{name:'Storage',exact:true}).click();
  await action('Warehouse').waitFor();
  assert.equal(await $('development-catalogue').getByRole('button',{name:'Road',exact:true}).count(),0);
  await buildMenu.getByRole('button',{name:'All options',exact:true}).click();
  await $('development-upcoming').check();
  await $('development-search').fill('road');
  assert.ok(await action('Road').isDisabled());
  await $('development-search').fill('warehouse');
  await action('Warehouse').click();
  await $('geographic-editor').waitFor();
  await $('geographic-name').fill('Harbour Warehouse');
  await mapClick(34,0);
  await assertValid();
  assert.match(await $('geographic-details').innerText(),/Dry land[\s\S]*Associated settlement/);
  assert.equal(await $('geographic-survey').isVisible(),false);
  await click('geographic-confirm');
  assert.equal(await $('entity-name').innerText(),'Harbour Warehouse');
  assert.match(await $('entity-content').innerText(),/Planned/);

  await department('economy');
  await action('Designate gathering ground').click();
  await mapClick(72,0);
  await $('geographic-radius').fill('6000');
  assert.ok(await $('geographic-confirm').isDisabled());
  assert.match(await $('geographic-details').innerText(),/Excess area/);
  await $('geographic-radius').fill('150');
  await assertValid();
  await page.waitForFunction(()=>!document.querySelector('#geographic-survey-results').textContent.includes('Updating'));
  const survey=$('geographic-survey-results');
  assert.match(await survey.innerText(),/estimated remaining stock|No (eligible resources|remaining stock) found/);
  assert.ok(await survey.locator('li').count()<=4);
  const surveyBeforeControls=await $('geographic-editor').evaluate(editor=>{
   editor.scrollTop=0;
   const survey=editor.querySelector('#geographic-survey').getBoundingClientRect();
   const control=editor.querySelector('#geographic-name').getBoundingClientRect();
   return survey.top<control.top&&survey.bottom<editor.getBoundingClientRect().bottom;
  });
  assert.ok(surveyBeforeControls,'The site survey is visible without scrolling through the controls');
  await page.locator('#geographic-resources summary').click();
  await page.getByText(/Blueberries ·/).locator('input').check();
  await page.getByText(/Apples ·/).locator('input').check();
  await click('geographic-confirm');
  assert.match(await $('entity-content').innerText(),/Productive area estimate/);
  await action('Edit operating region').click();
  await click('geographic-focus');
  await $('geographic-shape').selectOption('polygon');
  await mapClick(-45,-36);
  await mapClick(45,-36);
  await mapClick(45,36);
  await page.mouse.move(...await mapPoint(-45,36));
  await page.waitForFunction(()=>document.querySelector('#geographic-details').textContent.includes('Selected area'));
  await mapClick(-45,36);
  assert.ok(await $('geographic-confirm').isDisabled());
  assert.match(await $('geographic-survey-results').innerText(),/Finish the polygon/);
  await click('geographic-complete');
  await assertValid();
  assert.doesNotMatch(await $('geographic-survey-results').innerText(),/Finish the polygon/);
  await click('geographic-remove');
  await click('geographic-undo');
  await assertValid();
  await page.mouse.move(...await mapPoint(45,36));
  await page.mouse.down();
  await page.mouse.move(...await mapPoint(60,45),{steps:5});
  await page.mouse.up();
  await assertValid();
  await click('geographic-confirm');

  await click('entity-close');
  await mapClick(95,0,'right');
  await page.locator('[data-action=plan-building]').click();
  assert.equal(await $('geographic-definition').inputValue(),'warehouse');
  await $('geographic-name').fill('Eastern stockpile');
  await assertValid();
  await click('geographic-confirm');
  await click('entity-close');

  await department('atlas');
  await action('Overview').click();
  await click('capital-focus');
  await action('Correct position').click();
  await click('geographic-focus');
  await mapClick(-36,28);
  assert.match(await $('geographic-details').innerText(),/Displacement/);
  assert.doesNotMatch(await $('geographic-validation').innerText(),/Empty the inventory/);
  await click('geographic-cancel');
  await click('entity-workforce-tab');
  await page.getByRole('spinbutton',{name:'Food gathering ground'}).fill('4');
  await action('Assign').click();
  assert.match(await $('entity-content').innerText(),/Fully staffed/);
  await click('entity-close');
  await department('development');
  await buildMenu.getByRole('button',{name:'Worksites',exact:true}).click();
  await action('Fishing ground').click();
  await mapClick(0,0);
  assert.ok(await $('geographic-confirm').isDisabled());
  assert.match(await $('geographic-validation').innerText(),/accessible water/);
  await click('geographic-cancel');
  await buildMenu.getByRole('button',{name:'All options',exact:true}).click();
  await $('development-search').fill('hunting');
  await action('Hunting ground').click();
  await mapClick(105,58);
  await assertValid();
  await click('geographic-confirm');
  await click('entity-close');
  await department('atlas');
  await action('Overview').click();
  await click('capital-focus');
  await click('entity-workforce-tab');
  await action('Move workers here').click();
  await page.getByRole('spinbutton',{name:'Workers to reassign'}).fill('2');
  await action('Reassign').click();
  assert.equal(await page.getByRole('spinbutton',{name:'Food gathering ground'}).inputValue(),'2');
  assert.equal(await page.getByRole('spinbutton',{name:'Hunting ground'}).inputValue(),'2');
  await save();
  const saved=await state();
  assert.equal(saved.settlements[0].id,original.id);
  assert.deepEqual(saved.settlements[0].position,original.position);
  assert.deepEqual(saved.facilities.map(entity=>entity.lifecycle),['planned','established','planned','established']);
  assert.equal(saved.facilities[1].region.vertices.length,4);
  assert.equal(saved.assignments[saved.facilities[1].id].workers,2);
  assert.deepEqual(saved.facilities[1].resourceTargets,['blueberries','apples']);
  assert.equal(saved.facilities[0].settlementId,original.id);
  await click('projects-back');
  await page.getByRole('button',{name:'Open',exact:true}).click();
  await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
  assert.deepEqual(await state(),saved);
  assert.equal(await $('mode-label').innerText(),'BIOMES');
  assert.equal(await $('cell-boundaries').isChecked(),false);
  await department('development');
  await $('development-search').fill('quarry');
  await $('development-catalogue').getByText('Planned only · no production yet',{exact:true}).waitFor();
  await $('development-search').fill('');
  await page.locator('#development-page details summary').click();
  await action('Eastern stockpile').click();
  page.once('dialog',dialog=>dialog.accept());
  await action('Cancel building plan').click();
  await save();
  assert.ok(!(await state()).facilities.some(entity=>entity.name==='Eastern stockpile'));
  await $('development-entities').getByRole('button',{name:'Food gathering ground',exact:true}).click();
  await page.getByRole('heading',{name:'Production and delivery'}).waitFor();
  await page.locator('.worksite-production').getByRole('button',{name:'Abandon worksite'}).waitFor({state:'hidden'});
  assert.match(await page.locator('.worksite-production').innerText(),/Insufficient workforce/);
  assert.match(await page.locator('.worksite-production').innerText(),/hours round trip · Land trail/);
  await click('pause');
  await page.locator('.worksite-production').getByText('Last work day',{exact:true}).waitFor();
  await click('pause');
  if(process.env.WORLDBUILDER_VISUAL_DIR)await page.screenshot({path:process.env.WORLDBUILDER_VISUAL_DIR+'/worksite.jpg'});
  assert.deepEqual(errors,[]);
  console.log('Geographic catalogue, department and context placement, polygon editing, correction and reload passed.');
 }finally{await page.close();}
}
