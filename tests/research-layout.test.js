import test from 'node:test';
import assert from 'node:assert/strict';
import {layout,researchEdges,researchFitZoom,visibleResearchItems} from '../src/game-ui/research-layout.js';

const tech=(id,...prerequisites)=>({id,prerequisites});

test('research filters retain the original positions without inventing a connector',()=>{
 const rows=[tech('gathering'),tech('wood'),tech('farm','gathering','external'),tech('mill','farm','wood')];
 const model=layout(rows),edges=researchEdges(rows,model);
 assert.equal(model.points.get('mill').depth,2);
 assert.equal(model.points.get('farm').depth,1);
 assert.deepEqual(edges.map(e=>[e.parent,e.child]),[['gathering','farm'],['farm','mill'],['wood','mill']]);
 assert.deepEqual(researchEdges([rows[0],rows[3]],model),[]);
 const point=model.points.get('mill');
 assert.ok(point.x+model.nodeWidth<=model.width&&point.y+model.nodeHeight<=model.height);
});

test('501-deep branches preserve readable framing and draw only nearby cards and crossing links',()=>{
 const rows=Array.from({length:501},(_,i)=>i===0?tech('t0'):i===500?tech('t500','t499','t0'):tech('t'+i,'t'+(i-1)));
 const model=layout(rows),edges=researchEdges(rows,model);
 assert.equal(model.points.get('t500').depth,500);
 assert.equal(edges.length,501);
 assert.equal(researchFitZoom(model,1100,650),.7);
 assert.equal(researchFitZoom(layout(rows.slice(0,2)),1100,650),1.35);
 const {x,y}=model.points.get('t250');
 const visible=visibleResearchItems(model,edges,{left:x,top:y,right:x+1000,bottom:y+550});
 assert.ok(visible.ids.has('t250')&&visible.ids.size<12);
 assert.ok(!visible.ids.has('t0')&&!visible.ids.has('t500'));
 assert.ok(visible.edges.some(e=>e.parent==='t0'&&e.child==='t500'));
 assert.ok(visible.edges.length<14);
});
