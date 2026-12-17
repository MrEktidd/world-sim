import {button,element,readPreference,savePreference} from './ui.js';

const key='world-sim-food-alert-settings';
const format=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
export const foodDays=days=>days>0&&days<.1?'less than 0.1 days':format.format(days)+' '+(days===1?'day':'days');
export const rationCount=n=>format.format(n)+' rations';
export function foodFlowText(flow){
 if(!flow)return 'Recent deliveries and meals will appear after the first day.';
 return 'Last '+foodDays(flow.readings)+': '+rationCount(flow.delivered)+' delivered vs '+rationCount(flow.eaten)+
  ' eaten per day. Deliveries exclude food made locally in workshops.';
}

export function foodAlertPanel(openStorage){
 const setting=document.getElementById('pause-food-crisis');
 const dialog=document.getElementById('food-crisis');
 const list=document.getElementById('food-crisis-towns');
 setting.checked=readPreference(key).autoPause!==false;
 setting.onchange=()=>savePreference(key,{autoPause:setting.checked});
 return {
  enabled:()=>setting.checked,
  close:()=>{if(dialog.open)dialog.close();},
  show(alerts){
   list.replaceChildren(...alerts.map(alert=>{
    const row=element('li');
    const detail=alert.kind==='shortage'
     ?(alert.shortfall>0?rationCount(alert.shortfall)+' short at the last meal.':'Food has been short for '+foodDays(alert.shortageDays)+'.')
     :alert.kind==='declining'?`${alert.site.name} is producing less food. At the current rate, supplies could run out in ${foodDays(Math.ceil(alert.days))}.`
     :`At the current rate, supplies could run out in ${foodDays(Math.ceil(alert.days))}.`;
    row.append(element('strong',alert.town.name),element('p',detail),
     button('Open food stores',()=>{dialog.close();openStorage(alert.town,'storage');},'entity-action'));
    return row;
   }));
   if(!dialog.open)dialog.showModal();
  }
 };
}
