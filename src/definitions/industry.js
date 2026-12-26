import {timberSpecies,billetGoods,plankGood} from '../resources/timber.js';
import {hideGood,meatGood} from '../resources/animal-products.js';
import {species} from '../resources/species.js';

// Append to the catalogue after legacy goods to keep palette and save IDs stable.
export const industrialGoods=[
 ['leather','Tanned leather','Leather','kg',1,.004,'Cured hide for tunics, blankets and footwear.',5],
 ['cordage','Cordage','Textiles','coils',.4,.002,'Twisted plant fibres for baskets and pack frames.',3],
 ['charcoal','Charcoal','Materials','kg',1,.006,'Concentrated fuel for firing jars and bulk cooking.',9],
 ['tunics','Tunics','Textiles','garments',.7,.003,'Work clothes for gathering and harvesting.',7],
 ['footwear','Leather footwear','Textiles','pairs',.55,.003,'Durable shoes for hunting and timber crews.',5],
 ['blankets','Blankets','Textiles','blankets',1.5,.008,'Winter bedding for settlements outside the tropics.',12],
 ['housewares','Household goods','Storage goods','sets',1,.006,'Carved utensils or woven baskets for household tasks.',4],
 ['stone-pick','Hafted stone pick','Equipment','picks',2,.004,'Equip at a quarry to extract stone and clay faster.',7],
 ['smoked-meat','Smoked meat','Food','kg',1,.002,'Long-lasting protein for travel and winter stores.',16]
].map(([id,name,group,unit,massKg,volumeM3,description,exchangeValue])=>({
 id,name,group,unit,description,kind:['Food','Leather','Materials'].includes(group)?'processed':'manufactured',
 tags:group==='Food'?['preserved']:[],components:{exchangeValue,storage:{massKg,volumeM3}}
}));

const game=species.filter(row=>row.group==='Wildlife'&&row.id!=='bees');
const hides=(minimum,maximum)=>game.filter(row=>{
 const mass=row.components.physical.typicalMassKg;
 return mass>=minimum&&mass<maximum&&!['wild-chickens','wild-ducks'].includes(row.id);
}).map(row=>hideGood(row.id));
const billets=amount=>({goods:billetGoods,amount,label:'Any timber billets'});
const fibre={goods:['flax-crop','cotton-crop'],amount:2,label:'Plant fibre'};
const plank={goods:timberSpecies.map(plankGood),amount:1,label:'Any plank'};
const hearth='communal-hearth',shed='drying-shed',shop='woodworking-shelter',loom='loom-house';
const batch=(site,id,name,hours,days,inputs,outputs,...ingredients)=>({
 site,id,name,hours,days,inputs,outputs,ingredients,workClass:id==='smoke-meat'?'food':'manufacturing'
});
export const industryRecipes=[
 batch(hearth,'burn-charcoal','Bank a charcoal fire',6,2,{}, {charcoal:3},billets(12)),
 batch(hearth,'char-sawdust','Char sawdust',4,1,{sawdust:4},{charcoal:1}),
 batch(shed,'smoke-meat','Smoke game',8,2,{}, {'smoked-meat':3},
  {goods:game.map(row=>meatGood(row.id)),amount:6,label:'Fresh game'},
  {goods:['sawdust'],amount:1,alternative:billets(1),label:'Smoking fuel'}),
 batch(shed,'tan-hides','Smoke-tan hides',10,3,{}, {leather:3},
  {goods:hides(20,300),amount:1,label:'Medium hide'},billets(1)),
 batch(shed,'tan-heavy-hides','Smoke-tan large hides',24,4,{}, {leather:16},
  {goods:hides(300,Infinity),amount:1,label:'Heavy hide'},billets(4)),
 batch(shed,'tan-pelts','Smoke-tan pelts',6,2,{}, {leather:.5},
  {goods:hides(0,20),amount:5,label:'Small pelts'},billets(1)),
 batch(shop,'cut-footwear','Cut leather footwear',10,1,{leather:2},{footwear:3}),
 batch(shop,'sew-tunics','Sew hide tunics',12,2,{leather:3},{tunics:3}),
 batch(shop,'stitch-blankets','Stitch hide blankets',12,2,{leather:4},{blankets:2}),
 batch(shop,'twist-cordage','Twist cordage',6,1,{}, {cordage:4},fibre),
 batch(shop,'weave-baskets','Weave household baskets',8,1,{cordage:1},{housewares:2},fibre),
 batch(shop,'carve-housewares','Carve household utensils',12,2,{}, {housewares:4,sawdust:1},plank),
 batch(loom,'tailor-tunics','Tailor cloth tunics',8,1,{'woven-cloth':3},{tunics:4}),
 batch(loom,'weave-blankets','Weave blankets',10,2,{'woven-cloth':3},{blankets:2}),
 batch('toolmaker','dress-stone','Dress stone blocks',8,1,{}, {stone:4},
  {goods:['limestone-raw','gypsum-raw'],amount:.016,label:'Workable stone'}),
 batch('toolmaker','haft-picks','Haft stone picks',14,2,{}, {'stone-pick':2},
  {goods:['stone'],amount:2,alternative:{goods:['limestone-raw','obsidian-raw'],amount:.004}},billets(3))
];
