// Two signed height fields packed as high/low byte pairs. Interpolating each
// byte before decoding preserves linear filtering even across byte boundaries.
import {gunzipSync} from './vendor/fflate.js';
export const RELIEF_UNIT=14;
export const RELIEF_SIZE=768;
const ATLAS_URL=new URL('../assets/materials/relief-detail.rgba.gz',import.meta.url);
const AXES=[
 {xy:[1,2],matrix:[.96,-.28,.28,.96],offset:[.19,.71]},
 {xy:[2,0],matrix:[.60,.80,-.80,.60],offset:[.67,.24]},
 {xy:[0,1],matrix:[.88,.48,-.48,.88],offset:[.34,.13]},
];
const FREQUENCY=18.;
const glsl=n=>Number.isInteger(n)?n.toFixed(1):String(n);

export const detailReliefGLSL=`
uniform sampler2D reliefDetail;
vec2 decodeRelief(vec4 value){
 return (value.rb*(256./257.)+value.ga*(1./257.))*2.-1.;
}
vec2 reliefFromAtlas(vec3 p,float fp){
 vec3 weight=pow(abs(p),vec3(8.));
 weight/=weight.x+weight.y+weight.z;
 float lod=clamp(log2(max(1.,fp*${glsl(FREQUENCY*RELIEF_SIZE)})),0.,9.);
 vec2 detail=vec2(0.);
 ${AXES.map(({xy,matrix,offset},i)=>{
  const [a,b,c,d]=matrix;
  return `if(weight[${i}]>.001){
   vec2 q=vec2(p[${xy[0]}],p[${xy[1]}]);
   q=mat2(${[a,c,b,d].map(glsl).join(',')})*q*${glsl(FREQUENCY)}+vec2(${offset.map(glsl).join(',')});
   detail+=weight[${i}]*decodeRelief(textureLod(reliefDetail,q,lod));
  }`;
 }).join('')}
 return detail;
}
`;

function samplePacked(data,u,v){
 const x=u*RELIEF_SIZE-.5,y=v*RELIEF_SIZE-.5;
 const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
 const result=[0,0];
 for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
  const row=((iy+dy)%RELIEF_SIZE+RELIEF_SIZE)%RELIEF_SIZE;
  const col=((ix+dx)%RELIEF_SIZE+RELIEF_SIZE)%RELIEF_SIZE;
  const start=(row*RELIEF_SIZE+col)*4;
  const factor=(dx?fx:1-fx)*(dy?fy:1-fy);
  for(let channel=0;channel<2;channel++){
   const i=start+channel*2;
   result[channel]+=factor*((data[i]*256+data[i+1])/65535*2-1);
  }
 }
 return result;
}

export class ReliefDetail{
 constructor(gl){
  this.gl=gl;
  this.texture=gl.createTexture();
  this.upload(1,new Uint8Array([128,0,128,0]));
 }
 upload(size,data){
  const gl=this.gl;
  gl.activeTexture(gl.TEXTURE0+RELIEF_UNIT);
  gl.bindTexture(gl.TEXTURE_2D,this.texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,data);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE0);
 }
 load(){
  if(this.data)return Promise.resolve(true);
  if(!this.loading)this.loading=this.loadAtlas().finally(()=>{
   this.loading=null;
   this.retryAt=Date.now()+15000;
  });
  return this.loading;
 }
 async loadAtlas(){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(ATLAS_URL,{credentials:'same-origin',signal:controller.signal});
   if(!response.ok)throw Error('Elevation detail is unavailable');
   // Some hosts transparently decompress .gz responses. Accept both forms.
   const payload=new Uint8Array(await response.arrayBuffer());
   const bytes=payload[0]===0x1f&&payload[1]===0x8b?gunzipSync(payload):payload;
   if(bytes.length!==RELIEF_SIZE*RELIEF_SIZE*4)throw Error('Unexpected elevation detail size');
   if(this.gl.isContextLost())return false;
   this.upload(RELIEF_SIZE,bytes);
   this.data=bytes;
   return true;
  }catch(error){
   console.warn('Using base terrain',error);
   return false;
  }finally{
   clearTimeout(timer);
  }
 }
 sample(p){
  if(!this.data)return [0,0];
  const weights=p.map(x=>Math.abs(x)**8);
  const total=weights[0]+weights[1]+weights[2];
  const output=[0,0];
  for(let i=0;i<AXES.length;i++){
   const weight=weights[i]/total;
   if(weight<=.001)continue;
   const {xy,matrix:[a,b,c,d],offset}=AXES[i];
   const x=p[xy[0]],y=p[xy[1]];
   const samples=samplePacked(this.data,(a*x+b*y)*FREQUENCY+offset[0],(c*x+d*y)*FREQUENCY+offset[1]);
   output[0]+=weight*samples[0];
   output[1]+=weight*samples[1];
  }
  return output;
 }
}
