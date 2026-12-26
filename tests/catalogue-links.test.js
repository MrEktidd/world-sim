import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogueEntries,cataloguePreview,catalogueProductionStatus} from '../src/game-ui/catalogue.js';

test('every Catalogue entry resolves by type and contains a useful preview',()=>{
 const types=new Set();
 for(const {key,type,definition} of catalogueEntries().values()){
  const preview=cataloguePreview(definition.id,type);
  assert.equal(preview.ref,key);
  assert.ok(preview.title);
  assert.ok(preview.text.length>preview.title.length||preview.text!==preview.title);
  types.add(type);
 }
 assert.deepEqual([...types].sort(),['good','knowledge','natural','objective','place','recipe','scenario','specialization']);
});

test('ore and its mapped deposit keep distinct destinations and share a colour',()=>{
 const ore=cataloguePreview('copper-ore','good'),deposit=cataloguePreview('copper','natural');
 assert.equal(ore.ref,'good/copper-ore');
 assert.equal(deposit.ref,'natural/copper');
 assert.equal(ore.color,deposit.color);
 assert.match(ore.text,/unrefined ore/i);
 assert.match(deposit.text,/metal deposit/i);
 assert.equal(cataloguePreview('dried-apples').color,undefined);
 assert.match(cataloguePreview('dried-apples').text,/12 rations/);
 assert.equal(cataloguePreview('unknown'),null);
 assert.equal(cataloguePreview('copper','good'),null);
 assert.equal(cataloguePreview('timber'),null);
 assert.equal(cataloguePreview('fish'),null);
});

test('Catalogue production status distinguishes planned, mapped, acquired and research-locked goods',()=>{
 assert.equal(catalogueProductionStatus('flour').label,'Planned production');
 assert.match(cataloguePreview('flour','good').text,/no playable production method/i);
 assert.equal(catalogueProductionStatus('copper-ore').label,'Mapped source only');
 assert.equal(catalogueProductionStatus('tools').label,'Starting supplies');
 assert.equal(catalogueProductionStatus('food').label,'Legacy supplies');
 assert.equal(catalogueProductionStatus('cattle').label,'Wild ancestor only');
 assert.equal(catalogueProductionStatus('water').label,'No producer yet');
 assert.equal(catalogueProductionStatus('oak-logs'),null);
 const noKnowledge={knowledge:[]};
 assert.match(catalogueProductionStatus('dried-apples',noKnowledge).text,/Starting supplies/);
 const recipe=[...catalogueEntries().values()].find(e=>e.type==='recipe'&&e.active&&e.definition.outputs['birch-planks']);
 assert.equal(catalogueProductionStatus('birch-planks',noKnowledge).label,'Research required');
 assert.equal(catalogueProductionStatus('birch-planks',{knowledge:[recipe.definition.knowledge]}),null);
});
