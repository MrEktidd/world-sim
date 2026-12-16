import assert from 'node:assert/strict';
import {DEFAULT_VIEW,project} from '../src/geo.js';

export const inspectorFixture={
 info:{mapName:'Westmark atlas',width:360,height:180,mapId:'westmark',seed:'145'},
 mapCoordinates:{lonW:-180,lonT:360,latN:90,latT:180},
 settings:{populationRate:1000,urbanization:2},
 pack:{
  vertices:[[120,49],[175,49],[220,49],[120,107],[175,107],[220,107]].map(p=>({p})),
  cells:[
   {i:10,p:[138,64],v:[0,1,4,3],h:40,biome:6,state:7,culture:1,religion:1,good:1},
   {i:11,p:[200,67],v:[1,2,5,4],h:46,biome:4,state:81}
  ],
  states:[
   {i:7,name:'Westmark',fullName:'Kingdom of Westmark',form:'Monarchy',color:'#bc7950',center:10,capital:12,rural:18,urban:3.5,culture:1},
   {i:81,name:'Eastvale',form:'Republic',color:'#4f94b0',center:11,rural:6,urban:1}
  ],
  burgs:[
   {i:12,name:'Westport',x:167,y:75,cell:10,state:7,population:2.5,port:1,walls:1,temple:1},
   {i:18,name:'Alder Mill',x:144,y:95,cell:10,state:7,population:1},
   {i:30,name:'Eastford',x:195,y:86,cell:11,state:81,population:1}
  ],
  cultures:[{i:1,name:'Valley kin'}],religions:[{i:1,name:'Lantern faith'}],
  goods:[{i:1,name:'Moonstone',color:'#a170fa'}]
 }
};

export async function checkWorldInspector(browser,baseUrl='http://localhost:8080',capture) {
 const page=await browser.newPage({viewport:{width:1366,height:880},locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];
 page.setDefaultTimeout(30000);
 page.on('pageerror',error=>errors.push(error.message));
 const $=id=>page.locator('#'+id);
 const panel=$('world-inspector'), globe=$('globe'), content=$('entity-content');
 const named=name=>panel.getByRole('button',{name,exact:true});
 const title=async text=>{
  await page.waitForFunction(name=>document.getElementById('entity-name').textContent===name &&
   !document.getElementById('world-inspector').hidden,text,{timeout:30000});
 };
 const screen=async(lon,lat)=>{
  const box=await globe.boundingBox();
  const p=project(lon,lat,box.width,box.height,DEFAULT_VIEW);
  assert.ok(p,'the test point is on the visible globe');
  return [p.x+box.x,p.y+box.y];
 };
 const click=async(lon,lat)=>page.mouse.click(...await screen(lon,lat));
 try{
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'westmark.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(inspectorFixture))});
  await page.waitForFunction(()=>document.getElementById('status').textContent==='Atlas ready' &&
   !document.getElementById('projects-back').disabled,null,{timeout:60000});
  await panel.waitFor({state:'hidden'});
  await page.mouse.move(...await screen(-42,9));
  await $('political-tooltip').waitFor();
  assert.equal(await $('political-tooltip').textContent(),'Kingdom of Westmark');
  const altitude=await $('planet-altitude').textContent();
  await click(-42,9);
  await title('Kingdom of Westmark');
  assert.equal(await $('planet-altitude').textContent(),altitude,'Selection keeps the camera in place');
  assert.match(await content.textContent(),/Population\s*25,000/);
  assert.match(await content.textContent(),/Valley kin/);
  const value=name=>content.getByText(name,{exact:true}).locator('..').locator('dd');
  const area=async()=>Number((await value('Territory area').textContent()).replace(/[^\d.]/g,''));
  const initialArea=await area();
  assert.ok(initialArea>0);
  assert.match(await value('Population density').textContent(), /km²/);
  await page.locator('[data-workspace=settings]').click();
  await $('planet-open').click();
  await $('planet-units').selectOption('mi');
  assert.match(await value('Population density').textContent(), /mi²/);
  assert.ok(Math.abs(await area()/initialArea-1/1.609344**2)<.0001);
  await $('planet-units').selectOption('km');
  await $('planet-radius').fill('12000');
  await $('planet-apply').click();
  assert.ok(Math.abs(await area()/initialArea-(12000/6371)**2)<.0001);
  await $('planet-restore').click();
  await $('planet-close').click();
  await page.locator('[data-workspace=atlas]').click();
  await panel.getByRole('tab',{name:'Overview'}).press('ArrowRight');
  assert.equal(await panel.getByRole('tab',{name:'Geography'}).getAttribute('aria-selected'),'true');
  assert.match(await content.textContent(),/Temperate deciduous forest\s*100%/);
  assert.match(await content.textContent(),/Relative elevation\s*40 \/ 100/);
  assert.match(await content.textContent(),/Coastal on atlas/);
  await named('Eastvale').click();
  await title('Eastvale');
  assert.match(await content.textContent(),/Grassland\s*100%/);
  await named('Back to previous entity').click();
  await title('Kingdom of Westmark');
  assert.equal(await panel.getByRole('tab',{name:'Geography'}).getAttribute('aria-selected'),'true');
  await capture?.(page,'geography');
  await panel.getByRole('tab',{name:'Resources'}).click();
  const survey=page.getByRole('region',{name:'Resource survey'});
  await survey.waitFor({timeout:60000});
  assert.match(await survey.innerText(),/mapped land inside this nation’s borders/);
  await survey.getByRole('searchbox').fill('Copper');
  const details=survey.locator('.survey-resource').filter({hasText:'Copper'}).first();
  await details.locator('summary').click();
  assert.match(await details.innerText(),/Estimated remaining|Map signal only/);
  assert.match(await details.innerText(),/Land coverage|Modeled capacity/);
  await survey.getByRole('searchbox').clear();
  await survey.getByRole('button',{name:'Map sources'}).click();
  await survey.locator('summary').filter({hasText:'Moonstone'}).click();
  const deposit=named('Moonstone · 1 site · Show on map');
  await deposit.waitFor({timeout:60000});
  await deposit.click();
  await title('Kingdom of Westmark');
  assert.equal(await $('mode-label').textContent(),'RESOURCES');
  assert.equal(await page.locator('#resource-imported-filters input').isChecked(),true);
  await page.getByRole('button',{name:'Paint Copper'}).click();
  await click(-33,12);
  await survey.getByRole('searchbox').fill('Copper');
  const painted=survey.locator('.survey-resource>summary').filter({hasText:'Copper'});
  await painted.waitFor({timeout:60000});
  await painted.click();
  await named('Copper · 1 mark · Show on map').waitFor({timeout:60000});
  await page.keyboard.press('Escape');
  await page.locator('[data-mode="0"]').click();
  await panel.getByRole('tab',{name:'Overview'}).click();
  await capture?.(page,'nation');

  const oldWidth=(await panel.boundingBox()).width;
  await $('entity-resize').press('ArrowLeft');
  assert.ok((await panel.boundingBox()).width>oldWidth,'The inspector can be widened');
  const grip=await $('entity-resize').boundingBox();
  const wide=(await panel.boundingBox()).width;
  await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
  await page.mouse.down();
  await page.mouse.move(grip.x+grip.width/2+22,grip.y+grip.height/2,{steps:3});
  await page.mouse.up();
  assert.ok((await panel.boundingBox()).width<wide,'Dragging the separator resizes the panel');
  await named('Collapse world inspector').click();
  assert.equal(await panel.isVisible(),false);
  assert.equal(await $('entity-toolbar').isVisible(),true);
  await named('Expand world inspector').click();

  await panel.getByRole('tab',{name:'Settlements'}).click();
  await panel.getByRole('combobox',{name:'Sort settlements'}).selectOption('name');
  assert.match(await panel.locator('.entity-settlement').first().textContent(),/Alder Mill/);
  const search=panel.getByRole('searchbox',{name:'Find a settlement'});
  await search.fill('west');
  assert.equal(await panel.locator('.entity-settlement').count(),1);
  await panel.locator('.entity-settlement').click();
  await title('Westport');
  assert.match(await content.textContent(),/5,000/);
  assert.match(await content.textContent(),/Lantern faith/);
  assert.match(await content.textContent(),/PortWallsTemple/);
  await named('Back to previous entity').click();
  await title('Kingdom of Westmark');
  assert.equal(await search.inputValue(),'west');
  await panel.getByRole('tab',{name:'Overview'}).click();
  await content.locator('.entity-link').getByText('Westport',{exact:true}).click();
  await title('Westport');
  await named('Kingdom of Westmark').click();
  await title('Kingdom of Westmark');

  const [labelX,labelY]=await screen(-42,26);
  await page.mouse.move(labelX,labelY-2);
  await page.waitForFunction(()=>document.getElementById('globe').classList.contains('label-hover'));
  await page.mouse.down();
  await page.mouse.move(labelX+25,labelY-12,{steps:4});
  await page.mouse.up();
  await $('label-reset').waitFor();
  await $('label-reset').click();

  await $('show-layers').click();
  await $('politics-borders').uncheck();
  await $('politics-labels').uncheck();
  await $('show-layers').click();
  for(const [mode,west] of [[1,false],[2,true],[3,false],[0,true]]){
   await page.locator('[data-mode="'+mode+'"]').click();
   if(mode===3)await $('studio-resource-toggle').click();
   await click(west?-36:4,19);
   await title(west?'Kingdom of Westmark':'Eastvale');
  }
  await page.waitForFunction(()=>{
   const c=document.getElementById('politics-overlay');
   if(c.hidden)return false;
   const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   return data.some((value,index)=>index%4===3&&value>0);
  });
  await $('show-layers').click();
  await $('politics-labels').check();
  await $('show-layers').click();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await click(-13,15);
  await title('Westport');
  await named('Focus on globe').click();
  await page.waitForFunction(original=>document.getElementById('planet-altitude').textContent!==original,altitude);
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});

  await $('reset').click();
  const [x,y]=await screen(-42,9);
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+35,y+14,{steps:4});
  await page.mouse.up();
  assert.equal(await panel.isVisible(),false,'A globe drag does not open the inspector');

  await page.setViewportSize({width:390,height:750});
  await $('reset').click();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await click(-42,9);
  await title('Kingdom of Westmark');
  const globeBox=await globe.boundingBox(),panelBox=await panel.boundingBox();
  assert.ok(panelBox.y>=globeBox.y+globeBox.height-1,'On mobile the panel docks beneath the globe');
  assert.ok(panelBox.y+panelBox.height<=750,'The dock stays on-screen');
  assert.ok(await content.evaluate(el=>el.scrollHeight>el.clientHeight),'Inspector contents scroll independently');
  await capture?.(page,'mobile');
  await page.keyboard.press('Control+k');
  await page.getByRole('searchbox',{name:'Search world'}).fill('Westport');
  await page.getByRole('searchbox',{name:'Search world'}).press('Enter');
  await title('Westport');
  for(const [width,height] of [[667,375],[900,400]]){
   await page.setViewportSize({width,height});
   await $('studio-tools-toggle').click();
   await page.waitForFunction(()=>{
    const tools=document.getElementById('studio-tools').getBoundingClientRect();
    const globe=document.getElementById('viewport').getBoundingClientRect();
    return tools.height>=42&&tools.bottom<=globe.bottom;
   },null,{timeout:5000});
   await $('edit-rivers').scrollIntoViewIfNeeded();
   await $('edit-rivers').click({trial:true,timeout:5000});
   await page.keyboard.press('Escape');
   await $('studio-tools').waitFor({state:'hidden'});
   await $('zoom-in').click({timeout:5000});
   assert.ok(await panel.isVisible(),'Zoom stays accessible while the settlement inspector is open');
  }

  await named('Close world inspector').click();
  await panel.waitFor({state:'hidden'});

  await page.setViewportSize({width:1100,height:760});
  await $('reset').click();
  await click(-42,9);
  await title('Kingdom of Westmark');
  await named('Focus on globe').click();
  await named('Close world inspector').click();
  await $('zoom-in').evaluate(button=>{for(let i=0;i<15;i++)button.click();});
  await page.waitForFunction(()=>document.getElementById('view-kind').textContent==='3D TERRAIN',null,{timeout:60000});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const terrainBox=await globe.boundingBox();
  await page.mouse.click(terrainBox.x+terrainBox.width/2,terrainBox.y+terrainBox.height/2);
  await title('Kingdom of Westmark');
  assert.equal(await $('view-kind').textContent(),'3D TERRAIN','Inspecting local terrain keeps the current view');
  assert.deepEqual(errors,[]);
  console.log('PASS: world inspector navigation, atlas and terrain selection, settlement markers, focus, overlay independence, collapse, resize, mobile layout, and drag isolation.');
 }finally{
  await page.close();
 }
}
