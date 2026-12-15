import {terrainGLSL} from './terrain-shader.js?v=0.1.69';
import {riverGLSL} from './river-shader.js?v=0.1.69';
import {lakeGLSL} from './world/lake-atlas.js';
import {poolGLSL} from './drainage-pools.js?v=0.1.69';
import {environmentGLSL,cloudGLSL} from './environment-shader.js';
export const vertex=`#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
export const fragment=`#version 300 es
precision highp float;
precision highp int;
uniform vec2 resolution;uniform vec2 rotation;uniform float distance,cameraRange,mapOverlayOpacity,clock;
uniform sampler2D surface,visualColor,visualHeight,visualClimate,visualCoast,visualTemperature;
uniform highp sampler3D detailVolume;
uniform highp sampler2DArray photographs;
uniform int photoMask;
uniform sampler2D orbitBackground;
uniform sampler2D politicalTint,cellFills;
uniform bool useCellFills,interactiveDetail;
uniform float pixelsPerCssPixel;
uniform vec3 fishAtlas;
uniform float fishRichness;
uniform int politicalColors;
uniform int orbitBackgroundEnabled;
uniform float orbitBackgroundAspect;
uniform highp usampler2D riverGrid;
uniform highp sampler2D riverRecords;uniform int mode,clouds,atmosphere,sunlight,grid,rivers;
out vec4 frag;
const float PI=3.14159265359;
float hash(vec3 p){p=fract(p*.3183099+vec3(.1,.2,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float f=0.,a=.5;for(int i=0;i<5;i++){f+=a*noise(p);p=p*2.07+vec3(7.3,2.1,5.9);a*=.5;}return f;}
vec3 world(vec3 p){float c=cos(rotation.y),s=sin(rotation.y),a=cos(rotation.x),b=sin(rotation.x);float y=c*p.y+s*p.z,z=-s*p.y+c*p.z;return vec3(a*p.x+b*z,y,-b*p.x+a*z);}
// atan2 stays continuous around the equator on GPUs that approximate acos
// with separate positive and negative polynomials.
vec2 uv(vec3 n){return vec2(atan(n.x,n.z)/(2.*PI)+.5,.5-atan(n.y,length(n.xz))/PI);}
vec4 cellAt(ivec2 p){ivec2 sz=textureSize(surface,0);p.x=(p.x%sz.x+sz.x)%sz.x;p.y=clamp(p.y,0,sz.y-1);return texelFetch(surface,p,0)*255.;}
vec4 nearestData(vec2 t){return cellAt(ivec2(floor(t*vec2(textureSize(surface,0)))));}
// Decode categorical values before filtering; never interpolate biome IDs.
struct Material {vec3 color;float land;float lake;float height;float river;};
Material material(vec2 t);
float landAt(vec2 t){vec2 q=t*vec2(textureSize(surface,0))-.5;ivec2 i=ivec2(floor(q));vec2 f=fract(q);return mix(mix(float(abs(cellAt(i).b-1.)<.5),float(abs(cellAt(i+ivec2(1,0)).b-1.)<.5),f.x),mix(float(abs(cellAt(i+ivec2(0,1)).b-1.)<.5),float(abs(cellAt(i+ivec2(1,1)).b-1.)<.5),f.x),f.y);}
float detail(vec3 p,float frequency,float footprint){return mix(noise(p*frequency),.5,smoothstep(.30,.95,frequency*footprint));}

vec3 biomeColor(int b){if(b==1)return vec3(.67,.54,.35);if(b==2)return vec3(.51,.48,.36);if(b==3)return vec3(.43,.46,.24);if(b==4)return vec3(.35,.44,.24);if(b==5)return vec3(.26,.39,.19);if(b==6)return vec3(.20,.35,.19);if(b==7)return vec3(.12,.27,.16);if(b==8)return vec3(.15,.30,.21);if(b==9)return vec3(.18,.29,.23);if(b==10)return vec3(.42,.42,.34);if(b==11)return vec3(.78,.85,.87);if(b==12)return vec3(.20,.37,.27);return vec3(.34,.41,.29);}
Material material(vec2 t){
 vec2 q=t*vec2(textureSize(surface,0))-.5;ivec2 i=ivec2(floor(q));vec2 f=fract(q);
 Material m=Material(vec3(0),0.,0.,0.,0.);
 for(int y=0;y<2;y++)for(int x=0;x<2;x++){vec4 a=cellAt(i+ivec2(x,y));float w=(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y);
 float land=float(abs(a.b-1.)<.5);m.land+=w*land;m.lake+=w*float(abs(a.b-2.)<.5);m.color+=biomeColor(int(a.g+.5))*w*land;m.height+=a.r*w*land;m.river+=a.a*w/255.;}
 m.color/=max(m.land,.0001);m.height/=max(m.land,.0001);return m;
}
${environmentGLSL}
${terrainGLSL}
${cloudGLSL}
${riverGLSL}
${poolGLSL}
${lakeGLSL}
vec3 worldLightTangent(vec3 normal,vec3 east,vec3 north){
 vec3 solar=normalize(sunWorld);
 vec3 tangent=solar-normal*dot(normal,solar);
 return length(tangent)>.001?normalize(tangent):normalize(-east+north);
}
// The CPU projects the actual cell polygons into a screen-sized texture.
vec4 projectedFill(vec2 t){
 vec2 angles=vec2((t.x-.5)*2.*PI,(.5-t.y)*PI);
 float c=cos(angles.y);
 vec3 p=vec3(sin(angles.x)*c,sin(angles.y),cos(angles.x)*c);
 vec3 camera=vec3(dot(p,world(vec3(1,0,0))),dot(p,world(vec3(0,1,0))),dot(p,world(vec3(0,0,1))));
 if(camera.z<1./distance)return vec4(0);
 vec2 screen=.5+camera.xy*vec2(resolution.y/resolution.x,1.)/(.96*(cameraRange+(1.-camera.z)));
 if(any(lessThan(screen,vec2(0)))||any(greaterThan(screen,vec2(1))))return vec4(0);
 return textureLod(cellFills,vec2(screen.x,1.-screen.y),0.);
}

vec2 shoreInward(vec2 t){
 vec2 texel=1./vec2(textureSize(surface,0));
 vec2 gradient=vec2(shoreDistance(t+vec2(texel.x,0))-shoreDistance(t-vec2(texel.x,0)),
  shoreDistance(t+vec2(0,texel.y))-shoreDistance(t-vec2(0,texel.y)));
 return gradient/max(length(gradient),.0001)*texel;
}

vec4 territoryColor(vec2 coastUV,float sourceShore,vec2 screen){
 bool tint=politicalColors==1;
 // Keep inland edges on the same projection as the cell grid.
 if(useCellFills){
  vec4 fill=textureLod(cellFills,vec2(screen.x,1.-screen.y),0.);
  if(!tint&&fill.a>=.999)return fill;
  if(abs(sourceShore)<4.&&fill.a<.49){
   // Procedural land can extend beyond the source polygon. Look just
   // inside the nearest shore for a cell before using the orbital raster.
   vec2 inward=shoreInward(coastUV);
   for(int step=0;step<=3;step++){
    vec4 nearby=projectedFill(coastUV+inward*float(step));
    if(nearby.a>=.49){fill=nearby;break;}
   }
  }
  if(tint&&(fill.a>0.||abs(sourceShore)>=4.)){
   float alpha=clamp(2.*fill.a-1.,0.,1.);
   return vec4(min(fill.rgb,vec3(alpha)),alpha);
  }
  if(fill.a>0.){
   vec4 fallback=textureLod(politicalTint,coastUV,0.);
   return fill+fallback*(1.-fill.a);
  }
 }
 vec4 color=textureLod(politicalTint,coastUV,0.);
 // On the orbital raster, a newly visible coastal sliver can lie between
 // texel centers. Borrow the neighboring land color along the coast gradient.
 if(abs(sourceShore)<4.&&color.a<.99&&(!tint||nearestData(coastUV).b!=1.)){
  vec2 inward=shoreInward(coastUV);
  for(int step=1;step<=3;step++){
   vec4 nearby=textureLod(politicalTint,coastUV+inward*float(step),0.);
   if(nearby.a>color.a)color=nearby;
   if(color.a>=.99)break;
  }
 }
 return tint?vec4(color.rgb*color.a,color.a):color;
}

void main(){vec2 p=(2.*gl_FragCoord.xy-resolution)/resolution.y*.48;vec3 ray=normalize(vec3(p,-1.)),origin=vec3(0,0,distance);float b=dot(origin,ray),d=b*b-dot(origin,origin)+1.;vec3 light=normalize(vec3(dot(sunWorld,world(vec3(1.,0.,0.))),dot(sunWorld,world(vec3(0.,1.,0.))),dot(sunWorld,world(vec3(0.,0.,1.)))));vec3 col=vec3(.018,.027,.046);vec2 star=floor(gl_FragCoord.xy);float st=hash(vec3(star,13.));if(st>.9984)col+=vec3(.35,.44,.55)*pow((st-.9984)/.0016,3.);if(orbitBackgroundEnabled==1){vec2 imageUV=gl_FragCoord.xy/resolution;imageUV.y=1.-imageUV.y;float viewportAspect=resolution.x/resolution.y;vec2 fit=vec2(min(1.,viewportAspect/orbitBackgroundAspect),min(1.,orbitBackgroundAspect/viewportAspect));imageUV=(imageUV-.5)*fit+.5;col=texture(orbitBackground,imageUV).rgb;}float halo=b*b-dot(origin,origin)+1.025;
if(d<0.){
 if(mode!=3&&atmosphere==1&&halo>0.){
  vec3 limb=normalize(world(origin-ray*b));
  float phase=daylightAt(limb);
  float facing=dot(limb,normalize(sunWorld));
  vec3 air=mix(vec3(.035,.105,.28),vec3(.14,.39,.68),smoothstep(-.22,.85,facing));
  if(celestial==1&&sunlight==1)air=mix(vec3(.044,.028,.072),air,phase);
  col+=air*pow(clamp(halo/.025,0.,1.),2.4);
 }
 if(clouds==1&&mode==0&&halo>0.){
  vec4 layer=orbitalCloud(world(origin),world(ray),distance+1.,normalize(sunWorld),clock,.0015,
   sunlight==1?daylightAt(normalize(world(origin-ray*b))):1.);
  col=col*(1.-layer.a)+layer.rgb;
 }
 frag=vec4(col,1);return;
}
float nearHit=cameraRange*(2.+cameraRange)/(-b+sqrt(d));
vec3 n=origin+ray*nearHit,wn=normalize(world(n));vec2 t=uv(wn);
vec3 dx=dFdx(wn),dy=dFdy(wn);
float fp=max(length(dx),length(dy));
float sourceShore=shoreDistance(t);
vec2 coastUV=naturalShoreUV(wn,t,fp,sourceShore);
Material mat=material(coastUV);
float elev=clamp((mat.height-20.)/80.,0.,1.);
float shore=shoreUnits(coastUV);
float landMask=mat.land;
float coastWidth=clamp(fwidth(landMask)*.8,.012,.24),coverage=smoothstep(.5-coastWidth,.5+coastWidth,landMask);
// Normalize lake membership among WATER samples. Prevents a dark ocean-colored
// border when a bilinear sample contains both freshwater and land.
float lake=clamp(mat.lake/max(1.-mat.land,.0001),0.,1.);
float flooded=0.;
vec3 pool=vec3(0.);
if(hasGeographicLakes()){
 if(coverage>0.){
  vec2 lakeShape=geographicLakeAt(t,fp,pixelsPerCssPixel);
  flooded=lakeShape.x;
  pool.z=lakeShape.y*.006;
 }
}else if(rivers==1&&coverage>0.&&distance<1.5){
 pool=poolAt(wn,t,fp);
 flooded=smoothstep(-.00012,.00020,pool.z)*smoothstep(.18,.68,pool.y);
}
float visibleLand=coverage*(1.-flooded);
if(mode>=3)lake=mix(lake,1.,flooded);
if(mode>=4){
 vec4 thematic=politicalColors!=0&&visibleLand>0.?territoryColor(coastUV,sourceShore,gl_FragCoord.xy/resolution):vec4(0.);
 thematic*=mapOverlayOpacity;
 vec3 water=mix(vec3(.055,.105,.16),vec3(.10,.20,.24),lake);
 vec3 land=vec3(.314,.341,.396)*(1.-thematic.a)+thematic.rgb;
 frag=vec4(mix(water,land,visibleLand),1.);
 return;
}
if(mode==3){
 float coastLight=exp(-abs(shoreDistance(coastUV))*.53);
 // Use the same source elevation as Elevation view. Equal heights get equal gray.
 vec3 land=vec3(mix(.19,.45,elev));
 vec3 water=mix(vec3(.077,.098,.124),vec3(.123,.154,.177),max(lake*.85,coastLight*.75));
 vec3 base=mix(water,land,visibleLand);
 if(rivers==1)base=mix(base,vec3(.27,.33,.37),mat.river*.5*visibleLand);
 float halfPixel=min(1./6.,.5/float(textureSize(politicalTint,0).y));
 float layerV=clamp(coastUV.y/3.,halfPixel,1./3.-halfPixel);
 vec4 landHeat=textureLod(politicalTint,vec2(coastUV.x,layerV),0.);
 vec4 waterHeat=textureLod(politicalTint,vec2(coastUV.x,layerV+(lake>.5?2.:1.)/3.),0.);
 // Small water bodies can fall between samples in the resource raster.
 float fishFloor=.76*pow(clamp(mix(.075,.20,lake)*fishRichness,0.,1.),.88);
 if(fishAtlas.b>0.&&waterHeat.a<fishFloor)waterHeat=vec4(fishAtlas*fishFloor,fishFloor);
 vec4 heat=mix(waterHeat,landHeat,visibleLand)*mapOverlayOpacity;
 frag=vec4(base*(1.-heat.a)+heat.rgb,1.);return;
}
vec3 landColor=mat.color;
float groundRugged=0.,groundWet=0.;
if(mode==0&&coverage>0.){
 float detailFP=interactiveDetail?max(fp,.00010):fp;
 Ground ground=groundAt(wn,t,elev,detailFP);groundRugged=ground.rugged;groundWet=ground.wet;
 vec3 east=normalize(vec3(wn.z+1e-6,0.,-wn.x)),north=normalize(cross(wn,east));
 vec3 direction=worldLightTangent(wn,east,north);
 float upSlope=dot(ground.slope,vec2(dot(direction,east),dot(direction,north)));
 if(!interactiveDetail&&sunlight==1){
  float stepSize=max(.00059,fp*1.9);
  float hs=shapeAt(normalize(wn+direction*stepSize),fp,ground.rugged).height-shapeAt(normalize(wn-direction*stepSize),fp,ground.rugged).height;
  upSlope+=hs/(2.*stepSize);
 }
 float strength=smoothstep(.10,.80,ground.rugged);
 float shade=1.-(.19+.12*strength)*upSlope/(25.+abs(upSlope))-ground.shelter*.085;
 // No terrain shading or wet-darkening at the shoreline: land isn't a raised sticker.
 float inland=smoothstep(.20,2.4,max(0.,shore));
 float textureDetail=materialDetail(wn,wn,ground,clamp(length(ground.slope)*.044,0.,1.),dx,dy,fp);
 landColor=ground.color*textureDetail*mix(1.,shade,inland*float(sunlight));
 float beach=(1.-smoothstep(.09,.75,max(0.,shore)))*(1.-smoothstep(.035,.18,ground.height))*(1.-ground.wet*.84);
 vec3 shoreTint=mix(vec3(.50,.46,.34),vec3(.63,.54,.37),ground.dry);
 landColor=mix(landColor,shoreTint*textureDetail,beach*.39);
}else if(mode==1){landColor=mix(vec3(.20,.42,.29),vec3(.73,.61,.38),smoothstep(0.,.5,elev));landColor=mix(landColor,vec3(.91,.91,.87),smoothstep(.45,1.,elev));}
vec3 sea=mode==0?waterAt(wn,max(0.,-shore),lake,fp,waterMotion==1&&distance<1.16?clock:0.):mix(vec3(.028,.105,.19),vec3(.062,.19,.24),lake);
if(mode==0&&sunlight==1&&coverage<.999){
 vec3 wave=waterWave(wn,fp,lake,waterMotion==1&&distance<1.16?clock:0.);
 vec3 east=world(vec3(1.,0.,0.)),north=world(vec3(0.,1.,0.)),center=world(vec3(0.,0.,1.));
 vec3 normal=normalize(n+vec3(dot(wave,east),dot(wave,north),dot(wave,center)));
 float highlight=pow(max(dot(reflect(-light,normal),-ray),0.),mix(67.,127.,lake));
 sea+=vec3(.25,.29,.27)*highlight;
}
if(rivers==1&&coverage>0.){
 float visibility=mode==0?mix(.12,.45,smoothstep(.002,.045,distance-1.)):.80;
 vec3 legacy=mix(landColor,vec3(.10,.24,.26),mat.river*visibility);
 if(mode==0&&distance<1.23){RiverSample stream=sampleRiver(t);float blend=(1.-smoothstep(1.09,1.23,distance))*stream.valid;vec3 detailColor=stream.edge<.8?shadeRiver(landColor,wn,stream,fp,groundRugged,groundWet):landColor;landColor=mix(legacy,detailColor,blend);}else landColor=legacy;
}
col=mix(sea,landColor,coverage);
if(flooded>0.){
 vec3 inlandWater=mode==0?waterAt(wn,max(0.,pool.z)*950.,1.,fp,0.):vec3(.062,.19,.24);
 col=mix(col,inlandWater,coverage*flooded);
}
if(grid==1){vec2 lines=abs(fract(vec2(t.x*24.,t.y*12.)+.5)-.5);float line=1.-smoothstep(.012,.033,min(lines.x,lines.y));col=mix(col,vec3(.70,.85,.85),line*.35);}
vec3 worldLight=normalize(sunWorld);
float daylight=daylightAt(wn);
float incidence=dot(wn,worldLight);
if(clouds==1&&mode==0&&sunlight==1&&distance<1.40)col*=cloudShade(wn,worldLight,fp,clock);
float lit=sunlight==1?.46+.68*smoothstep(-.35,.94,celestial==1?incidence:dot(n,light)):1.;
col*=lit;
if(sunlight==1&&celestial==1)col*=mix(vec3(.13,.19,.32),vec3(1.),daylight);
float rim=pow(1.-max(dot(n,-ray),0.),3.5);
if(atmosphere==1){
 vec3 scatter=mix(vec3(.09,.31,.63),vec3(.23,.59,.86),max(0.,incidence));
 if(celestial==1&&sunlight==1)scatter*=.12+.88*daylight;
 col=mix(col,scatter,rim*.59);
}
if(clouds==1&&mode==0){
 vec4 cloud=orbitalCloud(world(origin),world(ray),nearHit,worldLight,clock,fp,sunlight==1?daylight:1.);
 col=col*(1.-cloud.a)+cloud.rgb;
}
if(politicalColors==1&&visibleLand>0.){
 vec4 tint=territoryColor(coastUV,sourceShore,gl_FragCoord.xy/resolution);
 col=col*(1.-tint.a*.48*visibleLand*mapOverlayOpacity)+tint.rgb*.48*visibleLand*mapOverlayOpacity;
}
frag=vec4(col,1.);}
`;
