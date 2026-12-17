import {farmAreaLimitM2} from './cultivation.js';
import {registry} from '../resources/registry.js';
import {plankGoods} from './production.js';
const worksite=(id,name,department,terrain,maxAreaM2,maxDistanceM,resourceGroups,capabilities,extra)=>({
 id,name,category:'worksite',department,terrain,limits:{maxAreaM2,maxDistanceM},resourceGroups,capabilities,staffing:{required:3,maximum:12},...extra
});
const building=(id,name,department,capabilities,extra)=>({
 id,name,department,category:'building',terrain:'land',spacingM:12,correctionM:100,
 capabilities:['Construction',...capabilities],staffing:{required:2,maximum:8},...extra
});

const constructionStone=blocks=>({
 goods:['stone'],amount:blocks,
 alternative:{goods:['limestone-raw','obsidian-raw','gypsum-raw'],amount:blocks/100}
});

export const geographicDefinitions=new Map([
 {id:'settlement',name:'Settlement',category:'settlement',department:'holdings',terrain:'land',
  spacingM:75,correctionM:250,capabilities:['Population','Abstract housing']},
 worksite('food-gathering','Food gathering ground','stockpile','land',2e6,12000,['Plants'],['Gathering']),
 worksite('hunting','Hunting ground','stockpile','land',20e6,24000,['Wildlife'],['Hunting']),
 worksite('fishing','Fishing ground','stockpile','water',5e6,16000,['Freshwater','Marine'],['Fishing']),
 worksite('wood-gathering','Wood gathering area','stockpile','land',3e6,12000,['Trees'],['Gathering']),
 worksite('stone-gathering','Surface stone gathering area','stockpile','land',2e6,10000,['Stone and soil'],['Gathering']),
 building('logging-camp','Logging camp','stockpile',['Employment','Storage','Worksite support'],{resource:'oak'}),
 building('worker-camp','Worker camp','workforce',['Accommodation','Worksite support']),
 building('stockpile','Basic stockpile','stockpile',['Storage','Worksite support'],{storageProfile:'stockpile',activation:'immediate'}),
 building('warehouse','Warehouse','stockpile',['Storage','Worksite support'],{technology:['permanent-storage'],significance:1,storageProfile:'warehouse'}),
 building('woodworking-shelter','Woodworking Shelter','stockpile',['Processing'],{
  technology:['woodworking','primitive-shelter'],construction:{materials:[{goods:['wood'],amount:12},constructionStone(4)],hours:24},
  staffing:{required:1,maximum:2}
 }),
 building('communal-hearth','Communal Hearth','stockpile',['Cooking'],{
  technology:['fire-making'],construction:{materials:[{goods:['wood'],amount:4},constructionStone(8)],hours:16},
  staffing:{required:1,maximum:2}
 }),
 building('plank-storehouse','Plank Storehouse','stockpile',['Storage'],{
  technology:['woodworking','primitive-shelter'],storageProfile:'warehouse',staffing:null,
  construction:{materials:[{goods:plankGoods,amount:6},constructionStone(4)],hours:32}
 }),
 building('food-storage','Primitive food storage','stockpile',['Storage'],{storageProfile:'provisions',activation:'immediate',staffing:{required:1,maximum:4}}),
 worksite('farm','Farm','stockpile','land',farmAreaLimitM2,8000,['Plants'],['Cultivation','Employment'],{technology:['cultivation'],cultivation:true,staffing:{required:1,maximum:8}}),
 worksite('quarry','Quarry','stockpile','land',1e6,16000,['Stone and soil'],['Extraction','Employment'],
  {requiresDeposit:true,technology:['stone-extraction'],planningOnly:true}),
 {id:'road',name:'Road',category:'infrastructure',department:'holdings',upcoming:true,
  technology:['route-surveying','road-construction'],capabilities:['Transport']}
].map(definition=>[definition.id,definition]));

export const geographicRules=Object.freeze({automaticSearchM:12000,localStorageM:1000});

export function eligibleResources(definition){
 return registry.natural.filter(resource=>definition.resourceGroups?.includes(resource.group)&&
  (definition.category!=='worksite'||definition.terrain==='water'||
   resource.components.habitat?.medium!=='sea'&&resource.components.habitat?.medium!=='fresh'));
}
