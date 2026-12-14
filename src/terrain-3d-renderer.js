import {POOL_UNIT} from './drainage-pools.js?v=0.1.69';
import {ForestRenderer} from './forest-renderer.js';
import {treeCandidates} from './local-vegetation.js';
import {ringGrid,lodPlan,localGain} from './terrain-lod.js';
import {meshVertex,meshFragment,skyVertex,skyFragment,shadowVertex,shadowFragment,heightProbeVertex,localTreeVertex,localTreeFragment,forestPlacementVertex} from './terrain-3d-shader.js?v=0.3.01';
import {terrainFrame,meshGrid,estimateTarget,terrainPatch,cameraInPatch} from './terrain-camera.js';
import {renderDimensions} from './render-quality.js';
import {clamp} from './geo.js';
import {PHOTO_UNIT} from './photo-materials.js';
import {RELIEF_UNIT} from './relief-detail.js';
import {WEATHER_UNIT} from './weather-map.js';
import {bindEnvironment,environmentUniforms,worldSun,TEMPERATURE_UNIT} from './environment.js';
import {SHADOW_UNIT,TerrainShadow,shadowFrame} from './terrain-shadow.js';
const ORBIT_FADE_END=.42;
const orbitComposite=`#version 300 es
precision highp float;
uniform sampler2D orbitColor;
uniform float opacity;
out vec4 frag;
void main(){frag=vec4(texelFetch(orbitColor,ivec2(gl_FragCoord.xy),0).rgb,opacity);}`;
const samplers={surface:0,visualColor:1,visualHeight:2,detailVolume:3,visualClimate:4,visualCoast:5,riverGrid:7,riverRecords:8,lakeLevels:9,drainagePools:POOL_UNIT,photographs:PHOTO_UNIT,terrainShadow:SHADOW_UNIT,visualTemperature:TEMPERATURE_UNIT,reliefDetail:RELIEF_UNIT,weatherMap:WEATHER_UNIT};
import {program} from './gl-program.js';
export {program};
const cameraVectors={terrainCenter:'center',terrainEast:'east',terrainNorth:'north',camForward:'forward',camRight:'right',camUp:'up',camEye:'eye'};
const cameraUniforms=[...Object.keys(cameraVectors),'patchSpan','nearClip','farClip','meshAspect','reliefAmplitude','reliefPower','physicalRelief','canopyAmplitude','planetRadiusM','worldDetailSeed','localDetailGain','ringMode','ringScale','ringResolution'];
function uniformLocations(gl,program,names){
 return Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(program,name)]));
}
function bindCamera(gl,u,cam,aspect){
 for(const [name,key] of Object.entries(cameraVectors))gl.uniform3fv(u[name],cam[key]);
 for(const [name,value] of [['patchSpan',cam.span],['nearClip',cam.near],['farClip',cam.far],['meshAspect',aspect],['reliefAmplitude',cam.profile.relief],['reliefPower',cam.profile.power],['physicalRelief',Number(cam.profile.physical)],['canopyAmplitude',cam.profile.canopy],['planetRadiusM',cam.profile.radiusM??6371000],['worldDetailSeed',(cam.profile.seed??0)%65521],['localDetailGain',cam.gain??0]])gl.uniform1f(u[name],value);
}
function bindSamplers(gl,uniforms){
 for(const [name,unit] of Object.entries(samplers))gl.uniform1i(uniforms[name],unit);
}
function nearbyRiver(surface,view,range){
 if(!surface?.riverSegments?.length)return false;
 const {width,height,data}=surface;
 const x=Math.floor((view.yaw/(2*Math.PI)+.5)*width),y=Math.floor((.5-view.pitch/Math.PI)*height);
 const radius=Math.min(.013,.0025+range*4);
 const rx=Math.ceil(radius*width/(2*Math.PI*Math.max(.12,Math.cos(view.pitch)))),ry=Math.ceil(radius*height/Math.PI);
 for(let row=Math.max(0,y-ry);row<=Math.min(height-1,y+ry);row++){
  for(let col=x-rx;col<=x+rx;col++)if(data[(row*width+((col%width)+width)%width)*4+3])return true;
 }
 return false;
}

function globeSafe(gl,program){gl.disable(gl.RASTERIZER_DISCARD);gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,null);gl.bindVertexArray(null);gl.useProgram(program);}
export class TerrainRenderer{
 constructor(globe){
  this.globe=globe;
  this.gl=globe.gl;
  this.canvas=globe.canvas;
  const gl=this.gl;
  this.mesh=program(gl,meshVertex,meshFragment);
  this.sky=program(gl,skyVertex,skyFragment);
  this.depthProgram=program(gl,shadowVertex,shadowFragment);
  this.shadow=new TerrainShadow(gl);
  this.shadow.resize(1);
  this.skyVAO=gl.createVertexArray();
  this.grids=new Map();this.localUnavailable=false;this.lastOptions=null;this.probeCache=new Map();
  this.lakeTex=gl.createTexture();
  const effects=['resolution','rotation','distance','clock','riverClock','mode','clouds','atmosphere','sunlight','grid','rivers','photoMask',
   'shadowProjection','shadowOrigin','shadowBias','shadowReady','forestFloor','cloudSteps',...environmentUniforms];
  this.uniforms=uniformLocations(gl,this.mesh,[...effects,...cameraUniforms,...Object.keys(samplers)]);
  this.skyUniforms=uniformLocations(gl,this.sky,[...effects,...cameraUniforms,...Object.keys(samplers)]);
  this.depthUniforms=uniformLocations(gl,this.depthProgram,[...effects,...cameraUniforms,...Object.keys(samplers)]);
  for(const [shader,u] of [[this.mesh,this.uniforms],[this.sky,this.skyUniforms],[this.depthProgram,this.depthUniforms]]){
   gl.useProgram(shader);
   bindSamplers(gl,u);
  }
  gl.useProgram(globe.program);
 }
 updateRiverLayer(surface){this.surface=surface;this.forest?.invalidate();this.treeKey=null;this.probeCache.clear();this.shadow.key=null;}
 setSurface(s,fields){this.updateRiverLayer(s);this.lastCamera=null;this.patch=null;this.fields={width:fields.width,height:fields.height,relief:fields.relief,lakes:fields.lakes};const gl=this.gl,v=fields.lakes||{width:1,height:1,data:new Uint8Array(1)};gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,this.lakeTex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,v.width,v.height,0,gl.RED,gl.UNSIGNED_BYTE,v.data);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.activeTexture(gl.TEXTURE0);}
 grid(n,kind='legacy'){const key=n+':'+kind;if(this.grids.has(key))return this.grids.get(key);const gl=this.gl,{vertices,indices}=kind==='legacy'?meshGrid(n):ringGrid(n,kind==='core'),vao=gl.createVertexArray(),vbo=gl.createBuffer(),ibo=gl.createBuffer();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);gl.bindVertexArray(null);const g={vao,count:indices.length};this.grids.set(key,g);return g;}
 initProbe(){
  if(this.probe)return;
  const gl=this.gl,shader=program(gl,heightProbeVertex,shadowFragment,['probeHeight']);
  const uniforms=uniformLocations(gl,shader,[...cameraUniforms,...Object.keys(samplers),...environmentUniforms,'rivers','probeDirection','probeFootprint']);
  const buffer=gl.createBuffer(),vao=gl.createVertexArray(),feedback=gl.createTransformFeedback();
  gl.useProgram(shader);bindSamplers(gl,uniforms);
  gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,buffer);gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,4,gl.DYNAMIC_READ);gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,null);
  this.probe={shader,uniforms,buffer,vao,feedback,value:new Float32Array(1)};
  gl.useProgram(this.globe.program);
 }
 heightAt(yaw,pitch,view,options,gain,footprint,profile){
  const gl=this.gl;
  const key=[yaw.toFixed(9),pitch.toFixed(9),gain.toFixed(5),footprint.toPrecision(4),profile.relief,profile.power,profile.physical,profile.canopy,profile.radiusM,profile.seed,options.vegetation,options.landforms,options.rivers,Boolean(this.globe.relief.data)].join(',');
  if(this.probeCache.has(key))return this.probeCache.get(key);
  this.initProbe();
  const {shader,uniforms:u,buffer,vao,feedback,value}=this.probe;
  gl.useProgram(shader);bindEnvironment(gl,u,options,worldSun(view,options));
  gl.uniform1i(u.rivers,Number(Boolean(options.rivers)));
  for(const [k,v] of [['reliefAmplitude',profile.relief],['reliefPower',profile.power],['physicalRelief',Number(profile.physical)],['canopyAmplitude',profile.canopy],['planetRadiusM',profile.radiusM??6371000],['worldDetailSeed',(profile.seed??0)%65521],['localDetailGain',gain],['probeFootprint',footprint]])gl.uniform1f(u[k],v);
  gl.uniform3f(u.probeDirection,Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
  gl.bindVertexArray(vao);gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,feedback);gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,buffer);
  gl.enable(gl.RASTERIZER_DISCARD);gl.beginTransformFeedback(gl.POINTS);gl.drawArrays(gl.POINTS,0,1);gl.endTransformFeedback();gl.disable(gl.RASTERIZER_DISCARD);
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,null);gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,null);
  gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,buffer);gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,value);gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,null);
  gl.bindVertexArray(null);gl.useProgram(this.globe.program);
  const h=value[0];if(!Number.isFinite(h)||h<0||h>profile.relief+profile.canopy+.1)throw Error('Invalid terrain height probe');
  if(this.probeCache.size>=512)this.probeCache.clear();this.probeCache.set(key,h);return h;
 }
 camera(view,tilt,bearing,blend,options=this.lastOptions??{}){
  const profile=this.profile??{relief:.013,power:1.65,physical:false,canopy:.00011,radiusM:6371000,seed:0};
  const requested=view.distance-1;
  const t=clamp((blend-ORBIT_FADE_END)/(1-ORBIT_FADE_END),0,1),angle=t*t*(3-2*t);
  let gain=localGain(requested),local=gain>0&&blend>=.999&&!this.localUnavailable;
  if(local){
   try{
    const fp=Math.max(6/(profile.radiusM??6371000),requested/45);
    const sample=(yaw,pitch)=>this.heightAt(yaw,pitch,view,options,gain,fp,profile);
    const height=sample(view.yaw,view.pitch);
    const cam=terrainFrame(view,tilt*angle,bearing*angle,height,sample,profile,true);
    const p=cam.center.map((v,i)=>v*(1+cam.eye[2])+cam.east[i]*cam.eye[0]+cam.north[i]*cam.eye[1]);
    cam.groundAtEye=sample(Math.atan2(p[0],p[2]),Math.atan2(p[1],Math.hypot(p[0],p[2])));cam.gain=gain;return cam;
   }catch(error){this.localUnavailable=true;console.warn('Local terrain probe unavailable; retaining regional terrain',error);globeSafe(this.gl,this.globe.program);}
  }
  const height=estimateTarget(this.surface,this.fields,view.yaw,view.pitch,false,this.globe.relief,profile);
  const cam=terrainFrame(view,tilt*angle,bearing*angle,height,(yaw,pitch)=>estimateTarget(this.surface,this.fields,yaw,pitch,true,this.globe.relief,profile),profile);
  const p=cam.center.map((v,i)=>v*(1+cam.eye[2])+cam.east[i]*cam.eye[0]+cam.north[i]*cam.eye[1]);
  cam.groundAtEye=estimateTarget(this.surface,this.fields,Math.atan2(p[0],p[2]),Math.atan2(p[1],Math.hypot(p[0],p[2])),false,this.globe.relief,profile);cam.gain=0;return cam;
 }
 drawMesh(u,plan,grid){
  const gl=this.gl;
  gl.uniform1i(u.ringMode,plan?1:0);gl.uniform1f(u.ringResolution,plan?.n??1);
  if(!plan){gl.bindVertexArray(grid.vao);gl.drawElements(gl.TRIANGLES,grid.count,gl.UNSIGNED_SHORT,0);return;}
  for(const level of plan.levels){const g=this.grid(plan.n,level.core?'core':'ring');gl.uniform1f(u.ringScale,level.span);gl.bindVertexArray(g.vao);gl.drawElements(gl.TRIANGLES,g.count,gl.UNSIGNED_SHORT,0);}
 }
 drawTrees(cam,view,options,sun,quality,width,height,time){
  this.treeCount=0;
  if(!cam.local||cam.gain<.6||options.vegetation===false||cam.range*(cam.profile.radiusM??6371000)>3000||quality==='performance'||this.treeUnavailable)return;
  const gl=this.gl;
  try{
   if(!this.trees){
    const shader=program(gl,localTreeVertex,localTreeFragment);
    const u=uniformLocations(gl,shader,['treeRadiusM','resolution','rotation','distance','clock','mode','clouds','atmosphere','sunlight','grid','rivers','photoMask','shadowProjection','shadowReady','cloudSteps',...cameraUniforms,...Object.keys(samplers),...environmentUniforms]);
    const vao=gl.createVertexArray(),buffer=gl.createBuffer();gl.useProgram(shader);bindSamplers(gl,u);
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,16,0);gl.vertexAttribDivisor(0,1);gl.bindVertexArray(null);
    this.trees={shader,u,vao,buffer,count:0};
   }
   const radius=cam.profile.radiusM??6371000,budget=quality==='high'?3200:1800;
   const snap=100/radius,key=[Math.round(view.yaw/snap),Math.round(view.pitch/snap),radius,cam.profile.seed,budget].join(',');
   const t=this.trees;
   if(key!==this.treeKey){
    const data=treeCandidates(view.yaw,view.pitch,radius,cam.profile.seed??0,budget);
    gl.bindBuffer(gl.ARRAY_BUFFER,t.buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);t.count=data.length/4;this.treeKey=key;
   }
   gl.useProgram(t.shader);this.bindScene(t.u,cam,options,sun,width,height,time,0);gl.uniform1f(t.u.treeRadiusM,Math.sqrt(budget/Math.PI)*26);
   gl.bindVertexArray(t.vao);gl.drawArraysInstanced(gl.TRIANGLES,0,12,t.count);this.treeCount=t.count;
  }catch(error){this.treeUnavailable=true;console.warn('Local tree pass unavailable; using surface materials',error);}
  finally{gl.bindVertexArray(null);}
 }
 prepareOrbitLayer(w,h){
  const gl=this.gl;
  if(!this.orbitLayer){
   const shader=program(gl,skyVertex,orbitComposite);
   this.orbitLayer={shader,framebuffer:gl.createFramebuffer(),texture:gl.createTexture(),
    color:gl.getUniformLocation(shader,'orbitColor'),opacity:gl.getUniformLocation(shader,'opacity')};
  }
  const layer=this.orbitLayer;
  if(layer.w===w&&layer.h===h)return layer;
  gl.activeTexture(gl.TEXTURE11);
  gl.bindTexture(gl.TEXTURE_2D,layer.texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,layer.texture,0);
  const status=gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  if(status!==gl.FRAMEBUFFER_COMPLETE)throw Error('Could not create the orbital transition layer');
  layer.w=w;layer.h=h;
  return layer;
 }
 bindScene(u,cam,options,sun,width,height,time,cloudSamples){
  const gl=this.gl;
  gl.uniform2f(u.resolution,width,height);
  gl.uniform1f(u.clock,time);
  gl.uniform1i(u.cloudSteps,cloudSamples);
  for(const key of ['mode','clouds','atmosphere','sunlight','grid','rivers'])gl.uniform1i(u[key],Number(options[key]));
  bindEnvironment(gl,u,options,sun);
  bindCamera(gl,u,cam,width/height);
 }
 render(v,o,time,scale,tilt,bearing,quality,_moving,blend=1,riverTime=time){
  const gl=this.gl,c=this.canvas,{w,h}=renderDimensions(c.clientWidth,c.clientHeight,devicePixelRatio,scale);
  if(c.width!==w||c.height!==h){c.width=w;c.height=h;}gl.viewport(0,0,w,h);
  this.lastOptions=o;
  const camera=this.lastCamera=this.camera(v,tilt,bearing,blend,o);
  this.patch=terrainPatch(camera,v,this.patch);
  const cam=cameraInPatch(camera,this.patch);
  const layer=blend<ORBIT_FADE_END?this.prepareOrbitLayer(w,h):null;
  if(layer){
   gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);
   try{this.globe.render(v,o,time,scale);}finally{gl.bindFramebuffer(gl.FRAMEBUFFER,null);}
  }
  const sun=worldSun(this.patch,o),aspect=w/h;
  const cloudSamples=quality==='performance'?6:quality==='high'?23:14;
  const inDaylight=sun.reduce((sum,x,i)=>sum+x*cam.center[i],0)>.085;
  const radius=cam.profile.radiusM??6371000;
  const n=quality==='performance'?112:quality==='high'?248:208;
  const plan=cam.local?lodPlan(cam.span,cam.range,quality,cam.profile.radiusM??6371000):null;
  const grid=plan?null:this.grid(n);
  this.diagnostics={local:Boolean(plan),fallback:this.localUnavailable,levels:plan?.levels.length??1,spacingM:plan?.spacingM??2*cam.span/n*(cam.profile.radiusM??6371000),triangles:plan?plan.levels.reduce((sum,l)=>sum+this.grid(plan.n,l.core?'core':'ring').count/3,0):grid.count/3,seed:cam.profile.seed??0,riverMotion:Boolean(blend>=ORBIT_FADE_END&&o.rivers&&o.waterMotion!==false&&nearbyRiver(this.surface,v,cam.range))};
  let forest=null;
  if(cam.local&&o.vegetation!==false&&o.forest3d!==false&&!this.forestUnavailable){
   try{
    if(!this.forest){this.forest=new ForestRenderer(gl,program,forestPlacementVertex,shadowFragment,[...cameraUniforms,...Object.keys(samplers),...environmentUniforms,'rivers'],(u,c,opts,light,width,height,time)=>{bindSamplers(gl,u);this.bindScene(u,{...c,gain:1},opts,light,width,height,time,0);});this.forest.onReady=()=>{this.shadow.key=null;this.onForestAssetsReady?.();};}
    this.forest.prepare(cam,v,{...o,reliefReady:Boolean(this.globe.relief.data)},sun,quality,w,h,time,this.surface,c.clientHeight);forest=this.forest;
   }catch(error){this.forestUnavailable=true;console.warn('Forest mesh renderer unavailable; retaining foliage cards',error);globeSafe(gl,this.globe.program);}
  }
  const castsForestShadow=forest?.stats.near||forest?.stats.mid||forest?.stats.props;
  const localShadow=Boolean(castsForestShadow&&cam.range*radius<1500&&o.forestShadows!==false);
  const projection=shadowFrame(cam,sun,localShadow),shadowOrigin=localShadow?[0,0,cam.targetHeight??0]:[0,0,0],shadowBias=localShadow?.00036:.00009;
  const shadowSize=quality==='performance'?512:quality==='high'?1536:1152;
  const shadowKey=[this.patch.yaw,this.patch.pitch,cam.span,cam.range,n,shadowSize,...sun,o.landforms,o.vegetation,o.rivers,Boolean(this.globe.relief.data),cam.profile.relief,cam.profile.power,cam.profile.physical,cam.profile.canopy,cam.gain,plan?.levels.length,plan?.n,localShadow,...shadowOrigin,localShadow?forest.shadowKey:0,localShadow?cam.eye.map(x=>x.toFixed(6)).join(','):''].join(',');
  gl.disable(gl.CULL_FACE);
  const shadowReady=o.sunlight&&o.shadows!==false&&inDaylight&&blend>=ORBIT_FADE_END&&
   this.shadow.draw(shadowSize,shadowKey,()=>{
    const u=this.depthUniforms;
    gl.useProgram(this.depthProgram);
    bindEnvironment(gl,u,o,sun);
    bindCamera(gl,u,cam,aspect);
    gl.uniform1i(u.rivers,Number(Boolean(o.rivers)));
    gl.uniformMatrix3fv(u.shadowProjection,false,projection);gl.uniform3fv(u.shadowOrigin,shadowOrigin);
    this.drawMesh(u,plan,grid);
    if(localShadow)forest.draw(cam,o,sun,w,h,time,projection,shadowOrigin,shadowBias,false,true);
   });
  gl.viewport(0,0,w,h);
  gl.clearDepth(1);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.useProgram(this.mesh);
  const u=this.uniforms;
  this.bindScene(u,cam,o,sun,w,h,time,cloudSamples);
  gl.uniform1f(u.riverClock,riverTime);
  gl.uniform2f(u.rotation,v.yaw,v.pitch);
  gl.uniform1f(u.distance,v.distance);
  gl.uniform1i(u.photoMask,this.globe.photos.activeMask);gl.uniform1i(u.forestFloor,Number(Boolean(forest?.stats.near||forest?.stats.mid)));
  gl.uniformMatrix3fv(u.shadowProjection,false,projection);gl.uniform3fv(u.shadowOrigin,shadowOrigin);gl.uniform1f(u.shadowBias,shadowBias);
  gl.uniform1i(u.shadowReady,Number(Boolean(shadowReady)));
  this.drawMesh(u,plan,grid);
  if(forest){forest.draw(cam,{...o,photoMask:this.globe.photos.activeMask},sun,w,h,time,projection,shadowOrigin,shadowBias,shadowReady,false);this.diagnostics.forest=forest.stats;this.diagnostics.treeCandidates=forest.stats.trees;}
  else if(o.forest3d!==false){this.drawTrees(cam,v,o,sun,quality,w,h,time);this.diagnostics.treeCandidates=this.treeCount??0;}
  // Background fragments behind the terrain fail the depth test.
  gl.depthMask(false);
  gl.bindVertexArray(this.skyVAO);
  gl.useProgram(this.sky);
  this.bindScene(this.skyUniforms,cam,o,sun,w,h,time,cloudSamples);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.depthMask(true);
  gl.disable(gl.DEPTH_TEST);
  if(layer){
   gl.bindVertexArray(this.skyVAO);gl.useProgram(layer.shader);
   gl.uniform1i(layer.color,11);gl.uniform1f(layer.opacity,1-blend/ORBIT_FADE_END);
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   gl.drawArrays(gl.TRIANGLES,0,3);gl.disable(gl.BLEND);
  }
  gl.bindVertexArray(null);gl.useProgram(this.globe.program);
 }
}
