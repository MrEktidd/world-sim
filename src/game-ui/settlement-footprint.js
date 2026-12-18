// Atlas ornament, not surveyed land, a building count, or a hit target.
const visibilityLimit=48, fullOpacityScale=15;
const roofs=[
 [-11,15,7,5],[-2,18,8,5],[9,15,7,5],[-16,22,6,4],[4,26,8,5],
 [16,21,7,5],[-7,28,7,4],[-22,17,6,4],[23,16,6,4],[14,29,8,5],
 [-24,25,7,4],[-15,33,7,4],[24,25,8,5],[1,34,7,4]
];
const roofGroups=roofs.map((_,index)=>roofs.slice(0,index+1));
const smallSettlementTiers=[12,30,60,90,120];
export function settlementFootprintTier(capacity){
 if(!Number.isFinite(capacity)||capacity<=0)return 0;
 const small=smallSettlementTiers.findIndex(limit=>capacity<=limit);
 if(small>=0)return small+1;
 return Math.min(roofs.length,smallSettlementTiers.length+Math.ceil((capacity-smallSettlementTiers.at(-1))/24));
}

export function settlementFootprintOpacity(scale){
 if(!(scale>0&&scale<visibilityLimit))return 0;
 return Math.min(1,(visibilityLimit-scale)/(visibilityLimit-fullOpacityScale));
}

export function drawSettlementFootprint(context,record,{x,y},opacity){
 if(!opacity||record.imported)return;
 const size=settlementFootprintTier(record.housing);
 if(!size)return;
 // Bounded visual variation; adjoining clusters retain the same general shape.
 const id=String(record.id);
 const mirror=id.charCodeAt(id.length-1)%2?1:-1;
 context.save();
 context.translate(x,y);
 context.scale(mirror,1);
 context.globalAlpha*=opacity;
 const cluster=roofGroups[size-1];
 // Paint grouped paths, not one paint per roof. Behind the main marker and label.
 context.beginPath();
 for(const [a,b,w,h] of cluster)context.rect(a-w/2-1,b-1,w+2,h+3);
 context.fillStyle='#202218b8';
 context.fill();
 context.beginPath();
 for(const [a,b,w,h] of cluster){
  context.moveTo(a-w/2,b+h);
  context.lineTo(a-w/2,b+1);
  context.lineTo(a+w*.18,b);
  context.lineTo(a+w/2,b+2);
  context.lineTo(a+w/2,b+h);
  context.closePath();
 }
 context.fillStyle='#baa477';
 context.fill();
 context.beginPath();
 for(const [a,b,w,h] of cluster){
  context.moveTo(a-w/2,b+1);
  context.lineTo(a+w*.18,b);
  context.lineTo(a+w/2,b+2);
  context.lineTo(a-w/2,b+h*.67);
  context.closePath();
 }
 context.fillStyle='#e1c68b';
 context.fill();
 context.restore();
}
