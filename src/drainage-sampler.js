import {GlobeRenderer} from './renderer.js?v=0.3.61';
import {program} from './gl-program.js';
import {drainageProbeVertex,shadowFragment} from './terrain-3d-shader.js?v=0.3.61';
import {estimateTarget} from './terrain-camera.js';
import {ReliefDetail,RELIEF_UNIT} from './relief-detail.js';
import {buildRiverAtlas} from './river-geometry.js';

export async function makeDrainageSampler(surface,fields,profile){
 const close=()=>context?.getExtension('WEBGL_lose_context')?.loseContext();
 let context;
 try{
  const canvas=new OffscreenCanvas(1,1);
  context=canvas.getContext('webgl2',{alpha:false,antialias:false});
  if(!context)throw Error('Offscreen WebGL 2 is unavailable');
  const globe=new GlobeRenderer(canvas),gl=globe.gl;
  globe.setSurface(surface,{...fields,riverAtlas:buildRiverAtlas()});
  await globe.relief.load();
  const lake=gl.createTexture();
  gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,lake);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,fields.lakes.width,fields.lakes.height,0,gl.RED,gl.UNSIGNED_BYTE,fields.lakes.data);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const probe=program(gl,drainageProbeVertex,shadowFragment,['drainageHeight']);
  gl.useProgram(probe);
  for(const [name,unit] of Object.entries({surface:0,visualHeight:2,detailVolume:3,visualCoast:5,lakeLevels:9,reliefDetail:RELIEF_UNIT,landforms:1,vegetation:0}))gl.uniform1i(gl.getUniformLocation(probe,name),unit);
  for(const [name,value] of Object.entries({reliefAmplitude:profile.relief,reliefPower:profile.power,physicalRelief:Number(profile.physical),
    planetRadiusM:profile.radiusM,worldDetailSeed:profile.seed%65521,localDetailGain:1}))gl.uniform1f(gl.getUniformLocation(probe,name),value);
  const input=gl.createBuffer(),output=gl.createBuffer(),feedback=gl.createTransformFeedback(),vao=gl.createVertexArray();
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,input);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,feedback);
  return {close,exact:Boolean(globe.relief.data),sample(points){
   if(gl.isContextLost())throw Error('Lost the terrain sampling context');
   const values=new Float32Array(points.length/2);
   gl.bindBuffer(gl.ARRAY_BUFFER,input);gl.bufferData(gl.ARRAY_BUFFER,points,gl.STREAM_DRAW);
   gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,output);gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,values.byteLength,gl.STREAM_READ);
   gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,output);
   gl.enable(gl.RASTERIZER_DISCARD);gl.beginTransformFeedback(gl.POINTS);
   gl.drawArrays(gl.POINTS,0,values.length);gl.endTransformFeedback();gl.disable(gl.RASTERIZER_DISCARD);
   gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,null);
   gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,output);gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,values);
   const error=gl.getError();
   if(error!==gl.NO_ERROR)throw Error('Terrain sampling failed ('+error+')');
   return values;
  }};
 }catch(error){
  close();
  console.warn('Using regional terrain to route rivers',error);
  const detail=Object.create(ReliefDetail.prototype);
  detail.gl={isContextLost:()=>false};
  detail.upload=()=>{};
  await detail.load();
  const power=profile.power,floor=(2/82)**power;
  return {close:()=>{},exact:false,sample(points){
   const result=new Float32Array(points.length/2);
   for(let i=0;i<result.length;i++){
    const lon=(points[i*2]/4096-.5)*2*Math.PI,lat=(.5-points[i*2+1]/2048)*Math.PI;
    const frac=Math.max(0,Math.min(1,estimateTarget(surface,fields,lon,lat,false,detail,profile)/profile.relief));
    result[i]=profile.physical?(82*(floor+(1-floor)*frac)**(1/power)-2)/80:frac**(1/power);
   }
   return result;
  }};
 }
}
