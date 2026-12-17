import {fragment} from './shader.js?v=0.3.66';
import {terrainHeightGLSL} from './terrain-camera.js';
import {terrainNoiseGLSL} from './terrain-shader.js';
import {localDetailGLSL} from './local-detail.js';
import {cloudGLSL,skyGLSL} from './environment-shader.js';
import {riverTerrainGLSL,riverWaterGLSL} from './river-terrain-shader.js?v=0.1.69';
// Reuse the exact atlas material and river functions rather than diverging into a second geography.
const common=fragment.slice(0,fragment.lastIndexOf('void main(){'));
if(!common.includes('Ground groundAt')||!common.includes('RiverSample sampleRiver'))throw Error('Atlas shader interface changed');
const cameraGLSL=`
uniform vec3 terrainCenter,terrainEast,terrainNorth,camForward,camRight,camUp,camEye;
uniform float patchSpan,nearClip,farClip,meshAspect;
uniform sampler2D lakeLevels;
${terrainHeightGLSL}
${localDetailGLSL}
uniform float ringScale,ringResolution;
uniform int ringMode;
vec3 fromLocal(vec3 p){return terrainCenter*p.z+terrainEast*p.x+terrainNorth*p.y;}
vec3 toLocal(vec3 p){return vec3(dot(p,terrainEast),dot(p,terrainNorth),dot(p,terrainCenter));}
vec4 cameraProject(vec3 p){
 vec3 relative=p-camEye;
 float z=dot(relative,camForward);
 return vec4(dot(relative,camRight)/(.48*meshAspect),dot(relative,camUp)/.48,
 ((farClip+nearClip)/(farClip-nearClip))*z-2.*farClip*nearClip/(farClip-nearClip),z);
}
float baseDisplacement(vec3 p,vec2 t,float footprint,out float shore,out float waterHeight){
 float source=shoreDistance(t);
 vec2 q=naturalShoreUV(p,t,.000018,source);
 float lake=textureLod(lakeLevels,q,0.).r;
 waterHeight=reliefHeight(lake);
 shore=shoreUnits(q);
 if(shore<=0.)return waterHeight;
 float land=smoothstep(.45,.94,landAt(q));
 if(land<=0.)return waterHeight;
 float base=landscapeBase(t,0.);
 ReliefShape relief=shapeAt(p,footprint,mountainStrength(base));
 float level=clamp(base+relief.height,0.,1.);
 float cliff=landforms==1?smoothstep(.10,.44,base)*(.48+.52*relief.crest):0.;
 float highBank=smoothstep(.06,mix(2.75,.79,cliff),shore)*land;
 float canopy=0.;
 if(vegetation==1&&shore>.15&&level<.56){
  vec4 e=textureLod(visualHeight,t,0.);
  float density=textureLod(visualClimate,t,0.).r/max(textureLod(visualColor,t,0.).a,.008);
  float cover=forestCoverage(p,level,density,length(e.gb-.5)*.864,footprint);
  float swell=.69+.31*band(p,973.,footprint).b;
  canopy=mix(canopyAmplitude,2./max(planetRadiusM,1.),localDetailGain)*cover*swell*smoothstep(.15,.64,shore);
 }
 // Lakes use a flat shared datum. Worn high banks rise steeply from it.
 float micro=localHeight(p,footprint,mountainStrength(base))*smoothstep(.12,1.2,shore);
 return mix(waterHeight,max(waterHeight,reliefHeight(level)+micro)+canopy,highBank);
}
${riverTerrainGLSL}
float pondDepth(vec3 p,vec2 t,float footprint,float ground){
 if(rivers==0)return 0.;
 vec3 pool=poolAt(p,t,footprint);
 if(pool.y<=.001)return 0.;
 float stage=reliefHeight(pool.x);
 float contour=(stage-reliefHeight(pool.x-pool.z))*planetRadiusM;
 return max(0.,stage-ground)*smoothstep(.0,.9,contour+2.)*smoothstep(.13,.66,pool.y);
}
float displacement(vec3 p,vec2 t,float footprint){
 float shore,datum;
 float height=baseDisplacement(p,t,footprint,shore,datum);
 float channel=channelHeight(p,t,footprint,height,shore,datum),depth=pondDepth(p,t,footprint,height);
 return depth>0.?max(channel,height+depth):channel;
}
`;
const vertexShared=common.replace('out vec4 frag;','')+cameraGLSL+`
float terrainFootprint(vec2 q){
 // Widen the elevation filter as the mesh spacing grows. This keeps distant
 // ridges free of isolated spikes without erasing relief at the camera.
 float legacy=max(.000055,.007*patchSpan*pow(max(abs(q.x),abs(q.y))/patchSpan,.55));
 float local=max(6./max(planetRadiusM,1.),max(abs(q.x),abs(q.y))*1.5/max(ringResolution,1.));
 return mix(legacy,local,localDetailGain);
}
vec3 terrainVertex(vec2 q,float footprint,bool carve,out float cut,out float lakeDepth){
 vec3 unit=normalize(fromLocal(vec3(q,1.)));
 vec2 t=uv(unit);
 float shore,datum;
 float base=baseDisplacement(unit,t,footprint,shore,datum);
 lakeDepth=carve?pondDepth(unit,t,footprint,base):0.;
 float h=carve?channelHeight(unit,t,footprint,base,shore,datum):base;
 if(lakeDepth>0.)h=max(h,base+lakeDepth);
 cut=base-h;
 float r=(1.+h)*inversesqrt(1.+dot(q,q));
 return vec3(q*r,r-1.);
}
`;
const meshPosition=`
layout(location=0) in vec2 meshXY;
vec2 patchCoordinate(){if(ringMode==1)return meshXY*ringScale;return sign(meshXY)*pow(abs(meshXY),vec2(2.12))*patchSpan;}
`;
export const meshVertex=vertexShared+meshPosition+`
out vec3 vPosition;
out vec3 vNormal;
out float vCloudShade;
out float vChannelDrop;
out float vPoolDepth;
void main(){
 vec2 q=patchCoordinate();
 float footprint=terrainFootprint(q);
 vPosition=terrainVertex(q,footprint,true,vChannelDrop,vPoolDepth);
 float stepSize=max(mix(.000145,8./max(planetRadiusM,1.),localDetailGain),footprint*.50);
 // Preserve the smooth ground normals. The fragment shader adds the bank
 // slope from the channel profile, without two more segment searches here.
 vec3 base=vPosition+normalize(vPosition+vec3(0.,0.,1.))*vChannelDrop;
 float unusedDrop,unusedPool;
 vec3 dx=terrainVertex(q+vec2(stepSize,0.),footprint,false,unusedDrop,unusedPool)-base;
 vec3 dy=terrainVertex(q+vec2(0.,stepSize),footprint,false,unusedDrop,unusedPool)-base;
 vNormal=normalize(cross(dx,dy));
 vec3 worldPosition=fromLocal(vPosition+vec3(0.,0.,1.));
 vec3 worldLight=normalize(sunWorld);
 vCloudShade=clouds==1&&sunlight==1&&dot(terrainCenter,worldLight)>.05?
  cloudShade(worldPosition,worldLight,.00078,clock):1.;
 gl_Position=cameraProject(vPosition);
}
`;
export const heightProbeVertex=vertexShared+`
uniform vec3 probeDirection;
uniform float probeFootprint;
out float probeHeight;
void main(){vec3 p=normalize(probeDirection);probeHeight=displacement(p,uv(p),probeFootprint);gl_Position=vec4(0.,0.,0.,1.);gl_PointSize=1.;}
`;
export const drainageProbeVertex=vertexShared+`
layout(location=0) in vec2 coordinates;
out float drainageHeight;
void main(){
 vec2 t=vec2(fract(coordinates.x/4096.),clamp(coordinates.y/2048.,0.,1.));
 float lon=(t.x-.5)*2.*PI,lat=(.5-t.y)*PI;
 vec3 p=vec3(sin(lon)*cos(lat),sin(lat),cos(lon)*cos(lat));
 float shore,datum;
 float height=baseDisplacement(p,t,90./planetRadiusM,shore,datum);
 float proportion=clamp(height/max(reliefAmplitude,1e-9),0.,1.);
 float floorHeight=pow(2./82.,reliefPower);
 drainageHeight=physicalRelief>.5?(82.*pow(mix(floorHeight,1.,proportion),1./reliefPower)-2.)/80.
                                 :pow(proportion,1./reliefPower);
 gl_Position=vec4(0.,0.,0.,1.);gl_PointSize=1.;
}
`;
export const forestPlacementVertex=vertexShared+`
layout(location=0) in vec4 anchor;
out vec4 placementResult;
void main(){
 vec3 p=normalize(anchor.xyz);vec2 t=uv(p),q=naturalShoreUV(p,t,.000018,shoreDistance(t));
 float shore=shoreUnits(q),land=landAt(q),fp=anchor.w/max(planetRadiusM,1.);
 float valid=land>.94&&shore>.08?1.:0.;
 if(valid>.5&&textureLod(surface,t,0.).a>.015){RiverSample river=sampleRiver(t);if(river.valid>.5&&river.edge<.035)valid=0.;}
 gl_Position=vec4(0.,0.,0.,1.);gl_PointSize=1.;
 if(valid<.5){placementResult=vec4(0.);return;}
 float base=landscapeBase(t,0.);
 vec4 color=textureLod(visualColor,t,0.),climate=textureLod(visualClimate,t,0.)/max(color.a,.008);
 float grade=length(textureLod(visualHeight,t,0.).gb-.5)*.864;
 float cover=forestCoverage(p,base,climate.r,grade,fp);
 cover=max(cover,climate.r*.40)*woodlandPattern(p,fp)*(1.-smoothstep(.48,.72,base));
 float rawShore,rawDatum;
 float raw=cover>.07?baseDisplacement(p,t,fp,rawShore,rawDatum):0.;
 if(cover>.07&&pondDepth(p,t,fp,raw)>0.){placementResult=vec4(0.);return;}
 float h=cover>.07?channelHeight(p,t,fp,raw,rawShore,rawDatum):0.;
 placementResult=vec4(h,cover,climate.g,float(cover>.07));
}
`;
export const localTreeVertex=vertexShared+`
layout(location=0) in vec4 treeAnchor;
uniform float treeRadiusM;
out vec2 vTreeUV;
out vec3 vTreeTint;
out float vTreeKind;
out float vTreeSeed;
void main(){
 vec3 p=normalize(treeAnchor.xyz);float rnd=treeAnchor.w;
 vec2 t=uv(p);float shore=shoreUnits(t);
 float land=landAt(t);vec4 sourceColor=textureLod(visualColor,t,0.);
 float density=textureLod(visualClimate,t,0.).r/max(sourceColor.a,.008);
 float level=landscapeBase(t,0.);
 float grade=length(textureLod(visualHeight,t,0.).gb-.5)*.864;
 float cover=forestCoverage(p,level,density,grade,6./max(planetRadiusM,1.));
 vec3 loc=toLocal(p);
 float h=displacement(p,t,6./max(planetRadiusM,1.));
 vec3 base=loc*(1.+h)-vec3(0.,0.,1.);
 float distanceM=length(base-camEye)*planetRadiusM;
 float patchDistance=length(p-terrainCenter)*planetRadiusM;
 float fade=(1.-smoothstep(1800.,3200.,distanceM))*(1.-smoothstep(treeRadiusM*.58,treeRadiusM*.95,patchDistance))*smoothstep(.55,.95,localDetailGain);
 // Sparse individual crowns replace the distant canopy only in forested land.
 if(land<.94||shore<.12||density<.15||rnd>cover*fade){gl_Position=vec4(2.,2.,2.,1.);vTreeUV=vec2(0.);vTreeTint=vec3(0.);vTreeKind=0.;vTreeSeed=rnd;return;}
 if(rivers==1&&textureLod(surface,t,0.).a>.04){RiverSample r=sampleRiver(t);if(r.valid>.5&&r.edge<.05){gl_Position=vec4(2.,2.,2.,1.);vTreeUV=vec2(0.);vTreeTint=vec3(0.);vTreeKind=0.;vTreeSeed=rnd;return;}}
 vec3 e=normalize(vec3(p.z+1e-6,0.,-p.x)),n=cross(p,e);
 float turn=rnd*6.2831853+float(gl_VertexID/6)*1.5707963;
 vec3 axis=toLocal(e*cos(turn)+n*sin(turn));
 int i=gl_VertexID%6;
 vec2 q=i==0?vec2(-1.,0.):i==1?vec2(1.,0.):i==2||i==3?vec2(-1.,1.):i==4?vec2(1.,0.):vec2(1.,1.);
 float cool=smoothstep(.18,.65,abs(p.y)+.35*level);
 float conifer=step(rnd*.85,cool);
 float height=mix(10.,29.,fract(rnd*13.71))*mix(1.,.86,conifer);
 float width=height*mix(.38,.24,conifer);
 vec3 pos=base+axis*q.x*width/planetRadiusM+loc*(q.y*height-2.5)/planetRadiusM;
 vTreeUV=q;vTreeKind=conifer;vTreeSeed=rnd;
 float day=sunlight==1?daylightAt(p):1.;
 vTreeTint=mix(vec3(.16,.29,.105),vec3(.075,.205,.125),conifer)*mix(.77,1.33,fract(rnd*29.3))*mix(.25,1.,day);
 gl_Position=cameraProject(pos);
}
`;
export const localTreeFragment=`#version 300 es
precision highp float;
in vec2 vTreeUV;
in vec3 vTreeTint;
in float vTreeKind;
in float vTreeSeed;
out vec4 frag;
void main(){
 float x=vTreeUV.x,y=vTreeUV.y;
 float jitter=fract(sin(dot(floor(vec2(x*22.,y*31.)),vec2(12.9898,78.233))+vTreeSeed*61.)*43758.5453);
 float crown=1.-smoothstep(.67,1.,abs(x)*abs(x)+pow((y-.64)*2.45,2.));
 float tier=.72+.28*cos(y*34.);
 float pine=(1.-smoothstep(.14,.99,abs(x)/max(.05,(1.-y)*1.36*tier)))*smoothstep(.12,.26,y);
 float foliage=mix(crown,pine,vTreeKind);
 float trunk=(1.-smoothstep(.035,.10,abs(x)))*(1.-smoothstep(.24,.62,y));
 if(max(foliage,trunk)<.22+jitter*.30)discard;
 vec3 leaves=vTreeTint*(.66+.48*jitter+.29*y)*(1.-.17*abs(x));
 frag=vec4(mix(vec3(.19,.12,.07),leaves,smoothstep(.13,.50,foliage)),1.);
}
`;
export const shadowVertex=vertexShared+meshPosition+`
uniform mat3 shadowProjection;
uniform vec3 shadowOrigin;
void main(){
 vec2 q=patchCoordinate();
 float cut,pool;
 gl_Position=vec4(shadowProjection*(terrainVertex(q,terrainFootprint(q),true,cut,pool)-shadowOrigin),1.);
}
`;
export const shadowFragment=`#version 300 es
precision highp float;
void main(){}`;

const shadowGLSL=`
uniform highp sampler2DShadow terrainShadow;
uniform mat3 shadowProjection;
uniform int shadowReady;
uniform vec3 shadowOrigin;
uniform float shadowBias;
float solarVisibility(vec3 p,float diffuse){
 if(shadowReady==0)return 1.;
 vec3 view=shadowProjection*(p-shadowOrigin)*.5+.5;
 if(any(lessThan(view,vec3(.003)))||any(greaterThan(view,vec3(.997))))return 1.;
 float bias=shadowBias*(1.+2.*(1.-diffuse));
 float visibility=texture(terrainShadow,vec3(view.xy,view.z-bias));
 vec2 edge=min(view.xy,1.-view.xy);
 return mix(1.,visibility,smoothstep(.007,.075,min(edge.x,edge.y)));
}
`;

export const meshFragment=common+cameraGLSL+skyGLSL+shadowGLSL+riverWaterGLSL+`
in vec3 vPosition;
in vec3 vNormal;
in float vCloudShade;
in float vChannelDrop;
in float vPoolDepth;
uniform int forestFloor;
uniform float riverClock;
vec3 waterfallDetail(vec3 color,vec3 p,RiverSample river,vec3 normal,float fp,float time){
 vec3 east=normalize(vec3(p.z+1e-6,0.,-p.x)),north=cross(p,east);
 vec3 flow=east*river.direction.x-north*river.direction.y;
 float grade=max(0.,dot(normal,toLocal(flow)));
 float steep=smoothstep(.28,.65,grade);
 float aa=clamp(fp*650.,.001,.18);
 float stream=(1.-smoothstep(-aa,aa,river.edge-river.halfWidth*.40))
              *min(1.,river.halfWidth/max(aa,.001));
 float streak=band(p-flow*(time*.00021),9700.,fp).r;
 float spray=band(p+vec3(0.,time*.0001,0.),5400.,fp).g;
 return mix(color,mix(vec3(.24,.54,.62),vec3(.92,.97,.96),smoothstep(.18,.70,streak*.6+spray*.4)),steep*stream*.91);
}
void main(){
 vec3 unit=normalize(fromLocal(vec3(vPosition.xy,1.+vPosition.z)));
 vec2 t=uv(unit);
 vec3 dx=dFdx(unit),dy=dFdy(unit);
 float fp=max(length(dx),length(dy));
 float sourceShore=shoreDistance(t);vec2 coastUV=naturalShoreUV(unit,t,fp,sourceShore);
 Material mat=material(coastUV);
 float shore=shoreUnits(coastUV),coverage=smoothstep(.5-clamp(fwidth(mat.land),.012,.24),.5+clamp(fwidth(mat.land),.012,.24),mat.land);
 float lake=clamp(mat.lake/max(1.-mat.land,.0001),0.,1.);
 vec3 ray=normalize(vPosition-camEye),radial=normalize(vec3(vPosition.xy,1.+vPosition.z));
 vec3 normal=normalize(vNormal);
 if(dot(normal,radial)<0.)normal=-normal;
 normal=normalize(mix(radial,normal,smoothstep(.08,landforms==1?.88:1.7,max(0.,shore))));
 float curvature=dot(dFdx(normal),normalize(dFdx(vPosition)+vec3(1e-9)))+
                dot(dFdy(normal),normalize(dFdy(vPosition)+vec3(1e-9)));
 float cavity=clamp(-curvature*3.5,0.,1.)*(1.-smoothstep(.00009,.0009,fp));
 RiverSample river=emptyRiver(0.);
 if(rivers==1&&coverage>0.){
  river=sampleRiver(t);
  normal=riverBankNormal(unit,river,normal,vChannelDrop);
 }
 vec3 light=normalize(toLocal(sunWorld));
 float day=sunlight==1?daylightAt(unit):1.;
 float localTime=waterMotion==1?clock:0.;
 float flowTime=waterMotion==1?riverClock:0.;
 vec3 worldPosition=fromLocal(vec3(vPosition.xy,1.+vPosition.z));
 vec3 surfaceDx=dFdx(worldPosition),surfaceDy=dFdy(worldPosition);
 float shadeCloud=vCloudShade;
 float shadow=solarVisibility(vPosition,clamp(dot(normal,light),0.,1.));
 float shelter=0.;
 float slope=1.-clamp(dot(normal,radial),0.,1.);
 vec3 land=mat.color;
 if(coverage>0.){
  Ground g=groundAt(unit,t,clamp((mat.height-20.)/80.,0.,1.),fp);
  float inland=smoothstep(.15,2.3,max(0.,shore));
  shelter=g.shelter;
  float cliff=smoothstep(.065,.37,slope)*inland+float(landforms)*smoothstep(.038,.20,g.height)*(1.-smoothstep(.3,2.,shore))*.65;
  // Steep exposed faces retain less snow than the surrounding catchments.
  g.snow*=1.-.87*smoothstep(.14,.53,slope)*inland;
  float exposure=clamp(cliff,0.,1.)*(1.-g.snow*.77);
  vec4 mineral=band(unit,618.,fp);
  vec3 cliffTint=geologyTint(unit,mix(vec3(.23,.25,.29),vec3(.55,.485,.40),mineral.r));
  g.rock=max(g.rock,exposure);
  g.forest*=1.-exposure;
  g.color=mix(g.color,cliffTint,exposure*.83);
  float diffuse=max(0.,dot(normal,light));
  float canopyOcclusion=vegetation==1?g.forest*.16:0.;
  float skyExposure=clamp(.72+.28*dot(normal,radial)-float(occlusion)*(g.shelter*.57+canopyOcclusion+cavity*.28*inland),.30,1.);
  vec3 ambient=mix(vec3(.065,.102,.19),vec3(.53,.59,.665),day)*skyExposure;
  vec3 shade=ambient+vec3(1.11,.99,.79)*diffuse*.99*mix(.18,1.,shadow)*shadeCloud*day;
  if(g.forest>.025&&localDetailGain>.01){
   float rangeM=length(vPosition-camEye)*planetRadiusM;
   float floorBlend=float(forestFloor)*(1.-smoothstep(90.,280.,rangeM));
   float cover=g.forest*localDetailGain*(1.-g.snow);
   float stands=woodlandPattern(unit,fp);
   vec4 crowns=localBand(unit,48.,fp);
   float crown=smoothstep(.27,.76,crowns.r*.66+crowns.g*.34);
   float canopy=mix(.68,1.16,crown)*mix(.78,1.15,stands);
   g.color*=mix(1.,canopy,cover*(1.-floorBlend)*.86);
   if(floorBlend>.001){
    float litter=localBand(unit,17.,fp).r;
    vec3 floorColor=mix(vec3(.135,.105,.072),vec3(.25,.29,.15),smoothstep(.20,.76,litter));
    g.color=mix(g.color,floorColor,cover*floorBlend*.85);g.forest*=1.-cover*floorBlend*.86;
   }
  }
  float photo=materialDetail(worldPosition,normalize(fromLocal(normal)),g,slope,surfaceDx,surfaceDy,fp);
  photo*=closeSurfaceMaterial(worldPosition,normalize(fromLocal(normal)),g,slope,surfaceDx,surfaceDy,fp);
  land=g.color*photo;
  float beach=(1.-smoothstep(.09,.98,max(0.,shore)))*(1.-smoothstep(.035,.19,g.height))*(1.-g.wet*.84);
  land=mix(land,mix(vec3(.50,.46,.34),vec3(.66,.54,.34),g.dry)*photo,beach*.39);
  vec3 terrainLight=sunlight==1?mix(vec3(.93,.97,1.02)*mix(.18,1.,day),shade,.70+.30*inland):vec3(1.);
  vec3 unlit=land;
  if(rivers==1){
   RiverSample r=river;
   if(r.valid>.5&&r.edge<max(.8,r.halfWidth*.9)){
    float lod=riverMaterialLOD(r,fp,shore);
    if(lod<.999){
     land=shadeRiver(land,unit,r,fp,g.rugged,g.wet);
     if(landforms==1)land=waterfallDetail(land,unit,r,normal,fp,flowTime);
    }
    land*=terrainLight;
    if(lod>.001&&r.edge<r.halfWidth*.88){
     vec3 channel=shadeChannel(unlit,unit,r,normal,radial,ray,light,terrainLight,fp,g.wet,flowTime,day,shadow*shadeCloud);
     land=mix(land,channel,lod);
    }
    land+=riverCurrent(r,fp,flowTime,day);
   }else{
    if(r.valid<.5)land=mix(land,vec3(.10,.24,.26),mat.river*.30);
    land*=terrainLight;
   }
  }else land*=terrainLight;
 }
 vec3 water=vec3(0.);
 float poolDepth=vPoolDepth*planetRadiusM;
 float pond=smoothstep(.025,.38,poolDepth);
 if(rivers==1){
  vec3 pool=poolAt(unit,t,fp);
  if(pool.y>.001){
   float stage=reliefHeight(pool.x);
   float contour=(stage-reliefHeight(pool.x-pool.z))*planetRadiusM;
   // Evaluate the fine spill contour near shore. The two estimates join
   // continuously so a terrain triangle cannot stamp its edge into the lake.
   float refine=1.-smoothstep(12.,80.,min(contour,poolDepth));
   if(refine>.001){
    float poolShore,poolDatum;
    float floorHeight=baseDisplacement(unit,t,90./planetRadiusM,poolShore,poolDatum);
    poolDepth=mix(poolDepth,(stage-floorHeight)*planetRadiusM,refine);
   }
   float edge=max(.28,min(6.,fp*planetRadiusM*.10));
   float extent=smoothstep(.11,.72,pool.y);
   pond=smoothstep(-edge*.35,edge,min(poolDepth,contour+2.))*extent;
   float damp=(1.-smoothstep(.4,8.5,-poolDepth))*extent*(1.-pond);
   land*=mix(vec3(1.),vec3(.79,.84,.75),damp*.57);
  }else pond=0.;
 }
 if(coverage<1.||pond>0.){
  float fresh=pond>0.?1.:lake;
  water=waterAt(unit,mix(max(0.,-shore),max(0.,poolDepth)/11.,pond),fresh,fp,localTime);
  vec3 wave=waterWave(unit,fp,fresh,localTime);
  if(localDetailGain>.001){vec4 rip=localBand(unit+vec3(.0000002,0.,.00000013)*localTime,22.,fp);vec3 tiny=(rip.rgb-.5)*.05;wave+=localDetailGain*(tiny-unit*dot(unit,tiny));}
  vec3 waveNormal=normalize(radial+vec3(dot(wave,terrainEast),dot(wave,terrainNorth),dot(wave,terrainCenter)));
  float reflectance=pow(1.-max(dot(waveNormal,-ray),0.),4.4);
  if(sunlight==1)water*=mix(.23,1.,day)*mix(.67,1.,shadow)*shadeCloud;
  if(atmosphere==1)water=mix(water,skyColor(reflect(ray,waveNormal),light,day),.045+reflectance*.72);
  if(sunlight==1){
   float glint=max(0.,dot(reflect(-light,waveNormal),-ray));
   water+=vec3(.53,.47,.34)*(pow(glint,26.)*.13+pow(glint,110.)*.51)*shadow*shadeCloud*day;
  }
 }
 vec3 color=mix(water,land,coverage*(1.-pond));
 if(grid==1){vec2 lines=abs(fract(vec2(t.x*24.,t.y*12.)+.5)-.5);float line=1.-smoothstep(.012,.033,min(lines.x,lines.y));color=mix(color,vec3(.70,.85,.85),line*.35);}
 float range=length(vPosition-camEye);
 float altitude=max(0.,length(vec3(vPosition.xy,1.+vPosition.z))-1.);
 if(atmosphere==1)color=mix(color,aerialColor(ray,light,day),aerialAmount(range,altitude,shelter,planetRadiusM,localDetailGain));
 if(clouds==1&&max(length(worldPosition),length(camEye+vec3(0.,0.,1.)))>CLOUD_BASE){
  vec4 cloud=cloudVolume(fromLocal(camEye+vec3(0.,0.,1.)),fromLocal(ray),range,
   normalize(sunWorld),clock,max(fp,.00011),day,cloudJitter(gl_FragCoord.xy));
  color=color*(1.-cloud.a)+cloud.rgb;
 }
 frag=vec4(clamp(color,0.,1.),1.);
}
`;
export const skyVertex=`#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,1.,1.);}`;
export const skyFragment=`#version 300 es
precision highp float;
uniform vec2 resolution;
uniform vec3 camForward,camRight,camUp,camEye;
uniform vec3 terrainCenter,terrainEast,terrainNorth,sunWorld;
uniform int atmosphere,clouds,fog,celestial,sunlight;
uniform float clock;
uniform highp sampler3D detailVolume;
out vec4 frag;
${terrainNoiseGLSL}
${cloudGLSL}
${skyGLSL}
vec3 fromLocal(vec3 p){return p.x*terrainEast+p.y*terrainNorth+p.z*terrainCenter;}
void main(){
 vec2 p=(2.*gl_FragCoord.xy-resolution)/resolution.y*.48;
 vec3 ray=normalize(camForward+camRight*p.x+camUp*p.y);
 vec3 light=normalize(vec3(dot(sunWorld,terrainEast),dot(sunWorld,terrainNorth),dot(sunWorld,terrainCenter)));
 float day=celestial==1&&sunlight==1?smoothstep(-.13,.19,light.z):1.;
 vec3 color=atmosphere==1?skyColor(ray,light,day):vec3(.018,.027,.046);
 if(clouds==1){
  vec4 cloud=cloudVolume(fromLocal(camEye+vec3(0.,0.,1.)),fromLocal(ray),.75,
   normalize(sunWorld),clock,.00021,day,cloudJitter(gl_FragCoord.xy));
  color=color*(1.-cloud.a)+cloud.rgb;
 }
 frag=vec4(color,1.);
}`;
