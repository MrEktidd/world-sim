import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {OFFLINE_FILES} from '../offline-files.js';
import {APP_VERSION} from '../src/projects/project-schema.js';

test('static entry point, module graph, workers and offline shell agree',()=>{
 const html=readFileSync('index.html','utf8');
 assert.equal(JSON.parse(readFileSync('package.json','utf8')).version,APP_VERSION);
 assert.ok(html.includes('World Sim — Alpha '+APP_VERSION));
 assert.ok(html.includes('data-world-sim-release="'+APP_VERSION+'"'));
 const main=readFileSync('src/main.js','utf8');
 assert.ok(main.includes("dataset.worldSimRelease!=='"+APP_VERSION+"'"));
 assert.ok(main.includes("searchParams.get('release')!=='"+APP_VERSION+"'"));
 assert.ok(main.includes("searchParams.set('release','"+APP_VERSION+"')"));
 for(const [,stylesheet] of html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)){
  assert.ok(stylesheet.endsWith('?v='+APP_VERSION),stylesheet+' must use current release marker');
  assert.ok(OFFLINE_FILES.includes(stylesheet.split('?')[0]),stylesheet+' must be available offline');
 }
 assert.ok(readFileSync('offline-worker.js','utf8').includes("CACHE=PREFIX+'"+APP_VERSION+"'"));
 const shell=new Set(OFFLINE_FILES);
 assert.equal(shell.size,OFFLINE_FILES.length);
 for(const path of shell)assert.ok(existsSync(path),path);
 assert.ok(!html.includes('type="importmap"'), 'a page-only import map splits page and worker module addresses');
 assert.match(html, /<script type="module" src="\.\/src\/main\.js"><\/script>/);
 const serviceWorker=readFileSync('offline-worker.js','utf8');
 assert.match(serviceWorker,/cache:'reload'/);
 assert.match(readFileSync('src/projects/release-updates.js','utf8'),/updateViaCache:'none'/);
 assert.ok(shell.has('./src/projects/release-updates.js'));
 assert.match(html,/id="game-update"/);
 assert.match(html,/id="launcher-update"/);
 const moduleFiles=['./index.html','./offline-worker.js','./tests/terrain-webgl.html',...[...shell].filter(path=>path.endsWith('.js'))];
 for(const path of moduleFiles){
  const source=readFileSync(path,'utf8');
  assert.doesNotMatch(source,/['"]\.{1,2}\/[^'"\s?#]+\.js[?#][^'"]*['"]/,path+' must use canonical module URLs');
 }
 for(const path of shell){
  if(!path.endsWith('.js'))continue;
  const source=readFileSync(path,'utf8');
  for(const [,dependency] of source.matchAll(/['"]((?:\.\.?\/)[^'"]+?\.js)(?:\?[^'"]*)?['"]/g)){
   const target='.'+new URL(dependency,new URL(path,'https://local.test/')).pathname;
   if(target!=='./offline-worker.js')assert.ok(shell.has(target),path+' needs '+target);
  }
 }
 for(const file of ['terrain-3d-renderer','forest-renderer','studio/studio','studio/article-editor','world/territory-editor'])
  assert.ok(!shell.has('./src/'+file+'.js'));
});
