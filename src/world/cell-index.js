export const COLUMNS = 90, ROWS = 45;
const SIZE = 4;
const radians = Math.PI / 180;
export const longitude = lon => ((lon + 180) % 360 + 360) % 360 - 180;
export const nearLongitude = (lon, reference) => reference + longitude(lon - reference);
const row = lat => Math.max(0, Math.min(ROWS - 1, Math.floor((lat + 90) / SIZE)));
const column = lon => Math.floor((lon + 180) / SIZE);
const wrapColumn = x => ((x % COLUMNS) + COLUMNS) % COLUMNS;

function visit(west, south, east, north, callback) {
 const start = column(west);
 const end = Math.min(column(east), start + COLUMNS - 1);
 for(let y = row(south); y <= row(north); y++){
  for(let x = start; x <= end; x++)callback(y * COLUMNS + wrapColumn(x));
 }
}

export function buildCellIndex(bounds) {
 const offsets = new Uint32Array(COLUMNS * ROWS + 1);
 const populate = callback => {
  for(let index = 0; index < bounds.length; index += 4){
   if(!Number.isFinite(bounds[index]))continue;
   visit(bounds[index],bounds[index+1],bounds[index+2],bounds[index+3],slot=>callback(slot,index/4));
  }
 };
 populate(slot=>offsets[slot+1]++);
 for(let i=1;i<offsets.length;i++)offsets[i]+=offsets[i-1];
 const cells=new Uint32Array(offsets.at(-1)), write=offsets.slice();
 populate((slot,cell)=>{cells[write[slot]++]=cell;});
 return {offsets,cells};
}

export function cellCandidates(index,lon,lat) {
 const slot = row(lat)*COLUMNS + column(longitude(lon));
 return index.cells.subarray(index.offsets[slot],index.offsets[slot+1]);
}

// Test a geographic box against indexed cell bounds, including the dateline.
export function anyCellInBounds(index,bounds,[west,south,east,north],predicate) {
 let found=false;
 const center=(west+east)/2,half=(east-west)/2;
 visit(west,south,east,north,slot=>{
  if(found)return;
  for(let i=index.offsets[slot];i<index.offsets[slot+1];i++){
   const cell=index.cells[i],b=cell*4;
   if(bounds[b+3]<south||bounds[b+1]>north||!predicate(cell))continue;
   const span=(bounds[b+2]-bounds[b])/2;
   const middle=nearLongitude(bounds[b]+span,center);
   if(Math.abs(middle-center)<=half+span){found=true;break;}
  }
 });
 return found;
}

export const viewportRaySlope=aspect=>.48*Math.hypot(1,aspect);

export function viewportRadius(view,aspect) {
 // Intersect the diagonal camera ray with the sphere, or use the horizon
 // when the corner is in the sky. The resulting cap encloses the viewport.
 const angle=Math.atan(viewportRaySlope(aspect));
 const sine=view.distance*Math.sin(angle);
 return sine>=1?Math.acos(1/view.distance):Math.asin(sine)-angle;
}

export function cellsInView(index,view,aspect,limit,bounds) {
 const radius=viewportRadius(view,aspect);
 const lat=view.pitch/radians, lon=longitude(view.yaw/radians), span=radius/radians;
 const dx=Math.abs(lat)+span>=90?180:Math.asin(Math.min(1,Math.sin(radius)/Math.cos(view.pitch)))/radians;
 const result=new Set();
 visit(lon-dx,lat-span,lon+dx,lat+span,slot=>{
  if(result.size>=limit)return;
  for(let i=index.offsets[slot];i<index.offsets[slot+1]&&result.size<limit;i++){
   const cell=index.cells[i];
   if(bounds){
    const b=cell*4, west=bounds[b], east=bounds[b+2];
    if(bounds[b+3]<lat-span||bounds[b+1]>lat+span)continue;
    const half=(east-west)/2, midpoint=nearLongitude(west+half,lon);
    if(dx<180&&Math.abs(midpoint-lon)>dx+half)continue;
   }
   result.add(cell);
  }
 });
 return result;
}

export function ringContains(ring,lon,lat) {
 let inside=false;
 for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
  const ax=ring[j],ay=ring[j+1],bx=ring[i],by=ring[i+1];
  if(Math.abs((bx-ax)*(lat-ay)-(by-ay)*(lon-ax))<1e-8 &&
   lon>=Math.min(ax,bx)&&lon<=Math.max(ax,bx)&&lat>=Math.min(ay,by)&&lat<=Math.max(ay,by))return true;
  if((ay>lat)!==(by>lat)&&lon<(bx-ax)*(lat-ay)/(by-ay)+ax)inside=!inside;
 }
 return inside;
}

// Integrate the mapped polygon on the reference sphere. Edges are linear in
// FMG's longitude/latitude coordinates, so latitude changes the physical area.
export function ringArea(ring) {
 let integral=0;
 for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
  const a=ring[j+1]*radians,b=ring[i+1]*radians,delta=b-a;
  const mean=Math.abs(delta)<1e-7 ? Math.sin((a+b)/2) : (Math.cos(a)-Math.cos(b))/delta;
  integral+=(ring[i]-ring[j])*radians*mean;
 }
 return Math.abs(integral);
}

export function nearbyCells(data,lon,lat,degrees){
 const phi=lat*radians,radius=degrees*radians;
 const dx=Math.abs(lat)+degrees>=90?180:Math.asin(Math.min(1,Math.sin(radius)/Math.cos(phi)))/radians;
 const picked=new Set(), limit=Math.cos(radius);
 visit(lon-dx,lat-degrees,lon+dx,lat+degrees,slot=>{
  for(let offset=data.index.offsets[slot];offset<data.index.offsets[slot+1];offset++){
   const row=data.index.cells[offset];
   if(data.kinds[row]!==1||picked.has(row))continue;
   const b=row*4;
   const x=Number.isFinite(data.centers[row*2])?data.centers[row*2]:(data.bounds[b]+data.bounds[b+2])/2;
   const y=(Number.isFinite(data.centers[row*2+1])?data.centers[row*2+1]:(data.bounds[b+1]+data.bounds[b+3])/2)*radians;
   if(Math.sin(phi)*Math.sin(y)+Math.cos(phi)*Math.cos(y)*Math.cos((x-lon)*radians)>=limit)picked.add(row);
  }
 });
 return picked;
}

// Enumerate candidate rows once for seam-aware geometry queries.
export function cellsInBounds(index,bounds,box) {
 const result=new Set(),[west,south,east,north]=box;
 const center=(west+east)/2,half=(east-west)/2;
 visit(west,south,east,north,slot=>{
  for(let i=index.offsets[slot];i<index.offsets[slot+1];i++){
   const cell=index.cells[i],b=cell*4,span=(bounds[b+2]-bounds[b])/2;
   if(bounds[b+3]<south||bounds[b+1]>north)continue;
   if(Math.abs(nearLongitude(bounds[b]+span,center)-center)<=half+span)result.add(cell);
  }
 });
 return result;
}
