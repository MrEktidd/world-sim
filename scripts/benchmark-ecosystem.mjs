import {ResourceQuery} from '../src/resources/query.js';
import {RESOURCES,generateField} from '../src/resource-model.js';
import {splitResourceRules} from '../src/resource-rules.js';
const width=4096,height=2048,data=new Uint8Array(width*height*4);
for(let i=0;i<width*height;i++){
 data[4*i]=25;
 data[4*i+1]=1+Math.floor(i%width/64)%9;
 data[4*i+2]=Math.floor(i%width*3/width);
}
const surface={width,height,data,planet:{seed:'benchmark'}};
const generation={resources:3,rules:splitResourceRules()};
generation.rules.ecosystem.guarantee=true;
const start=performance.now();
let total=0,fields=0;
for(const r of RESOURCES.filter(r=>r.kind==='wild')){
 const field=generateField(surface,r,undefined,undefined,null,generation);
 if(!field.some(Boolean))console.log(r.id+' has no suitable sampled habitat');
 total+=field.byteLength;
 fields++;
}
console.log(fields+' fields · '+total/1048576+' MiB if all retained · '+Math.round(performance.now()-start)+' ms');

const queryStart=performance.now();
const query=new ResourceQuery(surface,generation);
const rows=query.within({lon:0,lat:38},50);
console.log(rows.length+' resources in a 50 km catchment · '+Math.round(performance.now()-queryStart)+' ms including setup');
const localStart=performance.now();
const local=query.within({lon:0,lat:38},.15);
console.log(local.length+' resources in a 150 m workplace catchment · '+Math.round(performance.now()-localStart)+' ms with warm deposit samplers');
