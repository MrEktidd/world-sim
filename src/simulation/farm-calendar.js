import {seasonProfiles} from '../definitions/seasons.js';
import {daysPerMonth,monthsPerYear} from './clock.js';
const daysPerYear=daysPerMonth*monthsPerYear;

export function farmWindow(crop,position,day,task){
 const latitude=position[1];
 if(Math.abs(latitude)<27)return {open:true,next:day};
 const [first,last]=seasonProfiles[crop.seasonProfile]?.[task]??seasonProfiles.temperate[task];
 const shift=latitude<0?daysPerYear/2:0;
 const frost=Math.min(35,Math.max(0,Math.round((Math.abs(latitude)-42)*1.8)));
 const start=first+frost,end=last-frost,local=(day+shift)%daysPerYear;
 const open=local>=start&&local<=end;
 return {open,next:open?day:day+(start-local+daysPerYear)%daysPerYear};
}
