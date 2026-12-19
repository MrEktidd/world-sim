import {button,element} from './ui.js';
import {dynamicMarket,tradeTowns} from '../simulation/exchange.js';
import {exchangeTravel} from '../simulation/council.js';
import {exchangeRules} from '../definitions/exchange.js';
import {formatQuantity,measurement} from '../simulation/quantity.js';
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
  proposals.replaceChildren(element('p',travel?travel+' days round trip · 2 eligible workers · '+2*travel+' rations':'No reachable trail for this pair.','logistics-note'));
  if(relation.embargo)proposals.append(element('p','Trade is suspended under the embargo.','civic-warning'));
  else if(!rows.length)proposals.append(element('p','There is no compatible exchange at current stocks and standing.','logistics-note'));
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
   form.oninput=event=>{
    const current=event.currentTarget;
    saved[dealKey]={q:current.elements.give.value,k:current.elements.get.value};
   };
   const intervals=element('select');
   for(const days of exchangeRules.intervals)intervals.add(new Option('Every '+days+' days',days));
   intervals.name='interval';
   const send=element('button','Send negotiated caravan');send.type='submit';
   const sendDeal=(action,current)=>submit(action,{key,from:towns.origin.id,to:towns.destination.id,give:offer.give,get:offer.get,
    q:Number(current.elements.give.value),k:Number(current.elements.get.value),interval:Number(current.elements.interval?.value)});
   form.onsubmit=event=>{event.preventDefault();sendDeal('exchange',event.currentTarget);};
   form.append(catalogueLink(offer.give,null,'good'),field('Send ('+measurement(offer.give).unit+')',q),
    catalogueLink(offer.get,null,'good'),field('Receive ('+measurement(offer.get).unit+')',k),send);
   if(relation.tradePact)form.append(field('Recurring agreement',intervals),button('Sign recurring exchange',event=>{
    const current=event.currentTarget.form;
    if(current.reportValidity())sendDeal('charter-exchange',current);
   }));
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
  card.append(element('p',formatQuantity(row.give,row.q)+' '+row.give+' ⇄ '+formatQuantity(row.get,row.k)+' '+row.get),
   element('p',relation.tradePact?'Every '+row.interval+' days · next review on day '+row.due:'Suspended until a trade pact is in force.','logistics-note'),
   button('End agreement',()=>submit('cancel-exchange',{key:partner.id,index})));
  root.append(card);
 }
 return root;
}
