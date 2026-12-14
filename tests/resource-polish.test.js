import test from 'node:test';
import assert from 'node:assert/strict';
import {addQuantity,quantityTicks,formatQuantity,validInventoryQuantity} from '../src/simulation/quantity.js';
import {freshwaterColor} from '../src/resources/water-color.js';
import {NationResources} from '../src/nation-resources.js';

test('inventory arithmetic uses deterministic integer ticks and validates units',()=>{
 let inventory=0;
 for(let i=0;i<1000;i++)inventory=addQuantity('flour',inventory,.001);
 assert.equal(inventory,1);
 assert.equal(quantityTicks('iron-ore',.000001),1);
 assert.equal(formatQuantity('flour',1.25),'1.25 kg');
 assert(!validInventoryQuantity('tools',.5));
 assert(!validInventoryQuantity('cattle',1.5));
 assert(!validInventoryQuantity('flour',.0001));
 assert.throws(()=>addQuantity('flour',1,-2));
 assert.throws(()=>addQuantity('tools',Number.MAX_SAFE_INTEGER,1));
});

test('simultaneous freshwater layers blend consistently in either order',()=>{
 const salmon={id:'salmon',current:400,reference:800},trout={id:'trout',current:300,reference:800};
 const both=freshwaterColor([salmon,trout]);
 assert(both);
 assert.notEqual(both,freshwaterColor([salmon]));
 assert.notEqual(both,freshwaterColor([trout]));
 assert.equal(both,freshwaterColor([trout,salmon]));
 assert.equal(freshwaterColor([]),null);
});

test('report invalidation tracks stock snapshots, catchments and ownership',()=>{
 const index=new NationResources();
 const stocks={},nations=[{id:'a',capitalId:'b'}];
 const town={id:'b',position:[20,40],catchmentKm:50};
 index.setSimulation({stocks,nations,settlements:[town]});
 let invalidations=0;
 const remember=()=>index.requests.set(1,{stateId:'a',siteKey:JSON.stringify(index.site('a')),resolve:()=>invalidations++});
 remember();
 assert.equal(index.setSimulation({stocks,nations,settlements:[town],day:2}),false);
 assert.equal(invalidations,0);
 index.setSimulation({stocks,nations,settlements:[{...town,catchmentKm:55}]});
 assert.equal(invalidations,1);
 remember();
 index.setSimulation({stocks:{},nations,settlements:[town]});
 assert.equal(invalidations,2);
 remember();
 index.setPolitics({ownership:Uint16Array.of(1),states:[{id:'a'}]});
 assert.equal(invalidations,3);
});
