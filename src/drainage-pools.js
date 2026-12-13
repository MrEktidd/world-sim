import {STAGE_SCALE} from './drainage.js';
import {RIVER_W,RIVER_H} from './river-geometry.js';

const TILE_WIDTHS=[8192,2048,512],CELLS=32,GUTTER=2,STRIDE=CELLS+2*GUTTER,MAX_PAGES=3072;
const KEY_RANGE=2**26;
const DEPTH_SHIFT=20,LEVEL_MASK=(1<<DEPTH_SHIFT)-1,DEPTH_ZERO=2048;
const dimensions=tier=>({tiles:TILE_WIDTHS[tier],pixels:TILE_WIDTHS[tier]*CELLS});
const wrap=(x,w)=>((x%w)+w)%w;
const hash=key=>{const h=Math.imul(key^(key>>>16),0x45d9f3b);return Math.imul(h^(h>>>16),0x45d9f3b)>>>0;};
export const POOL_UNIT=11; // A 2D array, independent of the transition layer's 2D binding.

export function emptyPoolAtlas(){return {width:1,height:1,data:new Uint32Array(1),truncated:false};}

export function buildPoolAtlas(cells){
 if(!cells.length)return emptyPoolAtlas();
 const pages=new Map();
 let truncated=false,tiers=0;
 for(const {x,y,dx,dy,level,bank,corners} of cells){
  const spacing=Math.max(dx,dy);
  const tier=spacing>.44?2:spacing>.11?1:0;
  const {tiles,pixels}=dimensions(tier),height=pixels/2,px=pixels/RIVER_W,py=height/RIVER_H;
  const left=Math.ceil((x-dx*.5)*px-.5),right=Math.ceil((x+dx*.5)*px-.5);
  const top=Math.max(0,Math.ceil((y-dy*.5)*py-.5)),bottom=Math.min(height,Math.ceil((y+dy*.5)*py-.5));
  for(let row=top;row<bottom;row++)for(let col=left;col<right;col++){
   const wx=wrap(col,pixels),key=tier*KEY_RANGE+Math.floor(row/CELLS)*tiles+Math.floor(wx/CELLS)+1;
   let page=pages.get(key);
   if(!page){
    if(pages.size===MAX_PAGES){truncated=true;continue;}
    page=new Uint32Array(CELLS*CELLS);pages.set(key,page);tiers|=1<<tier;
   }
   const i=(row%CELLS)*CELLS+wx%CELLS;
   // Reconstruct the fill contour inside each sampled drainage cell. Store
   // signed depth with extra precision near the spill surface.
   let depth=bank?-1000:1000;
   if(corners){
    const u=((col+.5)/px-x)/dx+.5,v=((row+.5)/py-y)/dy+.5;
    const north=corners[0]+(corners[1]-corners[0])*u;
    const south=corners[2]+(corners[3]-corners[2])*u;
    depth=level-(north+(south-north)*v);
   }
   const code=DEPTH_ZERO+Math.sign(depth)*Math.min(DEPTH_ZERO-1,Math.round(Math.sqrt(Math.abs(depth))*4));
   const record=(((code<<DEPTH_SHIFT)|(level+1))>>>0),oldLevel=page[i]&LEVEL_MASK;
   if(level+1>oldLevel)page[i]=record;
   else if(level+1===oldLevel)page[i]=Math.max(page[i],record);
  }
 }
 if(!pages.size)return emptyPoolAtlas();
 let slots=16;
 while(slots<pages.size*4)slots*=2;
 const names=new Uint32Array(slots),entries=new Uint32Array(slots);
 const width=2048,table=2+2*slots,words=table+pages.size*STRIDE*STRIDE;
 const height=Math.ceil(words/width),data=new Uint32Array(width*height);
 const value=(tier,tiles,pixels,x,y)=>{
  if(y<0||y>=pixels/2)return 0;
  x=wrap(x,pixels);
  const page=pages.get(tier*KEY_RANGE+Math.floor(y/CELLS)*tiles+Math.floor(x/CELLS)+1);
  return page?.[(y%CELLS)*CELLS+x%CELLS]??0;
 };
 let offset=table;
 for(const key of pages.keys()){
  let entry=hash(key)&(slots-1);
  while(names[entry])entry=(entry+1)&(slots-1);
  names[entry]=key;entries[entry]=offset;
  const tier=Math.floor(key/KEY_RANGE),index=key%KEY_RANGE-1,{tiles,pixels}=dimensions(tier);
  const x=(index%tiles)*CELLS,y=Math.floor(index/tiles)*CELLS;
  for(let row=-GUTTER;row<CELLS+GUTTER;row++)for(let col=-GUTTER;col<CELLS+GUTTER;col++)data[offset++]=value(tier,tiles,pixels,x+col,y+row);
 }
 data[0]=slots;data[1]=tiers;
 for(let i=0;i<slots;i++){data[i*2+2]=names[i];data[i*2+3]=entries[i];}
 return {width,height,data,truncated};
}

export const poolGLSL=`
uniform highp usampler2DArray drainagePools;
uint poolWord(uint index){
 uint width=uint(textureSize(drainagePools,0).x);
 return texelFetch(drainagePools,ivec3(int(index%width),int(index/width),0),0).r;
}
uint poolHash(uint key){
 uint h=(key^(key>>16u))*0x45d9f3bu;
 return (h^(h>>16u))*0x45d9f3bu;
}
vec3 poolTierAt(vec3 p,vec2 uvPoint,float footprint,uint slots,uint tier){
 uint tiles=${TILE_WIDTHS[0]}u>>(tier*2u);
 vec2 base=uvPoint*vec2(float(tiles),float(tiles/2u));
 uvec2 tile=uvec2(floor(base));
 uint key=(tier<<26u)+tile.y*tiles+tile.x+1u,slot=poolHash(key)&(slots-1u);
 uint offset=0u;
 for(int i=0;i<48;i++){
  uint index=slot*2u+2u,entry=poolWord(index);
  if(entry==0u)break;
  if(entry==key){offset=poolWord(index+1u);break;}
  slot=(slot+1u)&(slots-1u);
 }
 if(offset==0u)return vec3(0.);
 // The shoreline warp is shared with imported coasts. The exact ground
 // height still clips water above the spill plane in the terrain mesh.
 vec2 bends=(band(p,11279.,footprint).gb-.5)*1.75;
 vec2 inlets=(band(p,48703.,footprint).ra-.5)*.90;
 vec2 edge=clamp(shorelineOffset(p,footprint)*.32+bends+inlets,vec2(-1.48),vec2(1.48));
 vec2 q=fract(base)*${CELLS}.+${GUTTER-.5}+edge;
 ivec2 a=ivec2(floor(q));vec2 f=fract(q);
 float weighted=0.,coverage=0.,depth=0.;
 for(int y=0;y<2;y++)for(int x=0;x<2;x++){
  uint value=poolWord(offset+uint((a.y+y)*${STRIDE}+a.x+x));
  if(value==0u)continue;
  float weight=(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y);
  weighted+=float((value&${LEVEL_MASK}u)-1u)*weight;coverage+=weight;
  float code=(float(value>>${DEPTH_SHIFT}u)-${DEPTH_ZERO}.)*.25;
  depth+=code*abs(code)*weight;
 }
 return vec3(weighted/max(.001,coverage)/${STAGE_SCALE}.,coverage,depth/max(.001,coverage)/${STAGE_SCALE}.);
}
vec3 poolAt(vec3 p,vec2 uvPoint,float footprint){
 uint slots=poolWord(0u);
 if(slots==0u||slots==0xffffffffu)return vec3(0.);
 uint tiers=poolWord(1u);
 vec2 uvWrapped=vec2(fract(uvPoint.x),clamp(uvPoint.y,0.,.999999));
 vec3 result=vec3(0.);
 for(uint tier=0u;tier<3u;tier++){
  if((tiers&(1u<<tier))==0u)continue;
  vec3 pool=poolTierAt(p,uvWrapped,footprint,slots,tier);
  if(pool.y>.001&&pool.x>=result.x)result=pool;
 }
 return result;
}
`;
