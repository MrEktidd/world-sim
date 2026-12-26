import {roadLevels} from './exchange.js';
import {projects} from './civilization.js';
import {graph} from './technologies.js';
import {farmAreaLimitM2} from './cultivation.js';
import {registry} from '../resources/registry.js';
import {logGoods} from '../resources/timber.js';
import {plankGoods} from './production.js';
export const buildGroups=Object.freeze([
 {id:'settlements',label:'Settlements & Camps'},
 {id:'storage',label:'Storage'},
 {id:'workshops',label:'Workshops'},
 {id:'worksites',label:'Worksites'},
 {id:'infrastructure',label:'Infrastructure'}
]);
const worksite=(id,labourCategory,name,department,terrain,maxAreaM2,maxDistanceM,resourceGroups,capabilities,extra)=>({
 id,name,labourCategory,category:'worksite',buildGroup:'worksites',department,terrain,limits:{maxAreaM2,maxDistanceM},resourceGroups,capabilities,staffing:{required:3,maximum:12},...extra
});
const building=(id,labourCategory,name,buildGroup,department,capabilities,extra)=>({
 id,name,labourCategory,buildGroup,department,category:'building',terrain:'land',spacingM:12,correctionM:100,
 capabilities:['Construction',...capabilities],staffing:{required:2,maximum:8},...extra
});

const constructionLogs=amount=>({goods:logGoods,amount,label:'Any timber logs'});
const constructionStone=blocks=>({
 goods:['stone'],amount:blocks,
 alternative:{goods:['limestone-raw','obsidian-raw','gypsum-raw'],amount:blocks/100,label:'Compatible raw stone'}
});

export const geographicDefinitions=new Map([
 {id:'settlement',name:'Settlement',category:'settlement',buildGroup:'settlements',department:'holdings',terrain:'land',
  spacingM:75,correctionM:250,capabilities:['Population','Abstract housing']},
 worksite('food-gathering','food','Food gathering ground','stockpile','land',2e6,24000,['Plants'],['Gathering']),
 worksite('hunting','food','Hunting ground','stockpile','land',20e6,100000,['Wildlife'],['Hunting'],{expeditionDeliveryM:125000,maxProductionDistancePenaltyKm:24}),
 worksite('fishing','food','Fishing ground','stockpile','water',5e6,32000,['Freshwater','Marine'],['Fishing'],{expeditionDeliveryM:32000}),
 worksite('wood-gathering','materials','Wood gathering area','stockpile','land',3e6,24000,['Trees'],['Gathering']),
 worksite('stone-gathering','materials','Surface stone gathering area','stockpile','land',2e6,20000,['Stone and soil'],['Gathering']),
 building('logging-camp','materials','Logging camp','settlements','stockpile',['Employment','Storage','Worksite support'],{resource:'oak'}),
 building('worker-camp','services','Worker camp','settlements','workforce',['Accommodation','Worksite support']),
 building('stockpile','logistics','Basic stockpile','storage','stockpile',['Storage','Worksite support'],{storageProfile:'stockpile',activation:'immediate'}),
 building('warehouse','logistics','Warehouse','storage','stockpile',['Storage','Worksite support'],{significance:1,storageProfile:'warehouse'}),
 ...Object.values(projects).map(({id,name,logs,stone,hours,category,effect})=>
  building(id,category,name,id==='spear-workshop'?'workshops':'infrastructure',category==='military'?'forces':'council',[effect],{
   construction:{materials:[constructionLogs(logs),constructionStone(stone)],hours},
   staffing:id==='spear-workshop'?{required:1,maximum:3}:null
  })),
 building('records-office','government','Records Office','infrastructure','council',['Issue settlement charters when staffed'],{
  developmentStage:'settled',construction:{materials:[constructionLogs(2),constructionStone(5)],hours:24},
  staffing:{required:1,maximum:1}
 }),
 building('public-works','government','Public Works Office','infrastructure','council',['Delegated housing when staffed'],{
  developmentStage:'settled',construction:{materials:[constructionLogs(3),constructionStone(8)],hours:36},
  staffing:{required:1,maximum:1}
 }),
 building('toolmaker','processing','Toolmaker’s Workshop','workshops','stockpile',['Processing'],{
  construction:{materials:[constructionLogs(2),constructionStone(2)],hours:16},staffing:{required:1,maximum:2}
 }),
 building('woodworking-shelter','processing','Woodworking Shelter','workshops','stockpile',['Processing'],{
  construction:{materials:[constructionLogs(2),constructionStone(4)],hours:24},
  staffing:{required:1,maximum:2}
 }),
 building('communal-hearth','processing','Communal Hearth','workshops','stockpile',['Cooking'],{
  construction:{materials:[constructionLogs(1),constructionStone(8)],hours:16},
  staffing:{required:1,maximum:2}
 }),
 building('plank-storehouse','logistics','Plank Storehouse','storage','stockpile',['Storage'],{
  storageProfile:'warehouse',staffing:null,
  construction:{materials:[{goods:plankGoods,amount:6,label:'Any wooden planks'},constructionStone(4)],hours:32}
 }),
 building('granary','logistics','Granary','storage','stockpile',['Storage','Seed reserves'],{
  storageProfile:'granary',staffing:null,
  construction:{materials:[constructionLogs(4),constructionStone(5)],hours:32}
 }),
 building('drying-shed','processing','Drying Shed','workshops','stockpile',['Food preservation'],{
  construction:{materials:[constructionLogs(3),constructionStone(4)],hours:24},staffing:{required:1,maximum:3}
 }),
 building('grain-kitchen','processing','Grain Kitchen','workshops','stockpile',['Bulk cooking'],{
  construction:{materials:[constructionLogs(3),constructionStone(8),{goods:['tools','hafted-stone-axe'],amount:1}],hours:32},
  staffing:{required:1,maximum:4}
 }),
 building('food-storage','logistics','Primitive food storage','storage','stockpile',['Storage'],{storageProfile:'provisions',activation:'immediate',staffing:{required:1,maximum:4}}),
 worksite('farm','food','Farm','stockpile','land',farmAreaLimitM2,8000,['Plants'],['Cultivation','Employment'],{cultivation:true,staffing:{required:1,maximum:8}}),
 worksite('quarry','materials','Quarry','stockpile','land',1e6,16000,['Stone and soil'],['Extraction','Employment'],
  {requiresDeposit:true,operationKnowledge:'stone-extraction'}),
 building('pottery-kiln','processing','Pottery Kiln','workshops','stockpile',['Ceramics'],{
  construction:{materials:[constructionLogs(2),constructionStone(6)],hours:24},staffing:{required:1,maximum:3}
 }),
 building('loom-house','processing','Loom House','workshops','stockpile',['Textiles'],{
  construction:{materials:[constructionLogs(3),constructionStone(3)],hours:24},staffing:{required:1,maximum:3}
 }),
 building('marketplace','logistics','Marketplace','infrastructure','barter',['Trade'],{
  construction:{materials:[constructionLogs(3),constructionStone(6),{goods:['woven-cloth'],amount:2}],hours:32},staffing:null
 }),
 building('cellar','logistics','Food Cellar','storage','stockpile',['Food preservation'],{
  construction:{materials:[constructionLogs(2),constructionStone(10),{goods:['ceramic-jar'],amount:4}],hours:36},
  storageProfile:'cellar',staffing:null
 }),
 ...roadLevels.map(level=>building(level.id,'logistics',level.name+' works','infrastructure','logistics',['Transport'],{
  staffing:null,construction:{materials:[constructionLogs(level.logs),constructionStone(level.stone)],hours:level.hours}
 })),
 {id:'road',name:'Road',category:'infrastructure',buildGroup:'infrastructure',department:'holdings',upcoming:true,
  capabilities:['Transport']}
].map(definition=>[definition.id,definition]));

for(const d of graph.values()){
 for(const key of [...(d.infrastructure??[]),...(d.recipes??[]),...(d.plans??[])]){
  if(!geographicDefinitions.has(key))throw Error('Unknown site: '+key);
 }
 for(const key of d.plans??[])(geographicDefinitions.get(key).technology??=[]).push(d.id);
 for(const unlock of d.unlocks){
  if(unlock.type!=='place')continue;
  const site=geographicDefinitions.get(unlock.id);
  if(!site)throw Error('Unknown place: '+unlock.id);
  (site.technology??=[]).push(d.id);
  if(!d.inherited)site.placementKnowledge=d.id;
 }
}

export const geographicRules=Object.freeze({automaticSearchM:12000,localStorageM:1000});

export function eligibleResources(definition){
 return registry.natural.filter(resource=>definition.resourceGroups?.includes(resource.group)&&
  (definition.category!=='worksite'||definition.terrain==='water'||
   resource.components.habitat?.medium!=='sea'&&resource.components.habitat?.medium!=='fresh'));
}
