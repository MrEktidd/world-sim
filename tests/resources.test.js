import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importGoods,generateField,compositeFields,RESOURCES,fieldAt} from '../src/resource-model.js';
import {defaultResourceRules,LEGACY_RESOURCE_GENERATION,RESOURCE_GENERATION_VERSION} from '../src/resource-rules.js';
const terrain=(type=1)=>({width:16,height:8,name:'Test',planet:{seed:'123'},data:Uint8Array.from({length:16*8*4},(_,i)=>[60,6,type,0][i%4])});
test('imports custom and unknown IDs without mutating source',()=>{
 const j={pack:{goods:[{i:42,name:'Moonstone',custom:true}],cells:[{i:7,good:42,p:[10,20]},{i:8,good:99,p:[20,30]},{i:9,good:0,p:[0,0]}]}};
 const a=importGoods(j,p=>p.map(x=>x*2));assert.equal(a.goods[0].custom,true);assert.equal(a.goods[1].i,99);
 assert.deepEqual(a.deposits,[{cellId:7,goodId:42,position:[20,40]},{cellId:8,goodId:99,position:[40,60]}]);assert.equal(j.pack.goods.length,1);
 assert.equal(importGoods({pack:{cells:[{}]}},p=>p),null);
});
test('fields are deterministic and regional; ocean minerals masked',()=>{
 const r=RESOURCES.find(r=>r.id==='copper'),s=terrain(),a=generateField(s,r,64,32);
 assert.deepEqual(a,generateField(s,r,64,32));assert.ok(a.some(x=>x>30));assert.ok(a.some(x=>x===0));
 assert.ok(generateField(terrain(0),r,64,32).every(x=>x===0));assert.ok(fieldAt(a,0,0,64,32)>=0);
});
test('empty and overlapping layers',()=>{
 assert.deepEqual([...compositeFields([],1,1)],[0,0,0,0]);assert.ok(compositeFields(RESOURCES.slice(0,2).map(resource=>({resource,field:Uint8Array.of(200)})),1,1)[3]>0);
});

const resource = id => RESOURCES.find(entry => entry.id === id);
const generation = () => ({resources:RESOURCE_GENERATION_VERSION,rules:defaultResourceRules()});
const generated = (id, rules) =>
 generateField(terrain(id==='fish'?0:1),resource(id),192,96,undefined,rules);

test('legacy maps and neutral rules retain their established deposit and habitat layouts', () => {
 const baselines={
  copper:'0a6b94c6015742a389d770a5f418017a8e64aba962e4ad811e4aacceca07cb25',
  timber:'5c3662bd475cc1c956026fb892903ccfd25939e9658fe797c9734e7eb8087664',
  fish:'a32490ca57f0778c94284eb3c23927ef13fa160cd5f9fc94cf0693e76d9f8437'
 };
 for(const [id,hash] of Object.entries(baselines)){
  const legacy=generated(id,{resources:LEGACY_RESOURCE_GENERATION});
  assert.equal(createHash('sha256').update(legacy).digest('hex'),hash);
  assert.deepEqual(generated(id,generation()),legacy);
 }
});

test('frequency adds deposits, size expands them, and richness controls intensity', () => {
 const baseline=generated('copper',generation());
 const sliders=generation();
 sliders.rules.world.frequency=200;
 const moreDeposits=generated('copper',sliders);
 assert.ok(moreDeposits.every((value,index)=>value>=baseline[index]));
 assert.ok(moreDeposits.filter(Boolean).length>1.6*baseline.filter(Boolean).length);
 sliders.rules.world.frequency=100;
 sliders.rules.world.size=180;
 assert.ok(generated('copper',sliders).filter(Boolean).length>2*baseline.filter(Boolean).length);
 sliders.rules.world.size=100;
 sliders.rules.world.richness=150;
 assert.deepEqual(generated('copper',sliders),baseline.map(value=>Math.min(255,Math.round(value*1.5))));
 sliders.rules.world.richness=0;
 assert.ok(generated('fish',sliders).every(value=>value===0));
});

test('resource overrides stand alone and layout rerolls are repeatable', () => {
 const sliders=generation();
 const platinum=generated('platinum',sliders);
 sliders.rules.overrides.copper={frequency:175,size:80,richness:150};
 const copper=generated('copper',sliders);
 assert.notDeepEqual(copper,generated('copper',generation()));
 assert.deepEqual(generated('platinum',sliders),platinum);
 sliders.rules.world.frequency=50;
 assert.deepEqual(generated('copper',sliders),copper);
 assert.notDeepEqual(generated('platinum',sliders),platinum);
 sliders.rules.layout=1;
 const rerolled=generated('copper',sliders);
 assert.notDeepEqual(rerolled,copper);
 assert.deepEqual(generated('copper',sliders),rerolled);
});

test('related minerals overlap without reusing the same footprint', () => {
 const surface = terrain();
 const copper = generateField(surface, resource('copper'), 384, 192);
 const gold = generateField(surface, resource('gold'), 384, 192);
 let common = 0, copperOnly = 0, goldOnly = 0;
 for (const [index, value] of copper.entries()) {
  if (value && gold[index]) common++;
  else if (value) copperOnly++;
  else if (gold[index]) goldOnly++;
 }
 assert.ok(copperOnly > common);
 assert.ok(goldOnly > common);
});

test('a fixed deposit size covers less of a planet with a larger radius', () => {
 const surface = terrain();
 const covered = radiusKm => generateField({...surface, planet: {...surface.planet, radiusKm}},
  resource('iron'), 512, 256).filter(Boolean).length;
 assert.ok(covered(6371) > 1.25 * covered(8032));
});

test('fish, clay and timber vary within suitable terrain and respect water and biome masks', () => {
 const surface = terrain();
 const values = id => generateField(surface, resource(id), 96, 48);
 for (const id of ['clay', 'timber']) {
  const field = values(id);
  assert.ok(field.every(value => value > 0));
  assert.ok(Math.max(...field) - Math.min(...field) > 30);
 }
 assert.ok(values('fish').every(value => value === 0));
 for (let index = 0; index < surface.data.length; index += 4) {
  surface.data[index] = 0;
  surface.data[index + 2] = index < surface.data.length / 2 ? 2 : 0;
 }
 const fish = values('fish');
 const half = fish.length / 2;
 assert.ok(fish.every(value => value > 0));
 assert.ok(fish.slice(0, half).reduce((sum, value) => sum + value, 0) >
  1.5 * fish.slice(half).reduce((sum, value) => sum + value, 0));
 for (const id of ['clay', 'timber']) assert.ok(values(id).every(value => value === 0));
});

test('ocean fish potential crosses sharp depth edges gradually, including at the dateline', () => {
 const width=256,height=128;
 const surface={...terrain(0),width,height,data:new Uint8Array(width*height*4)};
 const deep=generateField(surface,resource('fish'),width,height);
 for(let y=0;y<height;y++)for(let x=width/2;x<width;x++)surface.data[(y*width+x)*4]=19;
 const mixed=generateField(surface,resource('fish'),width,height);
 const row=height/2*width;
 const increase=x=>mixed[row+x]-deep[row+x];
 assert.ok(increase(3*width/4)>35,'Shallower water still adds fish potential');
 assert.equal(increase(width/4),0,'The blend is local to the depth transition');
 assert.ok(increase(width/2-1)>10,'The shallow signal fades into the deeper side');
 assert.ok(Math.abs(increase(width/2)-increase(width/2-1))<10,'The depth edge is blended');
 assert.ok(Math.abs(increase(0)-increase(width-1))<10,'The same blend wraps across the dateline');
});

test('the translucent blend preserves faint potential and reserves saturation for richer areas', () => {
 const entries = [{resource: resource('fish'), field: Uint8Array.of(0, 22, 150, 255)}];
 const rgba = compositeFields(entries, 4, 1);
 const [, faint, rich, max] = [3, 7, 11, 15].map(index => rgba[index]);
 assert.deepEqual([...rgba.slice(0, 4)], [0, 0, 0, 0]);
 assert.ok(faint > 10 && faint < rich && rich < max && max < 205);
 assert.ok(rgba[6] <= faint, 'the stored color is premultiplied by alpha');
});

test('the brush radius shrinks with zoom and drag samples stay spaced across the dateline', async () => {
 const {brushRadius, extendStroke} = await import('../src/resource-painter.js');
 const {angle, vector} = await import('../src/planet-model.js');
 assert.ok(brushRadius(2.6) > 1.8 * brushRadius(1.8));
 const stroke = {radius: .01, centers: []};
 const start = vector({lon: 179, lat: 12}), target = vector({lon: -179, lat: 12});
 const last = extendStroke(stroke, null, start);
 extendStroke(stroke, last, target);
 assert.ok(stroke.centers.length >= 4 && stroke.centers.length <= 6);
 for (let i = 1; i < stroke.centers.length; i++) {
  assert.ok(Math.abs(angle(stroke.centers[i - 1], stroke.centers[i]) - .0072) < 1e-9);
 }
 assert.equal(stroke.centers[0], start);
});

test('a continuous paint stroke has an even center and builds opacity on a second pass', async () => {
 const {ResourcePainter} = await import('../src/resource-painter.js');
 const {vector} = await import('../src/planet-model.js');
 const painter = new ResourcePainter(null, () => {}, () => {});
 const selection = new Set(['copper']);
 const stroke = {resource:'copper',radius:.01,phase:0,breaks:[],
  centers:[0,.4,.8].map(lon=>vector({lon,lat:0}))};
 const value = lon => painter.valuesAt({lon,lat:0},selection).get('copper');
 painter.strokes = [stroke];
 for (const lon of [.1,.2,.3,.4,.5,.6,.7]) assert.ok(Math.abs(value(lon)-.36)<1e-8);
 painter.strokes.push(stroke);
 assert.ok(Math.abs(value(.4)-(1-.64**2))<1e-8);
});

// National reports may sample only owned texels, but must use identical values.
test('masked resource fields exactly match atlas potential on selected samples',()=>{
 for(const radiusKm of [20,6371]){
  const surface=terrain();surface.planet.radiusKm=radiusKm;
  const w=128,h=64,mask=Float64Array.from({length:w*h},(_,i)=>i%7===0||i%13===0?1:0);
  const rules=generation();rules.rules.world.frequency=125;
  for(const id of ['copper','iron','clay','timber','fish']){
   const r=resource(id),full=generateField(surface,r,w,h,undefined,rules);
   const subset=generateField(surface,r,w,h,undefined,rules,mask);
   assert.deepEqual(subset,full.map((value,i)=>mask[i]?value:0),id+' at '+radiusKm+' km');
  }
 }
});
