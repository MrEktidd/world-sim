// Coverage affects field productivity, never basic survival. The per-person
// ratios represent shared household sets and the fraction working outdoors.
const field=['food-gathering','hunting','fishing','wood-gathering','stone-gathering','quarry'];
export const domesticRules=[
 {id:'household',name:'Household goods',good:'housewares',months:36,bonus:.05,targets:['food-gathering','fishing'],
  benefit:'Up to +5% gathering and fishing',people:5},
 {id:'clothing',name:'Clothing',good:'tunics',months:18,bonus:.06,targets:['food-gathering','stone-gathering','quarry'],
  benefit:'Up to +6% food gathering and stone work',people:2},
 {id:'footwear',name:'Footwear',good:'footwear',months:12,bonus:.08,targets:['wood-gathering','hunting'],
  benefit:'Up to +8% logging and hunting',people:3},
 {id:'warmth',name:'Warmth',good:'blankets',months:30,bonus:.1,targets:field,
  benefit:'Up to +10% outdoor work in cold months',people:2}
];
const factors=new WeakMap();
export function domesticProductivity(town,target){
 if(!town?.domestic)return 1;
 if(!factors.has(town)){
  const rates=new Map();
  for(const rule of domesticRules){
   const supply=town.domestic.issued[rule.id];
   if(!supply?.required)continue;
   const units=supply.lots.reduce((sum,row)=>sum+row.amount,0);
   const bonus=rule.bonus*Math.min(1,units/supply.required);
   for(const job of rule.targets)rates.set(job,(rates.get(job)??1)+bonus);
  }
  factors.set(town,rates);
 }
 return factors.get(town).get(target)??1;
}
