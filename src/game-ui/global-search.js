import {button, element} from './ui.js';

export class GlobalSearch {
 constructor(providers, enabled) {
  this.providers=providers;
  this.dialog=document.getElementById('global-search');
  this.query=document.getElementById('global-search-query');
  this.results=document.getElementById('global-search-results');
  this.status=document.getElementById('global-search-status');
  this.query.oninput=()=>this.render();
  document.getElementById('global-search-open').onclick=()=>this.open();
  document.addEventListener('keydown',event=>{
   if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='k'&&enabled()){
    event.preventDefault();
    this.open();
   }
  });
  this.dialog.addEventListener('keydown',event=>{
   const items=[...this.results.querySelectorAll('button')];
   if(!items.length)return;
   const index=items.indexOf(document.activeElement);
   if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault();
    const next=event.key==='ArrowDown'?index+1:index<0?items.length-1:index-1;
    if(next<0)this.query.focus();
    else items[next%items.length].focus();
   }
   if(event.key==='Enter'&&event.target===this.query){
    event.preventDefault();
    items[0].click();
   }
  });
 }

 open(){
  if(this.dialog.open){this.query.select();return;}
  this.query.value='';
  this.render();
  this.dialog.showModal();
  this.query.focus();
 }

 render(){
  const query=this.query.value.trim().toLowerCase();
  const terms=query.split(/\s+/).filter(Boolean);
  const matches=[];
  for(const provider of this.providers){
   for(const result of provider(query)){
    const title=result.title.toLowerCase();
    const indexed=(result.title+' '+result.group+' '+(result.keywords??'')).toLowerCase();
    if(terms.every(term=>indexed.includes(term)))
     matches.push({result,rank:title===query?0:title.startsWith(query)?1:2});
   }
  }
  const results=matches.sort((a,b)=>a.rank-b.rank).slice(0,24);
  this.results.replaceChildren(...results.map(({result})=>{
   const row=element('li');
   const control=button(null,()=>{
    this.dialog.close();
    result.open();
   });
   control.append(element('strong',result.title), element('span',result.group,'muted'));
   row.append(control);
   return row;
  }));
  this.status.textContent=!results.length?'No matching pages or places.':
   matches.length>results.length?'Showing the first '+results.length+' matches.':results.length+' results';
 }
}
