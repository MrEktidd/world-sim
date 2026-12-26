import {immigrationRules} from './immigration.js';
export const studies=[
 ['pathfinding','Pathfinding','exploration','gathering','Double scouting and frontier supply range.'],
 ['pack-trains','Pack trains','transport','pathfinding','Double caravan speed.'],
 ['envoys','Envoys','society','record-keeping','Negotiate non-aggression agreements.'],
 ['charters','Town charters','society','record-keeping','Administer four more frontier districts and delegate local work. Settled communities can plan Public Works.'],
 ['drill','Formation drill','military','hunting','Double militia strength in border clashes.'],
 ['palisades','Palisades','engineering','woodworking','Build a defensive enclosure to protect frontier claims.'],
 ['granaries','Granaries','food','gathering','Build dedicated grain and seed storage and enable measured rations during shortages.'],
 ['colonies','Colonization','exploration','pathfinding','Send settlers to surveyed frontier cells.'],
 ['guilds','Craft guilds','industry','woodworking','Adopt skilled labour specialization.'],
 ['councils','Councils','society','charters','Build a council hall to extend administration.'],
 ['armoury','Arms making','military','stone-tools','Craft spear kits from billets and stone instead of issuing tools.'],
 [immigrationRules.technologyId,'Welcoming Customs','society','primitive-shelter','Set how many regional households your nation can welcome each year.',1200]
];
export const policies={
 labour:['Guild labour','guilds','Faster timber and stone gathering, slower food gathering','Timber/stone +30%; plant gathering −20%.'],
 food:['Measured rations','granaries','Save 20% of food below 10 days of reserves, reduce wellbeing','20% less food below 10 reserve days; wellbeing −10.'],
 migration:['Open migration',null,'Move two people monthly to better supplied, housed settlements','Move two residents/month to better supplied towns.'],
 reserves:['Protect reserves',null,'Keep ten units of each export. Monthly, clear surplus capital seeds or hides only for blocked food deliveries. Set stock targets to keep more','Protect 10 units per export; clear surplus hides/seeds for blocked capital food.'],
 expansion:['Frontier mandate',null,'Double frontier reach, lose standing on each new claim','2× frontier reach; −3 standing with each contact per claim.'],
 recruitment:['Levy',null,'Raise eight instead of four, double upkeep and lower wellbeing','8 instead of 4 militia; double upkeep; wellbeing −10.']
};
export const ranks=Object.freeze([
 {name:'Encampment',residents:0},
 {name:'Village',residents:60,established:2,industries:1},
 {name:'Town',residents:125,foodDays:21,mealCoverage:95,reviews:2,roles:[
  {name:'Mixed livelihood',sites:4,kinds:['food','materials']},
  {name:'Workshop hub',sites:3,recentProcessing:true}
 ]},
 {name:'City',residents:500,established:8,industries:4,foodDays:30,mealCoverage:95,reviews:3,activeLivelihoods:2}
]);
export const projects={
 palisades:{id:'palisade',name:'Palisade',logs:4,stone:8,hours:32,category:'military',effect:'Adds four strength in border defence.'},
 councils:{id:'council-hall',name:'Council hall',logs:5,stone:12,hours:40,category:'government',effect:'Administer six more frontier districts.'},
 armoury:{id:'spear-workshop',name:'Spear workshop',logs:2,stone:4,hours:16,category:'military',effect:'Craft spear kits for the militia.'}
};
export const militia={regular:4,levy:8,tools:2};
export const diplomacy={gift:'Gift 2 tools',access:'Request access · 5 standing',pact:'Non-aggression · 10 standing and Envoys',trade:'Send caravan'};

export const situations={
 hunger:'Food below seven days. Staff gathering areas or enable measured rations.',
 housing:'Housing shortage. Add shelters in the settlement inspector.',
 frontier:'Survey complete. Review land and send founders.',
 dispute:'Disputed border. Patrol, negotiate access or contest the claim.',
 contact:'Foreign contact. Compare available goods and negotiate passage.',
 decline:'A local reserve is declining. Rotate harvesting grounds.'
};
export const offers=[
 ['tools',2,'stone',6],['stone',8,'tools',2],['tools',2,'pine-billets',2],
 ['dried-apples',10,'stone',10],['stone',12,'dried-apples',5],
 ...['apples-crop','blueberries-crop','carrots-crop','grapes-crop','strawberries-crop',
  'dates-crop','tomatoes-crop','olives-crop','cooked-game','cooked-fish'].flatMap(id=>
  [['stone',4,id,24],[id,30,'stone',3]])
];

export const parties={scout:2,expedition:4,gift:2,trade:2};
export const agreements={access:5,pact:10};
export const strategies={
 Merchant:{study:'pack-trains',interval:180,defence:4},
 Guardian:{study:'drill',interval:180,defence:7},
 Pioneer:{study:'pathfinding',interval:90,defence:4},
 Agrarian:{study:'cultivation',interval:180,defence:3},
 Artisan:{study:'guilds',interval:180,defence:4}
};
// Settlement priorities use the existing productivity pipeline. These are
// deliberate local tradeoffs, not another worksite or daily processing pass.
export const priorities=Object.freeze({
 balanced:{label:'Balanced',food:1,materials:1,research:1,detail:'Normal wild food, timber, stone and research output.'},
 provisions:{label:'Provisions',food:1.15,materials:.8,research:1,detail:'Wild food +15%; timber and stone −20%.'},
 materials:{label:'Materials',food:.85,materials:1.2,research:1,detail:'Timber and stone +20%; wild food −15%.'},
 knowledge:{label:'Knowledge',food:.9,materials:.85,research:1.25,knowledge:'record-keeping',detail:'Research +25%; wild food −10%; timber and stone −15%.'}
});
export function localProductivity(town,target){
 const focus=priorities[town?.priority??'balanced']??priorities.balanced;
 if(['food-gathering','hunting','fishing'].includes(target))return focus.food;
 if(['stone-gathering','wood-gathering'].includes(target))return focus.materials;
 if(target==='research')return focus.research;
 return 1;
}
// Suggested bundles only: players review what laws and towns change, and
// explicitly enact the available differences. Unlisted laws remain untouched.
export const nationalMandates=Object.freeze({
 stability:{label:'Provision first',summary:'Protect reserves and keep the civilian food economy running.',laws:{reserves:true,food:true,labour:false,recruitment:false},priority:'provisions',charter:'agriculture'},
 growth:{label:'Grow the homeland',summary:'Move existing households toward supplied settlements and protect expansion reserves.',laws:{migration:true,reserves:true,expansion:false,recruitment:false},priority:'balanced'},
 industry:{label:'Build and trade',summary:'Favor timber and stone production for construction and manufacturing, while protecting reserves.',laws:{labour:true,reserves:true},priority:'materials',charter:'industry'},
 frontier:{label:'Open the frontier',summary:'Extend scouting and claim reach, preserve civilian workers and accept diplomatic costs.',laws:{expansion:true,reserves:true,recruitment:false},priority:'balanced',charter:'territory'},
 learning:{label:'Invest in knowledge',summary:'Develop research centers after Record Keeping, accepting reduced local wild extraction.',laws:{reserves:true,labour:false},priority:'knowledge',charter:'learning'},
 defence:{label:'Guard the nation',summary:'Prepare a larger militia and moderate border claims; upkeep and wellbeing costs still apply.',laws:{recruitment:true,expansion:false,reserves:true},priority:'balanced'}
});
export const advisories={
 blocked:{rank:1,title:'A caravan cannot unload',detail:'Clear storage for both loads. If you recall the caravan, the crew returns the goods to their original owners.',type:'caravans',label:'Inspect caravans'},
 dispute:{rank:1,title:'A neighbour disputes the border',detail:situations.dispute,type:'relations',label:'Review relations'},
 storage:{rank:2,title:'Storage is filling with hides or seeds',detail:'Wild crews limit new byproducts, but existing stock still takes space. Set stock targets to keep more. Protect reserves can clear surplus at the capital for blocked food deliveries.',type:'policies',label:'Review reserve policy'},
 contact:{rank:2,title:'A trading partner is within reach',detail:situations.contact,type:'barter',label:'Review proposals'},
 frontier:{rank:3,title:'Surveyed land is available',detail:situations.frontier,type:'frontier',label:'Review claims'},
 explore:{rank:4,title:'Free workers can survey the frontier',detail:'Scouts need two workers and one ration per traveller each day.',type:'frontier',label:'Compare trails'}
};
