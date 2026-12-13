import {COLUMNS,ROWS} from './cell-index.js';

// Use the existing drainage texture slot. A distinct header keeps the
// campaign catalog independent of the old spill-pool renderer fixture.
export const LAKE_ATLAS_HEADER=0xffffffff;
const RECORD_WORDS=8;

export function buildLakeAtlas(hydrology){
 const {index,features}=hydrology;
 const records=2+index.offsets.length+index.cells.length;
 const width=1024,height=Math.ceil((records+features.length*RECORD_WORDS)/width);
 const data=new Uint32Array(width*height);
 data[0]=LAKE_ATLAS_HEADER;
 data[1]=records;
 data.set(index.offsets,2);
 data.set(index.cells,2+index.offsets.length);
 const floats=new Float32Array(data.buffer);
 features.forEach((lake,i)=>floats.set([
  lake.lon,lake.lat,lake.major,lake.minor,Math.cos(lake.angle),Math.sin(lake.angle),lake.phase,lake.level
 ],records+i*RECORD_WORDS));
 return {width,height,data};
}

export const lakeGLSL=`
bool hasGeographicLakes(){return poolWord(0u)==${LAKE_ATLAS_HEADER}u;}
float lakeWord(uint i){return uintBitsToFloat(poolWord(i));}
vec2 geographicLakeAt(vec2 uvPoint,float footprint,float pixelsPerCssPixel){
 // The same geographic bins and shoreline harmonics are used by lakeAt().
 vec2 lonLat=vec2(fract(uvPoint.x)*360.-180.,90.-180.*uvPoint.y);
 uvec2 bin=uvec2(clamp(floor(vec2(fract(uvPoint.x),1.-uvPoint.y)*vec2(${COLUMNS}.,${ROWS}.)),vec2(0.),vec2(${COLUMNS-1}.,${ROWS-1}.)));
 uint slot=2u+bin.y*${COLUMNS}u+bin.x;
 uint first=poolWord(slot),last=poolWord(slot+1u);
 vec2 result=vec2(0.);
 for(uint i=first;i<last;i++){
  uint record=poolWord(1u)+${RECORD_WORDS}u*poolWord(${2+COLUMNS*ROWS+1}u+i);
  float major=lakeWord(record+2u),minor=lakeWord(record+3u);
  float renderPixels=minor*.01745329252/max(footprint,.0000001);
  float visibility=smoothstep(.22,.95,renderPixels/max(pixelsPerCssPixel,.01));
  if(visibility<=0.)continue;
  float lat=lakeWord(record+1u);
  vec2 d=vec2((mod(lonLat.x-lakeWord(record)+180.,360.)-180.)*cos(radians(lat)),lonLat.y-lat);
  if(any(greaterThan(abs(d),vec2(major*1.30))))continue;
  float c=lakeWord(record+4u),s=lakeWord(record+5u);
  vec2 p=vec2(c*d.x+s*d.y,c*d.y-s*d.x)/vec2(major,minor);
  float theta=length(p)<.000001?0.:atan(p.y,p.x),phase=lakeWord(record+6u);
  float rim=1.+.16*cos(3.*theta+phase)+.08*sin(5.*theta-phase)+.045*cos(8.*theta+2.*phase);
  float edge=rim-length(p),aa=clamp(.63/renderPixels,.008,.8);
  float cover=visibility*smoothstep(-aa,aa,edge);
  if(cover>result.x)result=vec2(cover,max(0.,edge));
 }
 return result;
}
`;
