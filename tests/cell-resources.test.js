import test from 'node:test';
import assert from 'node:assert/strict';
import {cellResourceGroups} from '../src/game-ui/cell-resources.js';
import {ResourceView} from '../src/resource-view.js';

test('cell resource groups keep generated amounts, map references and painted intensities separate',()=>{
 const rows=[{id:'iron',density:2},{id:'copper',density:4},{id:'fish',density:6}];
 const painted=new Map([['copper',.51],['tin',.003],['timber',.8]]);
 const result=cellResourceGroups(rows,painted,{id:'1',name:'Moonstone'});
 assert.deepEqual(result.map(([group,items])=>[group,items.map(({id,source})=>[id,source])]),
  [['Metals',[['copper','generated'],['iron','generated']]],
   ['Imported map goods',[['1','imported']]],['Painted marks',[['copper','painted']]]]);
 assert.equal(result[0][1][0].detail.density,4);
 assert.equal(result[2][1][0].detail,.51);
 assert.deepEqual(cellResourceGroups([],new Map(),null),[]);
});

test('resource jumps replace both selections; invalid IDs leave existing choices alone',()=>{
 const search={value:'old search'},container={};
 const prior=globalThis.document;
 globalThis.document={getElementById:id=>id==='resource-search'?search:container};
 try{
  const view={
   byId:new Map([['1',{}],['2',{}]]),selected:new Set(['copper','iron']),imported:new Set(['1','2']),
   generated:{checked:false},stopPainting(){},naturalFilters(){},filters(){},changeLayers(){}
  };
  const show=(id,source)=>ResourceView.prototype.showResource.call(view,id,source);
  const layerState=()=>[[...view.selected],[...view.imported],view.generated.checked];
  assert.equal(show('missing','imported'),false);
  assert.equal(show('fish','generated'),false);
  assert.deepEqual(layerState(),[['copper','iron'],['1','2'],false]);
  assert.equal(show('1','imported'),true);
  assert.deepEqual(layerState(),[[],['1'],true]);
  assert.equal(search.value,'');
  assert.equal(show('copper','painted'),true);
  assert.deepEqual(layerState(),[['copper'],[],false]);
  assert.equal(show('iron','generated'),true);
  assert.deepEqual(layerState(),[['iron'],[],true]);
 }finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior;}
});
