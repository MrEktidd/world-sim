export const researchGeometry=Object.freeze({nodeWidth:244,nodeHeight:92,stepX:298,stepY:119,inset:22});

// Rows follow validated topological order. Omitted prerequisites are not
// replaced by substitute connectors, and dependency depth isn't a time scale.
export function layout(rows,geometry={}){
 const {nodeWidth,nodeHeight,stepX,stepY,inset}={...researchGeometry,...geometry};
 const points=new Map(),columns=[];
 let maxRows=1;
 for(const d of rows){
  let depth=0;
  for(const id of d.prerequisites){
   const prior=points.get(id);
   if(prior)depth=Math.max(depth,prior.depth+1);
  }
  const column=columns[depth]??(columns[depth]=[]);
  points.set(d.id,{depth,x:inset+depth*stepX,y:inset+column.length*stepY});
  column.push(d.id);maxRows=Math.max(maxRows,column.length);
 }
 for(const column of columns){
  const shift=(maxRows-column.length)*stepY/2;
  for(const id of column)points.get(id).y+=shift;
 }
 return {points,columns,nodeWidth,nodeHeight,stepX,stepY,inset,
  width:Math.max(0,columns.length-1)*stepX+nodeWidth+2*inset,
  height:(maxRows-1)*stepY+nodeHeight+2*inset};
}

export function researchEdges(rows,extent){
 const {points,nodeWidth,nodeHeight}=extent,edges=[],shown=new Set(rows.map(row=>row.id));
 for(const d of rows){
  const child=points.get(d.id);
  if(!child)continue;
  for(const id of d.prerequisites){
   const parent=points.get(id);
   if(!parent||!shown.has(id))continue;
   const left=parent.x+nodeWidth,right=child.x,from=parent.y+nodeHeight/2,to=child.y+nodeHeight/2;
   const easing=(right-left)*.46;
   edges.push({parent:id,child:d.id,left,right,top:Math.min(from,to),bottom:Math.max(from,to),
    path:'M '+left+' '+from+' C '+(left+easing)+' '+from+' '+(right-easing)+' '+to+' '+right+' '+to});
  }
 }
 return edges;
}

// Keep connectors that cross the padded viewport even when neither end is
// present; memory stays linear rather than indexing long edges in every column.
export function visibleResearchItems(extent,edges,bounds,overscan=140){
 const {columns,points,nodeWidth,nodeHeight,stepX,stepY,inset}=extent;
 const left=bounds.left-overscan,right=bounds.right+overscan,top=bounds.top-overscan,bottom=bounds.bottom+overscan;
 const ids=new Set();
 const first=Math.max(0,Math.ceil((left-inset-nodeWidth)/stepX));
 const last=Math.min(columns.length-1,Math.floor((right-inset)/stepX));
 for(let depth=first;depth<=last;depth++){
  const col=columns[depth],y=points.get(col[0]).y;
  const start=Math.max(0,Math.ceil((top-y-nodeHeight)/stepY));
  const end=Math.min(col.length-1,Math.floor((bottom-y)/stepY));
  for(let i=start;i<=end;i++)ids.add(col[i]);
 }
 return {ids,edges:edges.filter(e=>e.right>=left&&e.left<=right&&e.bottom>=top&&e.top<=bottom)};
}

export function researchFitZoom(extent,width,height,{max=1.35,min=.7}={}){
 if(width<=0||height<=0)return 1;
 return Math.max(min,Math.min(max,width/extent.width,height/extent.height));
}
