import {button,element} from './ui.js';
import {dynamicMarket,tradeTowns,validateDeal} from '../simulation/exchange.js';
import {edibleStock,rationScale} from '../simulation/food.js';
import {exchangeTravel} from '../simulation/council.js';
import {exchangeRules} from '../definitions/exchange.js';
import {formatQuantity,measurement} from '../simulation/quantity.js';
import {registry} from '../resources/registry.js';
import {catalogueLink} from './catalogue.js';

const field=(title,control)=>{
 const label=element('label',title,'civic-picker');
 label.append(control);
 return label;
};
export function exchangePanel(state,world,partner,preferences,submit,refreshPanel){
 const root=element('section',null,'logistics-panel');
 root.dataset.councilKey='dynamic-market:'+partner.id;
 root.append(element('h3','Negotiate an exchange'));
 const {local,foreign}=tradeTowns(state,partner.id),relation=state.council.relations[partner.id];
 const select=(towns,choice)=>{
  const control=element('select');
  for(const town of towns)if(Object.keys(town.cohorts).length)
   control.add(new Option(town.name,town.id,false,choice?town.id===choice:town.capital));
  return control;
 };
 const from=select(local,preferences.from),to=select(foreign,preferences.to);
 const proposals=element('div',null,'logistics-cards');
 root.append(field('Sending settlement',from),field('Foreign settlement',to),proposals);
 const refresh=()=>{
  preferences.from=from.value;preferences.to=to.value;
  const towns=tradeTowns(state,partner.id,from.value,to.value),key=partner.id;
  const travel=exchangeTravel(state,world,key,from.value,to.value);
  const rows=dynamicMarket(state,world,key,towns.origin,towns.destination,travel);
  proposals.replaceChildren(element('p',travel?travel+' days round trip · '+exchangeRules.crew+' eligible workers · '+exchangeRules.crew*travel+' rations':'No reachable trail for this pair.','logistics-note'));
  if(relation.embargo)proposals.append(element('p','Trade is suspended under the embargo.','civic-warning'));
  else if(relation.standing<exchangeRules.minimumStanding)proposals.append(element('p','Requires at least '+exchangeRules.minimumStanding+' standing to trade.','civic-warning'));
  else if(travel&&!rows.length)proposals.append(element('p','No quote is available. Check each depot for exportable surplus and reserve enough food for the crew’s round trip.','logistics-note'));
  let travelRations=0;
  if(rows.length){
   for(const {hunger,ticks} of edibleStock(state,towns.origin,world.radius,{ordered:false}))travelRations+=hunger*ticks;
   travelRations/=rationScale;
  }
  for(const offer of rows){
   const form=element('form',null,'logistics-card');
   form.dataset.councilKey='quote:'+offer.give+'/'+offer.get;
   const quantity=(id,value)=>{
    const input=element('input');input.type='number';input.required=true;input.value=value;
    input.step=String(10**-measurement(id).precision);input.min=input.step;
    return input;
   };
   const saved=preferences.quotes??={};
   const dealKey=[from.value,to.value,offer.give,offer.get].join('/');
   const q=quantity(offer.give,saved[dealKey]?.q??offer.q),k=quantity(offer.get,saved[dealKey]?.k??offer.k);
   q.name='give';k.name='get';
   const intervals=element('select');
   for(const days of exchangeRules.intervals)intervals.add(new Option('Every '+days+' days',days));
   intervals.name='interval';
   intervals.value=saved[dealKey]?.interval??String(exchangeRules.defaultInterval);
   const send=element('button','Send negotiated caravan');send.type='submit';
   const sign=button('Sign recurring exchange',event=>{
    const current=event.currentTarget.form;
    if(current.reportValidity())sendDeal('charter-exchange',current);
   });
   const readiness=element('p',null,'logistics-note');
   readiness.dataset.exchangeReadiness='';
   const terms=current=>({key,from:towns.origin.id,to:towns.destination.id,give:offer.give,get:offer.get,
    q:Number(current.elements.give.value),k:Number(current.elements.get.value),interval:Number(current.elements.interval?.value)});
   const sendDeal=(action,current)=>submit(action,terms(current));
   const update=current=>{
    let blocker='',recurringBlocker='';
    const deal=terms(current);
    try{
     validateDeal(state,world,deal,travel);
     const remaining=travelRations-(registry.definitions.get(deal.give)?.components.food?.hunger??0)*deal.q;
     if(remaining+1e-9<travel*exchangeRules.crew)blocker='Not enough local rations for the crew after loading the outgoing cargo.';
    }catch(error){blocker=error.message;}
    if(!blocker&&relation.tradePact){
     const agreements=state.council.contracts??[];
     if(agreements.some(row=>row.from===deal.from&&row.to===deal.to&&row.give===deal.give&&row.get===deal.get))
      recurringBlocker='This exchange already has a recurring agreement.';
     else if(agreements.length>=exchangeRules.contractLimit)recurringBlocker='There are too many recurring agreements.';
    }
    current.querySelector('button[type="submit"]').disabled=Boolean(blocker);
    if(relation.tradePact)current.querySelector('[data-recurring-sign]').disabled=Boolean(blocker||recurringBlocker);
    const line=current.querySelector('[data-exchange-readiness]');
    line.textContent=blocker||recurringBlocker||'Ready to dispatch from '+towns.origin.name+'.';
    line.classList.toggle('civic-warning',Boolean(blocker||recurringBlocker));
   };
   const remember=event=>{
    const current=event.currentTarget;
    saved[dealKey]={q:current.elements.give.value,k:current.elements.get.value,
     interval:current.elements.interval?.value??intervals.value};
    update(current);
   };
   form.oninput=remember;
   form.onchange=remember;
   form.onsubmit=event=>{event.preventDefault();sendDeal('exchange',event.currentTarget);};
   form.append(catalogueLink(offer.give,null,'good'),field('Send ('+measurement(offer.give).unit+')',q),
    catalogueLink(offer.get,null,'good'),field('Receive ('+measurement(offer.get).unit+')',k),readiness,send);
   if(relation.tradePact){
    sign.dataset.recurringSign='';
    form.append(field('Recurring agreement',intervals),sign);
   }
   update(form);
   proposals.append(form);
  }
 };
 from.onchange=event=>{preferences.from=event.currentTarget.value;refreshPanel();};
 to.onchange=event=>{preferences.to=event.currentTarget.value;refreshPanel();};
 refresh();
 const contracts=(state.council.contracts??[]).map((row,index)=>({row,index})).filter(({row})=>row.key===partner.id);
 if(contracts.length)root.append(element('h3','Recurring exchanges'));
 for(const {row,index} of contracts){
  const card=element('div',null,'logistics-card');
  const terms=element('p');
  terms.append(formatQuantity(row.give,row.q)+' ',catalogueLink(row.give,null,'good'),' ⇄ ',
   formatQuantity(row.get,row.k)+' ',catalogueLink(row.get,null,'good'));
  card.append(terms,
   element('p',relation.embargo?'Suspended while the embargo is in force.':!relation.tradePact?'Suspended until a trade pact is in force.':
    relation.standing<exchangeRules.minimumStanding?'Suspended until trade standing recovers.':'Every '+row.interval+' days · next review on day '+row.due,'logistics-note'),
   button('End agreement',()=>submit('cancel-exchange',{key:partner.id,index})));
  root.append(card);
 }
 return root;
}
