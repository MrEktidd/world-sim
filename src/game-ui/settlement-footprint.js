// Atlas ornament, not surveyed land, a building count, or a hit target.
const visibilityLimit=48, fullOpacityScale=15;
// A compact atlas vignette, not a second settlement model. Equal housing
// capacity yields the same roof budget but an unmistakably different layout.
const camp=[[-5,15,7,5],[5,21,7,5],[-15,24,7,5],[15,15,6,5],[-2,31,7,5],
 [20,27,6,5],[-23,17,6,4],[-24,32,6,5],[12,35,7,5],[27,14,6,4],[-8,43,6,4],[28,34,6,5],[-31,25,6,5],[1,41,7,5]];
const village=[[-11,14,8,6],[11,14,8,6],[-15,24,8,6],[14,24,8,6],[-4,34,8,6],
 [5,34,8,6],[-25,16,7,6],[25,16,7,6],[-25,27,7,5],[25,27,7,5],[-14,43,8,5],[14,43,8,5],[-31,36,7,5],[31,36,7,5]];
const town=[[-17,13,10,6],[17,13,10,6],[-17,24,10,7],[17,24,10,7],[-7,38,9,7],[7,38,9,7],
 [-30,14,9,6],[30,14,9,6],[-30,25,9,7],[30,25,9,7],[-27,38,10,7],[27,38,10,7],[-10,48,10,6],[10,48,10,6]];
const city=[[-19,12,12,8],[19,12,12,8],[-19,25,12,8],[19,25,12,8],[-9,42,12,8],[9,42,12,8],
 [-35,12,12,8],[35,12,12,8],[-35,25,12,8],[35,25,12,8],[-28,42,12,8],[28,42,12,8],[-16,55,12,7],[16,55,12,7]];
const layouts={Encampment:camp,Village:village,Town:town,City:city};
const tile={agriculture:'#d7cb77',industry:'#d68862',learning:'#a1c6c4',territory:'#bda081'};
const smallSettlementTiers=[12,30,60,90,120];
export function settlementFootprintTier(capacity){
 if(!Number.isFinite(capacity)||capacity<=0)return 0;
 const small=smallSettlementTiers.findIndex(limit=>capacity<=limit);
 if(small>=0)return small+1;
 return Math.min(camp.length,smallSettlementTiers.length+Math.ceil((capacity-smallSettlementTiers.at(-1))/24));
}

export function settlementFootprintOpacity(scale){
 if(!(scale>0&&scale<visibilityLimit))return 0;
 return Math.min(1,(visibilityLimit-scale)/(visibilityLimit-fullOpacityScale));
}

export function settlementFootprintLayout(record){return (layouts[record.rank]??camp).slice(0,settlementFootprintTier(record.housing));}
export function settlementFootprintBounds(record,{x,y}){
 if(record.imported||!settlementFootprintTier(record.housing))return null;
 const rank=record.rank,span=rank==='City'?44:rank==='Town'?40:rank==='Village'?36:35;
 const depth=rank==='City'?65:rank==='Town'?57:rank==='Village'?51:50;
 return {left:x-span,top:y+10,right:x+span,bottom:y+depth};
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
 const cluster=settlementFootprintLayout(record);
 const rank=record.rank;
 // Stylized communal lanes and squares, not surveyed roads or paved streets.
 if(rank==='Village'||rank==='Town'||rank==='City'){
  const major=rank==='Town'||rank==='City',wide=rank==='City'?39:rank==='Town'?34:25;
  context.beginPath();context.moveTo(0,9);context.lineTo(0,major?52:38);
  context.moveTo(-wide,major?33:29);context.lineTo(wide,major?33:29);
  if(rank==='City'){context.moveTo(-28,7);context.lineTo(-28,52);context.moveTo(28,7);context.lineTo(28,52);}
  context.strokeStyle='#28291f99';context.lineWidth=major?5:3.5;context.stroke();
  context.strokeStyle='#d8bd87a0';context.lineWidth=major?2.5:1.5;context.stroke();
 }
 if(record.councilHall){
  // Completed civic hall only; integrate it with the settlement centre.
  const hw=rank==='City'?9:7;
  context.beginPath();context.moveTo(-hw,21);context.lineTo(hw,21);context.lineTo(hw,29);context.lineTo(-hw,29);context.closePath();
  context.fillStyle='#c6b087';context.fill();
  context.beginPath();context.moveTo(-hw-2,21);context.lineTo(0,13);context.lineTo(hw+2,21);
  context.closePath();context.fillStyle='#a6583d';context.fill();
 }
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
 context.fillStyle=rank==='City'?'#a8a08a':rank==='Town'?'#c1aa83':'#baa477';
 context.fill();
 context.beginPath();
 for(const [a,b,w,h] of cluster){
  context.moveTo(a-w/2,b+1);
  context.lineTo(a+w*.18,b);
  context.lineTo(a+w/2,b+2);
  context.lineTo(a-w/2,b+h*.67);
  context.closePath();
 }
 context.fillStyle=tile[record.charter]??'#e1c68b';
 context.fill();
 context.restore();
}
