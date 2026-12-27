import {campaignAction} from './campaign-actions.mjs';
import {project,DEFAULT_VIEW} from '../src/geo.js';
import {APP_VERSION} from '../src/projects/project-schema.js';
import {SIMULATION_VERSION} from '../src/simulation/engine.js';
import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';

export async function checkCampaign(browser,url){
 const page=await browser.newPage({viewport:{width:1140,height:760},reducedMotion:'reduce'});
 const errors=[];
 page.setDefaultTimeout(60000);
 page.on('pageerror',e=>errors.push(e.message));
 const fixture=structuredClone(inspectorFixture);
 fixture.settings.distanceUnit='km';
 fixture.settings.distanceScale=Math.PI/9; // Imported radius is 20 km.
 fixture.pack.cells[0].c=[11];
 fixture.pack.cells[1].c=[10];
 const ready=()=>page.waitForSelector('#atlas-app:not([hidden]):not([inert])');
 const text=id=>page.innerText('#'+id);
 const click=id=>page.click('#'+id);
 const help=name=>page.getByRole('button',{name:'Help: '+name,exact:true});
 const bubble=()=>page.locator('.help-tooltip:visible');
 const uncovered=selector=>page.locator(selector).evaluateAll(controls=>controls.filter(control=>
  !(control.getAttribute('aria-describedby')??'').split(/\s+/).some(id=>document.getElementById(id)?.getAttribute('role')==='tooltip')
 ).map(control=>control.id||control.outerHTML));
 const verifySetupStep=async label=>{
  const dialog=page.locator('#campaign-setup');
  assert.equal(await dialog.locator('[aria-current=step] b').innerText(),label);
  assert.ok(await dialog.evaluate(el=>{
   const scroller=el.querySelector('.setup-body');
   const next=el.querySelector('#setup-next').getBoundingClientRect();
   const bounds=el.getBoundingClientRect();
   return scroller.scrollWidth<=scroller.clientWidth+1&&next.width>0&&next.bottom<=bounds.bottom+1;
  }), 'Setup must fit horizontally and keep Continue in view');
 };
 const verifyAgeChart=async(selector,total)=>{
  const chart=page.locator(selector+' .data-chart');
  await chart.waitFor({state:'visible'});
  assert.equal(await chart.locator('figcaption').textContent(),'Age distribution');
  const groups=await chart.locator('.data-chart-amount strong').allTextContents();
  assert.equal(groups.length,4);
  assert.equal(groups.reduce((n,count)=>n+Number(count),0),total);
  assert.equal(await chart.getByRole('slider',{name:/Explore residents by year of age/}).count(),1);
  assert.ok(await chart.evaluate(el=>{
   const bounds=el.getBoundingClientRect(), axis=el.querySelector('.data-chart-x');
   return el.scrollWidth<=el.clientWidth+1&&[...axis.children].filter(tick=>tick.offsetWidth).every(tick=>{
    const box=tick.getBoundingClientRect();
    return box.left>=bounds.left-1&&box.right<=bounds.right+1&&getComputedStyle(tick).whiteSpace==='nowrap';
   });
  }), 'The chart fits its panel and keeps the tick labels in one piece');
  return chart;
 };
 const verify=async date=>{
  await ready();
  assert.equal(await text('date'),date);
  assert.equal(await text('pause'),'Resume');
  assert.match(await text('overview'),/Riva[\s\S]*120[\s\S]*74/);
  const [,day,month,year]=date.match(/^Day (\d+) · Month (\d+) · Year (\d+)$/).map(Number);
  const elapsed=day-1+(month-1)*30+(year-1)*360;
  const apples=page.locator('#inventory tr').filter({hasText:'Dried apples'});
  if(elapsed<30)assert.equal(await apples.locator('td').nth(1).textContent(),300-10*elapsed+' kg');
  else assert.equal(await apples.count(),0);
  assert.equal(await page.locator('#entity-edit-settlement,.resource-brush,[data-workspace="library"],#edit-rivers,#territory-tools').count(),0);
  assert.equal(await page.isVisible('#planet-open'),false);
  assert.equal(await page.isVisible('#resource-rules-open'),false);
  await page.waitForFunction(()=>document.querySelector('#thematic-status').textContent==='');
  await page.locator('#politics-overlay').waitFor({state:'visible'});
  assert.match(await text('thematic-keys'),/Sola/);
  await page.click('[data-workspace="history"]');
  assert.equal((await text('chronicle')).split('Sola was founded at Riva.').length,2);
  await page.click('[data-workspace="atlas"]');
  await page.getByRole('button',{name:'Overview',exact:true}).click();
 };
 try{
  await page.goto(url);
  await page.waitForSelector('#project-library[aria-busy=false]');
  await page.setInputFiles('#create-world-files',{name:'incomplete.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(inspectorFixture))});
  await page.waitForFunction(()=>document.querySelector('#project-message').textContent.includes('adjacency'));
  assert.equal(await page.locator('.project-card').count(),0);
  await page.setInputFiles('#create-world-files',{name:'dawn.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await page.waitForSelector('#campaign-setup[open]');
  await verifySetupStep('World scale');
  const nextButton=page.locator('#setup-next');
  const hoverMotion=button=>button.evaluate(el=>{
   const layer=getComputedStyle(el,'::before');
   return {hovered:el.matches(':hover'),content:layer.content,animation:layer.animationName,count:layer.animationIterationCount,pointerEvents:layer.pointerEvents};
  });
  await nextButton.hover();
  assert.equal((await hoverMotion(nextButton)).animation,'none','reduced motion bypasses shared button feedback');
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.deepEqual(await hoverMotion(nextButton),{
   hovered:true,content:'""',animation:'button-hover-light',count:'1',pointerEvents:'none'
  },'a regular setup control inherits one light sweep without intercepting clicks');
  const hoverColors=await nextButton.evaluate(el=>{
   const input=document.querySelector('#ui-highlight'),original=input.value;
   const shade=color=>{
    input.value=color;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    const layer=getComputedStyle(el,'::before');
    return [layer.backgroundColor,layer.backgroundImage];
   };
   const colors=[shade('#bb7030'),shade('#4276e4')];
   shade(original);
   return colors;
  });
  assert.notEqual(hoverColors[0][0],hoverColors[1][0],'the fill follows the player highlight');
  assert.notEqual(hoverColors[0][1],hoverColors[1][1],'the edge and sweep follow the player highlight');
  await nextButton.evaluate(el=>{el.disabled=true;});
  assert.equal((await hoverMotion(nextButton)).content,'none','disabled controls omit the decoration');
  await nextButton.evaluate(el=>{el.disabled=false;});
  await page.mouse.move(0,0);
  assert.equal((await hoverMotion(nextButton)).animation,'none','leaving the control cancels the sweep');
  const nativeMenu=page.locator('#setup-lakes-size');
  await nativeMenu.evaluate(el=>{
   const animate=el.animate.bind(el);
   el.dataset.choiceFeedback='0';
   el.animate=(...args)=>{
    el.dataset.choiceFeedback=String(Number(el.dataset.choiceFeedback)+1);
    return animate(...args);
   };
  });
  await nativeMenu.press('ArrowDown');
  assert.equal(await nativeMenu.inputValue(),'large');
  assert.equal(await nativeMenu.getAttribute('data-choice-feedback'),'1','trusted choice shows one flash on the native control');
  await nativeMenu.selectOption('balanced');
  assert.equal(await nativeMenu.getAttribute('data-choice-feedback'),'1','programmatic refresh has no flash');
  await page.emulateMedia({reducedMotion:'reduce'});
  await nativeMenu.press('ArrowDown');
  assert.equal(await nativeMenu.inputValue(),'large');
  assert.equal(await nativeMenu.getAttribute('data-choice-feedback'),'1','reduced motion leaves selection instant without a flash');
  await nativeMenu.selectOption('balanced');
  assert.deepEqual(await uncovered('#setup-form :is(input,select,button):not(.help-tip-trigger)'),[]);
  await page.setViewportSize({width:320,height:650});
  await verifySetupStep('World scale');
  await page.setViewportSize({width:1140,height:760});
  await help('Planet radius').hover();
  await bubble().waitFor({state:'visible'});
  assert.match(await bubble().innerText(),/adds ocean/);
  await bubble().hover();
  assert.equal(await bubble().count(),1);
  await page.keyboard.press('Escape');
  assert.equal(await bubble().count(),0);
  assert.equal(await page.locator('#campaign-setup').getAttribute('open'),'');
  await page.locator('#setup-radius').focus();
  await page.keyboard.press('Tab');
  assert.equal(await help('Planet radius').evaluate(el=>el===document.activeElement),true);
  await bubble().waitFor({state:'visible'});
  await page.keyboard.press('Enter');
  assert.equal(await bubble().count(),1);
  await page.locator('#campaign-name').click();
  assert.equal(await bubble().count(),0);

  assert.equal(await page.locator('#setup-metrics dt').first().innerText(),'Land / planet surface');
  const appearance=await page.locator('#campaign-setup').evaluate(el=>{
   const style=getComputedStyle(el);
   return [style.borderRadius,style.backgroundColor,style.backdropFilter];
  });
  assert.equal(appearance[0],'0px');
  assert.match(appearance[1],/0\.88/);
  assert.equal(appearance[2],'blur(6px)');
  assert.equal(await page.isVisible('#atlas-app'),false);
  await page.fill('#campaign-name','First dawn');
  await page.check('#keep-cultures');
  await page.uncheck('#setup-lakes-enabled');
  assert.equal(await page.isDisabled('#setup-lakes-seed'),true);
  await page.check('#setup-lakes-enabled');
  await page.fill('#setup-lakes-seed','Westmark lakes');
  await page.selectOption('#setup-lakes-size','large');
  const originalPreview=await page.locator('#setup-map').evaluate(c=>c.toDataURL());
  const landShare=()=>page.locator('#setup-metrics dt').filter({hasText:'Land / planet surface'}).evaluate(dt=>parseFloat(dt.nextElementSibling.textContent));
  const originalLand=await landShare();
  await page.fill('#setup-radius','40');
  assert.match(await text('setup-metrics'),/Diameter\s+80 km/);
  assert.ok(await landShare()<originalLand);
  assert.notEqual(await page.locator('#setup-map').evaluate(c=>c.toDataURL()),originalPreview);
  await click('setup-fit');
  assert.equal(await page.inputValue('#setup-radius'),'10');
  const fitDetails=page.locator('#setup-scale .setup-disclosure > summary');
  await fitDetails.click();
  assert.match(await text('setup-polar-note'),/60° north\/south/);
  await fitDetails.click();
  assert.ok(await page.locator('#setup-map').evaluate(canvas=>{
   const {width,height}=canvas;
   const pixels=canvas.getContext('2d').getImageData(0,0,width,height).data;
   for(let y=0;y<height;y++){
    if(y>=Math.floor(height/12)&&y<Math.ceil(height*11/12))continue;
    for(let x=0;x<width;x++){
     const i=(y*width+x)*4;
     if(pixels[i]!==36||pixels[i+1]!==59||pixels[i+2]!==75)return false;
    }
   }
   return true;
  }));
  assert.ok(await landShare()>originalLand);
  await page.fill('#setup-radius','40');
  await click('setup-next');
  await page.waitForFunction(()=>document.querySelector('#setup-preview-status').textContent.includes('area-weighted'));
  await verifySetupStep('Geology');
  assert.equal(await help('Customize this deposit').count(),1);
  assert.equal(await help('Customize this species').count(),0);
  assert.equal(await page.locator('#setup-scale-readout').isVisible(),false);
  assert.equal(await text('setup-preview-resource'),await page.locator('#setup-resource option:checked').innerText());
  await page.locator('#setup-rule-frequency').evaluate(e=>{e.value=125;e.dispatchEvent(new Event('input'));});
  for(const id of ['setup-randomize','setup-randomize-individual']){
   assert.ok(await page.isVisible('#'+id));
   await page.click('#'+id,{trial:true});
  }
  const randomize=()=>page.locator('#setup-randomize').evaluate(button=>{
   const random=Math.random;
   try{Math.random=()=>.2;button.click();}finally{Math.random=random;}
  });
  await randomize();
  assert.equal(await page.inputValue('#setup-rule-frequency'),'80');
  assert.equal(await page.inputValue('#setup-rule-size'),'70');
  assert.equal(await page.inputValue('#setup-rule-richness'),'60');
  await page.selectOption('#setup-resource','iron');
  await page.check('#setup-override');
  await randomize();
  assert.equal(await page.isChecked('#setup-override'),false);
  await page.locator('#setup-randomize-individual').evaluate(button=>{
   const random=Math.random;
   let calls=0;
   try{Math.random=()=>calls++<3?.2:.6;button.click();}finally{Math.random=random;}
  });
  assert.equal(await page.isChecked('#setup-override'),true);
  assert.equal(await page.inputValue('#setup-rule-frequency'),'190');
  await page.selectOption('#setup-resource','copper');
  assert.equal(await page.inputValue('#setup-rule-frequency'),'80');
  await page.selectOption('#setup-resource','iron');
  await page.locator('#setup-rule-richness').evaluate(e=>{e.value=80;e.dispatchEvent(new Event('input'));});
  await click('setup-back');
  assert.equal(await page.inputValue('#setup-radius'),'40');
  await click('setup-next');
  await click('setup-next');
  await page.selectOption('#setup-resource','oak');
  await verifySetupStep('Ecosystems');
  const ecologyChoices=await page.locator('#setup-resource option').evaluateAll(options=>options.map(option=>option.value));
  for(const id of ['fish','timber'])assert(!ecologyChoices.includes(id));
  for(const id of ['oak','spruce','salmon','crab'])assert(ecologyChoices.includes(id));
  assert.equal(await help('Customize this species').count(),1);
  assert.equal(await help('Customize this deposit').count(),0);
  assert.match(await text('setup-diversity-value'),/^\d+%$/);
  assert.equal(await text('setup-preview-resource'),'Oak');
  assert.equal(await page.locator('#setup-world-roll').count(),0);
  assert.equal(await page.locator('#setup-randomize').innerText(),'Randomize ecosystems together');
  assert(!(await page.locator('#setup-local').isVisible()));
  await randomize();
  await click('setup-back');
  assert.equal(await page.inputValue('#setup-resource'),'iron');
  assert.equal(await page.inputValue('#setup-rule-richness'),'80');
  await click('setup-next');
  assert.equal(await page.inputValue('#setup-resource'),'oak');
  assert.equal(await page.inputValue('#setup-rule-richness'),'60');
  await page.check('#setup-guarantee');
  await page.locator('#setup-resource-advanced summary').click();
  await click('setup-local');
  await click('setup-next');
  assert.equal(await text('setup-title'),'Starting Civilization');
  await verifySetupStep('Civilization');
  assert.match(await page.locator('.setup-supplies').innerText(),/Food[\s\S]*3,600 rations/);
  assert.equal(await page.inputValue('#start-population'),'120');
  assert.equal(await page.inputValue('#start-timberLog'),'pine-logs');
  assert.equal(await page.inputValue('#start-logs'),'6');
  const timberPreview=page.locator('.setup-supplies');
  assert.match(await timberPreview.innerText(),/Pine logs\s+6 logs[\s\S]*Pine billets\s+8 kg/);
  await page.selectOption('#start-timberLog','spruce-logs');
  await page.fill('#start-logs','2');
  assert.match(await timberPreview.innerText(),/Spruce logs\s+2 logs[\s\S]*Spruce billets\s+4 kg/);
  await page.fill('#start-logs','0');
  assert.doesNotMatch(await timberPreview.innerText(),/Spruce (logs|billets)/);
  await page.selectOption('#start-timberLog','pine-logs');
  await page.fill('#start-logs','6');
  await verifyAgeChart('#setup-civilization-preview',120);
  await page.fill('#start-population','130');
  const setupChart=await verifyAgeChart('#setup-civilization-preview',130);
  assert.match(await setupChart.locator('.data-chart-readout').innerText(),/^Median age /);
  const scrubber=setupChart.getByRole('slider',{name:/Explore residents by year of age/});
  await scrubber.press('Home');
  await scrubber.press('ArrowRight');
  assert.equal(await scrubber.getAttribute('aria-valuenow'),'1');
  assert.match(await setupChart.locator('.data-chart-readout').innerText(),/^Age 1 · /);
  assert.equal(await setupChart.locator('.data-chart-cursor').isVisible(),true);

  await setupChart.getByText('Exact age counts',{exact:true}).click();
  const exact=setupChart.getByRole('table',{name:'Exact age counts'});
  await exact.waitFor({state:'visible'});
  const exactCounts=await exact.locator('tbody td:nth-child(2)').allTextContents();
  assert.equal(exactCounts.reduce((n,count)=>n+Number(count),0),130);
  await setupChart.getByText('Exact age counts',{exact:true}).click();
  await page.setViewportSize({width:375,height:760});
  await verifySetupStep('Civilization');
  await verifyAgeChart('#setup-civilization-preview',130);
  const suppliesHelp=help('Food provisions');
  await suppliesHelp.click();
  await bubble().waitFor({state:'visible'});
  assert.match(await bubble().innerText(),/3,600 rations/);
  assert.ok(await bubble().evaluate(el=>{
   const r=el.getBoundingClientRect();
   return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
  }));
  await page.keyboard.press('Escape');
  assert.equal(await bubble().count(),0);
  await verifyAgeChart('#setup-civilization-preview',130);
  assert.ok(await setupChart.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.setViewportSize({width:1140,height:760});
  await page.fill('#start-shelterPercent','75');
  await click('setup-back');
  assert.equal(await page.inputValue('#setup-rule-richness'),'60');
  await click('setup-next');
  assert.equal(await page.inputValue('#start-population'),'130');
  assert.equal(await page.inputValue('#start-shelterPercent'),'75');
  await page.fill('#start-population','120');
  await click('setup-next');
  await ready();
  // Every save message, including errors, leaves the other footer labels in place.
  for(const width of [1910,1140,320]){
   await page.setViewportSize({width,height:760});
   const result=await page.evaluate(()=>{
    const status=document.querySelector('#project-save-state'),prior=status.textContent;
    const boxes=()=>['coordinates','scale','studio-active-tool'].map(id=>{
     const el=document.getElementById(id),rect=el.getBoundingClientRect();
     return [rect.x,rect.width,rect.y,rect.height];
    });
    const original=boxes();
    const stable=['Autosave pending','Saving changes…','All changes saved locally','Changes not saved. Export a backup.'].every(message=>{
     status.textContent=message;
     return JSON.stringify(boxes())===JSON.stringify(original);
    });
    status.textContent=prior;
    return {stable,inside:original.every(([x,w])=>x>=0&&x+w<=innerWidth+1)};
   });
   assert.deepEqual(result,{stable:true,inside:true},'footer layout at '+width+'px');
  }
  await page.setViewportSize({width:1140,height:760});
  assert.equal(await page.isVisible('#founding-guide'),true);
  assert.match(await text('founding-guide'),/Step 5 of 5[\s\S]*Found your nation/i);
  assert.deepEqual(await uncovered(':is(#founding,#founding-guide) :is(input,button):not(.help-tip-trigger)'),[]);
  await help('Find a suitable starting cell').click();
  assert.match(await bubble().innerText(),/can choose a different site/);
  assert.equal(await page.isDisabled('#found'),true);
  await page.keyboard.press('Escape');
  assert.equal(await page.isChecked('#cell-boundaries'),true);
  const globe=page.locator('#globe');
  const fullSize=await globe.evaluate(canvas=>canvas.clientWidth);
  await page.waitForFunction(width=>document.querySelector('#globe').width===width,fullSize);
  await click('zoom-in');
  await page.waitForFunction(width=>document.querySelector('#globe').width<width,fullSize);
  await page.waitForFunction(width=>document.querySelector('#globe').width===width,fullSize);
  await click('reset');
  const catalog=()=>page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   const [record]=await store.listProjects();
   const {edits}=await store.openProject(record.id);
   const eco=edits.generation.rules.ecosystem;
   if(!eco.guarantee||eco.offsets.oak!==1)throw Error('Lost ecosystem settings');
   return edits.planet.hydrology;
  });
  const lakes=await catalog();
  assert.equal(lakes.seed,'Westmark lakes');
  assert.ok(lakes.features.length>0);
  const {x,y,width,height}=await globe.boundingBox();
  const point=lakes.features.map(lake=>project(lake.lon,lake.lat,width,height,DEFAULT_VIEW))
   .find(p=>p&&p.x>40&&p.x<width-100&&p.y>150&&p.y<height-130);
  assert.ok(point,'there is a generated lake visible on the starting globe');
  await page.mouse.move(x+point.x,y+point.y);
  await page.waitForFunction(()=>document.querySelector('#political-tooltip').textContent==='Generated lake');
  await page.mouse.click(x+point.x,y+point.y);
  assert.match(await text('inspect-title'),/Generated lake/);
  assert.match(await text('inspect-data'),/Land coverage[\s\S]*Water coverage/);
  assert.match(await text('site'),/Select dry land/);

  await page.fill('#nation','Sola');
  await page.fill('#capital','Riva');
  assert.equal(await page.isVisible('#planet-open'),false);
  const themeTrigger=page.locator('#atlas-thematic-mode-trigger');
  const themeMenu=page.locator('#atlas-thematic-mode-menu');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await themeTrigger.click();
  const cultures=themeMenu.getByRole('menuitemradio',{name:'Cultures',exact:true});
  assert.equal(await cultures.evaluate(el=>el.tagName),'BUTTON');
  await cultures.hover();
  assert.equal(await cultures.evaluate(el=>getComputedStyle(el,'::before').animationName),'button-hover-light');
  await cultures.click();
  assert.equal(await page.inputValue('#atlas-thematic-mode'),'5');
  assert.equal(await themeTrigger.getAttribute('aria-expanded'),'false');
  await themeTrigger.press('ArrowDown');
  assert.equal(await cultures.getAttribute('aria-checked'),'true');
  assert.equal(await cultures.evaluate(el=>el===document.activeElement),true);
  await cultures.press('Escape');
  assert.equal(await themeMenu.isVisible(),false);
  assert.equal(await themeTrigger.evaluate(el=>el===document.activeElement),true);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#thematic-keys').getByText('Valley kin',{exact:true}).waitFor();
  await page.click('[data-mode="3"]');
  await page.waitForSelector('#resource-filters input',{state:'attached'});
  assert.match(await page.textContent('#resource-imported'),/Moonstone/);
  assert.equal(await page.locator('#resource-filters').getByText('Fish',{exact:true}).count(),0);
  assert.equal(await page.locator('#resource-filters').getByText('Timber',{exact:true}).count(),0);
  await page.fill('#resource-search','salmon');
  assert.equal(await page.locator('#resource-filters').getByText('Salmon',{exact:true}).count(),1);
  await page.fill('#resource-search','');
  if(!await page.isVisible('#resource-search'))await click('studio-resource-toggle');
  await page.fill('#resource-search','oak');
  assert.equal(await page.locator('#resource-filters label').count(),1);
  await page.check('#resource-filters label input');
  await page.waitForSelector('#resource-progress',{state:'hidden'});
  await page.fill('#resource-search','Trees');
  const allTrees=page.locator('#resource-filters summary input');
  await allTrees.check();
  assert.equal(await page.locator('#resource-filters label input:checked').count(),10);
  await allTrees.uncheck();
  assert.equal(await page.locator('#resource-filters label input:checked').count(),0);
  await click('studio-resource-toggle');
  await page.click('[data-mode="0"]');
  await click('close-inspector');
  await click('globe');
  assert.match(await text('site'),/Cell 10 .*2 cells/);
  const cell=page.locator('#inspect-data');
  const geography=cell.locator('.cell-fact-section').filter({has:page.locator('summary strong',{hasText:/^Geography$/})});
  assert.equal(await geography.evaluate(el=>el.open),true);
  await geography.locator('summary').click();
  assert.equal(await geography.getByText('Coordinates',{exact:true}).isVisible(),false);
  await geography.locator('summary').click();
  assert.equal(await geography.getByText('Coordinates',{exact:true}).isVisible(),true);
  const firstCellResource=cell.locator('.cell-resource-row[data-source=generated]').first();
  await firstCellResource.locator('summary').click();
  assert.match(await firstCellResource.innerText(),/Est. remaining[\s\S]*Est. extractable[\s\S]*Modeled capacity/);
  const surveyTheme=await cell.evaluate(el=>{
   const header=el.querySelector('.cell-resource-panel'),kicker=header.querySelector('.cell-resource-kicker');
   const resource=header.querySelector('[data-source=generated] summary > strong');
   const sample=()=>[getComputedStyle(header).borderTopColor,getComputedStyle(kicker).color,getComputedStyle(resource).color];
   const root=document.documentElement.style,original=root.getPropertyValue('--highlight'),before=sample();
   root.setProperty('--highlight','#cf46a8');
   const after=sample();
   root.setProperty('--highlight',original);
   return {before,after};
  });
  for(let i=0;i<2;i++)assert.notEqual(surveyTheme.before[i],surveyTheme.after[i]);
  assert.equal(surveyTheme.before[2],surveyTheme.after[2],'Resource names keep their map colour');
  if(process.env.WORLD_SIM_CELL_SCREENSHOT)await page.locator('#world-inspector').screenshot({path:process.env.WORLD_SIM_CELL_SCREENSHOT});
  await firstCellResource.locator('summary').click();

  await page.locator('[data-mode="3"]').click();
  const filters=page.locator('#resource-filters'), importFilters=page.locator('#resource-imported-filters');
  for(const resource of ['Copper','Iron']){
   await page.fill('#resource-search',resource);
   await filters.getByRole('checkbox',{name:resource,exact:true}).check();
  }
  assert.equal(await filters.getByRole('checkbox',{name:'Iron',exact:true}).isChecked(),true);
  const ironRef=filters.getByRole('button',{name:'Iron',exact:true});
  await ironRef.hover();
  await bubble().waitFor();
  assert.match(await bubble().innerText(),/Iron[\s\S]*metal deposit/);
  if(process.env.WORLD_SIM_RESOURCE_REFERENCE_SCREENSHOT)await page.screenshot({path:process.env.WORLD_SIM_RESOURCE_REFERENCE_SCREENSHOT});
  await ironRef.click();
  await page.getByRole('heading',{name:'Iron',exact:true}).waitFor();
  assert.equal(await filters.locator('input[aria-label="Iron"]').isChecked(),true);
  await click('management-back');
  const sourceCard=cell.locator('.cell-resource-row[data-source=imported]');
  const sourceGroup=cell.locator('.cell-resource-category').filter({has:page.locator('.cell-resource-row[data-source=imported]')});
  if(!await sourceGroup.evaluate(el=>el.open))await sourceGroup.locator(':scope > summary').click();
  await sourceCard.locator('summary').click();
  await sourceCard.getByRole('button',{name:'Show Moonstone on resource map (imported)',exact:true}).click();
  assert.equal(await page.inputValue('#resource-search'),'');
  assert.equal(await filters.locator('label input:checked').count(),0);
  assert.equal(await importFilters.getByRole('checkbox',{name:'Moonstone',exact:true}).isChecked(),true);
  await page.fill('#resource-search','iron');
  await filters.getByRole('checkbox',{name:'Iron',exact:true}).check();
  assert.equal(await filters.getByRole('checkbox',{name:'Iron',exact:true}).isChecked(),true);
  assert.equal(await importFilters.getByRole('checkbox',{name:'Moonstone',exact:true}).isChecked(),true);
  await page.locator('[data-mode="0"]').click();
  await click('found');
  assert.equal(await page.isVisible('#founding-guide'),false);
  const economicMap=page.locator('#economic-map-open');
  await economicMap.click();
  assert.equal(await economicMap.getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#economic-map-enabled').isChecked(),true);
  await page.locator('#economic-map-layer').selectOption('activity');
  await page.waitForFunction(()=>document.querySelector('#economic-map-caption').textContent.includes('Recorded foreign exchanges'));
  assert.equal(await page.locator('#economic-map-good').isVisible(),false);
  assert.equal(await page.locator('[data-mode="0"]').getAttribute('aria-pressed'),'true');
  await page.locator('#economic-map-enabled').uncheck();
  await economicMap.click();
  assert.equal(await page.isVisible('#economic-map-controls'),false);
  assert.equal(await page.isVisible('#economic-map-overlay'),false);
  // Header statistics are player-scoped, hover/focus exposes data, click opens a full breakdown.
  assert.equal(await page.locator('.gamebar .brand,.gamebar #project-save,.gamebar #projects-back,.gamebar #project-backup').count(),0);
  assert.equal(await page.locator('#game-version').textContent(),'ALPHA '+APP_VERSION);
  assert.ok((await page.locator('#game-version').boundingBox()).width>0);
  const identity=await page.evaluate(()=>{
   const planet=document.querySelector('#world-name'),nation=document.querySelector('#nation-summary');
   const p=planet.getBoundingClientRect(),n=nation.getBoundingClientRect(),header=document.querySelector('header.gamebar').getBoundingClientRect();
   return {insideHeader:p.top>=header.top&&n.bottom<=header.bottom,stacked:p.bottom<=n.top&&Math.abs(p.left-n.left)<1,larger:parseFloat(getComputedStyle(nation).fontSize)>parseFloat(getComputedStyle(planet).fontSize),
    planetWhite:getComputedStyle(planet).color==='rgb(255, 255, 255)',nationColor:getComputedStyle(nation).color===getComputedStyle(document.getElementById('nation-title')).borderLeftColor};
  });
  assert.deepEqual(identity,{insideHeader:true,stacked:true,larger:true,planetWhite:true,nationColor:true});
  const populationTab=page.locator('[data-stat=population]'),foodTab=page.locator('[data-stat=food]');
  assert.equal(await populationTab.locator('.gamebar-value').textContent(),'120');
  assert.equal(await foodTab.locator('.gamebar-value').textContent(),'30d');
  assert.equal(await populationTab.locator('.gamebar-icon').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(157, 185, 209)');
  assert.equal(await foodTab.locator('.gamebar-icon').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(184, 208, 155)');
  await populationTab.hover();
  assert.match(await page.locator('#gamebar-tooltip').innerText(),/Total population\s+120[\s\S]*Eligible workers\s+74[\s\S]*Researchers\s+0[\s\S]*Military personnel\s+0/);
  await populationTab.click();
  assert.ok(await page.locator('#population-page').isVisible());
  await foodTab.hover();
  await foodTab.focus();
  assert.match(await page.locator('#gamebar-tooltip').innerText(),/Daily requirements\s+120 rations[\s\S]*Dried apples/);
  await foodTab.press('Enter');
  assert.ok(await page.locator('#food-overview-page').isVisible());
  assert.match(await page.getByRole('table',{name:'Settlement food reserves'}).innerText(),/Riva[\s\S]*30 days/);
  assert.match(await page.getByRole('table',{name:'Food types and output'}).innerText(),/Dried apples/);
  for(const width of [1910,1140,760,320]){
   await page.setViewportSize({width,height:760});
   const bounds=await page.evaluate(()=>{
    const rect=id=>document.getElementById(id).getBoundingClientRect();
    const clock=rect('gamebar-clock'),header=document.querySelector('.gamebar').getBoundingClientRect(),stats=rect('gamebar-stats');
    const controls=['date','pause','speed-trigger'].map(rect);
    return {fits:controls.every(b=>b.left>=0&&b.right<=innerWidth+1&&b.bottom<=header.bottom+1),
     right:clock.right>=header.right-18,statsFit:stats.right<=innerWidth+1,
     overlap:innerWidth>760&&stats.right>clock.left};
   });
   assert.deepEqual(bounds,{fits:true,right:true,statsFit:true,overlap:false},'gamebar at '+width+'px');
  }
  await page.setViewportSize({width:1140,height:760});
  await page.locator('[data-workspace=settings]').click();
  assert.equal(await page.locator('#campaign-actions').isVisible(),true);
  await page.locator('#project-save').click();
  await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='All changes saved locally');
  await page.locator('[data-workspace=economy]').click();
  await page.locator('[data-management-page=stockpile]').click();
  await page.locator('[data-workspace=atlas]').click();
  await page.locator('[data-management-page=overview]').click();

  const overview=page.locator('#capital-summary');
  await overview.getByText('30 days of food on hand',{exact:true}).waitFor();
  assert.equal(await page.isVisible('#capital-outlook-page'),false);
  await overview.getByRole('button',{name:'Open capital outlook'}).click();
  await page.locator('#capital-outlook-page').waitFor();
  const outlook=page.locator('#capital-outlook');
  await outlook.getByText('30 days of food on hand',{exact:true}).waitFor();
  assert.equal(await outlook.locator('.settlement-outlook-metric').filter({hasText:'Next expected delivery'}).locator('dd').textContent(),'None underway');
  assert.equal(await outlook.locator('.settlement-outlook-priorities').evaluate(n=>n.nextElementSibling.classList.contains('growth-headroom')),true);
  const headroom=outlook.locator('.growth-headroom');
  await headroom.getByRole('heading',{name:'Growth & headroom'}).waitFor();
  assert.match(await headroom.innerText(),/completed places · [0-9]+ residents without shelter/);
  assert.match(await headroom.innerText(),/Headroom not confirmed[\s\S]*No local food deliveries recorded yet/);
  assert.match(await headroom.innerText(),/120 residents · [0-9]+ eligible workers/);
  const foodPlan=outlook.locator('.provisioning-plan');
  await foodPlan.getByRole('heading',{name:'Food plan'}).waitFor();
  assert.match(await foodPlan.innerText(),/Sustained worksite supply[\s\S]*0 rations\/day[\s\S]*Next food at town[\s\S]*No arrival forecast/);
  const sourceList=await page.evaluate(async()=>{
   const {provisioningCard}=await import('/src/game-ui/provisioning-outlook.js');
   const {summarizeProvisioning}=await import('/src/simulation/provisioning.js');
   let inspected;
   const card=provisioningCard(action=>{inspected=action;});
   document.querySelector('#capital-outlook').append(card.root);
   const sites=['Alder','Berries','Creek','Deer'].map((name,i)=>({
    site:{id:'site-'+i,name},workers:2,forecast:{settled:2,firstDeliveryDays:i+1}
   }));
   const make=(rations)=>summarizeProvisioning({demand:10,rations},sites);
   card.update(make(70));
   const shown=()=>card.root.querySelectorAll('.provisioning-source').length;
   const initial=shown();
   const more=card.root.querySelector('.provisioning-source-controls button');
   more.click();
   const open=shown();
   const target=card.root.querySelector('[data-food-source="site-3"] button');
   target.focus();
   card.update(make(60));
   const keepFocus=document.activeElement===target;
   const stillOpen=shown();
   target.click();
   card.root.remove();
   return {initial,open,keepFocus,stillOpen,inspected};
  });
  assert.deepEqual(sourceList,{initial:3,open:4,keepFocus:true,stillOpen:4,inspected:{type:'site',id:'site-3'}});
  const guide=outlook.locator('.settlement-outlook-guide');
  await guide.getByText('Find a reliable food source',{exact:true}).first().waitFor();
  await outlook.getByRole('button',{name:'Hide First Settlement guide'}).press('Enter');
  await guide.waitFor({state:'hidden'});
  await outlook.getByRole('button',{name:'Show First Settlement guide'}).press('Enter');
  await guide.waitFor({state:'visible'});
  await guide.getByRole('button',{name:'Open construction'}).press('Enter');
  await page.locator('#development-page:not([hidden])').waitFor();
  await page.locator('[data-workspace="atlas"]').click();
  await page.getByRole('button',{name:'Overview',exact:true}).click();

  assert.equal(await text('mode-label'),'SATELLITE');
  assert.equal(await page.isChecked('#cell-boundaries'),false);
  await page.selectOption('#atlas-thematic-mode','4',{force:true});
  await click('capital-focus');
  assert.match(await text('entity-content'),/Sola[\s\S]*120[\s\S]*Overcrowded/);
  await click('entity-population-tab');
  await verifyAgeChart('#entity-content',120);
  await click('entity-storage-tab');
  assert.match(await text('entity-content'),/Available[\s\S]*Reserved/);
  const ledger=page.locator('#entity-content .stock-ledger');
  assert.match(await ledger.innerText(),/Days of food[\s\S]*30 days[\s\S]*Yesterday’s deliveries[\s\S]*Yesterday’s meals/);
  assert.match(await ledger.innerText(),/Storage capacity[\s\S]*Stock on hand/);
  assert.equal(await ledger.getByRole('meter').count(),2);
  const foodLink=ledger.getByRole('button',{name:'Dried apples',exact:true});
  assert.equal(await foodLink.evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
  await foodLink.scrollIntoViewIfNeeded();
  await page.mouse.move(0,0);
  await foodLink.locator('.catalogue-term').hover();
  await bubble().waitFor({timeout:8000});
  assert.match(await bubble().innerText(),/Dried apples[\s\S]*12 rations[\s\S]*Open in World Catalogue/);
  assert.equal(await foodLink.locator('.catalogue-term').evaluate(el=>getComputedStyle(el).textDecorationStyle),'dotted');
  assert.equal(await page.locator('#catalogue-page').isVisible(),false);
  if(process.env.WORLD_SIM_REFERENCE_SCREENSHOT)await page.screenshot({path:process.env.WORLD_SIM_REFERENCE_SCREENSHOT});
  await page.keyboard.press('Escape');
  await bubble().waitFor({state:'hidden'});
  await page.mouse.move(0,0);
  // Keyboard access uses the same canonical entry as the pointer preview.
  await foodLink.press('Space');
  await page.getByRole('heading',{name:'Dried apples',exact:true}).waitFor();
  await bubble().waitFor({state:'hidden'});
  assert.equal(await page.locator('#entity-storage-tab').getAttribute('aria-selected'),'true');

  const inventorySearch=ledger.getByRole('searchbox',{name:'Search goods'});
  await inventorySearch.fill('stone');
  assert.equal(await ledger.getByRole('table').locator('tbody tr').count(),1);
  assert.match(await ledger.getByRole('table').innerText(),/Stone/);
  await inventorySearch.fill('nothing-matches');
  assert.match(await ledger.innerText(),/No goods match these filters/);
  await inventorySearch.clear();
  assert.equal(await ledger.getByRole('table').locator('tbody tr').count(),5);
  assert.equal(await ledger.getByRole('table').getByText('Wood',{exact:true}).count(),0);
  assert.equal(await ledger.getByRole('table').getByRole('button',{name:'pine logs',exact:true}).count(),1);
  assert.equal(await ledger.getByRole('table').getByRole('button',{name:'pine billets',exact:true}).count(),1);
  const inventoryFrame=page.locator('#entity-content .content-icon--item').first();
  await inventoryFrame.waitFor();
  assert.ok(await inventoryFrame.evaluate(icon=>{
   const frame=icon.getBoundingClientRect(),cell=icon.closest('td').getBoundingClientRect();
   return Math.abs(frame.top+frame.height/2-cell.top-cell.height/2)<1;
  }));
  assert.ok(await inventoryFrame.evaluate(icon=>{
   const frame=icon.getBoundingClientRect(),row=icon.closest('tr').getBoundingClientRect();
   return getComputedStyle(icon).direction==='rtl'?row.right-frame.right>=8:frame.left-row.left>=8;
  }), 'Item frame should be inset from the outer edge of the row');
  assert.match(await inventoryFrame.evaluate(el=>getComputedStyle(el).backgroundImage),/item-frame\.png/);
  assert.ok(await inventoryFrame.evaluate(async el=>{
   const url=getComputedStyle(el).backgroundImage.match(/^url\("(.+)"\)$/)?.[1];
   if(!url)return false;
   const image=new Image();
   image.src=url;
   await image.decode();
   return image.naturalWidth===32&&image.naturalHeight===32;
  }));
  await click('entity-overview-tab');
  await page.getByRole('button',{name:'Sola',exact:true}).first().click();
  assert.match(await text('entity-content'),/Rural population\s+0/);
  await click('entity-resources-tab');
  const survey=page.getByRole('region',{name:'Resource survey'});
  await survey.waitFor();
  assert.match(await survey.innerText(),/not stockpile goods/i);
  const categories=survey.locator('.survey-category>summary>strong');
  const labels=await categories.allTextContents();
  assert.ok(labels.length>1);
  assert.deepEqual(labels,[...labels].sort((a,b)=>a.localeCompare(b)));
  const firstCategory=survey.locator('.survey-category').first();
  const categoryToggle=firstCategory.locator(':scope > summary');
  const firstResource=firstCategory.locator('.survey-resource').first();
  await firstResource.waitFor();
  assert.equal(await firstResource.locator('.survey-resource-icon.content-icon--item').count(),1);
  assert.equal(await firstResource.evaluate(el=>getComputedStyle(el).borderRadius),'0px');
  await categoryToggle.click();
  assert.equal(await firstResource.isVisible(),false);
  await categoryToggle.click();
  assert.equal(await firstResource.isVisible(),true);
  const firstDetail=survey.locator('.survey-resource').first();
  if(!await firstDetail.evaluate(el=>el.open))await firstDetail.locator('summary').click();
  const shown=(await firstDetail.locator('.survey-resource-title strong').innerText()).trim();
  await firstDetail.getByRole('button',{name:/Show on map/}).click();
  assert.equal(await filters.locator('label input:checked').count(),1);
  assert.equal(await filters.getByRole('checkbox',{name:shown,exact:true}).isChecked(),true);
  assert.equal(await importFilters.locator('label input:checked').count(),0);
  await survey.getByRole('button',{name:'Capital waters'}).click();
  assert.match(await survey.innerText(),/within [\d,.]+ km of the capital/i);
  await survey.getByRole('button',{name:'Map sources'}).click();
  await survey.getByRole('searchbox').fill('Moon');
  assert.match(await survey.innerText(),/Moonstone/);
  await survey.locator('summary').filter({hasText:'Moonstone'}).click();
  await survey.getByRole('button',{name:'Moonstone · 1 site · Show on map'}).click();
  assert.equal(await text('mode-label'),'RESOURCES');
  await page.locator('[data-mode="0"]').click();
  await click('entity-close');
  await page.click('[data-workspace=population]');
  assert.match(await page.locator('#workforce-stats').innerText(),/120[\s\S]*74/);
  await page.getByRole('button',{name:'Demographics',exact:true}).click();
  await verifyAgeChart('#demographics-page',120);
  await page.getByRole('button',{name:'Workforce',exact:true}).click();
  await page.keyboard.press('Control+k');
  await page.fill('#global-search-query','Riva');
  await page.keyboard.press('Enter');
  assert.equal(await text('entity-name'),'Riva');
  assert.equal(await page.locator('#population-page').isVisible(),true);
  await click('entity-population-tab');
  await verifyAgeChart('#entity-content',120);
  await click('entity-overview-tab');
  await click('entity-pin');
  const viewport=await globe.boundingBox();
  const management=await page.locator('#map-chrome').boundingBox();
  const center={x:management.x+management.width/2,y:viewport.y+viewport.height/2};
  await page.mouse.click(center.x,center.y);
  assert.equal(await text('entity-name'),'Riva');
  await click('entity-pin');
  await click('entity-close');
  const clearMap=await page.locator('#map-chrome').boundingBox();
  await page.mouse.click(clearMap.x+clearMap.width/2,viewport.y+viewport.height/2,{button:'right'});
  assert.equal(await page.locator('#globe-context-menu').isVisible(),true);
  await page.locator('[data-action=measure]').click();
  assert.match(await text('measure-result'),/1 points/);
  await click('measure-close');
  await page.keyboard.press('Control+k');
  await page.fill('#global-search-query','opacity');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#appearance-page').isVisible(),true);
  const subnav=await page.locator('#management-navigation').boundingBox();
  const body=await page.locator('.management-panel').boundingBox();
  const rail=await page.locator('.rail').boundingBox();
  assert.ok(subnav.x>=rail.x+rail.width-1 && body.x>=subnav.x+subnav.width-1);
  assert.equal(subnav.y,body.y);
  await page.getByRole('button',{name:'Graphics',exact:true}).click();
  assert.ok(await page.locator('#graphics-page').isVisible());
  const graphicsWidth=(await page.locator('#management-content').boundingBox()).width;
  const branch=page.locator('#management-pages > li').filter({has:page.getByRole('button',{name:'Graphics',exact:true})});
  await branch.locator('ul').getByRole('button',{name:'Environment',exact:true}).click();
  assert.ok(await page.locator('#environment-page').isVisible());
  assert.notEqual((await page.locator('#management-content').boundingBox()).width,graphicsWidth);
  const resize=page.locator('#studio-sidebar-resize');
  await resize.press('ArrowRight');
  const resized=(await page.locator('#management-content').boundingBox()).width;
  await click('management-back');
  assert.ok(await page.locator('#graphics-page').isVisible());
  await branch.getByRole('button',{name:'Environment',exact:true}).click();
  assert.equal((await page.locator('#management-content').boundingBox()).width,resized);
  const title=page.locator('.studio-side-header');
  const toolbar=page.locator('#studio-mapbar');
  const contents=page.locator('#management-content');
  const initialTitle=await title.boundingBox();
  const initialToolbar=await toolbar.boundingBox();
  await resize.press('End');
  const expandedBody=await contents.boundingBox();
  const fixedToolbar=await toolbar.boundingBox();
  assert.deepEqual(await title.boundingBox(),initialTitle);
  assert.deepEqual(fixedToolbar,initialToolbar);
  assert.ok(expandedBody.width>resized && expandedBody.x+expandedBody.width>fixedToolbar.x);
  assert.ok(expandedBody.y>=fixedToolbar.y+fixedToolbar.height);
  assert.ok(await contents.evaluate(el=>getComputedStyle(el.querySelector('#environment-page label')).fontSize==='12px'));
  await click('show-layers');
  const layers=page.locator('#studio-layers');
  assert.ok(await layers.isVisible());
  assert.equal(await layers.evaluate(el=>getComputedStyle(el).animationName),'none','reduced motion shows an owned menu immediately');
  await click('show-layers');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await click('show-layers');
  assert.equal(await layers.evaluate(el=>getComputedStyle(el).animationName),'dropdown-reveal');
  const clouds=page.locator('#clouds'),cloudLabel=layers.locator('label').filter({has:clouds});
  const cloudState=await clouds.isChecked();
  await cloudLabel.click();
  assert.equal(await clouds.isChecked(),!cloudState);
  assert.equal(await cloudLabel.locator('.switch').evaluate(el=>getComputedStyle(el,'::after').transitionDuration),'0.13s, 0.13s');
  await cloudLabel.click();
  assert.equal(await clouds.isChecked(),cloudState);
  await click('show-layers');
  await page.getByRole('button',{name:'Appearance',exact:true}).click();
  const blurSlider=page.locator('#ui-blur'),badge=page.locator('.range-value-badge');
  const geometry=await blurSlider.boundingBox();
  const sliderY=geometry.y+geometry.height/2;
  const originalBlur=await blurSlider.inputValue();
  await page.mouse.move(geometry.x+geometry.width*.25,sliderY);
  await page.mouse.down();
  await page.mouse.move(geometry.x+geometry.width*.75,sliderY,{steps:4});
  assert.ok(Number(await blurSlider.inputValue())>Number(originalBlur));
  assert.equal(await badge.textContent(),(await blurSlider.inputValue())+' px');
  assert.equal(await badge.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  assert.equal(await badge.isVisible(),true);
  await page.mouse.up();
  assert.equal(await badge.isVisible(),false);
  await blurSlider.press('End');
  assert.equal(await blurSlider.inputValue(),'16');
  assert.equal(await badge.textContent(),'16 px');
  await blurSlider.fill(originalBlur);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('#environment-page').isVisible(),false);
  await page.click('[data-workspace=territory]');
  await page.getByRole('button',{name:'World data',exact:true}).click();
  await page.click('[data-workspace=atlas]');
  await page.click('[data-workspace=territory]');
  assert.equal(await page.locator('#source-page').isVisible(),true);
  await page.selectOption("#atlas-thematic-mode","7",{force:true});
  await page.waitForFunction(()=>document.querySelector("#thematic-status").textContent==="");
  await page.selectOption("#atlas-thematic-mode","4",{force:true});
  // Pacing is a player preference, not a change to the simulated calendar.
  const pacing=page.locator('#simulation-day-duration');
  const gameplay=async()=>{
   await page.click('[data-workspace=settings]');
   await page.getByRole('button',{name:'Gameplay',exact:true}).click();
  };
  const clockBoxes=()=>page.evaluate(()=>['date','pause','speed-trigger'].map(id=>{
   const {x,y,width,height}=document.getElementById(id).getBoundingClientRect();
   return [x,y,width,height];
  }));
  await gameplay();
  assert.equal(await pacing.inputValue(),'');
  const defaultPacing=await text('simulation-pacing-current');
  assert.match(defaultPacing,/1 s\/day at 1×/);
  const initialClock=await clockBoxes();
  await pacing.selectOption('2000');
  assert.match(await text('simulation-pacing-current'),/2 s\/day at 1×/);
  assert.deepEqual(await clockBoxes(),initialClock,'Changing pacing must not move the header clock');
  await pacing.selectOption('5000');
  assert.match(await text('simulation-pacing-current'),/5 s\/day at 1×/);
  await pacing.selectOption('');
  assert.equal(await text('simulation-pacing-current'),defaultPacing);
  await page.getByRole('button',{name:'Appearance',exact:true}).click();
  await page.click('[data-workspace=territory]');
  await page.locator('#speed-trigger').click();
  await page.locator('#speed-menu').getByRole('menuitemradio',{name:'10×',exact:true}).click();
  assert.equal(await page.inputValue('#speed'),'10');
  assert.equal(await page.locator('#speed-menu').isVisible(),false);
  // Stop on the first date change. A software renderer can take an entire
  // food reserve to schedule a second Playwright pointer click at 10×.
  await page.evaluate(()=>{
   const date=document.querySelector('#date'),pause=document.querySelector('#pause');
   const observer=new MutationObserver(()=>{
    if(date.textContent.startsWith('Day 1 ·'))return;
    observer.disconnect();
    if(pause.textContent==='Pause')pause.click();
   });
   observer.observe(date,{childList:true});
  });
  await click('pause');
  await page.waitForFunction(()=>!document.querySelector('#date').textContent.startsWith('Day 1 ·'));
  const date=await text('date');
  await verify(date);
  await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='All changes saved locally');
  const savedDay=await page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   const [project]=await store.listProjects();
   return (await store.openProject(project.id)).edits.simulation.day;
  });
  const [,savedDateDay,savedDateMonth,savedDateYear]=date.match(/^Day (\d+) · Month (\d+) · Year (\d+)$/).map(Number);
  assert.equal(savedDay,savedDateDay-1+(savedDateMonth-1)*30+(savedDateYear-1)*360,'pausing saves the current campaign');

  await gameplay();
  await pacing.selectOption('2000');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('world-sim-day-pacing')).millisecondsPerDay),2000);
  await page.getByRole('button',{name:'Appearance',exact:true}).click();
  const surface=selector=>page.locator(selector).evaluate(el=>{
   const style=getComputedStyle(el);
   return [style.backgroundColor,style.backdropFilter];
  });
  const managementSurfaces=['#management-content','#management-navigation','.studio-side-header'];
  await page.fill('#ui-blur','0');
  for(const selector of managementSurfaces)assert.equal((await surface(selector))[1],'none');
  await click("appearance-reset");
  assert.equal(await page.inputValue("#ui-transparency"),"12");
  await page.fill('#ui-transparency','30');
  await page.fill('#ui-blur','8');
  await page.mouse.move(0,0);
  const selectedBefore=await surface("[data-workspace=settings]");
  await page.fill('#ui-highlight','#bb7030');
  assert.notDeepEqual(await surface("[data-workspace=settings]"),selectedBefore);
  const themed=await page.evaluate(async()=>{
   const {dataChart}=await import('../src/game-ui/chart.js');
   const host=document.createElement('div');
   host.style.width='211px';
   const plot=dataChart({title:'School enrolment',kind:'line',xLabel:'Month',
    points:[{label:'January',value:7},{label:'February',value:null},{label:'March',value:9},{label:'April',value:12}]});
   host.append(plot);
   document.body.append(host);
   const sample=()=>getComputedStyle(plot.querySelector('path')).stroke;
   const before=sample();
   const input=document.querySelector('#ui-highlight'),original=input.value;
   input.value='#4276e4';input.dispatchEvent(new Event('input',{bubbles:true}));
   const after=sample();
   input.value=original;input.dispatchEvent(new Event('input',{bubbles:true}));
   const path=plot.querySelector('path').getAttribute('d');
   host.remove();
   return {before,after,path};
  });
  assert.equal((themed.path.match(/M/g)??[]).length,2,'Missing data breaks rather than bridges a trend');
  assert.notEqual(themed.before,themed.after,'Chart marks use the chosen highlight');

  for(const selector of managementSurfaces){
   const [background,blur]=await surface(selector);
   assert.equal(blur,'blur(8px)');
   assert.match(background,/0\.835/);
  }
  assert.match((await surface('#studio-mapbar'))[0],/0\.7/);
  await page.fill('#ui-transparency','90');
  for(const selector of managementSurfaces)assert.match((await surface(selector))[0],/0\.505/);
  assert.match((await surface('#world-inspector'))[0],/0\.505/);
  assert.match((await surface('#studio-mapbar'))[0],/0\.1/);
  await page.fill('#ui-transparency','30');
  assert.equal(await page.locator('#management-content').evaluate(el=>getComputedStyle(el).scrollbarWidth),'thin');
  const leftDock=await page.locator('#sidebar').boundingBox();
  const map=await globe.boundingBox();
  const chrome=await page.locator('#map-chrome').boundingBox();
  assert.ok(map.x < chrome.x && map.x <= leftDock.x);
  const iconOffsets=await page.locator('.rail-btn').evaluateAll(buttons=>buttons.map(button=>{
   const icon=button.firstElementChild.getBoundingClientRect();
   const label=button.lastElementChild.getBoundingClientRect();
   return Math.abs(icon.left+icon.width/2-label.left-label.width/2);
  }));
  assert.ok(iconOffsets.every(offset=>offset<1));
  for(const selector of ['#atlas-app .top','#atlas-app .rail','#atlas-app footer'])
   assert.match((await surface(selector))[0],/0\.97/);
  const utilities=page.locator('#utility-navigation > button');
  assert.deepEqual(await utilities.allTextContents(),['Catalogue','Search','Settings']);
  assert.equal(await page.locator('.rail #help').count(),0);
  const departments=page.locator('#department-navigation > button');
  assert.deepEqual(await departments.allTextContents(),[
   'Nation','Population','Government','Economy','Logistics','Commerce','Territory','Build','Research','Diplomacy','Military','Chronicle'
  ]);
  for(const [workspace,panel] of [['government','council'],['trade','trade-markets'],['diplomacy','relations'],['military','forces']]){
   await page.locator('[data-workspace='+workspace+']').click();
   await page.locator('#'+panel+'-page h2').waitFor();
   if(panel==='trade-markets'){
    const nav=page.locator('#management-pages');
    for(const label of ['Markets','Opportunities','Barter','Contracts','Caravans','Dependencies','History'])assert.equal(await nav.getByRole('button',{name:label,exact:true}).isVisible(),true);
    await nav.getByRole('button',{name:'Barter',exact:true}).click();
    await page.locator('#barter-page h2').waitFor();
   }
   if(panel==='council'){
    const nav=page.locator('#management-pages'),policies=page.locator('#policies-page');
    await page.getByRole('button',{name:'Review national development'}).click();
    const institutions=page.locator('#government-institutions-page'),development=page.locator('#government-development-page');
    await development.getByRole('heading',{name:'Development',exact:true}).waitFor();
    await development.getByRole('heading',{name:'Tribe',exact:true}).waitFor();
    assert.equal(await development.locator('.civic-stage-point[aria-current=step]').count(),1);
    if(process.env.WORLDSIM_GOVERNMENT_SCREENSHOT)await page.screenshot({path:process.env.WORLDSIM_GOVERNMENT_SCREENSHOT});
    await nav.getByRole('button',{name:'Institutions',exact:true}).click();
    await institutions.getByRole('heading',{name:'Institutions',exact:true}).waitFor();
    assert.match(await institutions.innerText(),/Public Works Office[\s\S]*36 labour-hours/);
    assert.equal(await institutions.getByRole('button',{name:'Place Public Works Office',exact:true}).count(),0);
    const governing=page.getByRole('button',{name:'Government · Tribe',exact:true});
    await governing.focus();
    await page.locator('#gamebar-tooltip[data-kind=government]:visible').getByRole('button',{name:'Civilization stage',exact:true}).waitFor();
    await page.locator('#gamebar-tooltip[data-kind=government]:visible').getByText('Tribe',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await governing.click();
    await page.locator('#council-page:visible h2').waitFor();

    await page.evaluate(()=>{
     const animate=Element.prototype.animate;
     window.workspaceReveals=[];
     window.restoreWorkspaceAnimate=()=>{Element.prototype.animate=animate;};
     Element.prototype.animate=function(frames,options){
      const animation=animate.call(this,frames,options);
      queueMicrotask(()=>{if(animation.id==='workspace-reveal')window.workspaceReveals.push(this.id);});
      return animation;
     };
    });
    await nav.getByRole('button',{name:'Policies',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>window.workspaceReveals),[],'reduced motion suppresses the reveal');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await nav.getByRole('button',{name:'Council',exact:true}).click();
    await nav.getByRole('button',{name:'Policies',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>window.workspaceReveals),['council-page','policies-page']);
    await nav.getByRole('button',{name:'Policies',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>window.workspaceReveals),['council-page','policies-page'],'reselecting the active page does not replay motion');
    await page.evaluate(()=>window.restoreWorkspaceAnimate());
    await page.emulateMedia({reducedMotion:'reduce'});
    const policy=policies.locator('.civic-card').filter({has:page.getByRole('heading',{name:'Frontier mandate',exact:true})});
    await policy.getByRole('button',{name:'Adopt Frontier mandate',exact:true}).click();
    await policy.getByText('Active',{exact:true}).waitFor();
    await policy.getByRole('button',{name:'Revoke Frontier mandate',exact:true}).click();
    await policy.getByText('Inactive',{exact:true}).waitFor();
    await nav.getByRole('button',{name:'Settlements',exact:true}).click();
    await page.locator('#civic-settlements-page').getByRole('heading',{name:'Settlements',exact:true}).waitFor();
    await click('management-back');
    await policies.getByRole('heading',{name:'Policies',exact:true}).waitFor();
   }
  }
  await page.locator('[data-workspace=research]').click();
  assert.equal(await page.locator('#research-page').isVisible(),true);
  await page.locator('[data-workspace=logistics]').click();
  assert.equal(await page.locator('#logistics-page').isVisible(),true);
  await page.getByRole('button',{name:'Open Caravans',exact:true}).click();
  await page.locator('#caravans-page').getByRole('heading',{name:'Caravans',exact:true}).waitFor();
  await click('management-back');
  await page.locator('#logistics-page').waitFor({state:'visible'});
  await page.setViewportSize({width:1140,height:420});
  const railList=page.locator('#department-navigation');
  const clippedLabels=()=>railList.evaluate(list=>[...list.querySelectorAll('button small')].flatMap(label=>{
   const button=label.parentElement.getBoundingClientRect();
   const range=document.createRange();
   range.selectNodeContents(label);
   const {left,right}=range.getBoundingClientRect();
   const scrollLeft=list.getBoundingClientRect().left+list.clientLeft;
   const margin=Math.min(left-Math.max(button.left,scrollLeft),Math.min(button.right,scrollLeft+list.clientWidth)-right);
   return margin>=0.5?[]:[{label:label.textContent,margin,font:getComputedStyle(label).font,buttonWidth:button.width}];
  }));
  assert.deepEqual(await clippedLabels(),[],'Long labels must fit even when the vertical scrollbar is shown');
  const scrolls=await railList.evaluate(el=>el.scrollHeight>el.clientHeight);
  assert.equal(scrolls,true);
  assert.equal(await railList.evaluate(el=>getComputedStyle(el,'::-webkit-scrollbar').width),'4px');
  await railList.evaluate(el=>{el.scrollTop=0;});
  await railList.hover();
  await page.mouse.wheel(0,150);
  await page.waitForFunction(()=>document.querySelector('#department-navigation').scrollTop>0);
  const chronicle=page.locator('[data-workspace=history]');
  await chronicle.focus();
  assert.equal(await chronicle.evaluate(el=>document.activeElement===el),true);
  for(const control of await utilities.all()){
   const box=await control.boundingBox();
   assert.ok(box.y>=0&&box.y+box.height<=420);
  }
  await page.setViewportSize({width:700,height:500});
  assert.deepEqual(await clippedLabels(),[],'Long labels must fit the compact vertical rail');
  await page.locator('[data-workspace=population]').click();
  const [compactRail,compactPanel]=await Promise.all([page.locator('.rail').boundingBox(),page.locator('#sidebar').boundingBox()]);
  assert.ok(Math.abs(compactPanel.x-compactRail.x-compactRail.width)<1,'The compact panel starts after the rail');
  await page.setViewportSize({width:1140,height:760});
  const railAssets=()=>page.locator('.rail-icon').evaluateAll(nodes=>Promise.all(nodes.map(async glyph=>{
   const mask=getComputedStyle(glyph).maskImage;
   const url=mask.match(/url\("(.+)"\)/)?.[1];
   if(!url)return false;
   const result=await fetch(url);
   return result.ok&&result.headers.get('content-type')?.includes('image/svg+xml');
  })));
  assert.deepEqual(await railAssets(),Array(15).fill(true));
  await click('global-search-open');
  assert.equal(await page.locator('#global-search-query').evaluate(el=>document.activeElement===el),true);
  await page.keyboard.press('Escape');
  await page.locator('#utility-navigation [data-workspace=catalogue]').click();
  assert.equal(await page.locator('#catalogue-page').isVisible(),true);
  const activeGlyph=page.locator('[data-workspace=catalogue] .rail-icon');
  assert.ok(await activeGlyph.evaluate(el=>{
   const current=getComputedStyle(el).backgroundColor;
   const root=document.documentElement.style;
   const original=root.getPropertyValue('--highlight');
   root.setProperty('--highlight','#4477bb');
   const changed=getComputedStyle(el).backgroundColor!==current;
   if(original)root.setProperty('--highlight',original);
   else root.removeProperty('--highlight');
   return changed;
  }), 'The active glyph follows the player highlight');
  await page.setViewportSize({width:320,height:820});
  await page.waitForFunction(()=>{
   const last=document.querySelector('#utility-navigation [data-workspace=settings]').getBoundingClientRect();
   return last.width>0&&last.right<=innerWidth;
  });
  assert.ok(await page.locator('#department-navigation').evaluate(el=>el.scrollWidth>el.clientWidth));
  for(const control of await utilities.all()){
   const box=await control.boundingBox();
   assert.ok(box.x>=0&&box.x+box.width<=320);
  }
  await page.locator('#utility-navigation [data-workspace=catalogue]').click();
  assert.equal(await page.locator('#catalogue-page').isVisible(),true);
  await page.setViewportSize({width:1140,height:760});
  await page.click('[data-workspace=territory]');
  await click('show-layers');
  await page.locator('#map-overlay-opacity').fill('65');
  await page.locator('#geographic-worksites').uncheck();
  await click('show-layers');
  await campaignAction(page,'project-save');
  const download=page.waitForEvent('download');
  await campaignAction(page,'project-backup');
  const archive=await readFile(await (await download).path());
  await page.locator('[data-workspace=territory]').click();
  await page.locator('[data-management-page=source]').click();
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector('#project-library[aria-busy=false]');
  assert.equal(await page.inputValue('#ui-highlight'),'#bb7030');
  assert.equal(await page.inputValue('#ui-blur'),'8');
  assert.equal(await page.inputValue('#ui-transparency'),'30');
  // Exercise the real saved-game path offline, including a painted loader
  // before IndexedDB reads and renderer stages rather than a fake timer.
  await page.evaluate(()=>{
   const overlay=document.querySelector('#campaign-loading');
   const detail=document.querySelector('#campaign-loading-detail');
   window.restoreLoading={stages:[],painted:false,blocked:false};
   const observer=new MutationObserver(()=>{
    if(overlay.hidden)return;
    window.restoreLoading.stages.push(detail.textContent);
    window.restoreLoading.blocked=document.querySelector('#project-launcher').inert;
    requestAnimationFrame(()=>{if(!overlay.hidden)window.restoreLoading.painted=true;});
   });
   observer.observe(overlay,{attributes:true,attributeFilter:['hidden']});
   observer.observe(detail,{childList:true,subtree:true,characterData:true});
  });
  await page.getByRole('button',{name:'Open',exact:true}).first().click();
  await ready();
  await page.waitForSelector('#campaign-loading',{state:'hidden'});
  const restoreLoading=await page.evaluate(()=>window.restoreLoading);
  assert.ok(restoreLoading.painted,'Saved campaign loader paints before restoration completes');
  assert.ok(restoreLoading.blocked,'Library controls are blocked while opening');
  assert.ok(restoreLoading.stages.includes('Reading saved campaign…'));
  assert.ok(restoreLoading.stages.includes('Drawing the globe…'));
  assert.equal(await page.locator('#project-launcher').evaluate(el=>el.inert),false);
  assert.equal(await page.locator('#source-page').isVisible(),true);
  assert.deepEqual(await railAssets(),Array(15).fill(true));
  await verify(date);
  assert.deepEqual(await catalog(),lakes);
  assert.equal(await page.inputValue('#map-overlay-opacity'),'65');
  assert.equal(await page.isChecked('#geographic-worksites'),false);
  await gameplay();
  assert.equal(await pacing.inputValue(),'2000','Pacing persists across an offline reload');
  assert.match(await text('simulation-pacing-current'),/2 s\/day at 1×/);
  await page.context().setOffline(false);
  await campaignAction(page,'projects-back');
  await page.waitForSelector('#project-launcher:not([hidden]) #project-library[aria-busy=false]');
  await page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   const [original]=await store.listProjects();
   await store.createCheckpoint(original.id,'Dawn');
   const point=(await store.listCheckpoints(original.id)).find(c=>c.name==='Dawn');
   const copy=await store.duplicateProject(original.id,'Checkpoint test',point.id);
   const before=await store.openProject(original.id),after=await store.openProject(copy.id);
   if(before.edits.planet.placement?.scale!==.5||JSON.stringify(before.edits.planet)!==JSON.stringify(after.edits.planet)||
      JSON.stringify(before.edits.simulation)!==JSON.stringify(after.edits.simulation)||
      before.foundation.id!==after.foundation.id)throw Error('Checkpoint copy lost state.');
   await store.deleteProject(copy.id);
  });
  await page.setInputFiles('#world-archive-file',{name:'copy.world',mimeType:'application/zip',buffer:archive});
  await verify(date);
  assert.deepEqual(await catalog(),lakes);
  assert.equal(await page.inputValue('#map-overlay-opacity'),'65');
  assert.equal(await page.isChecked('#geographic-worksites'),false);
  await gameplay();
  assert.equal(await pacing.inputValue(),'2000','Archive import keeps the player preference');
  await pacing.selectOption('');
  assert.match(await text('simulation-pacing-current'),/1 s\/day at 1×/);
  const archiveVersions=await page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   return (await store.listProjects()).map(project=>project.simulationVersion);
  });
  assert.deepEqual(archiveVersions,[SIMULATION_VERSION,SIMULATION_VERSION]);
  await page.locator('#speed').evaluate(control=>{control.value='10';control.dispatchEvent(new Event('change'));});
  // One delayed timer callback must not synchronously consume the entire
  // elapsed-time backlog. Pause must discard unsubmitted whole-day debt.
  const campaignDay=async()=>{
   const [,day,month,year]=(await text('date')).match(/^Day (\d+) · Month (\d+) · Year (\d+)$/).map(Number);
   return day-1+(month-1)*30+(year-1)*360;
  };
  assert.equal(await text('pause'),'Resume');
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(()=>Date.now()+4000));
  try{
   const before=await campaignDay();
   await page.locator('#pause').evaluate(button=>button.click());
   await page.clock.fastForward(1000);
   assert.equal(await campaignDay(),before+1,'One delayed 10× callback commits at most one day');
   await page.locator('#pause').evaluate(button=>button.click());
   assert.equal(await campaignDay(),before+1,'Pause does not advance accumulated wall-time debt');
   await page.clock.fastForward(1000);
   assert.equal(await campaignDay(),before+1,'Paused campaign does not continue catching up');
   await page.locator('#pause').evaluate(button=>button.click());
   await page.clock.runFor(100);
   assert.equal(await campaignDay(),before+2,'Resume advances exactly one newly due day at 10×');
   await page.locator('#pause').evaluate(button=>button.click());
   assert.equal(await campaignDay(),before+2);
  }finally{await page.clock.resume();}
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#pause'),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log('Campaign import, founding, inspection, clock, offline reload, archive and narrow layout passed.');
 }catch(error){
  console.error(errors,await page.innerText('body'));
  throw error;
 }finally{await page.close();}
}

if(import.meta.main){
 const {chromium}=createRequire(import.meta.url)('playwright');
 const browser=await chromium.launch({executablePath:process.env.WORLDBUILDER_CHROMIUM??'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 try{await checkCampaign(browser,process.env.WORLDBUILDER_TEST_URL??'http://localhost:8080');}
 finally{await browser.close();}
}
