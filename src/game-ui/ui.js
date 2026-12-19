export function element(tag, text, className) {
 const node = document.createElement(tag);
 if (text != null) node.textContent = text;
 if (className) node.className = className;
 return node;
}

export function button(label, action, className) {
 const node=element('button',label,className);
 node.type='button';
 node.onclick=action;
 return node;
}

export function stats(list, rows) {
 const content=document.createDocumentFragment();
 for(const [name,value] of rows){
  const detail=element('dd');
  if(value instanceof Node) detail.append(value);
  else detail.textContent=typeof value==='number'
   ?value.toLocaleString(undefined,{maximumFractionDigits:2}):value;
  content.append(element('dt',name),detail);
 }
 list.replaceChildren(content);
}

export function metricTiles(list,rows){
 list.replaceChildren(...rows.map(([label,value])=>{
  const tile=element('div');
  tile.append(element('dt',label),element('dd',typeof value==='number'?value.toLocaleString():value));
  return tile;
 }));
}

export function readPreference(key) {
 try { return JSON.parse(localStorage.getItem(key)) ?? {}; }
 catch { return {}; }
}

export function savePreference(key, value) {
 try { localStorage.setItem(key,JSON.stringify(value)); }
 catch { /* The current session stays usable without browser storage. */ }
}

export function dataTable(table, columns, rows) {
 const head=element('thead'), header=element('tr'), body=element('tbody');
 for(const column of columns){
  const title=element('th',column);
  title.scope='col';
  header.append(title);
 }
 head.append(header);
 for(const row of rows){
  const entry=element('tr');
  for(const value of row){
   const cell=element('td');
   if(value instanceof Node)cell.append(value);
   else cell.textContent=typeof value==='number'?value.toLocaleString():value;
   entry.append(cell);
  }
  body.append(entry);
 }
 table.replaceChildren(head,body);
}

export function status(text, className='muted') {
 const node=element('p',text,className);
 node.setAttribute('role','status');
 return node;
}

export function progress(label) {
 const node=element('progress',null,'ui-progress');
 node.setAttribute('aria-label',label);
 return node;
}

// Only deliberate input handlers call this. Ordinary UI refreshes never
// start motion or hold up focus, paint, or state changes.
const pageReveals=new WeakMap();
export function revealWorkspace(target,{shift=true}={}){
 if(!target)return;
 pageReveals.get(target)?.cancel();
 pageReveals.delete(target);
 if(typeof target.animate!=='function'||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const frames=shift?[{opacity:.82,translate:'0 3px'},{opacity:1,translate:'0 0'}]:[{opacity:.86},{opacity:1}];
 const animation=target.animate(frames,{duration:150,easing:'cubic-bezier(.2,.7,.25,1)'});
 animation.id='workspace-reveal';
 pageReveals.set(target,animation);
}
