import {RESOURCES,generateField} from '../src/resource-model.js';
import {defaultResourceRules,ecosystemDefaults} from '../src/resource-rules.js';
const width=4096,height=2048,data=new Uint8Array(width*height*4);
for(let i=0;i<width*height;i++){
 data[4*i]=25;
 data[4*i+1]=1+Math.floor(i%width/64)%9;
 data[4*i+2]=Math.floor(i%width*3/width);
}
const surface={width,height,data,planet:{seed:'benchmark'}};
const generation={resources:3,rules:{...defaultResourceRules(),ecosystem:{...ecosystemDefaults(),guarantee:true}}};
const start=performance.now();
let total=0,fields=0;
for(const r of RESOURCES.filter(r=>r.kind==='wild')){
 const field=generateField(surface,r,undefined,undefined,null,generation);
 if(!field.some(Boolean))throw Error('Empty field '+r.id);
 total+=field.byteLength;
 fields++;
}
console.log(fields+' fields · '+total/1048576+' MiB if all retained · '+Math.round(performance.now()-start)+' ms');
