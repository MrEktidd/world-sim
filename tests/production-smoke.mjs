import {campaignAction} from './campaign-actions.mjs';
import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';
import {graph} from '../src/definitions/technologies.js';

export async function checkProduction(browser,url,{cultivation=false}={}){
 const page=await browser.newPage({viewport:{width:1600,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
 page.setDefaultTimeout(process.env.WORLD_SIM_TOOLS?60000:20000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 let afterClock=false;
 const activate=async control=>{
  if(!afterClock)return control.click();
  // Keep exercising the real controls without waiting for a paint or focus
  // frame after the long fake-clock sequence under CI's software renderer.
  await control.waitFor({state:'visible'});
  assert.ok(await control.isEnabled());
  await control.evaluate(button=>button.click());
 };
 const $=id=>page.locator('#'+id),click=id=>activate($(id));
 const action=name=>page.getByRole('button',{name,exact:true});
 const department=async id=>{
  const control=page.locator('[data-workspace="'+id+'"]');
  if(await control.getAttribute('aria-pressed')!=='true')await activate(control);
 };
 const placementPage=async()=>{
  await department('development');
  if(!await $('development-page').isVisible())
   await activate(action('All options'));
  await $('development-page').waitFor({state:'visible'});
 };
 const inspector=$('entity-content');
 const read=async()=>JSON.parse(await $('snapshot').textContent());
 const diagnostics=()=>$('developer').evaluate(box=>{box.checked=true;box.dispatchEvent(new Event('change'));});
 const save=async()=>{
  await campaignAction(page,'project-save',activate);
  await page.waitForFunction(()=>document.getElementById('project-save-state').textContent==='All changes saved locally');
 };
 const step=async (days,speed=1)=>{
  const start=(await read()).day;
  // Keep the app's real timer and pause control, and advance them by exact
  // intervals so software rendering stalls cannot skip an observed day.
  await page.clock.pauseAt(await page.evaluate(()=>Date.now()+10000));
  try{
   await $('speed').evaluate((el,next)=>{el.value=String(next);el.dispatchEvent(new Event('change'));},speed);
   await $('pause').evaluate(button=>button.click());
   if(speed===1){
    for(let simulated=0;simulated<days;simulated++)await page.clock.fastForward(1000);
   }else{
    // Drive the 100ms UI timer without skipping callbacks. The game can carry
    // a fractional day over from prior steps or a final pause poll.
    await page.clock.runFor(1000*days/speed);
    for(let i=0;i<2&&(await read()).day<start+days;i++)await page.clock.runFor(100);
   }
   await $('pause').evaluate(button=>button.click());
   await $('speed').evaluate(el=>{el.value='1';el.dispatchEvent(new Event('change'));});
   const current=await read();
   if(speed===1)assert.equal(current.day,start+days);
   else assert.ok(current.day>=start+days&&current.day<=start+days+1,'Unexpected accelerated day count: '+current.day+' (start '+start+', expected '+days+' days)');
   return current;
  }finally{await page.clock.resume();afterClock=true;}
 };
 const staff=async(name,count,{viaRoster=false}={})=>{
  if(viaRoster){
   await department('population');
   if(!await $('population-page').isVisible())await activate(action('Workforce'));
   await activate($('workforce-stats').getByRole('button',{name:'Millbank',exact:true}));
  }else{
   await staffView();
   await click('entity-workforce-tab');
  }
  const input=page.getByRole('spinbutton',{name,exact:true});
  await input.fill(String(count));
  await activate(input.locator('xpath=ancestor::form').getByRole('button',{name:'Assign',exact:true}));
  assert.equal(await input.inputValue(),String(count));
 };
 const inspect=async(name,{keyboard=false}={})=>{
  await placementPage();
  await $('development-search').fill(name);
  const list=$('development-entities');
  if(!await list.isVisible())await activate(page.locator('#development-page details summary'));
  const entry=list.getByRole('button',{name,exact:true});
  if(keyboard&&!afterClock){
   // After repeated fake-clock steps, pointer actionability can stall waiting
   // for animation frames under software rendering. Use the actual keyboard
   // interaction here and verify that it opened the expected inspector.
   await entry.waitFor({state:'visible'});
   await entry.press('Enter');
  }else await activate(entry);
 };
 const place=async(name,dx,dy,target)=>{
  // The normal map placement commands use the capital's camera as the starting point.
  await staffView();
  await placementPage();
  await $('development-search').fill(name);
  await activate($('development-catalogue').getByRole('button',{name,exact:true}));
  const {x,y,width,height}=await $('globe').boundingBox();
  await page.mouse.click(x+width/2+dx,y+height/2+dy);
  if(name==='Communal Hearth'||name==='Woodworking Shelter'){
   assert.match(await $('geographic-details').innerText(),/Materials to build[\s\S]*Construction labour/);
   assert.equal(await $('geographic-survey').isVisible(),false);
  }
  if(name==='Farm'){
   assert.match(await $('geographic-details').innerText(),/suitability[\s\S]*Expected harvest[\s\S]*Seed needed/);
   assert.equal(await $('geographic-survey').isVisible(),false);
  }
  if(target){
   await $('geographic-radius').fill('900');
   await page.locator('#geographic-resources summary').click();
   const option=page.getByRole('checkbox',{name:target,exact:true});
   await option.check();
   assert.match(await option.locator('xpath=ancestor::div[contains(@class,"geographic-resource-row")]').innerText(),/Abundant|Scarce/);
  }
  assert.equal(await $('geographic-validation').innerText(),'Placement valid');
  await click('geographic-confirm');
  assert.equal(await $('entity-name').innerText(),name);
 };
 const staffView=async()=>{
  await department('atlas');
  await activate(action('Overview'));
  await click('capital-focus');
 };
 const chooseRecipe=async(name,value)=>{
  await inspect(name);
  await inspector.getByRole('combobox',{name:'Assigned recipe'}).selectOption(value);
  await activate(action('Set recipe'));
 };
 try{
  const fixture=structuredClone(inspectorFixture);
  fixture.settings.distanceUnit='km';
  fixture.settings.distanceScale=Math.PI/9;
  fixture.pack.cells[0].c=[11];
  fixture.pack.cells[1].c=[10];
  fixture.pack.cells[1].biome=6;
  await page.clock.install();
  await page.goto(url);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'Production.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await page.locator('#campaign-setup[open]').waitFor();
  await $('setup-lakes-enabled').uncheck();
  for(let i=0;i<2;i++)await click('setup-next');
  await $('setup-guarantee').check();
  await click('setup-next');
  await $('start-population').fill('25');
  await $('start-foodDays').fill(cultivation||process.env.WORLD_SIM_TOOLS?'205':'0');
  await click('setup-next');
  await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor({timeout:60000});
  await $('quality').evaluate(control=>{control.value='performance';control.dispatchEvent(new Event('change'));});
  await click('found-suggest');
  await $('nation').fill('Production League');
  await $('capital').fill('Millbank');
  await $('rivals').fill('0'); // Production and cultivation isolate the capital economy.
  await click('found');
  // The production walkthrough starts without provisions; the cultivation
  // walkthrough provisions the longer research and crop cycle. The population
  // suite separately covers the default food-crisis pause.
  await department('settings');
  await activate(action('Gameplay'));
  await $('pause-food-crisis').uncheck();
  await diagnostics();
  let current=await read();
  const town=current.settlements[0].id,store='inventory:'+town;
  const inventory=state=>state.inventories[store].goods;
  const building=(state,id)=>state.facilities.find(site=>site.definitionId===id);
  const wood='Woodworking Shelter',hearth='Communal Hearth',storage='Plank Storehouse',forest='Wood gathering area',hunt='Hunting ground';
  if(process.env.WORLD_SIM_TOOLS){
   const shop='Toolmaker’s Workshop';
   await place(forest,72,0,'Oak');
   for(const [id,name,days] of [['wedges','Splitting wedges',55],['axes','Hafted Axes',66]]){
    await department('research');
    const research=$('research-page');
    await activate(research.locator('[data-tech="'+id+'"]'));
    await research.getByRole('spinbutton',{name:'Researchers for '+name}).fill('8');
    await activate(action('Research '+name));
    afterClock=true;
    current=await step(days,10);
    console.log('Researched',name,current.day);
    assert.ok(current.nations[0].knowledge.includes(id));
   }
   await place(shop,53,0);
   await activate(action('Queue construction'));
   await staff(shop,2);
   await step(1);
   await chooseRecipe(shop,'haft-stone');
   await step(4);
   await staff(forest,6);
   await inspect(forest);
   const panel=inspector.locator('.crew-equipment');
   for(let i=0;i<2;i++)await activate(panel.getByRole('button',{name:'Equip',exact:true}));
   assert.match(await panel.innerText(),/2 of 6 equipped/);
   assert.equal(await panel.locator('.equipment-slot').count(),6);
   assert.equal(await panel.locator('.equipment-slot.is-equipped').count(),2);
   assert.equal(await panel.locator('.equipment-slot-icon').first().evaluate(node=>
    getComputedStyle(node).maskImage.includes('/assets/icons/items/hafted-stone-axe.png')),true);
   assert.match(await panel.innerText(),/Crew harvest rate\s*\+6%/);
   const policy=panel.getByRole('checkbox',{name:'Keep this crew equipped'});
   await policy.check();
   await panel.getByText('Target 2',{exact:true}).waitFor();
   const raise=panel.getByRole('button',{name:'Raise equipment target'});
   for(let i=0;i<3;i++)await activate(raise);
   await panel.getByText('Target 5',{exact:true}).waitFor();
   await panel.getByText('Waiting for local spares',{exact:true}).waitFor();
   const beforeRefill=inventory(await read())['hafted-stone-axe'];
   await panel.getByText(beforeRefill+' of 6 equipped',{exact:true}).waitFor();
   const supplied=inventory(await step(2))['hafted-stone-axe'];
   assert.ok(supplied>beforeRefill&&supplied<5,'Workshop delivers a real spare but not the entire target');
   await panel.getByText(supplied+' of 6 equipped',{exact:true}).waitFor();
   assert.match(await panel.innerText(),/worker-hours? cutting/);
   const delivered=inspector.locator('.worksite-last-delivery');
   await delivered.getByText('Last delivery to Millbank',{exact:true}).waitFor();
   await delivered.getByRole('button',{name:'oak logs',exact:true}).waitFor();
   assert.match(await delivered.innerText(),/Month [0-9]+ · Year [0-9]+/);
   await panel.getByText('Logs next harvest',{exact:true}).waitFor();
   const aged=inventory(await step(45,10))['hafted-stone-axe'];
   assert.ok(aged>=supplied&&aged<5,'Crew still needs local spares');
   await panel.getByText(aged+' of 6 equipped',{exact:true}).waitFor();
   const slots=panel.locator('.equipment-slot.is-equipped');
   const fills=await slots.evaluateAll(nodes=>nodes.map(node=>
    Number.parseInt(node.style.getPropertyValue('--condition-fill'),10)));
   assert.ok(fills.some(fill=>fill>0&&fill<100),'Some of the green fills are partially depleted');
   assert.ok(fills.every(fill=>fill%10===0),'Green uses tenth steps');
   await save();
   await panel.evaluate(node=>node.scrollIntoView({block:'center'}));
   const condition=panel.getByRole('button',{name:'Inspect remaining condition: Hafted stone axe',exact:true});
   await condition.press('Enter');
   const exact=page.locator('.help-tooltip:not([hidden]) .equipment-condition-details');
   await exact.waitFor();
   assert.match(await exact.innerText(),/at [0-9]+%/);
   await page.keyboard.press('Escape');
   await page.screenshot({path:process.env.WORLD_SIM_TOOLS});
   await policy.uncheck();
   await panel.getByText(aged+' of 6 equipped',{exact:true}).waitFor();
   await activate(panel.getByRole('button',{name:'Return',exact:true}));
   await panel.getByText((aged-1)+' of 6 equipped',{exact:true}).waitFor();
   if(process.env.WORLD_SIM_REPLACEMENT){
    // Keep the real workshop and returned spare. Age only the equipped holds
    // in the saved fixture so the same near-break state is cheap to reproduce.
    await save();
    await campaignAction(page,'projects-back',activate);
    await page.locator('#project-library[aria-busy=false]').waitFor();
    const worn=await page.evaluate(async()=>{
     const [{listProjects,openProject,saveEdits},{conditionMax}]=await Promise.all([
      import('/src/projects/project-store.js'),import('/src/definitions/tool-condition.js')
     ]);
     const [project]=await listProjects();
     const {edits:{simulation:state}}=await openProject(project.id);
     const site=state.facilities.find(site=>site.definitionId==='wood-gathering');
     let count=0;
     for(const ref of state.equipment[site.id]){
      const held=state.inventories[ref.inventoryId].reservations[ref.reservationId];
      held.condition=[{remaining:Math.floor(conditionMax(held.resourceId)*.17),count:held.amount}];
      count+=held.amount;
     }
     await saveEdits(project.id,project.revision,{simulation:state});
     return count;
    });
    assert.ok(worn>=2);
    await activate(action('Open'));
    await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
    await inspect(forest);
    await panel.getByText((worn-1)+' short across town',{exact:true}).waitFor();
    assert.match(await panel.innerText(),/1 (?:shared )?local spare\b/i);
    await panel.evaluate(node=>node.scrollIntoView({block:'center'}));
    await page.screenshot({path:process.env.WORLD_SIM_REPLACEMENT,animations:'disabled'});
   }
   assert.deepEqual(errors,[]);
   return;
  }

  if(cultivation){
   // The research and cultivation tests run in a fresh campaign, independently
   // of the worksite, construction and food shortage walkthrough.
   await place(hearth,-61,35);
   await action('Queue construction').click();
   await staff(hearth,2);
   await department('research');
   await page.locator('#research-page:not([hidden])').waitFor();
   const research=$('research-page');
   const viewport=research.locator('.tech-viewport'),dossier=research.locator('.tech-detail');
   if(process.env.WORLD_SIM_RESEARCH_SCREENSHOT)await page.setViewportSize({width:1907,height:910});
   await page.waitForFunction(()=>{
    const app=document.getElementById('atlas-app'),sidebar=document.getElementById('sidebar');
    return app.classList.contains('research-workspace')&&Math.abs(app.getBoundingClientRect().right-sidebar.getBoundingClientRect().right)<2;
   });
   assert.equal(await $('studio-mapbar').isVisible(),false);
   const nav=$('management-pages');
   await activate(nav.getByRole('button',{name:'Society & Governance',exact:true}));
   assert.match(await research.locator('[data-tech=signals] .tech-node-payoff').innerText(),
    /Requires either Coordinated drives or Shoal tracking/);

   await activate(research.locator('[data-tech=record-keeping]'));
   await dossier.getByRole('img',{name:/clay tablet inscribed/}).waitFor();
   await page.waitForFunction(()=>document.querySelector('.tech-photograph img')?.naturalWidth===720);
   assert.match(await dossier.locator('.tech-photograph figcaption').innerText(),/Metropolitan Museum of Art.*CC0 1.0/s);
   if(process.env.WORLD_SIM_RESEARCH_ALT_SCREENSHOT)await page.screenshot({path:process.env.WORLD_SIM_RESEARCH_ALT_SCREENSHOT});
   await activate(nav.getByRole('button',{name:'Research overview',exact:true}));

   await page.waitForFunction(()=>{
    const nodes=[...document.querySelectorAll('#research-page button[data-tech]')];
    return nodes.length>0&&nodes.every(node=>{
     const use=node.querySelector('.tech-node-icon svg use');
     return use?.getAttribute('href').endsWith('#'+node.dataset.tech)&&use.getBBox().width>0;
    });
   });
   assert.equal(await viewport.evaluate(node=>getComputedStyle(node).overflowX),'hidden');
   const originalZoom=Number.parseInt(await research.locator('.tech-zoom-label').innerText(),10);
   await viewport.hover();
   await page.mouse.wheel(0,-360);
   await page.waitForFunction(zoom=>Number.parseInt(document.querySelector('.tech-zoom-label').textContent,10)>zoom,originalZoom);
   const drag=await viewport.evaluate(node=>{
    const frame=node.getBoundingClientRect();
    for(const card of node.querySelectorAll('button[data-tech]')){
     const rect=card.getBoundingClientRect();
     const x=Math.max(rect.left+5,frame.left+85),y=Math.max(rect.top+5,frame.top+6);
     if(x<Math.min(rect.right-5,frame.right-5)&&y<Math.min(rect.bottom-5,frame.bottom-10)&&document.elementFromPoint(x,y)?.closest('button')===card)
      return {x,y,left:node.scrollLeft};
    }
    return null;
   });
   assert.ok(drag,'Technology card in the graph viewport');
   const priorTitle=await dossier.locator('h3').first().textContent();
   await page.mouse.move(drag.x,drag.y);
   await page.mouse.down();
   await page.mouse.move(drag.x-70,drag.y,{steps:7});
   await page.mouse.up();
   assert.ok(await viewport.evaluate(node=>node.scrollLeft)>drag.left,'Dragging a card pans the graph');
   assert.equal(await dossier.locator('h3').first().textContent(),priorTitle,'Dragging does not select a new technology');
   assert.equal(await page.evaluate(()=>window.getSelection().toString()),'');
   assert.equal(await viewport.evaluate(node=>node.dispatchEvent(
    new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))),false);
   assert.equal(await $('globe-context-menu').isVisible(),false);
   await research.getByRole('button',{name:'Show technology list'}).click();
   assert.equal(await viewport.evaluate(node=>node.classList.contains('tech-list-view')),true);
   assert.equal(await viewport.evaluate(node=>getComputedStyle(node).overflowX),'auto');
   await research.getByRole('button',{name:'Show technology tree'}).click();
   await research.getByRole('button',{name:'Fit technology tree'}).click();
   const techSearch=research.getByRole('searchbox',{name:'Find technology'});
   await techSearch.fill('Farm');
   await research.locator('[data-tech=cultivation]').waitFor();
   assert.equal(await research.locator('[data-tech=record-keeping]').count(),0);
   await techSearch.clear();
   await activate($('management-pages').getByRole('button',{name:'Science & Education'}));
   await activate(research.locator('[data-tech="field-notes"]'));
   await activate(research.locator('section').getByRole('button',{name:'Cultivation',exact:true}));
   await page.waitForFunction(()=>document.getElementById('research-page').dataset.category==='food');
   const cultivationNode=research.locator('[data-tech="cultivation"]');
   await cultivationNode.press('Enter');
   assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Cultivation');
   assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'H3');
   const totalFoodTechs=[...graph.values()].filter(tech=>tech.category==='food'&&!tech.planned).length;
   const foodKnowledgeLabel=known=>known+' / '+totalFoodTechs+' known';
   await research.locator('.tech-knowledge-count').getByText(foodKnowledgeLabel(1),{exact:true}).waitFor();
   const foodBranch=$('management-pages').getByRole('button',{name:'Agriculture & Food',exact:true});
   await foodBranch.getByText(foodKnowledgeLabel(1),{exact:true}).waitFor();
   assert.equal(await foodBranch.locator('.research-nav-progress').evaluate(node=>node.style.getPropertyValue('--research-completion')),String(1/totalFoodTechs));
   await dossier.locator('.tech-reward-row').getByText('Starter barley · 4 kg',{exact:true}).waitFor();
   const path=research.getByRole('button',{name:'Show technology path'});
   await path.click();
   assert.equal(await path.getAttribute('aria-pressed'),'true');
   await research.locator('[data-tech=field-notes]').waitFor();
   assert.equal(await research.locator('[data-tech=fishing]').count(),0);
   await path.click();
   assert.equal(await path.getAttribute('aria-pressed'),'false');
   assert.equal(await research.locator('[data-tech=field-notes]').count(),0);

   const barleyPhoto=dossier.getByRole('img',{name:/ripe six-row barley/i});
   await barleyPhoto.waitFor();
   await page.waitForFunction(()=>document.querySelector('.tech-photograph img')?.naturalWidth===720);
   assert.match(await dossier.locator('.tech-photograph figcaption').innerText(),/Alexander von Halem.*CC BY 2.0/s);
   const frame=await viewport.boundingBox(),info=await dossier.boundingBox();
   assert.ok(frame.x+frame.width<=info.x+1,'desktop dossier should sit beside the tree');
   const startButton=await dossier.getByRole('button',{name:'Research Cultivation',exact:true}).boundingBox();
   const bottom=await page.locator('#atlas-app footer').boundingBox();
   assert.ok(startButton.y+startButton.height<=bottom.y,'research action should be visible without scrolling page');

   const topButtons=await research.locator('.tech-tools button:visible').evaluateAll(buttons=>buttons.map(button=>button.offsetWidth));
   assert.ok(topButtons.every(width=>width<160),'tree controls should not span the panel');
   await cultivationNode.hover();
   const preview=page.getByRole('region',{name:'Cultivation details',exact:true});
   await preview.getByText(/7,600 RP/).waitFor();
   assert.match(await preview.innerText(),/Unlocks.*Farm/s);
   await page.keyboard.press('Escape');
   assert.equal(await preview.count(),0);
   const crew=dossier.getByRole('spinbutton',{name:'Researchers for Cultivation'});
   await crew.fill('9');
   assert.equal(await action('Research Cultivation').isDisabled(),true);
   await crew.fill('3');
   const plan=dossier.locator('.tech-crew-plan');
   assert.match(await plan.innerText(),/317 days[\s\S]*10 free after assigning this crew/);
   const planBox=await plan.boundingBox(),actionBox=await dossier.locator('.tech-actions').boundingBox();
   if(process.env.WORLD_SIM_RESEARCH_SCREENSHOT)
    assert.ok(planBox.y+planBox.height<=actionBox.y,'staffing and ETA should fit above the pinned action at 1907×910');
   if(process.env.WORLD_SIM_RESEARCH_SCREENSHOT)await page.screenshot({path:process.env.WORLD_SIM_RESEARCH_SCREENSHOT});
   const supportingTown=research.getByRole('combobox',{name:'Supporting settlement for Cultivation'});
   await supportingTown.focus();
   await step(1);
   assert.equal(await supportingTown.evaluate(node=>node===document.activeElement),true);
   await activate(action('Research Cultivation'));
   assert.equal((await read()).assignments['research:'+current.playerId].workers,3);
   const addResearcher=action('Add researcher');
   await addResearcher.focus();
   await step(1);
   assert.equal(await addResearcher.evaluate(node=>node===document.activeElement),true);
   assert.equal(await research.getByRole('progressbar',{name:'Cultivation RP'}).evaluate(node=>node.value),24);
   afterClock=true;
   assert.match(await research.innerText(),/3 researchers/);
   await activate(action('Pause research'));
   assert.equal((await read()).assignments['research:'+current.playerId],undefined);
   await activate(action('Resume research'));
   assert.equal((await read()).assignments['research:'+current.playerId].workers,3);
   await activate(research.locator('[data-tech="fishing"]'));
   assert.match(await dossier.locator('.tech-crew-plan').innerText(),/100 days[\s\S]*3 current research crew/);
   await activate(action('Switch with 3 researchers'));
   const switched=await read();
   assert.equal(switched.research[switched.playerId].project.id,'fishing');
   assert.equal(switched.research[switched.playerId].progress.cultivation.rp,24);
   await activate(cultivationNode);
   await activate(action('Switch with 3 researchers'));
   assert.equal(await research.getByRole('progressbar',{name:'Cultivation RP'}).evaluate(node=>node.value),24);
   for(let i=3;i<8;i++)await activate(addResearcher);
   const rpMax=await research.getByRole('progressbar',{name:'Cultivation RP'}).evaluate(node=>node.max);
   current=await step(Math.ceil((rpMax-24)/(8*8)),10);
   assert.ok(current.nations[0].knowledge.includes('cultivation'));
   await foodBranch.getByText(foodKnowledgeLabel(2),{exact:true}).waitFor();
   await activate(action('Collect starter barley'));
   assert.equal(inventory(await read())['barley-crop'],4);
   await place('Farm',45,0);
   const farm=building(await read(),'farm');
   assert.match(await inspector.innerText(),/Town seed reserve/);
   assert.match(await inspector.locator('#farm-sow-note').innerText(),/needed.*available in/);
   assert.match(await inspector.innerText(),/Not edible as harvested.*Make barley porridge/);
   await activate(inspector.locator('.crop-picker-trigger'));
   const barleyOption=inspector.locator('[data-crop=barley]'),carrotOption=inspector.locator('[data-crop=carrots]');
   await page.waitForFunction(()=>document.querySelector('[data-crop=barley]')?.getAttribute('aria-disabled')==='false');
   assert.equal(await carrotOption.getAttribute('aria-disabled'),'true');
   assert.equal(await barleyOption.locator('.crop-picker-badge').textContent(),'4');
   await carrotOption.evaluate(button=>button.click());
   assert.equal(building(await read(),'farm').farming.cropId,'barley');
   await activate(inspector.getByRole('button',{name:'Seed locations for Barley'}));
   const seedTip=page.locator('.help-tooltip:visible');
   assert.match(await seedTip.innerText(),/4 kg stored nationwide[\s\S]*Millbank[\s\S]*4 kg · \d+ m/);
   await activate(inspector.locator('.crop-picker-trigger'));
   if(process.env.WORLDSIM_CROP_SCREENSHOT){
    // Screenshot-only sample stock, deposited through the actual economy
    // commands into the fresh campaign so the real inventory UI renders it.
    await place('Food gathering ground',59,-37);
    await place('Basic stockpile',-60,-50);
    await save();
    await campaignAction(page,'projects-back',activate);
    await page.locator('#project-library[aria-busy=false]').waitFor();
    await page.evaluate(async()=>{
     const [{listProjects,openProject,saveEdits},{command}]=await Promise.all([
      import('/src/projects/project-store.js'),import('/src/simulation/engine.js')
     ]);
     const [project]=await listProjects();
     let {edits:{simulation:state}}=await openProject(project.id);
     const holders=[state.settlements[0],...state.facilities.filter(site=>['food-gathering','stockpile'].includes(site.definitionId))];
     for(const [i,holder] of holders.entries()){
      const inventoryId='inventory:'+holder.id;
      if(!state.inventories[inventoryId])continue;
      state=command(state,{type:'deposit-goods',inventoryId,resourceId:'barley-crop',amount:[1280,82.4,450][i]});
      if(!i)for(const [resourceId,amount] of [['carrots-seed',87],['wheat-crop',32],['apples-seed',6]])
       state=command(state,{type:'deposit-goods',inventoryId,resourceId,amount});
     }
     await saveEdits(project.id,project.revision,{simulation:state});
    });
    await activate(action('Open'));
    await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
    await diagnostics();
    await inspect('Farm',{keyboard:true});
    await activate(inspector.locator('.crop-picker-trigger'));
    await page.waitForFunction(()=>document.querySelector('[data-crop=carrots]')?.getAttribute('aria-disabled')==='false');
    await activate(inspector.getByRole('button',{name:'Seed locations for Barley'}));
    await page.locator('.crop-seed-list li').first().waitFor();
    assert.ok(await page.locator('.crop-seed-list li').count()>=2);
    await page.screenshot({path:process.env.WORLDSIM_CROP_SCREENSHOT,animations:'disabled',timeout:30000});
    return;
   }
   page.once('dialog',dialog=>dialog.accept());
   await activate(action('Release seed reserve'));
   assert.equal(building(await read(),'farm').farming.protectSeed,false);
   await activate(action('Protect seed'));
   await activate(action('Repeat sowing: Off'));
   assert.equal(building(await read(),'farm').farming.repeat,true);
   await activate(action('Sow barley'));
   assert.ok((await read()).farmCycles[farm.id].expected>=6);
   await staff('Farm',6);
   current=await step(1);
   assert.ok(current.farmCycles[farm.id].maturesDay>current.day);
   await inspect('Farm',{keyboard:true});
   const progress=inspector.locator('.worksite-delivery-progress');
   assert.match(await progress.innerText(),/Next delivery[\s\S]*Growing[\s\S]*Day [0-9]+ of [0-9]+[\s\S]*to maturity[\s\S]*Harvest[\s\S]*Haul/i);
   const growthBar=progress.getByRole('progressbar',{name:'Growing progress'});
   assert.ok(await growthBar.evaluate(bar=>bar.max===1&&bar.value>=0&&bar.value<1));
   await staff('Farm',0);
   await save();
   await campaignAction(page,'projects-back',activate);
   await activate(action('Open'));
   await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
   await diagnostics();
   current=await read();
   assert.equal(current.assignments[farm.id],undefined);
   assert.deepEqual(building(current,'farm').farming,{...farm.farming,repeat:true});
   const planted=current.farmCycles[farm.id];
   current=await step(planted.maturesDay-current.day,10);
   assert.equal(current.farmCycles[farm.id].remaining,planted.expected);
   await inspect('Farm',{keyboard:true});
   assert.match(await inspector.innerText(),/Ready to harvest/);
   assert.match(await progress.innerText(),/Harvest[\s\S]*Assign a harvest crew[\s\S]*Haul[\s\S]*Assign a crew to haul/);
   await staff('Farm',8);
   await inspect(hearth,{keyboard:true});
   await inspector.getByRole('combobox',{name:'Assigned recipe'}).selectOption('make-barley-porridge');
   await activate(action('Set recipe'));
   let meals;
   for(let i=0;i<6;i++){
    current=await step(1);
    if(current.meals[town]?.eaten['barley-porridge']){meals=current.meals[town].eaten;break;}
   }
   assert.ok(meals,'A fresh farm supplied barley that the Hearth cooked and residents ate.');
   assert.ok(current.research[current.playerId].progress['field-notes'].xp>0);
   assert.ok(!current.nations[0].knowledge.includes('field-notes'),'One small crop does not complete Field notes.');
   await staff('Farm',0);
   await department('research');
   await activate(research.locator('[data-tech="fishing"]'));
   await activate(action('Research Fishing Methods'));
   current=await step(1);
   assert.equal(current.research[current.playerId].progress.fishing.rp,8);
   console.log('Fresh campaign researched Cultivation, grew and ate barley, and gained practical Field notes XP.');
   assert.deepEqual(errors,[]);
   return;
  }

  await place(wood,53,0);
  await action('Queue construction').click();
  await place(hearth,-61,35);
  await action('Queue construction').click();
  await click('entity-advisor-tab');
  assert.equal(await $('entity-advisor-tab').getAttribute('aria-selected'),'true');
  await inspector.locator('.facility-advice-card').first().waitFor();
  assert.match(await inspector.innerText(),/Construction advice/i);
  await click('entity-overview-tab');
  assert.equal(await $('entity-overview-tab').getAttribute('aria-selected'),'true');
  await place(storage,43,69);
  await action('Queue construction').click();
  await place(forest,72,0,'Oak');
  await inspect(forest);
  await inspector.getByText('Shared reserves',{exact:true}).waitFor();
  assert.match(await inspector.innerText(),/accessible pool[\s\S]*even when their regions do not touch/);
  assert.doesNotMatch(await inspector.innerText(),/Recorded reserves on day/);
  await staff(forest,7);
  const builders=page.getByRole('spinbutton',{name:hearth,exact:true});
  await builders.locator('xpath=ancestor::form').getByRole('button',{name:'Move workers here'}).press('Enter');
  await page.getByRole('spinbutton',{name:'Workers to reassign'}).fill('2');
  await action('Reassign').press('Enter');
  assert.equal(await builders.inputValue(),'2');
  assert.equal(await page.getByRole('spinbutton',{name:forest,exact:true}).inputValue(),'5');
  await staff(wood,1);
  await staff(storage,2);

  current=await step(1);
  assert.equal(building(current,'woodworking-shelter').construction.phase,'building');
  assert.equal(building(current,'communal-hearth').lifecycle,'established');
  await save();
  await campaignAction(page,'projects-back',activate);
  await action('Open').click();
  await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor({timeout:60000});
  await $('quality').evaluate(control=>{control.value='performance';control.dispatchEvent(new Event('change'));});
  await diagnostics();
  assert.deepEqual(await read(),current);

  current=await step(2);
  assert.equal(building(current,'woodworking-shelter').lifecycle,'established');
  for(let i=0;i<8&&!inventory(current)['oak-logs'];i++)current=await step(1);
  assert.ok(inventory(current)['oak-logs']>0,'The worksite harvested and delivered oak logs.');
  assert.equal(current.stockModel.poolResolutionM,1000);
  await inspect(forest);
  await inspector.getByText('Shared reserves',{exact:true}).waitFor();
  await staff(forest,0);
  await chooseRecipe(wood,'saw-oak');
  await inspect(wood);
  const recipe=inspector.locator('[data-catalogue-ref="recipe/saw-oak"]');
  await recipe.click();
  const detail=page.locator('.catalogue-detail');
  await detail.locator('[data-catalogue-ref="good/oak-planks"]').first().click();
  await detail.locator('[data-catalogue-ref="place/plank-storehouse"]').click();
  await detail.getByRole('heading',{name:storage,exact:true}).waitFor();

  current=await step(2);
  assert.equal(inventory(current)['oak-planks'],undefined,'Severe hunger delays the sawyer by a day.');
  const productionText=await inspector.innerText();
  assert.match(productionText,/at least 3 days per batch/);
  assert.match(productionText,/one batch at a time/);
  assert.match(productionText,/5[.,]2 effective work hours\/day/);
  current=await step(1);
  const plankDeposit=current.transactions.find(event=>event.operation==='deposit'&&event.resourceId==='oak-planks');
  assert.equal(plankDeposit?.amount,6,JSON.stringify({
   day:current.day,inventory:inventory(current),shelter:building(current,'woodworking-shelter')
  }));
  assert.equal(inventory(current)['oak-planks'],6);
  assert.equal(building(current,'plank-storehouse').lifecycle,'planned');
  await chooseRecipe(wood,'');
  current=await step(2);
  const storehouse=building(current,'plank-storehouse');
  assert.equal(storehouse.lifecycle,'established');
  assert.equal(current.inventories['inventory:'+storehouse.id].profile,'warehouse');
  assert.equal(inventory(current)['oak-planks'],undefined);
  await inspect(storage);
  assert.match(await inspector.innerText(),/Operational/);

  await place(hunt,78,35,'Deer');
  await staff(hunt,8);
  await inspect(hunt,{keyboard:true});
  const huntProgress=inspector.locator('.worksite-delivery-progress');
  const catchStage=huntProgress.locator('li').filter({hasText:'Next catch'});
  await catchStage.getByText(/^In ~[0-9.,]+ days?$/).waitFor();
  assert.ok(await catchStage.getByRole('progressbar',{name:'Estimated next catch progress'}).isVisible());
  assert.match(await huntProgress.innerText(),/Haul[\s\S]*Estimated arrival at Millbank[\s\S]*In ~[0-9.,]+ days?/);
  await department('atlas');
  const nationNav=$('management-pages');
  await activate(nationNav.getByRole('button',{name:'Overview',exact:true}));
  await click('capital-focus');
  assert.equal(await $('entity-name').innerText(),'Millbank');
  await activate(nationNav.getByRole('button',{name:'Capital outlook',exact:true}));
  const source=page.locator('#capital-outlook').getByRole('button',{name:'Inspect '+hunt,exact:true});
  await source.waitFor({state:'visible'});
  await source.press('Enter');
  assert.equal(await $('entity-name').innerText(),hunt);
  assert.equal(await inspector.locator('[data-production="'+building(await read(),'hunting').id+'"]').count(),1);
  await chooseRecipe(hearth,'cook-deer');
  let cooked;
  for(let i=0;i<22;i++){
   current=await step(1);
   if(building(current,'communal-hearth').lastBatchDay===current.day){cooked=current;break;}
  }
  assert.ok(cooked,'Locally harvested and delivered game reached the hearth.');
  assert.equal(inventory(cooked)['cooked-game'],2);
  assert.equal(cooked.meals[town].eaten['cooked-game'],undefined);
  assert.equal(cooked.meals[town].shortfall,0);
  await staff(hunt,0,{viaRoster:true});
  current=await step(1);
  assert.equal(current.meals[town].eaten['cooked-game'],2);
  let shortage;
  for(let i=0;i<16;i++){
   const prior=current;
   current=await step(1);
   if(current.meals[town].shortfall){
    assert.equal(inventory(current)['pine-billets'],inventory(prior)['pine-billets']);
    assert.ok(building(current,'communal-hearth').lastBatchDay<current.day);
    shortage=current;
    break;
   }
  }
  assert.ok(shortage,'The hearth did not take raw food or use fuel during the shortage.');
  // The capital is already selected from the local roster. Use its own
  // building list instead of repositioning the map again late in the run.
  await click('entity-buildings-tab');
  await activate(inspector.getByRole('button',{name:hearth,exact:true}));
  await page.waitForFunction(name=>{
   const panel=document.getElementById('world-inspector'),title=document.getElementById('entity-name');
   return !panel.hidden&&title.textContent===name;
  },hearth);
  assert.equal(await $('entity-name').textContent(),hearth);
  assert.match(await inspector.textContent(),/Missing inputs/);
  assert.deepEqual(errors,[]);
  const contested=await page.evaluate(async()=>{
   const [{contestedFood},{worksiteFoodForecast},{foodForecastCard}]=await Promise.all([
    import('/tests/resource-pool-fixture.js'),import('/src/simulation/extraction.js'),import('/src/game-ui/worksite-food.js')
   ]);
   const {world,day,ready}=contestedFood();
   const after=day(ready);
   const site=ready.facilities.find(site=>!after.worksiteActivity[site.id].output['rabbits-meat']);
   const report=worksiteFoodForecast(ready,world,site,undefined,{compareStaffing:false});
   const card=foodForecastCard({showActual:false});
   document.body.append(card.root);
   card.update({...report,timingPending:true,settled:null,falling:true});
   const pending=card.root.textContent;
   card.update(report);
   const resolved=card.root.textContent;
   card.root.remove();
   return {pending,resolved,firstDeliveryDays:report.firstDeliveryDays};
  });
  assert.match(contested.pending,/Current pantry outlook[\s\S]*Nearby crews can change shared reserves/);
  assert.match(contested.resolved,/Estimated first delivery[\s\S]*Nearby crews can change shared reserves/);
  assert.ok(contested.firstDeliveryDays===null||contested.firstDeliveryDays>1);
  assert.doesNotMatch(contested.resolved,/guaranteed|will feed/i);
  await department('economy');
  await activate(page.locator('[data-management-page="industry"]'));
  const mill=$('industry-page');
  await mill.getByLabel('Workshop',{exact:true}).selectOption(building(await read(),'woodworking-shelter').id);
  await mill.getByLabel('Recipe',{exact:true}).selectOption('saw-oak');
  const orderButton=name=>mill.getByRole('button',{name,exact:true});
  await activate(orderButton('Add order'));
  await activate(orderButton('Pause'));
  await orderButton('Resume').waitFor();
  assert.match(await mill.locator('.mill-orders').textContent(),/Paused/);
  assert.equal(await mill.locator('.mill-orders .mill-status[data-tone=paused]').count(),1);
  assert.equal(await mill.locator('.mill-replacement').count(),4);
  assert.match(await mill.locator('.mill-replacement').first().textContent(),/Next expiry:|No issued cohort awaiting replacement/);
  await activate(orderButton('Resume'));
  await activate(orderButton('Cancel'));
  await activate(orderButton('Trace').first());
  assert.equal(await orderButton('Cancel').count(),0);
  assert.equal(await mill.getByLabel('Recipe',{exact:true}).inputValue(),'weave-baskets');
  assert.deepEqual(errors,[]);
  console.log('Fresh production campaign passed: harvest and haul oak, build and reopen, saw boards, spend boards on storage, cook delivered game, feed residents first.');
 }finally{await page.close();}
}
