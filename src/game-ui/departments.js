// A page owns its component and availability. Departments with no available
// pages stay out of navigation and search until a campaign can use them.
const founded = ({founded}) => founded;
export const departments = [
 {id:'atlas', label:'Nation', icon:'globe', order:10, pages:[
  {id:'overview', label:'Overview', component:'nation-page', keywords:'capital founding settlement'},
  {id:'places', label:'Find places', component:'places-page', keywords:'focus nation settlement map', available:founded}
 ]},
 {id:'population', label:'Population', icon:'people', order:20, pages:[
  {id:'workforce', label:'Workforce', component:'population-page', keywords:'workers assigned unassigned census', available:founded}
 ]},
 {id:'economy', label:'Economy', icon:'resource', order:30, pages:[
  {id:'stockpile', label:'Stockpile', component:'economy-page', keywords:'capital inventory goods food timber stone tools', available:founded}
 ]},
 {id:'territory', label:'Territory', icon:'region', order:40, pages:[
  {id:'holdings', label:'Holdings', component:'holdings-page', keywords:'claimed land area borders settlements', available:founded},
  {id:'source', label:'World data', component:'source-page', keywords:'geography import cells rivers source'}
 ]},
 {id:'history', label:'Chronicle', icon:'clock', order:50, pages:[
  {id:'events', label:'Events', component:'chronicle-page', keywords:'history log founding date'}
 ]},
 {id:'settings', label:'Settings', icon:'settings', order:60, utility:true, pages:[
  {id:'appearance', label:'Appearance', component:'appearance-page', keywords:'theme transparency opacity blur highlight color'},
  {id:'graphics', label:'Graphics', component:'graphics-page', keywords:'environment terrain rendering resolution orbital background'},
  {id:'storage', label:'Storage', component:'storage-page', keywords:'portable backup developer debug planet'}
 ]}
];

export function availableDepartments(context) {
 return [...departments].sort((a,b)=>a.order-b.order).map(department=>({
  ...department,
  pages:department.pages.filter(page=>!page.available || page.available(context))
 })).filter(department=>department.pages.length);
}
