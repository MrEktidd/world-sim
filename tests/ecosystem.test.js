import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registry,createRegistry,visibleResources} from '../src/resources/registry.js';
import {occurrenceSampler} from '../src/resources/ecology.js';
import {ResourceQuery} from '../src/resources/query.js';
import {generateField} from '../src/resource-model.js';
import {ecosystemDefaults,defaultResourceRules,validResourceGeneration} from '../src/resource-rules.js';

const get=id=>registry.definitions.get(id);
const settings=()=>({resources:3,rules:{...defaultResourceRules(),ecosystem:ecosystemDefaults()}});
const world=(type=1,seed=76)=>({width:1,height:1,planet:{seed},data:Uint8Array.of(25,6,type,0)});
const field=(g,id='oak',s=world())=>generateField(s,get(id),128,64,null,g);
test('versioned packs, economic recipes and geographic eligibility',()=>{
 const wild=registry.natural.filter(r=>r.kind==='wild');
 assert.equal(wild.length,52);
 assert.equal(new Set(wild.map(r=>r.color)).size,52);
 for(const id of ['flour','cattle','oak-logs','bread'])assert(!field(settings(),id).some(Boolean));
 assert.equal(registry.recipes.get('mill').outputs.bran,2);
 const resource=structuredClone(get('oak'));
 resource.id='custom-tree';resource.components.physical={density:400};
 const pack={version:1,resources:[resource]};
 const [custom]=createRegistry(pack).natural;
 assert.equal(custom.components.physical.density,400);
 const g=settings();g.rules.ecosystem.guarantee=true;
 assert(generateField(world(),custom,64,32,null,g).some(Boolean));
 assert.throws(()=>createRegistry(pack,pack));
 assert.throws(()=>createRegistry({...pack,version:2}));
 assert.throws(()=>createRegistry({...pack,recipes:[{id:'bad',inputs:{missing:2},outputs:{}}]}));
});
test('wild ranges are deterministic, regional, and individually rerollable',()=>{
 const g=settings();
 const base=field(g);
 assert.deepEqual(base,field(JSON.parse(JSON.stringify(g))));
 assert.notDeepEqual(base,field(g,'oak',world(1,42)));
 const band=base.slice(21*128,22*128);
 assert(band.some(Boolean)&&band.includes(0));
 assert(band.filter((x,i)=>i&&!!x!==!!band[i-1]).length<32);
 g.rules.ecosystem.offsets.oak=1;
 assert.notDeepEqual(base,field(g));
 assert.deepEqual(field(g,'pine'),field(settings(),'pine'));
 g.rules.ecosystem.diversity=0;
 assert(!field(g).some(Boolean));
 g.rules.ecosystem.guarantee=true;
 assert(field(g).some(Boolean));
 const sum=a=>a.reduce((x,y)=>x+y,0);
 const normal=sum(field(g));
 g.rules.ecosystem.abundance=0;
 assert(!field(g).some(Boolean));
 g.rules.ecosystem.abundance=100;
 g.rules.ecosystem.species={pine:1};
 assert(!field(g).some(Boolean));
 g.rules.ecosystem.species.oak=1;
 g.rules.world.richness=30;
 assert(sum(field(g))<normal);
 g.rules.ecosystem.categories.Trees=0;
 assert(!field(g).some(Boolean));
 g.rules.ecosystem.categories.Trees=-1;
 assert(!validResourceGeneration(g));
});
test('habitat, capacity, inspection, legacy and climate',()=>{
 const g=settings();g.rules.ecosystem.guarantee=true;
 for(const [id,type] of [['oak',1],['salmon',2],['cod',0]]){
  for(const t of [0,1,2])assert.equal(field(g,id,world(t)).some(Boolean),t===type);
  const site={lon:0,lat:40},s=world(type);
  const v=occurrenceSampler(s,get(id),g)(site.lon,site.lat);
  assert(v.current>0&&v.current<=v.potential);
  assert(new ResourceQuery(s,g).point(site).some(row=>row.id===id&&row.current>0));
 }
 assert(!field(g,'oak',{...world(),temperature:Uint8Array.of(35)}).some(Boolean));
 assert(!field({resources:3}).some(Boolean));
 for(const id of ['timber','fish']){
  assert.equal(get(id).kind,'legacy');
  assert(!visibleResources({resources:3}).includes(get(id)));
  assert(!visibleResources(g).includes(get(id)));
 }
 for(const id of ['oak','spruce','salmon','crab'])assert(visibleResources(g).includes(get(id)));
});
