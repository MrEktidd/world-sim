import {edibleStock,rationScale} from './food.js';
import {foodRations} from './food-outlook.js';
import {quantityFromTicks,quantityTicks} from './quantity.js';

function cargoLots({good,amount,ages,rations},day){
 if(!ages?.length)return [{amount:rations,born:day,expiry:Infinity}];
 let undated=quantityTicks(good,amount);
 const lots=[];
 for(const row of ages){
  undated-=row.ticks;
  if(row.expiry>day)lots.push({amount:foodRations(good,quantityFromTicks(good,row.ticks)),born:row.born,expiry:row.expiry});
 }
 if(undated>0)lots.push({amount:foodRations(good,quantityFromTicks(good,undated)),born:day,expiry:Infinity});
 return lots;
}

// Existing unreserved pantry stock and timely physical cargo only. Like
// meals, use oldest lots first, with expiry before unloading and consumption.
// Incoming lots assume ambient storage after unloading; compatible storage
// may extend their life, while a blocked unload can still delay arrival.
export function projectPantry(state,town,radius,days,cargo,demand){
 let lots=[...edibleStock(state,town,radius)].map(({hunger,ticks,born,expiry})=>
  ({amount:hunger*ticks/rationScale,born,expiry:expiry??Infinity}));
 const credit=(state.meals?.[town.id]?.credit??0)/rationScale;
 if(credit)lots.unshift({amount:credit,born:-1,expiry:Infinity});
 const arrivals=new Map();
 for(const load of cargo){
  if(load.days===null||load.days>days)continue;
  const offset=Math.max(1,load.days);
  if(!arrivals.has(offset))arrivals.set(offset,[]);
  arrivals.get(offset).push(...cargoLots(load,state.day+offset));
 }
 let head=0,firstShortage=null,shortfall=0,expired=0;
 for(let offset=1;offset<=days;offset++){
  const day=state.day+offset,arrived=arrivals.get(offset);
  if(arrived){
   lots=[...lots.slice(head),...arrived].sort((a,b)=>a.born-b.born);
   head=0;
  }
  let unmet=demand;
  while(unmet>1e-8&&head<lots.length){
   const row=lots[head];
   if(row.expiry<=day){expired+=row.amount;head++;continue;}
   if(row.amount<=1e-8){head++;continue;}
   const served=Math.min(row.amount,unmet);
   row.amount-=served;
   unmet-=served;
  }
  if(unmet>1e-8){
   firstShortage??=offset;
   shortfall+=unmet;
  }
 }
 const lastDay=state.day+days;
 let remaining=0;
 for(const row of lots.slice(head)){
  if(row.expiry<=lastDay)expired+=row.amount;
  else remaining+=row.amount;
 }
 return {firstShortage,balance:remaining-shortfall,expired};
}
