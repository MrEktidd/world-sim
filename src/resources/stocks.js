import {wrap} from '../geo.js';
import {registry} from './registry.js';

const rad=Math.PI/180;
const tileKm=.1;
function grid(radius){
 const rows=Math.ceil(Math.PI*radius/tileKm);
 return {rows,step:180/rows};
}
function columns(row,rows,radius){
 return Math.max(1,Math.ceil(2*Math.PI*radius*Math.cos(Math.PI*((row+.5)/rows-.5))/tileKm));
}
// Bands have roughly 100 m height and latitude-adjusted longitude widths.
export function stockKey(lon,lat,radius){
 if(radius===undefined) // Read the Alpha 0.3.01 coordinate keys.
  return Math.floor((wrap(lon)+180)*1000)+','+Math.min(179999,Math.floor((lat+90)*1000));
 const {rows,step}=grid(radius);
 const row=Math.min(rows-1,Math.floor((lat+90)/step));
 const count=columns(row,rows,radius);
 return 'physical:'+row+','+Math.min(count-1,Math.floor((wrap(lon)+180)/360*count));
}
export function stockTile(key,radius){
 const physical=key.startsWith('physical:');
 const [a,b]=key.replace(/^physical:/,'').split(',').map(Number);
 const {rows,step}=grid(radius),count=physical?columns(a,rows,radius):360000;
 if(physical&&(a>=rows||b>=count))return null;
 const width=360/count,height=physical?step:.001;
 const west=(physical?b:a)*width-180,south=(physical?a*step:b*.001)-90;
 return {west,south,width,height,lon:west+width/2,lat:south+height/2,
  areaKm2:radius**2*width*rad*(Math.sin((south+height)*rad)-Math.sin(south*rad))};
}
export function validStocks(stocks){
 return stocks&&typeof stocks==='object'&&!Array.isArray(stocks)&&Object.entries(stocks).every(([key,values])=>{
  const [a,b]=key.replace(/^physical:/,'').split(',').map(Number);
  return /^(physical:)?\d+,\d+$/.test(key)&&Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&
   (key.startsWith('physical:')||a<360000&&b<180000)&&values&&typeof values==='object'&&
   !Array.isArray(values)&&Object.entries(values).every(([id,fraction])=>
    ['deposit','wild'].includes(registry.definitions.get(id)?.kind)&&Number.isFinite(fraction)&&fraction>=0&&fraction<=1);
 });
}
