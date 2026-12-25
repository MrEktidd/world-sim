import test from 'node:test';
import assert from 'node:assert/strict';
import {
 STOCKPILE_FIELDS,DEFAULT_STOCKPILE_DISPLAY,BUILTIN_STOCKPILE_PRESETS,
 normalizeStockpileDisplay,normalizeStockpilePresets,loadStockpilePresets,saveStockpilePresets,
 stockpileTransit,stockpileDisplayStats,formatStockpileField
} from '../src/game-ui/stockpile-display.js';

const ids=new Set(['stone','pine-logs','dried-apples','tools']);
test('built-in presets give useful independent configurations without mutation',()=>{
 assert.equal(STOCKPILE_FIELDS.length,8);
 assert.deepEqual(BUILTIN_STOCKPILE_PRESETS.map(p=>p.name),['Inventory','Production','Supply security']);
 assert.deepEqual(BUILTIN_STOCKPILE_PRESETS[0].config.fields,['stored']);
 assert.ok(BUILTIN_STOCKPILE_PRESETS[1].config.fields.includes('balance'));
 assert.ok(BUILTIN_STOCKPILE_PRESETS[2].config.fields.includes('days'));
 const cfg=normalizeStockpileDisplay(BUILTIN_STOCKPILE_PRESETS[0].config,ids);
 cfg.fields.push('days');assert.deepEqual(BUILTIN_STOCKPILE_PRESETS[0].config.fields,['stored']);
});
test('campaign preferences migrate old watchlists, remove unknown goods and keep favorites watched',()=>{
 const legacy=normalizeStockpileDisplay({ids:['stone','gone','stone']},ids);
 assert.deepEqual(legacy.watch,['stone']);assert.deepEqual(legacy.fields,DEFAULT_STOCKPILE_DISPLAY.fields);
 const current=normalizeStockpileDisplay({fields:['stored','unknown','stored','days'],columns:'4',density:'comfortable',
  icons:false,colors:false,groupBy:'alphabetical',showDepleted:false,watch:['stone'],favorites:['tools','gone']},ids);
 assert.deepEqual(current,{fields:['stored','days'],columns:4,density:'comfortable',icons:false,colors:false,
  groupBy:'alphabetical',showDepleted:false,watch:['stone','tools'],favorites:['tools']});
 assert.deepEqual(normalizeStockpileDisplay({watch:null,favorites:['tools']},ids).watch,null);
 assert.deepEqual(normalizeStockpileDisplay({fields:[],watch:[]},ids).fields,['stored']);
});
test('saved custom presets round trip all display settings, watched goods and favorites globally',()=>{
 const data=new Map(),old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)}});
 try{
  const config=normalizeStockpileDisplay({fields:['available','transit','days'],columns:3,density:'compact',icons:false,
   colors:true,groupBy:'alphabetical',showDepleted:true,watch:['stone','pine-logs'],favorites:['stone']},ids);
  const saved=saveStockpilePresets([{id:'custom-1',name:'Construction',config}],ids);
  assert.deepEqual(loadStockpilePresets(ids),saved);
  assert.deepEqual(saved[0].config,config);
  assert.deepEqual(loadStockpilePresets(ids)[0].config.favorites,['stone']);
  assert.deepEqual(loadStockpilePresets(ids)[0].config.watch,['stone','pine-logs']);
  const normalized=normalizeStockpilePresets([{id:'inventory',name:'Invalid collision',config},...saved,...saved],ids);
  assert.deepEqual(normalized,saved);
  assert.deepEqual(saveStockpilePresets([],ids),[]);
 }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;}
});
test('cargo tracks owned consignments only, and production balance/days use real independent quantities',()=>{
 const state={playerId:'player',settlements:[{id:'home',ownerId:'player'},{id:'foreign',ownerId:'rival'}],
  transportRoutes:[{originId:'home',resourceId:'stone',trip:{cargo:5}},{originId:'foreign',resourceId:'stone',trip:{cargo:99}}],
  council:{missions:[{cargo:[{from:'home',id:'stone',amount:3},{from:'foreign',id:'stone',amount:100}]}]}};
 assert.equal(stockpileTransit(state).get('stone'),8);
 const row=stockpileDisplayStats({id:'stone',available:10,stored:18,reserved:8,production:2,consumption:4},8);
 assert.equal(row.balance,-2);assert.equal(row.days,2.5);assert.equal(row.transit,8);
 assert.match(formatStockpileField(row,'balance'),/−2/);
 assert.equal(formatStockpileField(row,'days'),'2.5d');
 const unknown=stockpileDisplayStats({id:'stone',available:10,production:null,consumption:null});
 assert.equal(unknown.days,null);assert.equal(unknown.balance,null);assert.equal(formatStockpileField(unknown,'days'),'—');
 assert.equal(stockpileDisplayStats({available:0,production:0,consumption:5}).days,0);
 assert.equal(stockpileDisplayStats({available:10,production:2,consumption:0}).days,null);
});
