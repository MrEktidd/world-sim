import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogueEntries,cataloguePreview,catalogueProductionStatus,catalogueGoodRelationships,catalogueFoodUse,catalogueHarvestGoods,catalogueDepositGood} from '../src/game-ui/catalogue.js';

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

test('item relationships pair real recipes with real facilities and preserve planned-only methods',()=>{
 const maize=catalogueGoodRelationships('maize-crop',{knowledge:['fire-making']},{limit:Infinity});
 const producers=maize.find(group=>group.key==='made-by').rows;
 assert.ok(producers.some(row=>row.id==='grow-maize'&&row.siteId==='farm'&&row.siteName==='Farm'));
 assert.ok(producers.some(row=>row.siteId==='food-gathering'&&!row.planned));
 const methods=maize.find(group=>group.key==='used-in-recipes').rows;
 assert.ok(methods.some(row=>row.siteId==='communal-hearth'&&!row.locked&&!row.planned));
 assert.ok(methods.some(row=>row.siteId==='grain-kitchen'&&row.locked&&row.knowledge==='grain-processing'));
 const compact=catalogueGoodRelationships('maize-crop',{knowledge:['fire-making']}).find(group=>group.key==='used-in-recipes');
 assert.equal(compact.rows.length,2);
 assert.equal(compact.rows[0].siteId,'communal-hearth');
 assert.equal(compact.more,methods.length-2);
 const flour=catalogueGoodRelationships('flour').find(group=>group.key==='made-by').rows;
 assert.ok(flour.some(row=>row.id==='mill'&&row.planned&&row.siteId===null));
 assert.ok(cataloguePreview('maize-crop','good').artSrc?.endsWith('.png'));
});

test('food use distinguishes actual meal credit, preparation, and missing implemented food paths',()=>{
 assert.equal(catalogueFoodUse('apples-crop').kind,'edible');
 assert.equal(catalogueFoodUse('maize-crop').kind,'preparation');
 assert.equal(catalogueFoodUse('potatoes-crop').kind,'preparation');
 assert.equal(catalogueFoodUse('flour').kind,'unavailable');
 assert.equal(catalogueFoodUse('cotton-crop'),null);
 assert.equal(catalogueFoodUse('oak-billets'),null);
 assert.match(cataloguePreview('maize-crop','good').text,/does not feed residents as stored/i);
});
test('natural resource previews map to actual primary harvest and separate incidental goods',()=>{
 assert.deepEqual(catalogueHarvestGoods('maize'),['maize-crop']);
 assert.deepEqual(catalogueHarvestGoods('oak'),['oak-logs']);
 assert.deepEqual(catalogueHarvestGoods('wild-sheep'),['wild-sheep-meat','wild-sheep-hide']);
 assert.deepEqual(catalogueHarvestGoods('bees'),['bees-honey','bees-wax']);
 assert.deepEqual(catalogueHarvestGoods('apples'),['apples-crop','apples-seed']);
 assert.deepEqual(catalogueHarvestGoods('copper'),[]);
 assert.deepEqual(catalogueHarvestGoods('maize-crop'),[]);
 assert.match(cataloguePreview('maize','natural').text,/harvested goods, not map abundance/i);
 assert.match(cataloguePreview('copper','natural').text,/no playable extraction method/i);
 assert.ok(cataloguePreview('maize','natural').artSrc?.endsWith('.png'));
});

test('unextractable mapped deposits may show the corresponding real raw inventory commodity without implying a producer',()=>{
 assert.equal(catalogueDepositGood('copper'),'copper-ore');
 assert.equal(catalogueDepositGood('amethyst'),'amethyst-raw');
 assert.equal(catalogueDepositGood('maize'),null);
 assert.equal(catalogueDepositGood('copper-ore'),null);
 assert.equal(catalogueDepositGood('not-a-resource'),null);
 assert.deepEqual(catalogueHarvestGoods('copper'),[]);
 assert.match(cataloguePreview('copper','natural').text,/No playable extraction method/);
 assert.match(cataloguePreview('copper','natural').text,/associated raw commodity, not map abundance/);
});

test('recipe research colours reflect actual nation knowledge, while planned and construction remain distinct',()=>{
 const rows=(id,nation,group='used-in-recipes')=>catalogueGoodRelationships(id,nation,{limit:Infinity}).find(row=>row.key===group)?.rows??[];
 const initial=rows('maize-crop',{knowledge:['fire-making']});
 assert.equal(initial.find(row=>row.siteId==='communal-hearth').researchStatus,'known');
 assert.equal(initial.find(row=>row.siteId==='grain-kitchen').researchStatus,'locked');
 assert.equal(rows('maize-crop',{knowledge:['fire-making','grain-processing']}).find(row=>row.siteId==='grain-kitchen').researchStatus,'known');
 assert.equal(rows('maize-crop',undefined).find(row=>row.siteId==='grain-kitchen').researchStatus,'neutral');
 assert.equal(rows('flour',{knowledge:[]},'made-by').find(row=>row.id==='mill').researchStatus,'planned');
 const building=rows('oak-logs',{knowledge:[]},'used-in-construction');
 assert.ok(building.length>0&&building.every(row=>row.researchStatus==='neutral'));
});
