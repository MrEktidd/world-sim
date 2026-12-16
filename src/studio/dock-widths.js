// The central canvas stays in place. Only the visible space between the docks
// changes. A visible dock keeps a usable minimum while the dragged dock wins
// space from the center first, then from the other dock.
export const leftMinimum=300, rightMinimum=270;

export function dockWidths(total,left,right,priority='left'){
 const space=Math.max(0,Math.floor(total));
 const leftMin=left===null?0:Math.min(space,leftMinimum);
 const rightMin=right===null?0:Math.min(space-leftMin,rightMinimum);
 const leftMax=left===null?0:space-rightMin;
 const rightMax=right===null?0:space-leftMin;
 let l=left===null?0:Math.max(leftMin,Math.min(leftMax,Math.round(left)));
 let r=right===null?0:Math.max(rightMin,Math.min(rightMax,Math.round(right)));
 if(l+r>space){
  if(priority==='right')l=space-r;
  else r=space-l;
 }
 return {left:l,right:r,center:space-l-r,leftMax,rightMax,leftMin,rightMin};
}
