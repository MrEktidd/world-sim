const CHECK_INTERVAL=5*60_000;
const MIN_CHECK_INTERVAL=60_000;
const ACTIVATE='world-sim:activate-release';

function requestActivation(worker){
 return new Promise((resolve,reject)=>{
  const channel=new MessageChannel();
  const finish=(method,value)=>{clearTimeout(timeout);channel.port1.close();method(value);};
  const timeout=setTimeout(()=>finish(reject,Error('The update did not respond. Please try again.')),15_000);
  channel.port1.onmessage=({data})=>{
   if(data?.ok)finish(resolve);
   else finish(reject,Error(data?.error||'The update could not start.'));
  };
  try{worker.postMessage({type:ACTIVATE},[channel.port2]);}
  catch(error){finish(reject,error);}
 });
}

// An installed worker stays waiting until an explicit, saved restart.
// Never refresh a live campaign merely because another worker was found.
export async function installReleaseUpdates({
 buttons,prepareRestart,showProgress,finishProgress,reportError,
 serviceWorkers=navigator.serviceWorker,reload=()=>location.reload(),
 workerUrl=new URL('../../offline-worker.js',import.meta.url)
}){
 if(!serviceWorkers||location.protocol==='file:')return;
 let registration,applying=false,restarting=false,lastCheck=-Infinity,reloadTimer;
 function render(){
  const controlled=Boolean(serviceWorkers.controller);
  const ready=controlled&&registration?.waiting?.state==='installed';
  const downloading=controlled&&registration?.installing;
  for(const button of buttons){
   button.hidden=!ready&&!downloading&&!applying;
   button.disabled=applying||!ready;
   button.textContent=applying?'Restarting…':ready?'Update ready':'Downloading update…';
   button.setAttribute('aria-label',ready&&!applying?'Update ready: save and restart':button.textContent);
  }
 }
 function restart(){
  if(restarting){
   restarting=false;
   clearTimeout(reloadTimer);
   reload();
  }
 }
 serviceWorkers.addEventListener('controllerchange',()=>{if(restarting)restart();else render();});
 function watch(worker){
  if(!worker)return;
  worker.addEventListener('statechange',render);
  render();
 }
 async function check(){
  if(!registration||applying||document.hidden||navigator.onLine===false||Date.now()-lastCheck<MIN_CHECK_INTERVAL)return;
  lastCheck=Date.now();
  try{await registration.update();}catch{/* offline or a release still publishing */}
  render();
 }
 async function apply(){
  if(applying||!serviceWorkers.controller||!registration?.waiting)return;
  applying=true;render();
  let prepared=false;
  try{
   // The caller locks input and drains the real project save before any
   // request to activate the worker can be made.
   await prepareRestart();
   prepared=true;
   showProgress('Applying the downloaded release…');
   const worker=registration.waiting;
   if(!worker)throw Error('The update is no longer waiting. Please check again.');
   restarting=true;
   await requestActivation(worker);
   // Normally controllerchange reloads immediately. A fallback reload is
   // safe after the worker confirmed activation and all edits were saved.
   if(restarting)reloadTimer=setTimeout(restart,15_000);
  }catch(error){
   if(!restarting||registration.waiting?.state==='installed'){
    restarting=false;
    clearTimeout(reloadTimer);
    applying=false;
    finishProgress();
    reportError(error.message);
    render();
   }else if(prepared){
    restart();
   }
  }
 }
 for(const button of buttons)button.addEventListener('click',apply);
 try{
  registration=await serviceWorkers.register(workerUrl,{type:'module',updateViaCache:'none'});
 }catch{return;}
 registration.addEventListener('updatefound',()=>watch(registration.installing));
 watch(registration.installing);
 watch(registration.waiting);
 render();
 // The registration call already checks for updates. Check again only on
 // returning to the app, reconnecting, or occasional visible-session polls.
 lastCheck=Date.now();
 window.addEventListener('focus',check);
 window.addEventListener('online',check);
 document.addEventListener('visibilitychange',check);
 setInterval(check,CHECK_INTERVAL);
}
