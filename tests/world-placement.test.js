import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';
import {buildCellData,CellData} from '../src/world/cell-data.js';
import {mappedBounds,minimumRadius,placementFor,landSolidAngle,transformCells,mapPoint,inversePoint,resampleSurface,transformSurface,validPlacement} from '../src/world/world-placement.js';
import {foundation} from '../src/simulation/foundation.js';
import {command,restore} from '../src/simulation/engine.js';

function fixture(){
 const source=structuredClone(inspectorFixture);
 source.pack.cells[0].c=[11];source.pack.cells[1].c=[10];
 return buildCellData(source,([x,y])=>[x-180,90-y]);
}
test('larger planet changes mapped land coverage and smaller fit expands it without clipping',()=>{
 const data=fixture(),before=structuredClone(data),bounds=mappedBounds(data),reference=6371;
 const fit=minimumRadius(bounds,reference),large=placementFor(bounds,reference,reference*2);
 assert.ok(fit<reference);
 assert.ok(landSolidAngle(data,large)<landSolidAngle(data));
 const fitted=placementFor(bounds,reference,fit);
 assert.ok(landSolidAngle(data,fitted)>landSolidAngle(data));
 assert.throws(()=>placementFor(bounds,reference,fit*.99),/too small/);
 const scaled=transformCells(data,large);
 assert.deepEqual(scaled.ids,data.ids);
 assert.deepEqual(scaled.adjacency,data.adjacency);
 assert.ok(Math.abs(landSolidAngle(scaled)-landSolidAngle(data,large))<1e-6);
 const world=foundation(scaled,reference*2);
 const pos=mapPoint([...data.centers.subarray(0,2)],large);
 assert.equal(world.cells.pick(...pos),0);
 assert.deepEqual(inversePoint(pos,large),[...data.centers.subarray(0,2)]);
 const atFit=transformCells(data,fitted);
 assert.ok(atFit.bounds.every((v,i)=>Math.abs(v)<=(i%2===0?180:90)));
 assert.deepEqual(data,before);
});
test('scaled raster, source deposits and founding state share the same placement',()=>{
 const cellData=fixture(),p=placementFor(mappedBounds(cellData),20,40),width=360,height=180;
 const data=new Uint8Array(width*height*4);
 for(let y=49;y<107;y++)for(let x=120;x<220;x++)data[(y*width+x)*4+2]=1;
 const source={name:'Fixture',source:'FMG full JSON',width,height,data,cellData,notes:[],riverModel:[],
  goods:{version:1,goods:[{i:1,name:'Moonstone'}],deposits:[{cellId:10,goodId:1,position:[-42,26]}]}};
 const before=structuredClone(source),scaled=transformSurface(source,p);
 assert.deepEqual(scaled.data,resampleSurface(source,p).data);
 const point=scaled.goods.deposits[0].position;
 assert.deepEqual(point,mapPoint([-42,26],p));
 assert.equal(new CellData(scaled.cellData).pick(...point),0);
 assert.equal(scaled.data[(Math.floor(90-point[1])*width+Math.floor(point[0]+180))*4+2],1);
 const world=foundation(scaled.cellData,40);
 const state=command(command(null,{type:'initialize',id:'test',seed:1},world),{type:'found',nation:'Test',capital:'Bay',color:'#112233',cell:10},world);
 const reload=foundation(transformCells(source.cellData,JSON.parse(JSON.stringify(p))),40);
 assert.deepEqual(restore(state,reload),state);
 assert.deepEqual(source,before);
 assert.equal(validPlacement(p),true);
 assert.equal(validPlacement({version:1,scale:-1,lon:0,lat:0}),false);
});
