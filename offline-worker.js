import {OFFLINE_FILES,OPTIONAL_TERRAIN_FILES} from './offline-files.js';

const scope=self.registration.scope;
const PREFIX='worldbuilder-shell-'+encodeURIComponent(scope)+'-';
// Module URLs stay stable. The release-keyed cache is refreshed from the network at install.
const CACHE=PREFIX+'0.4.391';

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  for(let i=0;i<OFFLINE_FILES.length;i+=8)
   await cache.addAll(OFFLINE_FILES.slice(i,i+8)
    .map(path=>new Request(new URL(path,scope),{cache:'reload'})));
  // A Pages deployment can briefly serve the previous entry point alongside
  // the newer worker. Do not advertise that mixed shell as ready.
  const release=CACHE.slice(PREFIX.length);
  const html=await (await cache.match(new URL('./index.html',scope))).text();
  const main=await (await cache.match(new URL('./src/main.js',scope))).text();
  const schema=await (await cache.match(new URL('./src/projects/project-schema.js',scope))).text();
  if(!html.includes('data-world-sim-release="'+release+'"')||
     !main.includes("dataset.worldSimRelease!=='"+release+"'")||
     !schema.includes("APP_VERSION = '"+release+"'"))
   throw Error('Release files are still publishing. Try again later.');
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

// Only the requesting client has consented and saved. Do not switch an
// unrelated open campaign to a new module graph.
self.addEventListener('message',event=>{
 if(event.data?.type!=='world-sim:activate-release'||!event.ports[0])return;
 const reply=event.ports[0];
 event.waitUntil((async()=>{
  try{
   const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   const own=clients.filter(client=>client.url.startsWith(scope));
   if(own.length!==1||own[0].id!==event.source?.id){
    reply.postMessage({ok:false,error:'Close the other World Sim tabs, then try the update again.'});
    return;
   }
   await self.skipWaiting();
   reply.postMessage({ok:true});
  }catch(error){reply.postMessage({ok:false,error:error.message});}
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
