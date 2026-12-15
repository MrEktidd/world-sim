import {wrap} from '../geo.js';
import {registry} from './registry.js';

const rad=Math.PI/180;
function grid(radius,tileKm){
 const rows=Math.ceil(Math.PI*radius/tileKm);
 return {rows,step:180/rows};
}
function columns(row,rows,radius,tileKm){
 return Math.max(1,Math.ceil(2*Math.PI*radius*Math.cos(Math.PI*((row+.5)/rows-.5))/tileKm));
}
// Bands have roughly 100 m height and latitude-adjusted longitude widths.
export function stockKey(lon,lat,radius,resolutionM=100){
 if(radius===undefined) // Read the Alpha 0.3.01 coordinate keys.
  return Math.floor((wrap(lon)+180)*1000)+','+Math.min(179999,Math.floor((lat+90)*1000));
 const tileKm=resolutionM/1000,{rows,step}=grid(radius,tileKm);
 const row=Math.min(rows-1,Math.floor((lat+90)/step));
 const count=columns(row,rows,radius,tileKm);
 return (resolutionM===100?'physical:':'physical-'+resolutionM+':')+row+','+Math.min(count-1,Math.floor((wrap(lon)+180)/360*count));
}
export function stockTile(key,radius){
 const match=/^(?:(physical)(?:-([1-9]\d{0,5}))?:)?(\d+),(\d+)$/.exec(key);
 if(!match)return null;
 const [,physical,resolution,aText,bText]=match;
 const a=Number(aText),b=Number(bText),tileKm=Number(resolution??100)/1000;
 const {rows,step}=grid(radius,tileKm),count=physical?columns(a,rows,radius,tileKm):360000;
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)|| (physical?(a>=rows||b>=count):(a>=360000||b>=180000)))return null;
 const width=360/count,height=physical?step:.001;
 const west=(physical?b:a)*width-180,south=(physical?a*step:b*.001)-90;
 return {west,south,width,height,lon:west+width/2,lat:south+height/2,
  areaKm2:radius**2*width*rad*(Math.sin((south+height)*rad)-Math.sin(south*rad))};
}
export const DEFAULT_STOCK_RESOLUTION_M=100;
export const validStockResolution=value=>Number.isInteger(value)&&value>=1&&value<=100000;
export function stockResolution(key){
 const match=/^physical(?:-([1-9]\d{0,5}))?:/.exec(key);
 return match?Number(match[1]??DEFAULT_STOCK_RESOLUTION_M):null;
}
export function validStocks(stocks,resolution=DEFAULT_STOCK_RESOLUTION_M,radius){
 return validStockResolution(resolution)&&stocks&&typeof stocks==='object'&&!Array.isArray(stocks)&&
  Object.entries(stocks).every(([key,values])=>{
   const match=/^(?:(physical(?:-[1-9]\d{0,5})?):)?(0|[1-9]\d*),(0|[1-9]\d*)$/.exec(key);
   if(!match)return false;
   const [,prefix,x,y]=match;
   const expected=resolution===DEFAULT_STOCK_RESOLUTION_M?'physical':'physical-'+resolution;
   const coordinates=[Number(x),Number(y)];
   return coordinates.every(Number.isSafeInteger)&&(prefix?prefix===expected:coordinates[0]<360000&&coordinates[1]<180000)&&
    (!radius||Boolean(stockTile(key,radius)))&&values&&typeof values==='object'&&!Array.isArray(values)&&
    Object.entries(values).every(([id,fraction])=>['deposit','wild'].includes(registry.definitions.get(id)?.kind)&&
     Number.isFinite(fraction)&&fraction>=0&&fraction<=1);
  });
}
