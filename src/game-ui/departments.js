import {categories,graph,capabilities,hasCapability} from '../definitions/technologies.js';
import {buildGroups} from '../definitions/geographic.js';

// A page owns its component and availability. Departments with no available
// pages stay out of navigation and search until a campaign can use them.
const founded = ({founded}) => founded;
const planned = (id, label, preview) => ({id,label,preview,component:'department-preview',planned:true});
export const departments = [
 {id:'atlas', label:'Nation', order:10, pages:[
  {id:'overview', width:465, label:'Overview', component:'nation-page', keywords:'capital founding settlement'},
  {id:'capital-outlook', width:465, label:'Capital outlook', component:'capital-outlook-page',
   keywords:'capital settlement food plan reserves supply arrivals first settlement guide', available:founded},
  {id:'places', label:'Find places', component:'places-page', keywords:'focus nation settlement map', available:founded}
 ]},
 {id:'population', label:'Population', order:20, pages:[
  {id:'workforce', label:'Workforce', component:'population-page', keywords:'workers assigned unassigned census', available:founded},
  {id:'demographics',label:'Demographics',component:'demographics-page',width:460,keywords:'age population cohorts census',available:founded},
  {id:'settlement-trends',label:capabilities.get('settlement-records').label,width:570,component:'settlement-trends-page',
   keywords:'population history births deaths workforce census records growth',available:founded,requires:['settlement-records']}
 ]},
 {id:'economy', label:'Economy', order:30, pages:[
  {id:'industry',width:675,label:'Production & Industry',component:'industry-page',keywords:'manufacturing workshop orders domestic needs chains',available:founded},
  {id:'national-economy',width:675,label:'National economy',component:'national-economy-page',
   keywords:'specialization settlements economic planning supply demand imports exports agriculture reserves',available:founded},
  {id:'stockpile', width:410, label:'Stockpile', component:'economy-page', keywords:'capital inventory goods food wood logs stone tools', available:founded},
  {id:'food-overview',width:510,label:'Food outlook',component:'food-overview-page',keywords:'food rations pantry requirements production settlements',available:founded}
 ]},
 {id:'territory', label:'Territory', order:40, pages:[
  {id:'frontier',width:475,label:'Frontier',component:'frontier-page',keywords:'scout survey claim district frontier outpost contest',available:founded},
  {id:'expeditions',width:455,label:'Expeditions',component:'expeditions-page',keywords:'active scout survey expedition progress return',available:founded},
  {id:'holdings', label:'Holdings', component:'holdings-page', keywords:'claimed land area borders settlements', available:founded},
  {id:'source', label:'World data', component:'source-page', keywords:'geography import cells rivers source'}
 ]},
 {id:'development',label:'Construction & Development',railLabel:'Build',order:45,pages:[
  {id:'development',label:'All options',component:'development-page',width:480,buildGroup:'',
   keywords:'build plan placement construction catalogue',available:founded},
  ...buildGroups.map(({id,label})=>({id:'build-'+id,label,component:'development-page',width:480,buildGroup:id,available:founded}))
 ]},
 {id:'government',label:'Government',order:25,pages:[
  {id:'council',width:510,label:'Council',component:'council-page',keywords:'advisories objectives milestones government overview',available:founded},
  {id:'government-development',width:550,label:'Development',component:'government-development-page',keywords:'development stages civilization progression advancement recognition agriculture industry territory commerce',available:founded},
  {id:'government-institutions',width:510,label:'Institutions',component:'government-institutions-page',keywords:'government institution council hall public works records office authority regional seats',available:founded},
  {id:'government-programs',width:550,label:'Programs',component:'government-programs-page',keywords:'regional program food security industrial development public works housing authority',available:founded},
  {id:'civic-settlements',width:590,label:'Settlements',component:'civic-settlements-page',keywords:'ranks wellbeing settlement priorities encampment village town city charter regional seat',available:founded},
  {id:'policies',width:475,label:'Policies',component:'policies-page',keywords:'guild labour measured rations migration protect reserves frontier mandate levy',available:founded},
 ]},
 {id:'logistics',label:'Logistics',order:32,pages:[
  {id:'logistics',width:470,label:'Supply routes',component:'logistics-page',keywords:'supply routes carriers cargo deliveries stock transport logistics',available:founded}
 ]},
 {id:'trade',label:'Commerce',order:34,pages:[
  {id:'trade-markets',width:750,label:'Markets',component:'trade-markets-page',keywords:'local settlement stock demand price scarcity export market production',available:founded},
  {id:'trade-opportunities',width:520,label:'Opportunities',component:'trade-opportunities-page',keywords:'nearby partners commercial proposals import export',available:founded},
  {id:'barter',width:505,label:'Barter',component:'barter-page',keywords:'trade proposals exchange offers buy sell negotiation',available:founded},
  {id:'trade-contracts',width:540,label:'Contracts',component:'trade-contracts-page',keywords:'agreements recurring deliveries supply commitments',available:founded},
  {id:'caravans',width:475,label:'Caravans',component:'caravans-page',keywords:'active shipments cargo arrival recall barter gifts',available:founded},
  {id:'trade-dependencies',width:520,label:'Dependencies',component:'trade-dependencies-page',keywords:'source exposure supply disruption',available:founded},
  {id:'trade-history',width:540,label:'History',component:'trade-history-page',keywords:'completed deliveries exchange receipts trade history',available:founded}
 ]},
 {id:'research',label:'Research',order:46,pages:[
  {id:'research',width:760,label:'Research overview',component:'research-page',keywords:'technology knowledge fishing cultivation barley unlock research',available:founded},
  ...[...categories].map(([category,label])=>({id:'research-'+category,category,label,width:760,
   keywords:[...graph.values()].filter(d=>d.category===category).map(d=>d.name).join(' '),component:'research-page',available:founded}))
 ]},
 {id:'diplomacy',label:'Diplomacy',order:47,pages:[
  {id:'relations',width:475,label:'Contacts',component:'relations-page',keywords:'foreign relations nations neighbours first contact gifts standing',available:founded},
  {id:'treaties',width:475,label:'Treaties',component:'treaties-page',keywords:'agreement passage territorial access nonaggression pact envoys',available:founded},
  planned('diplomacy-relations','Relations','Review the nations you know and your standing with them.'),
  planned('diplomacy-treaties','Treaties','Review agreements and obligations between nations.'),
  planned('diplomacy-envoys','Envoys','Manage diplomatic contacts and offers.')
 ]},
 {id:'military',label:'Military',order:48,pages:[
  {id:'forces',width:475,label:'Military forces',component:'forces-page',keywords:'patrol recruit stand down combat defence equipment readiness war peace formations raid garrison',available:founded},
  planned('military-forces','Forces','Review the forces your nation has organized.'),
  planned('military-recruitment','Recruitment','Review who is eligible to serve and where recruits are assigned.'),
  planned('military-readiness','Readiness','Check whether your forces have the people and supplies they need.')
 ]},
 {id:'catalogue',label:'World Catalogue',railLabel:'Catalogue',order:55,utility:'before-search',pages:[
  {id:'catalogue',label:'World Catalogue',component:'catalogue-page',width:490,keywords:'items recipes resources species knowledge scenarios reference'}
 ]},
 {id:'history', label:'Chronicle', order:50, pages:[
  {id:'events', width:430, label:'Events', component:'chronicle-page', keywords:'history log founding date'}
 ]},
 {id:'settings', label:'Settings', order:60, utility:'after-search', pages:[
  {id:'appearance', label:'Appearance', component:'appearance-page', keywords:'theme transparency opacity blur highlight color'},
  {id:'gameplay', label:'Gameplay', component:'gameplay-page', keywords:'auto-pause hunger food shortage warnings simulation'},
  {id:'graphics', label:'Graphics', width:460, component:'graphics-page', keywords:'terrain rendering resolution orbital background'},
  {id:'environment', parent:'graphics', label:'Environment', width:440, component:'environment-page', keywords:'shadows canopy water fog sunlight day night'},
  {id:'storage', label:'Storage', component:'storage-page', keywords:'portable backup developer debug planet save export campaigns'}
 ]}
];

for(const department of departments)for(const page of department.pages)for(const id of page.requires??[]){
 if(!capabilities.has(id))throw Error('Unknown navigation capability: '+id);
}

export function availableDepartments(context) {
 return [...departments].sort((a,b)=>a.order-b.order).map(department=>{
  const byId=new Map(department.pages.map(page=>[page.id,page]));
  const available=page=>ancestors(page,byId).every(item=>!item.planned&&
   (!item.available||item.available(context))&&(item.requires??[]).every(id=>hasCapability(context.nation,id)));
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
