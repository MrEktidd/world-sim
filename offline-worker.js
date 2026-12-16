import {OFFLINE_FILES,OPTIONAL_TERRAIN_FILES} from './offline-files.js?v=0.3.35';

const scope=self.registration.scope;
const PREFIX='worldbuilder-shell-'+encodeURIComponent(scope)+'-';
// UI revisions refresh the installed shell without changing the campaign release.
const CACHE=PREFIX+'0.3.35'+'-storage-ledger-inset';

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  for(let i=0;i<OFFLINE_FILES.length;i+=8)
   await cache.addAll(OFFLINE_FILES.slice(i,i+8)
    .map(path=>new Request(new URL(path,scope),{cache:'reload'})));
  await Promise.allSettled(OPTIONAL_TERRAIN_FILES.map(path=>
   cache.add(new Request(new URL(path,scope),{cache:'reload'}))));
 })());
});

self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const name of await caches.keys()){
   if(name.startsWith(PREFIX)&&name!==CACHE)await caches.delete(name);
  }
  await self.clients.claim();
 })());
});

self.addEventListener('fetch',event=>{
 const {request}=event;
 if(request.method!=='GET'||!request.url.startsWith(scope))return;
 const path=new URL(request.url).pathname.slice(new URL(scope).pathname.length);
 const navigation=request.mode==='navigate'&&(path===''||path==='index.html');
 if(!navigation&&!path.startsWith('src/')&&!path.startsWith('assets/'))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  const key=navigation?new URL('./index.html',scope).href:request;
  const shell=navigation||path.startsWith('src/');
  const terrainAsset=OPTIONAL_TERRAIN_FILES.includes('./'+path)||path.startsWith('assets/icons/');
  if(shell||terrainAsset){
   const installed=await cache.match(key,{ignoreSearch:true});
   if(installed)return installed;
  }
  try{
   const response=await fetch(request);
   // Keep the installed shell intact while a newer release is arriving.
   if(response.ok&&path.startsWith('assets/'))await cache.put(key,response.clone()).catch(()=>{});
   return response;
  }catch(error){
   const cached=await cache.match(key,{ignoreSearch:true});
   if(!cached)throw error;
   return cached;
  }
 })());
});
