import {buildCellIndex,cellCandidates,longitude} from './cell-index.js';

export const MAX_GENERATED_LAKES=512;
export const defaultHydrology=Object.freeze({version:1,enabled:true,abundance:100,size:'balanced',seed:''});
const radians=Math.PI/180;
const validNumber=(n,low,high)=>Number.isFinite(n)&&n>=low&&n<=high;

export function validHydrology(value){
 if(value===undefined)return true;
 if(!value||value.version!==1||typeof value.enabled!=='boolean'||
    !Number.isInteger(value.abundance)||!validNumber(value.abundance,0,200)||
    !['ponds','balanced','large'].includes(value.size)||typeof value.seed!=='string'||value.seed.length>64)return false;
 const {features}=value;
 return features===undefined||Array.isArray(features)&&features.length<=MAX_GENERATED_LAKES&&
  (value.enabled||!features.length)&&features.every(lake=>lake&&
   validNumber(lake.lon,-180,180)&&validNumber(lake.lat,-80,80)&&
   validNumber(lake.major,.001,4)&&validNumber(lake.minor,.001,lake.major)&&
   validNumber(lake.angle,0,2*Math.PI)&&validNumber(lake.phase,0,2*Math.PI)&&
   validNumber(lake.level,0,1)&&['spillway','basin'].includes(lake.origin));
}

// Each footprint is a rotated ellipse with three bounded shoreline harmonics.
// Its position and shape are independent of both source cells and render LOD.
export function shorelineRadius(theta,phase){
 return 1+.16*Math.cos(3*theta+phase)+.08*Math.sin(5*theta-phase)+.045*Math.cos(8*theta+2*phase);
}

export function lakeBounds(lake){
 const reach=lake.major*1.29,dx=reach/Math.cos(lake.lat*radians);
 return [lake.lon-dx,lake.lat-reach,lake.lon+dx,lake.lat+reach];
}

export function indexLakes(features=[]){
 if(!features.length)return null;
 const bounds=new Float64Array(features.length*4);
 features.forEach((lake,i)=>bounds.set(lakeBounds(lake),i*4));
 return {features,index:buildCellIndex(bounds)};
}

export function lakeDistance(lake,lon,lat){
 const dx=longitude(lon-lake.lon)*Math.cos(lake.lat*radians),dy=lat-lake.lat;
 const c=Math.cos(lake.angle),s=Math.sin(lake.angle);
 const x=(dx*c+dy*s)/lake.major,y=(dy*c-dx*s)/lake.minor;
 return shorelineRadius(Math.atan2(y,x),lake.phase)-Math.hypot(x,y);
}

export function lakeAt(hydrology,lon,lat){
 if(!hydrology||!Number.isFinite(lon)||!Number.isFinite(lat))return null;
 for(const i of cellCandidates(hydrology.index,lon,lat)){
  const lake=hydrology.features[i];
  if(lakeDistance(lake,lon,lat)>=0)return lake;
 }
 return null;
}

// Equal-area radial quadrature in ellipse coordinates, corrected to spherical
// area at each sample latitude. The same samples feed cell and resource totals.
export function visitLakeArea(lake,visit){
 const cosLat=Math.cos(lake.lat*radians),c=Math.cos(lake.angle),s=Math.sin(lake.angle);
 const spokes=64,rings=6,step=2*Math.PI/spokes;
 const scale=lake.major*lake.minor*radians**2*step/(2*rings*cosLat);
 for(let i=0;i<spokes;i++){
  const theta=(i+.5)*step,rim=shorelineRadius(theta,lake.phase);
  const x=Math.cos(theta)*rim*lake.major,y=Math.sin(theta)*rim*lake.minor;
  for(let j=0;j<rings;j++){
   const r=Math.sqrt((j+.5)/rings);
   const lon=longitude(lake.lon+r*(x*c-y*s)/cosLat),lat=lake.lat+r*(x*s+y*c);
   visit(lon,lat,scale*rim**2*Math.cos(lat*radians));
  }
 }
}

export function landArea(data,row){
 return data.kinds[row]===1?Math.max(0,data.areas[row]-(data.lakeArea?.get(row)??0)):0;
}

export function landFraction(data,row){
 const area=data.areas[row];
 return area>0?landArea(data,row)/area:0;
}
