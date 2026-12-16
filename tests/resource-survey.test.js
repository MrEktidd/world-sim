import test from 'node:test';
import assert from 'node:assert/strict';
import {groupSurveyRows,surveyRows} from '../src/game-ui/resource-survey.js';

test('territory combines coverage and estimates without converting missing data into zero',()=>{
 const resources=new Map([
  ['copper',{name:'Copper',group:'Metals',color:'#ed915b',icon:'♦'}],
  ['coal',{name:'Coal',group:'Fuels'}],
  ['oak',{name:'Oak',group:'Trees'}],
  ['trout',{name:'Trout',group:'Freshwater'}]
 ]);
 const result={
  generated:[{id:'copper',share:.18},{id:'coal',share:.92}],
  quantities:[
   {id:'copper',name:'Copper',unit:'t',quantity:0,carryingCapacity:200,extractable:0,suitability:.5},
   {id:'oak',name:'Oak',unit:'m³',quantity:80,carryingCapacity:90,extractable:20,suitability:.1}
  ],
  accessible:[{id:'trout',name:'Trout',unit:'kg',quantity:12}],
  painted:new Map([['copper',2]]),
  imported:new Map([['7',3]])
 };
 const rows=surveyRows(result,resources,new Map([['7',{name:'Moonstone'}]]));
 assert.deepEqual(rows.land.map(r=>r.id),['coal','copper','oak']);
 assert.equal(rows.land[0].quantity,undefined);
 assert.equal(rows.land[1].quantity,0);
 assert.equal(rows.land[1].share,.18);
 assert.equal(rows.land[1].color,'#ed915b');
 assert.equal(rows.land[1].icon,'♦');
 assert.equal(rows.land[1].suitability,.5);
 assert.equal(rows.land[2].share,undefined);
 assert.deepEqual(rows.water.map(r=>r.id),['trout']);
 assert.deepEqual(rows.sources.map(r=>[r.name,r.source,r.count]),[['Moonstone','imported',3],['Copper','painted',2]]);
});

test('survey groups and resources sort alphabetically with a single group per category',()=>{
 const rows=[{name:'Oak',group:'Trees'},{name:'Iron',group:'Metals'},{name:'Copper',group:'Metals'},
  {name:'Coal',group:'Fuels'},{name:'Birch',group:'Trees'}];
 assert.deepEqual(groupSurveyRows(rows).map(([name,items])=>[name,items.map(item=>item.name)]),[
  ['Fuels',['Coal']],['Metals',['Copper','Iron']],['Trees',['Birch','Oak']]
 ]);
 assert.equal(rows[0].name,'Oak');
});
