import assert from 'node:assert/strict';

export async function checkMobilePinch(browser, baseUrl = 'http://localhost:8080') {
 const page = await browser.newPage({
  viewport: {width: 460, height: 840},
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
  locale: 'en-US'
 });
 try {
  await page.goto(baseUrl);
  await page.getByRole('button', {name:'Explore Damia'}).tap();
  await page.waitForFunction(() => document.getElementById('status').textContent === 'Atlas ready'
   && !document.getElementById('import').disabled);
  for(const width of [320,390,460]){
   await page.setViewportSize({width,height:840});
   const globe=await page.locator('#globe').boundingBox();
   assert.equal(globe.width,width);
   for(const selector of ['#project-backup','#atlas-thematic-mode-trigger','#studio-map-actions','#global-search-open']){
    const box=await page.locator(selector).boundingBox();
    assert.ok(box.x>=0&&box.x+box.width<=width,selector+' fits the mobile viewport');
   }
  }
  await page.locator('[data-workspace=data]').tap();
  await page.locator('#studio-fold').tap();
  await page.locator('#studio-tools-toggle').tap();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#studio-tools').isVisible(),false);
  const cdp = await page.context().newCDPSession(page);
  const globe = await page.locator('#globe').boundingBox();
  const x = Math.round(globe.x + globe.width / 2);
  const y = Math.round(globe.y + globe.height / 2);
  const finger = (id, offset) => ({id, x: x + offset, y});
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints});
  const altitude = () => page.evaluate(() =>
   Number(document.getElementById('planet-altitude').textContent.match(/[0-9,.]+/)?.[0].replaceAll(',', '')));
  const waitForZoom = (before, factor) => page.waitForFunction(({before, factor}) => {
   const current = Number(document.getElementById('planet-altitude').textContent
    .match(/[0-9,.]+/)?.[0].replaceAll(',', ''));
   return factor < 1 ? current < before * factor : current > before * factor;
  }, {before, factor});
  const pinch = async (start, end) => {
   await touch('touchStart', [finger(1, -start)]);
   await touch('touchStart', [finger(1, -start), finger(2, start)]);
   await touch('touchMove', [finger(1, -end), finger(2, end)]);
   await touch('touchEnd', []);
  };

  assert.match(await page.locator('#hint').textContent(), /Pinch to zoom/);
  const initial = await altitude();
  await pinch(32, 72);
  await waitForZoom(initial, .65);
  const closer = await altitude();
  await pinch(72, 32);
  await waitForZoom(closer, 1.4);
  assert.equal(await page.locator('#inspector').isVisible(), false, 'Pinch must not inspect on release');
  await page.touchscreen.tap(x, y);
  assert.equal(await page.locator('#inspector').isVisible(), true, 'A fresh tap still inspects the globe');

  await page.locator('[data-mode="3"]').tap();
  await page.getByRole('button', {name: 'Paint Copper', exact: true}).tap();
  const beforePaintPinch = await altitude();
  await pinch(32, 65);
  await waitForZoom(beforePaintPinch, .8);
  const undo = page.getByRole('button', {name: 'Undo paint stroke', exact: true, includeHidden: true});
  assert.notEqual(await undo.getAttribute('hidden'), null, 'The first finger must not leave a paint stroke during a pinch');
  await page.touchscreen.tap(x, y);
  await page.locator('#studio-resource-toggle').tap();
  await undo.waitFor({state: 'visible'});
  console.log('PASS: mobile pinch to zoom in and out, tap to inspect, and pinch without leaving paint.');
 } finally {
  await page.close();
 }
}
