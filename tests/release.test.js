import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {OFFLINE_FILES} from '../offline-files.js';
import {APP_VERSION} from '../src/projects/project-schema.js';

test('static entry point, module graph, workers and offline shell agree',()=>{
 const html=readFileSync('index.html','utf8');
 assert.equal(JSON.parse(readFileSync('package.json','utf8')).version,APP_VERSION);
 assert.ok(html.includes('World Sim — Alpha '+APP_VERSION));
 assert.ok(readFileSync('offline-worker.js','utf8').includes("CACHE=PREFIX+'"+APP_VERSION+"'"));
 const shell=new Set(OFFLINE_FILES);
 assert.equal(shell.size,OFFLINE_FILES.length);
 for(const path of shell)assert.ok(existsSync(path),path);
 const imports=JSON.parse(html.split('<script type="importmap">')[1].split('</script>')[0]).imports;
 for(const file of Object.keys(imports))assert.ok(shell.has(file),file);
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
