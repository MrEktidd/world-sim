import {charterProductivity} from './development.js';
import {domesticProductivity} from './domestic.js';
import {studies,projects,localProductivity} from './civilization.js';
import {researchImages} from './research-images.js';
import {capabilities} from './capabilities.js';
import {registry} from '../resources/registry.js';
import {extractionRecipeContent} from './extraction-content.js';
import {cropContent} from './crop-content.js';

export const categories=new Map([
 ['food','Agriculture & Food'],['materials','Materials & Extraction'],['industry','Manufacturing & Industry'],
 ['engineering','Construction & Engineering'],['transport','Transportation & Logistics'],['society','Society & Governance'],
 ['science','Science & Education'],['exploration','Geography & Exploration'],['military','Military']
]);
const icons=['✿','◆','⚙','▥','⇄','⚖','✧','⌖','⚔'];
export {capabilities};
const place=id=>({type:'place',id});
const grant=id=>({type:'capability',id});
const inherited=(id,name,category,description,recipes,...sites)=>({id,name,category,description,inherited:true,recipes,unlocks:sites.map(place)});
const practice=(xp,...sites)=>({xp,sources:sites.map(id=>({event:'hours:'+id,weight:1})),scale:24});
const improvement=(id,name,category,description,prerequisites,rp,target,bonus,options={})=>({
 id,name,category,description,prerequisites,rp,effects:[{type:'productivity',target,bonus}],...options
});
const definitions=[
 ...studies.map(([id,name,category,parent,description,rp],i)=>({id,name,category,description,
  prerequisites:[parent],rp:rp??1200+200*i,unlocks:[grant(id),...(projects[id]?[place(projects[id].id)]:[])],
  ...(id==='guilds'?{recipes:['loom-house'],unlocks:[grant(id),place('loom-house')]}:{}),
  ...(id==='charters'?{unlocks:[grant(id),place('marketplace'),place('public-works')]}:{}),
  ...(id==='armoury'?{recipes:['spear-workshop']}:{}),
  ...(id==='pathfinding'?practice(3600,'hunting'):{}),
  ...(id==='granaries'?{...practice(5200,'food-gathering'),unlocks:[grant(id),place('granary')]}:{})})),
 inherited('fire-making','Fire-making','industry','Cook food over a communal fire.',['communal-hearth'],'communal-hearth'),
 inherited('stone-tools','Stone tools','materials','Gather surface stone and shape simple tools.',['stone-gathering'],'stone-gathering'),
 inherited('hunting','Hunting','military','Track wildlife and hunt game.',['hunting'],'hunting'),
 inherited('gathering','Gathering','food','Collect edible wild plants.',['food-gathering','fishing'],'food-gathering'),
 inherited('woodworking','Woodworking','industry','Gather timber and saw planks.',['wood-gathering','woodworking-shelter'],'wood-gathering','woodworking-shelter','plank-storehouse'),
 inherited('primitive-shelter','Primitive shelter','engineering','Build basic housing and covered spaces for work or storage.',[],'woodworking-shelter','plank-storehouse'),
 {id:'fishing',name:'Fishing Methods',category:'food',prerequisites:['gathering'],rp:2400,
  description:'Provision the settlement from rivers and coasts. Compare hauling time before committing a crew.',unlocks:[place('fishing')]},
 {id:'cultivation',name:'Cultivation',category:'food',rp:7600,prerequisites:['gathering'],
  description:'Learn to sow and harvest crops in designated fields.',starterGoods:{'barley-crop':4},recipes:['farm'],unlocks:[place('farm')]},
 {id:'field-systems',name:'Field Systems',category:'food',rp:4200,prerequisites:['cultivation'],
  ...practice(760,'farm'),description:'Organize fields up to eight hectares. Larger plots need more seed, labour, hauling and storage.'},
 {id:'food-preservation',name:'Food Preservation',category:'food',rp:3600,prerequisites:['granaries'],
  ...practice(4800,'hunting','fishing'),
  description:'Dry fruit, tan hides and smoke game or fish into compact provisions for reserves and land supply routes.',
  recipes:['drying-shed'],unlocks:[place('drying-shed')]},
 {id:'grain-processing',name:'Grain Processing',category:'food',rp:4000,prerequisites:['cultivation','granaries'],
  description:'Process larger, more fuel-efficient batches of barley, wheat, maize and rice. Basic cooking is already available at a Communal Hearth. Fuel and crews are still required.',
  recipes:['grain-kitchen'],unlocks:[place('grain-kitchen')]},
 improvement('field-notes','Field notes','science','Record planting and harvest observations for future studies.',
  ['cultivation'],null,'research',.1,practice(360,'farm')),
 improvement('seasonal-rounds','Seasonal rounds','food','Revisit productive patches as plants ripen.',
  ['gathering'],1800,'food-gathering',.12,practice(3000,'food-gathering')),
 improvement('shoals','Shoal tracking','exploration','Chart recurrent feeding grounds.',
  ['fishing'],3200,'fishing',.15,practice(3200,'fishing')),
 improvement('wedges','Splitting wedges','materials','Use wedges to free workable surface rock.',
  ['stone-tools','woodworking'],3500,'stone-gathering',.15),
 {id:'axes',name:'Hafted Axes',category:'industry',description:'Build a Toolmaker’s Workshop to turn timber billets and stone into axes and picks. Equip logging crews or quarries.',
  prerequisites:['wedges'],rp:4200,...practice(3900,'wood-gathering'),recipes:['toolmaker'],unlocks:[place('toolmaker'),grant('hafted-cutting')]},
 improvement('beats','Coordinated drives','military','Coordinate teams to steer game toward waiting hunters.',
  ['hunting','seasonal-rounds'],4800,'hunting',.12),
 improvement('signals','Signal codes','society','Share observations across work parties.',
  ['beats','shoals'],6800,'research',.12,{condition:'any'}),
 improvement('apprentices','Apprenticeship','science','Pass on techniques in organized lessons.',
  ['signals','axes','field-notes'],10000,'research',.18,{condition:'atLeast',minimum:2}),
 {id:'record-keeping',name:'Record Keeping',category:'society',rp:3000,
  description:'Keep accounts of settlement growth and unlock the Knowledge settlement priority: research +25%, at a cost to wild food and material extraction. Settled communities can plan a Records Office.',
  unlocks:[grant('settlement-records'),place('records-office')]},
 {id:'permanent-storage',plans:['warehouse'],category:'engineering',name:'Permanent storage',prerequisites:['primitive-shelter'],rp:3200,description:'Fire clay jars and build cool storage for fresh food.',recipes:['pottery-kiln'],unlocks:[place('pottery-kiln'),place('cellar')]},
 {id:'stone-extraction',plans:['quarry'],category:'materials',name:'Stone extraction',prerequisites:['stone-tools'],rp:3400,description:'Staff mapped quarries to extract accessible stone and clay.',recipes:['quarry']},
 {id:'route-surveying',category:'exploration',name:'Route surveying',prerequisites:['pathfinding'],rp:2200,description:'Improve a supply corridor with a durable track.',unlocks:[place('road-track')]},
 {id:'road-construction',category:'transport',name:'Road construction',prerequisites:['route-surveying'],rp:4600,description:'Upgrade transport tracks to graded roads.',unlocks:[place('road-grade')]}
];

export const requiredCount=d=>d.condition==='any'?1:d.condition==='atLeast'?d.minimum:d.prerequisites.length;
export function meets(d,known){
 return d.prerequisites.filter(id=>known.has(id)).length>=requiredCount(d);
}
const positive=n=>Number.isFinite(n)&&n>0;
const targets=new Set(['research','food-gathering','stone-gathering','wood-gathering','hunting','fishing']);
// These are the events emitted by the productive work in extractDay. A
// registered good alone is not evidence: some goods have no producer there.
const evidenceEvents=new Set();
const registerWorksiteEvidence=(site,outputs)=>{
 evidenceEvents.add('hours:'+site);
 evidenceEvents.add('completed:'+site);
 for(const id of outputs)if(registry.definitions.has(id))evidenceEvents.add('output:'+id);
};
for(const [site,recipes] of extractionRecipeContent)
 registerWorksiteEvidence(site,[...recipes.values()].flatMap(recipe=>Object.keys(recipe.outputs)));
registerWorksiteEvidence('farm',[...cropContent.values()].flatMap(crop=>[crop.harvestGood,crop.seedGood]));

export function compileGraph(rows){
 const placementGates=new Set(),capabilitySources=new Map();
 const recipeGates=new Map(),graph=new Map(),children=new Map(),sources=new Map(),degrees=new Map();
 for(const row of rows){
  const d={prerequisites:[],condition:'all',effects:[],unlocks:[],sources:[],icon:icons[[...categories.keys()].indexOf(row.category)],...row};
  if(typeof d.id!=='string'||!/^[a-z][a-z0-9-]*$/.test(d.id)||graph.has(d.id)||!categories.has(d.category))throw Error('Duplicate or invalid technology: '+d.id);
  if(!['all','any','atLeast'].includes(d.condition)||!Number.isInteger(requiredCount(d))||
   requiredCount(d)<(d.condition==='all'?0:1)||requiredCount(d)>d.prerequisites.length||
   new Set(d.prerequisites).size!==d.prerequisites.length)throw Error('Impossible prerequisites: '+d.id);
  if(!d.planned&&!d.inherited&&!d.rp&&!d.xp||d.rp!=null&&!positive(d.rp)||
   d.xp!=null&&(!positive(d.xp)||!positive(d.scale)||!d.sources.length))throw Error('Invalid cost: '+d.id);
  for(const table of [d.materials,d.starterGoods])for(const [key,value] of Object.entries(table??{})){
   if(!registry.definitions.has(key)||!positive(value))throw Error('Invalid material: '+key);
  }
  for(const site of d.recipes??[]){
   if(recipeGates.has(site))throw Error('Duplicate recipe requirement: '+site);
   recipeGates.set(site,d.id);
  }
  for(const effect of d.effects)if(effect.type!=='productivity'||!targets.has(effect.target)||!positive(effect.bonus))
   throw Error('Unsupported effect: '+d.id);
  const seenCapabilities=new Set();
  for(const unlock of d.unlocks){
   if(unlock.type==='capability'){
    if(!capabilities.has(unlock.id))throw Error('Unknown capability: '+unlock.id);
    if(seenCapabilities.has(unlock.id))throw Error('Duplicate capability on '+d.id+': '+unlock.id);
    seenCapabilities.add(unlock.id);
    if(!d.planned){
     if(!capabilitySources.has(unlock.id))capabilitySources.set(unlock.id,[]);
     capabilitySources.get(unlock.id).push(d);
    }
    continue;
   }
   if(unlock.type!=='place'||!unlock.id)throw Error('Unsupported unlock: '+d.id);
   if(d.inherited)continue;
   if(placementGates.has(unlock.id))throw Error('Duplicate placement requirement: '+unlock.id);
   placementGates.add(unlock.id);
  }
  for(const source of d.sources){
   if(!d.xp||!positive(source.weight)||!evidenceEvents.has(source.event))
    throw Error('Invalid experience source for '+d.id+': '+source.event);
   if(!sources.has(source.event))sources.set(source.event,[]);
   sources.get(source.event).push({d,weight:source.weight});
  }
  graph.set(d.id,d);children.set(d.id,[]);degrees.set(d.id,d.prerequisites.length);
 }
 for(const d of graph.values())for(const id of d.prerequisites){
  if(!graph.has(id)||graph.get(id).planned&&!d.planned)throw Error('Invalid prerequisite: '+id);
  children.get(id).push(d.id);
 }
 const order=[...graph.keys()].filter(id=>!degrees.get(id));
 for(const id of order)for(const child of children.get(id)){
  degrees.set(child,degrees.get(child)-1);
  if(!degrees.get(child))order.push(child);
 }
 if(order.length!==graph.size)throw Error('Circular technology prerequisites');
 return {graph,children,sources,order,recipeGates,capabilitySources};
}
export const {graph,children,sources,order,recipeGates,capabilitySources}=compileGraph(definitions.map(row=>({...row,iconId:row.id,imageTexture:researchImages.get(row.id)})));
// Derive capabilities from saved knowledge rather than persisting duplicate flags.
// Totals measure actual technology, not plans. Inherited knowledge counts:
// this is the nation's capability, not just projects it has run.
const countableTechnologies=[...graph.values()].filter(d=>!d.planned);
const knowledgeProgress=new WeakMap();
export function researchProgress(knowledge){
 if(knowledge&&knowledgeProgress.has(knowledge))return knowledgeProgress.get(knowledge);
 const learned=new Set(knowledge);
 const progressByCategory=new Map([['',{known:0,total:0}],...[...categories.keys()].map(id=>[id,{known:0,total:0}])]);
 for(const d of countableTechnologies){
  const known=Number(learned.has(d.id)),category=progressByCategory.get(d.category),overview=progressByCategory.get('');
  category.total++;category.known+=known;overview.total++;overview.known+=known;
 }
 if(knowledge)knowledgeProgress.set(knowledge,progressByCategory);
 return progressByCategory;
}

export function hasCapability(nation,id,grants=capabilitySources){
 const known=nation?.knowledge;
 return Array.isArray(known)&&(grants.get(id)?.some(source=>known.includes(source.id))??false);
}
// Walk once in prerequisite order. Temporary shortages (goods, workers,
// infrastructure) do not make a technology permanently unreachable.
export function reachableTechnologies(known,compiled={graph,order}){
 const reachable=new Set([...known].filter(id=>compiled.graph.has(id)&&!compiled.graph.get(id).planned));
 for(const id of compiled.order){
  const d=compiled.graph.get(id);
  if(!d.planned&&(d.inherited||meets(d,reachable)))reachable.add(id);
 }
 return reachable;
}
export function recipeKnowledge(site){
 if(!recipeGates.has(site))throw Error('Missing recipe requirement: '+site);
 return recipeGates.get(site);
}
const subset=test=>new Map([...graph].filter(([,d])=>test(d)));
export const inheritedKnowledge=subset(d=>d.inherited);
export const learnedKnowledge=subset(d=>!d.planned&&!d.inherited);
export const futureTechnologies=subset(d=>d.planned);
export const fishingKnowledge=graph.get('fishing');
const modifiers=new WeakMap();
export function productivity(nation,target,town){
 if(!nation)return 1;
 if(!modifiers.has(nation.knowledge)){
  const rates=new Map();
  for(const id of new Set(nation.knowledge))for(const e of graph.get(id)?.effects??[])
   rates.set(e.target,(rates.get(e.target)??1)+e.bonus);
  modifiers.set(nation.knowledge,rates);
 }
 const factor=nation.guildLabour?(target==='food-gathering'?.8:['stone-gathering','wood-gathering'].includes(target)?1.3:1):1;
 return (modifiers.get(nation.knowledge).get(target)??1)*factor*localProductivity(town,target)*domesticProductivity(town,target)*charterProductivity(town,target);
}
export const effectText=e=>'+'+Math.round(e.bonus*100)+'% '+e.target.replaceAll('-',' ')+' productivity';
