import {longitude} from './cell-index.js';

export function politicalGeometry(cells,raster,{states,masked,patches}){
 const patch=new Map(patches);
 const slots=new Map(states.map((id,index)=>[id,index+1]));
 const Wide=states.length>65535?Uint32Array:Uint16Array;
 const rows=new Wide(cells.ids.length+1);
 for(let row=0;row<cells.ids.length;row++){
  if(cells.kinds[row]===1)rows[row+1]=slots.get(patch.get(row)??(masked?0:cells.columns.state?.[row]))??0;
 }
 const ownership=new Wide(raster.length);
 for(let i=0;i<raster.length;i++)ownership[i]=rows[raster[i]];
 const edges=new Map();
 const v=cells.vertices;
 const coord=index=>Math.round(longitude(v[index*2])*1e5)+','+Math.round(v[index*2+1]*1e5);
 const edgeKey=(a,b)=>{
  if(cells.format==='fmg')return Math.min(a,b)*(v.length/2)+Math.max(a,b);
  const left=coord(a),right=coord(b);
  return left<right?left+':'+right:right+':'+left;
 };
 function visitEdges(row,visit){
  for(let ring=cells.cellRings[row];ring<cells.cellRings[row+1];ring++){
   const start=cells.ringStarts[ring],end=cells.ringStarts[ring+1];
   for(let i=start,j=end-1;i<end;j=i++){
    const a=cells.ringVertices[i],b=cells.ringVertices[j];
    if(v[a*2]!==v[b*2]||v[a*2+1]!==v[b*2+1])visit(a,b);
   }
  }
 }
 for(let row=0;row<cells.ids.length;row++){
  const owner=rows[row+1];
  if(!owner)continue;
  visitEdges(row,(a,b)=>{
   const key=edgeKey(a,b);
   if(!edges.has(key))edges.set(key,{a,b,owner,other:0,inland:false});
   else {
    const edge=edges.get(key);
    if(edge?.owner===owner)edges.set(key,null);
    else if(edge){edge.other=owner;edge.inland=true;}
   }
  });
 }
 // Edges against unclaimed land still mark borders. Coastlines are drawn by
 // the globe's land mask, which can deviate from the cell edge at close zoom.
 if(edges.size){
  for(let row=0;row<cells.ids.length;row++){
   if(cells.kinds[row]!==1||rows[row+1])continue;
   visitEdges(row,(a,b)=>{
    const edge=edges.get(edgeKey(a,b));
    if(edge)edge.inland=true;
   });
  }
 }
 const boundaries=[],boundaryOwners=[],coastalEdges=[];
 for(const edge of edges.values()){
  if(!edge)continue;
  const {a,b,owner,other,inland}=edge;
  boundaries.push(v[a*2],v[a*2+1],v[b*2],v[b*2+1]);
  boundaryOwners.push(states[owner-1],states[other-1]??0);
  coastalEdges.push(!inland);
 }
 return {ownership,boundaries:Float32Array.from(boundaries),boundaryOwners,coastalEdges:Uint8Array.from(coastalEdges)};
}
