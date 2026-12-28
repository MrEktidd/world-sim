import * as store from './project-store.js';
import {metadata} from './project-schema.js';

const $=id=>document.getElementById(id);
const element=(tag,text,className)=>{
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 if(className)node.className=className;
 return node;
};
const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium'});
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
function bytes(value){
 return value>=1024*1024?number.format(value/(1024*1024))+' MB':number.format(value/1024)+' KB';
}

export class ProjectLauncher {
 constructor(actions){
  this.actions=actions;
  this.urls=[];
  for(const id of ['quick-start','sample-setup'])$(id).onclick=()=>this.run('Opening The Amber Sound…',async()=>{
   const response=await fetch(new URL('../../assets/amber-sound.json',import.meta.url));
   if(!response.ok)throw Error('Sample geography unavailable. Reconnect to download the offline files.');
   const file=new File([await response.blob()],'Amber Sound.json',{type:'application/json'});
   await actions.create([file],message=>this.message(message),null,id==='quick-start');
  });
  $('create-world').onclick=()=>{this.upgradeId=null;$('create-world-files').click();};
  $('open-world-file').onclick=()=>$('world-archive-file').click();
  $('create-world-files').onchange=event=>{
   const files=Array.from(event.target.files);
   event.target.value='';
   const previous=this.upgradeId;
   this.upgradeId=null;
   if(files.length)this.run('Reading world geography…',()=>actions.create(files,message=>this.message(message),previous));
  };
  $('world-archive-file').onchange=event=>{
   const file=event.target.files[0];
   event.target.value='';
   if(file)this.run('Reading the archive…',()=>actions.import(file,message=>this.message(message)));
  };
  $('project-dialog').addEventListener('close',()=>{
   const previous=this.dialogTrigger;
   if(previous?.isConnected)previous.focus();
  });
 }
 message(text,error=false){
  $('project-message').textContent=text;
  $('project-message').classList.toggle('project-error',error);
 }
 setBusy(busy){
  this.busy=busy;
  $('project-library').inert=busy;
  $('project-library').setAttribute('aria-busy',String(busy));
  const dialog=$('project-dialog');
  if(dialog.open)dialog.close();
 }
 async run(message,operation){
  if(this.busy)return;
  this.setBusy(true);
  this.message(message);
  try{
   await operation();
   this.message('');
   if(!$('project-launcher').hidden)await this.refresh();
  }catch(error){this.message(error.message||'The campaign operation failed.',true);}
  finally {this.setBusy(false);}
 }
 async show(){
  $('project-launcher').hidden=false;
  $('atlas-app').hidden=true;
  document.body.classList.add('launcher-open');
  await this.refresh();
 }
 hide(){
  $('project-launcher').hidden=true;
  $('atlas-app').hidden=false;
  document.body.classList.remove('launcher-open');
  this.releaseThumbnails();
  $('projects-back').focus();
 }
 releaseThumbnails(){
  for(const url of this.urls)URL.revokeObjectURL(url);
  this.urls=[];
 }
 async refresh(){
  const projects=(await store.listProjects()).sort((a,b)=>b.modifiedAt.localeCompare(a.modifiedAt));
  this.releaseThumbnails();
  const active=projects.filter(project=>!project.archived);
  const archived=projects.filter(project=>project.archived);
  $('world-list').replaceChildren(...active.map(project=>this.card(project)));
  $('archived-world-list').replaceChildren(...archived.map(project=>this.card(project)));
  $('archived-worlds').hidden=!archived.length;
  $('world-list-empty').hidden=Boolean(active.length);
 }
 action(text, handler){
  const node=element('button',text);
  node.type='button';
  node.onclick=handler;
  return node;
 }
 card(project){
  const article=element('article',null,'project-card');
  const visual=element('div',null,'project-art');
  if(project.thumbnail){
   const image=element('img');
   image.alt='';
   image.loading='lazy';
   const url=URL.createObjectURL(project.thumbnail);
   this.urls.push(url);
   image.src=url;
   visual.append(image);
  }
  const body=element('div',null,'project-card-body');
  const headline=element('h3',project.name);
  const info=element('p',project.description,'project-description');
  if(!project.description)info.hidden=true;
  const size=project.planet.radiusKm?number.format(project.planet.radiusKm)+' km radius':'Planet size unset';
  const stats=element('p',size+' · '+bytes(project.foundationBytes)+' foundation','project-meta');
  const changed=element('p','Saved '+date.format(new Date(project.modifiedAt))+' · Created '+date.format(new Date(project.createdAt)),'project-meta');
  const buttons=element('div',null,'project-card-actions');
  const open=this.action(project.simulationVersion?'Open':'Start Dawn copy',()=>this.run('Opening '+project.name+'…',()=>this.actions.open(project.id,message=>this.message(message))));
  open.className='primary';
  const more=element('details',null,'project-menu');
  const trigger=element('summary','Manage');
  trigger.dataset.buttonMotion='';
  more.append(trigger);
  const menu=element('div',null,'project-menu-items');
  menu.dataset.dropdownReveal='';
  if(project.provider==='legacy-cache')menu.append(this.action('Copy with original source',()=>{
   this.upgradeId=project.id;
   $('create-world-files').click();
  }));
  menu.append(
   this.action('Edit details',event=>this.edit(project,event.currentTarget)),
   this.action('Duplicate',()=>this.run('Duplicating campaign…',()=>store.duplicateProject(project.id,project.name.length>93?project.name.slice(0,93)+' copy':project.name+' copy'))),
   this.action('Export .world',()=>this.run('Packing campaign…',()=>this.actions.export(project.id,message=>this.message(message)))),
   this.action('Checkpoints',event=>this.checkpoints(project,event.currentTarget)),
   this.action(project.archived?'Unarchive':'Archive',()=>this.run('Updating library…',()=>store.updateMetadata(project.id,{archived:!project.archived}))),
   this.action('Delete',()=>{
    if(confirm('Permanently delete “'+project.name+'” and its local checkpoints? Export a backup first if you want to keep it.'))
     this.run('Deleting campaign…',()=>store.deleteProject(project.id));
   })
  );
  more.append(menu);
  buttons.append(open,more);
  body.append(headline,info,stats,changed,buttons);
  article.append(visual,body);
  return article;
 }
 dialog(title,trigger){
  const dialog=$('project-dialog');
  this.dialogTrigger=trigger;
  $('project-dialog-title').textContent=title;
  const body=$('project-dialog-body');
  body.replaceChildren();
  if(!dialog.open)dialog.showModal();
  return body;
 }
 edit(project,trigger){
  const body=this.dialog('Campaign details',trigger);
  const form=element('form',null,'project-form');
  const name=element('input'), description=element('textarea');
  name.value=project.name;
  name.maxLength=100;
  name.required=true;
  description.value=project.description;
  description.rows=4;
  description.maxLength=1000;
  const nameLabel=element('label','Name');
  const descLabel=element('label','Description');
  nameLabel.append(name);
  descLabel.append(description);
  const submit=element('button','Save details','primary');
  submit.type='submit';
  form.append(nameLabel,descLabel,submit);
  form.onsubmit=event=>{
   event.preventDefault();
   this.run('Saving details…',()=>store.updateMetadata(project.id,metadata(name.value,description.value)));
  };
  body.append(form);
  name.focus();
 }
 async checkpoints(project,trigger){
  const body=this.dialog('Checkpoints · '+project.name,trigger);
  body.textContent='Loading checkpoints…';
  try{
   const entries=await store.listCheckpoints(project.id);
   if(!$('project-dialog').open)return;
   body.replaceChildren();
   const form=element('form',null,'project-form');
   const input=element('input');
   input.required=true;
   input.maxLength=80;
   const label=element('label','Checkpoint name');
   label.append(input);
   const create=element('button','Create checkpoint','primary');
   form.append(label,create);
   form.onsubmit=event=>{
    event.preventDefault();
    const name=input.value.trim();
    if(name)this.run('Creating checkpoint…',()=>store.createCheckpoint(project.id,name));
   };
   body.append(form);
   for(const entry of entries){
    const row=element('section',null,'checkpoint-row');
    row.append(element('strong',entry.name),element('p',date.format(new Date(entry.createdAt)),'project-meta'));
    const actions=element('div',null,'project-card-actions');
    actions.append(
     this.action('Restore',()=>{
      if(confirm('Restore “'+entry.name+'”? The current version will be saved as a checkpoint.'))
       this.run('Restoring checkpoint…',()=>store.restoreCheckpoint(project.id,entry.id));
     }),
     this.action('Duplicate',()=>this.run('Duplicating checkpoint…',()=>store.duplicateProject(project.id,project.name.slice(0,85)+' — checkpoint',entry.id))),
     this.action('Remove checkpoint',()=>{
      if(confirm('Remove checkpoint “'+entry.name+'”?'))this.run('Removing checkpoint…',()=>store.deleteCheckpoint(project.id,entry.id));
     })
    );
    row.append(actions);
    body.append(row);
   }
  }catch(error){body.textContent=error.message;}
 }
}
