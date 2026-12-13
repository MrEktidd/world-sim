import {clamp, pick} from './geo.js';
import {angle, vector} from './planet-model.js';
import {brushPartOpacity,segments} from './resource-brush-shape.js';
import {RESOURCES} from './resource-model.js?v=0.1.73';
import {program} from './gl-program.js';

const colors = new Map(RESOURCES.map(resource => [resource.id,
 [1, 3, 5].map(index => parseInt(resource.color.slice(index, index + 2), 16) / 255)]));

export function brushRadius(distance) {
 return clamp((distance - 1) * .027, .000025, .047);
}

// Space dabs by angular distance, independent of pointer speed or event frequency.
export function extendStroke(stroke, from, to) {
 if (!from) {
  stroke.centers.push(to);
  return to;
 }
 const distance = angle(from, to), spacing = stroke.radius * .72;
 if (distance < spacing) return from;
 const sin = Math.sin(distance);
 let center = from;
 for (let travelled = spacing; travelled <= distance; travelled += spacing) {
  const fraction = travelled / distance;
  const a = Math.sin((1 - fraction) * distance) / sin, b = Math.sin(fraction * distance) / sin;
  center = from.map((value, axis) => value * a + to[axis] * b);
  stroke.centers.push(center);
 }
 return center;
}

// Each segment sweeps the brush along the globe. The per-stroke mask takes
// the strongest coverage at joins, so only separate passes build opacity.
const paintVertex = `#version 300 es
precision highp float;
layout(location=0) in vec2 local;
layout(location=1) in vec4 centerRadius;
layout(location=2) in vec4 tangentSpan;
uniform vec2 rotation;
uniform float distance, aspect, phase;
out vec2 uv;
out float depth;
flat out float span;
void main(){
 vec3 center=centerRadius.xyz, east=tangentSpan.xyz;
 vec3 north=cross(center,east);
 span=tangentSpan.w;
 vec2 q;
 if(span>0.)q=vec2(local.x*(1.2+span),local.y*1.2);
 else{
  float c=cos(phase),s=sin(phase);
  q=mat2(c,s,-s,c)*(local*1.2*vec2(1.,.73+.11*cos(2.*phase)));
 }
 uv=span>0.?q:local*1.2;
 vec3 p=normalize(center+centerRadius.w*(q.x*east+q.y*north));
 float a=cos(rotation.x), b=sin(rotation.x), c=cos(rotation.y), s=sin(rotation.y);
 float z=b*p.x+a*p.z;
 depth=s*p.y+c*z;
 gl_Position=vec4((a*p.x-b*p.z)/(.48*aspect),(c*p.y-s*z)/.48,0.,distance-depth);
}`;

const paintFragment = `#version 300 es
precision highp float;
in vec2 uv;
in float depth;
flat in float span;
uniform float distance, phase;
uniform vec3 tint;
out vec4 color;
void main(){
 if(depth<1./distance)discard;
 vec2 delta=vec2(uv.x-clamp(uv.x,-span,span),uv.y);
 float edge=span>0.?1.:1.+.12*sin(6.*uv.x+4.*uv.y+phase)+.07*cos(7.*uv.y-3.*uv.x);
 float alpha=.36*pow(clamp(1.-dot(delta,delta)/(edge*edge),0.,1.),2.15);
 color=vec4(tint*alpha,alpha);
}`;

const quadVertex = `#version 300 es
out vec2 uv;
void main(){
 vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 uv=p;
 gl_Position=vec4(p*2.-1.,0.,1.);
}`;

const quadFragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D mask;
out vec4 color;
void main(){color=texture(mask,uv);}
`;

class BrushRenderer {
 constructor(gl) {
  this.gl=gl;
  this.program=program(gl,paintVertex,paintFragment);
  this.composite=program(gl,quadVertex,quadFragment);
  this.maskUnit=0;
  this.mask=gl.createTexture();
  this.framebuffer=gl.createFramebuffer();
  this.vao=gl.createVertexArray();
  gl.bindVertexArray(this.vao);
  const mesh=[];
  for(let row=0;row<4;row++)for(let col=0;col<4;col++){
   const x=col*.5-1,y=row*.5-1;
   mesh.push(x,y,x+.5,y,x,y+.5,x,y+.5,x+.5,y,x+.5,y+.5);
  }
  this.vertices=mesh.length/2;
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,Float32Array.from(mesh),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  this.instances=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,this.instances);
  for(const location of [1,2]){
   gl.enableVertexAttribArray(location);
   gl.vertexAttribDivisor(location,1);
  }
  gl.bindVertexArray(null);
  this.uniforms=Object.fromEntries(['rotation','distance','aspect','tint','phase'].map(name=>[name,gl.getUniformLocation(this.program,name)]));
 }
 upload(strokes,draft,selected){
  const values=[];
  this.batches=[];
  for(const stroke of draft?[...strokes,draft]:strokes){
   if(!selected.has(stroke.resource)||!colors.has(stroke.resource))continue;
   const parts=segments(stroke);
   if(!parts.length)continue;
   this.batches.push({offset:values.length*4,count:parts.length,color:colors.get(stroke.resource),phase:stroke.phase});
   for(const {center,east,span} of parts)values.push(...center,stroke.radius,...east,span);
  }
  const gl=this.gl;
  gl.bindBuffer(gl.ARRAY_BUFFER,this.instances);
  gl.bufferData(gl.ARRAY_BUFFER,Float32Array.from(values),gl.DYNAMIC_DRAW);
 }
 releaseWorld(){
  const gl=this.gl;
  gl.bindBuffer(gl.ARRAY_BUFFER,this.instances);
  gl.bufferData(gl.ARRAY_BUFFER,0,gl.DYNAMIC_DRAW);
  const texture=gl.getParameter(gl.TEXTURE_BINDING_2D);
  gl.bindTexture(gl.TEXTURE_2D,this.mask);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.bindTexture(gl.TEXTURE_2D,texture);
  this.width=this.height=0;
  this.batches=[];
 }
 draw(view){
  if(!this.batches.length)return;
  const gl=this.gl, u=this.uniforms, w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  gl.activeTexture(gl.TEXTURE0+this.maskUnit);
  const previousTexture=gl.getParameter(gl.TEXTURE_BINDING_2D);
  const previousClear=gl.getParameter(gl.COLOR_CLEAR_VALUE);
  gl.bindTexture(gl.TEXTURE_2D,this.mask);
  if(w!==this.width||h!==this.height){
   this.width=w;this.height=h;
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.framebuffer);
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.mask,0);
  }
  gl.useProgram(this.program);
  gl.uniform2f(u.rotation,view.yaw,view.pitch);
  gl.uniform1f(u.distance,view.distance);
  gl.uniform1f(u.aspect,w/h);
  gl.enable(gl.BLEND);
  gl.clearColor(0,0,0,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,this.instances);
  for(const batch of this.batches){
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.framebuffer);
   gl.clear(gl.COLOR_BUFFER_BIT);
   gl.useProgram(this.program);
   gl.uniform3fv(u.tint,batch.color);
   gl.uniform1f(u.phase,batch.phase);
   gl.blendEquation(gl.MAX);
   gl.bindVertexArray(this.vao);
   gl.vertexAttribPointer(1,4,gl.FLOAT,false,32,batch.offset);
   gl.vertexAttribPointer(2,4,gl.FLOAT,false,32,batch.offset+16);
   gl.drawArraysInstanced(gl.TRIANGLES,0,this.vertices,batch.count);
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);
   gl.useProgram(this.composite);
   gl.blendEquation(gl.FUNC_ADD);
   gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
   gl.bindVertexArray(null);
   gl.drawArrays(gl.TRIANGLES,0,3);
  }
  gl.clearColor(...previousClear);
  gl.disable(gl.BLEND);
  gl.bindTexture(gl.TEXTURE_2D,previousTexture);
 }
}

export class ResourcePainter {
 constructor(gl, change, save) {
  this.gl = gl;
  this.change = change;
  this.saveWorld = save;
  this.strokes = [];
  this.dirty = true;
 }
 setWorld(strokes) {
  this.stop();
  this.strokes = [...strokes];
  this.renderer?.releaseWorld();
  this.invalidate();
 }
 invalidate() {
  this.dirty = true;
  this.change();
 }
 select(resource) {
  this.stop();
  this.resource = resource;
  this.change();
 }
 stop() {
  this.resource = null;
  this.cursor = null;
  this.cancel();
 }
 cancel() {
  if (!this.stroke) return;
  this.stroke = null;
  this.invalidate();
 }
 move(event, canvas, view) {
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left, y = event.clientY - rect.top;
  const inside = x >= 0 && x < rect.width && y >= 0 && y < rect.height;
  const point = inside && pick(x,y,rect.width,rect.height,view);
  this.cursor = point ? {x,y} : null;
  const stroke = this.stroke;
  if (stroke?.pointerId === event.pointerId) {
   if (point) {
    if (!this.last && stroke.centers.length) stroke.breaks.push(stroke.centers.length);
    this.last = extendStroke(stroke, this.last, vector(point));
    stroke.tip = vector(point);
   }
   else {this.last = null;stroke.tip = null;}
   this.invalidate();
  } else this.change();
 }
 begin(event, canvas, view) {
  this.last = null;
  this.stroke = {resource:this.resource.id, radius:brushRadius(view.distance),
   centers:[], breaks:[], phase:Math.random()*2*Math.PI, pointerId:event.pointerId};
  this.move(event,canvas,view);
 }
 finish(event, canvas, view) {
  if (this.stroke?.pointerId !== event.pointerId) return false;
  this.move(event,canvas,view);
  const {resource,radius,centers,phase,breaks,tip} = this.stroke;
  if(tip&&this.last&&angle(this.last,tip)>1e-8)centers.push(tip);
  this.stroke = null;
  if (centers.length) {
   this.strokes.push({resource,radius,centers,phase,breaks});
   this.save();
  }
  this.invalidate();
  return true;
 }
 paintAt(resource, point, distance) {
  this.strokes.push({resource,radius:brushRadius(distance),centers:[vector(point)],phase:Math.random()*2*Math.PI,breaks:[]});
  this.save();
  this.invalidate();
 }
 undo() {
  if (!this.strokes.length || this.stroke) return;
  this.strokes.pop();
  this.save();
  this.invalidate();
 }
 save() {
  this.saveWorld([...this.strokes]);
 }
 draw(view, selected) {
  if (!this.strokes.length && !this.stroke?.centers.length && !this.renderer) return;
  this.renderer ??= new BrushRenderer(this.gl);
  const filters = [...selected].join(',');
  if (this.dirty || filters !== this.filters) {
   const draft=this.stroke;
   const live=draft?.tip&&this.last&&angle(this.last,draft.tip)>1e-8
    ? {...draft,centers:[...draft.centers,draft.tip]} : draft;
   this.renderer.upload(this.strokes,live,selected);
   this.filters = filters;
   this.dirty = false;
  }
  this.renderer.draw(view);
 }
 valuesAt(point, selected) {
  const position = vector(point), amounts = new Map();
  for(const stroke of this.strokes){
   const {resource,radius,phase}=stroke;
   if(!selected.has(resource))continue;
   const c=Math.cos(phase),s=Math.sin(phase);
   let peak=0;
   for(const part of segments(stroke)){
    peak=Math.max(peak,brushPartOpacity(position,part,radius,phase,c,s));
   }
   if(peak){
    const prior=amounts.get(resource)??0;
    amounts.set(resource,prior+(1-prior)*peak);
   }
  }
  return amounts;
 }
 preview(context,width,height,view) {
  if (!this.resource || !this.cursor) return;
  const {x,y} = this.cursor;
  if (!pick(x,y,width,height,view)) return;
  const radius = brushRadius(view.distance) * height / (.96*(view.distance-1));
  const rim = height/(.96*Math.sqrt(view.distance**2-1));
  context.save();
  context.beginPath();
  context.arc(width/2,height/2,rim,0,Math.PI*2);
  context.clip();
  const gradient = context.createRadialGradient(x,y,0,x,y,radius);
  gradient.addColorStop(0,this.resource.color+'58');
  gradient.addColorStop(.55,this.resource.color+'2c');
  gradient.addColorStop(1,this.resource.color+'00');
  context.beginPath();
  context.arc(x,y,radius,0,Math.PI*2);
  context.fillStyle = gradient;
  context.fill();
  context.strokeStyle = this.resource.color+'80';
  context.lineWidth = 1;
  context.stroke();
  context.restore();
 }
}
