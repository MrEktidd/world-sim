// A page owns its component and availability. Departments with no available
// pages stay out of navigation and search until a campaign can use them.
const founded = ({founded}) => founded;
export const departments = [
 {id:'atlas', label:'Nation', icon:'globe', order:10, pages:[
  {id:'overview', width:465, label:'Overview', component:'nation-page', keywords:'capital founding settlement'},
  {id:'places', label:'Find places', component:'places-page', keywords:'focus nation settlement map', available:founded}
 ]},
 {id:'population', label:'Population', icon:'people', order:20, pages:[
  {id:'workforce', label:'Workforce', component:'population-page', keywords:'workers assigned unassigned census', available:founded},
  {id:'demographics',label:'Demographics',component:'demographics-page',keywords:'age population cohorts census',available:founded}
 ]},
 {id:'economy', label:'Economy', icon:'resource', order:30, pages:[
  {id:'stockpile', width:410, label:'Stockpile', component:'economy-page', keywords:'capital inventory goods food wood logs stone tools', available:founded},
  {id:'logistics', width:470, label:'Logistics', component:'logistics-page', keywords:'supply routes carriers cargo deliveries stock transport', available:founded}
 ]},
 {id:'territory', label:'Territory', icon:'region', order:40, pages:[
  {id:'holdings', label:'Holdings', component:'holdings-page', keywords:'claimed land area borders settlements', available:founded},
  {id:'source', label:'World data', component:'source-page', keywords:'geography import cells rivers source'}
 ]},
 {id:'development',label:'Construction & Development',icon:'plus',order:45,pages:[
  {id:'development',label:'Placement',component:'development-page',keywords:'build plan worksites gathering quarry farm settlement',available:founded},
  {id:'research',width:460,label:'Research',component:'research-page',keywords:'technology knowledge cultivation barley unlock',available:founded}
 ]},
 {id:'catalogue',label:'World Catalogue',icon:'inspect',order:47,pages:[
  {id:'catalogue',label:'World Catalogue',component:'catalogue-page',width:490,keywords:'items recipes resources species knowledge scenarios reference'}
 ]},
 {id:'history', label:'Chronicle', icon:'clock', order:50, pages:[
  {id:'events', width:430, label:'Events', component:'chronicle-page', keywords:'history log founding date'}
 ]},
 {id:'settings', label:'Settings', icon:'settings', order:60, utility:true, pages:[
  {id:'appearance', label:'Appearance', component:'appearance-page', keywords:'theme transparency opacity blur highlight color'},
  {id:'graphics', label:'Graphics', width:460, component:'graphics-page', keywords:'terrain rendering resolution orbital background'},
  {id:'environment', parent:'graphics', label:'Environment', width:440, component:'environment-page', keywords:'shadows canopy water fog sunlight day night'},
  {id:'storage', label:'Storage', component:'storage-page', keywords:'portable backup developer debug planet'}
 ]}
];

export function availableDepartments(context) {
 return [...departments].sort((a,b)=>a.order-b.order).map(department=>{
  const byId=new Map(department.pages.map(page=>[page.id,page]));
  const available=page=>ancestors(page,byId).every(item=>!item.available||item.available(context));
  return {...department,pages:department.pages.filter(available)};
 }).filter(department=>department.pages.length);
}

function ancestors(page, pages) {
 const path=[page];
 while(page.parent){
  page=pages.get(page.parent);
  if(!page||path.includes(page))throw new Error('Invalid management page hierarchy');
  path.unshift(page);
 }
 return path;
}

// A branch stays expanded while any of its pages is open.
export function pageTree(pages, selected) {
 const lineage=new Set(ancestors(pages.find(page=>page.id===selected),new Map(pages.map(page=>[page.id,page]))));
 const branch=parent=>pages.filter(page=>page.parent===parent).map(page=>({
  ...page, children:lineage.has(page)?branch(page.id):[]
 }));
 return branch(undefined);
}
