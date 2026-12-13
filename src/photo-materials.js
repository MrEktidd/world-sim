// Photographic materials bundled locally; attribution in docs/materials.md.
// Shared by the regional atlas and terrain mesh.
import {foliageMask,NEEDLE_LAYER,LEAF_LAYER} from './forest-textures.js';
export const MATERIALS=[
 {name:'Grass 004',url:new URL('../assets/materials/turf-color.jpg',import.meta.url).href},
 {name:'Aerial Rocks 02',url:new URL('../assets/materials/mountain-rock-color.jpg',import.meta.url).href},
 {name:'Dry Ground Rocks',url:new URL('../assets/materials/dry-ground-color.jpg',import.meta.url).href},
 {name:'Cliff Side',url:new URL('../assets/materials/cliff-face.jpg',import.meta.url).href},
 {name:'Snow Field Aerial',url:new URL('../assets/materials/alpine-snow.jpg',import.meta.url).href},
 {name:'Appalachian canopy',url:new URL('../assets/materials/appalachian-canopy.jpg',import.meta.url).href},
 {name:'Cascade canopy',url:new URL('../assets/materials/cascade-canopy.jpg',import.meta.url).href}
];
export const PHOTO_SIZE=512;
export function normalizePhoto(rgba){const n=rgba.length/4,out=new Uint8Array(n);let mean=0;for(let i=0;i<n;i++)mean+=.2126*rgba[i*4]+.7152*rgba[i*4+1]+.0722*rgba[i*4+2];mean/=n;for(let i=0;i<n;i++){const l=.2126*rgba[i*4]+.7152*rgba[i*4+1]+.0722*rgba[i*4+2];out[i]=Math.round(Math.max(0,Math.min(255,128+(l-mean)*1.35)));}return out;}
export async function loadPhoto(url){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{const response=await fetch(url,{signal:controller.signal,cache:'default',credentials:'same-origin'});if(!response.ok)throw Error('Material download failed');const image=await createImageBitmap(await response.blob());try{const canvas=document.createElement('canvas');canvas.width=canvas.height=PHOTO_SIZE;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,PHOTO_SIZE,PHOTO_SIZE);return normalizePhoto(ctx.getImageData(0,0,PHOTO_SIZE,PHOTO_SIZE).data);}finally{image.close();}}finally{clearTimeout(timer);}
}

export const PHOTO_UNIT=10;

export class PhotoMaterials{
 constructor(gl){
  this.gl=gl;
  this.enabled=true;
  this.mask=0;
  this.texture=gl.createTexture();
  gl.activeTexture(gl.TEXTURE0+PHOTO_UNIT);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,this.texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY,Math.log2(PHOTO_SIZE)+1,gl.R8,PHOTO_SIZE,PHOTO_SIZE,MATERIALS.length+2);
  for(const [kind,layer] of [[0,NEEDLE_LAYER],[1,LEAF_LAYER]])gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,layer,PHOTO_SIZE,PHOTO_SIZE,1,gl.RED,gl.UNSIGNED_BYTE,foliageMask(kind,PHOTO_SIZE));
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.REPEAT);
  const filter=gl.getExtension('EXT_texture_filter_anisotropic');
  if(filter){
   const max=gl.getParameter(filter.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
   gl.texParameterf(gl.TEXTURE_2D_ARRAY,filter.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,max));
  }
  gl.activeTexture(gl.TEXTURE0);
 }
 get activeMask(){return this.enabled?this.mask:0;}
 get ready(){return this.mask===(1<<MATERIALS.length)-1;}
 load(update=()=>{}){
  if(this.ready){update('Photographic materials ready');return Promise.resolve(true);}
  if(!this.loading)this.loading=this.loadLayers(update).finally(()=>{
   this.loading=null;
   this.retryAt=Date.now()+15000;
  });
  return this.loading;
 }
 async loadLayers(update){
  update('Loading photographic materials…');
  const gl=this.gl;
  let loaded=MATERIALS.filter((_,layer)=>this.mask&(1<<layer)).length;
  await Promise.all(MATERIALS.map(async (material,layer)=>{
   if(this.mask&(1<<layer))return;
   try{
    const pixels=await loadPhoto(material.url);
    if(gl.isContextLost())return;
    gl.activeTexture(gl.TEXTURE0+PHOTO_UNIT);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY,this.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,layer,PHOTO_SIZE,PHOTO_SIZE,1,gl.RED,gl.UNSIGNED_BYTE,pixels);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.activeTexture(gl.TEXTURE0);
    this.mask|=1<<layer;
    loaded++;
    update(loaded+'/'+MATERIALS.length+' photographic materials ready');
   }catch(error){console.warn(material.name,error);}
  }));
  update(this.ready?'Photographic materials ready':loaded?loaded+'/'+MATERIALS.length+' photographs ready · retrying missing materials':'Photographs unavailable · retrying');
  return this.ready;
 }
}
