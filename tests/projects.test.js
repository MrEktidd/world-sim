import {RESOURCES,generateField} from "../src/resource-model.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import {exportArchive,importArchive} from '../src/projects/project-archive.js';
import {APP_VERSION,defaultEdits, newProject, rasterFoundation, sourceFoundation,validateEdits,validateManifest,validateSourceFiles,MiB} from '../src/projects/project-schema.js';
import {ecosystemDefaults,LEGACY_RESOURCE_GENERATION} from '../src/resource-rules.js';
import {makeRiver} from '../src/river-model.js';

const surface={width:2,height:1,name:'Damia',source:'FMG full JSON',cells:2,rivers:0,notes:[],
 data:Uint8Array.of(50,4,1,0,10,0,2,0),temperature:Uint8Array.of(90,0),
 planet:{id:'demo',seed:'12345',radiusKm:8032},
 politics:{version:1,width:2,height:1,ownership:Uint16Array.of(1,0),boundaries:Float32Array.of(0,0,1,1),
  states:[{id:1,name:'West',position:[0,0],source:{color:'#272727'}}],burgs:[]},
 goods:{version:1,goods:[{i:1,name:'Gold'}],deposits:[{goodId:1,position:[0,0]}]}};

const edits={...defaultEdits(),planet:{radius:8123,units:'mi'},labels:[['state:1',[14,15]]],
 generation:{...defaultEdits().generation,rules:{ecosystem:{...ecosystemDefaults(),categories:{Plants:80},offsets:{oak:2},extensions:{oak:{growth:8}}},layout:2,world:{frequency:120,size:70,richness:135},
  overrides:{copper:{frequency:200,size:110,richness:190}}}},
 geology:[{profile:1,position:[0,0,1,.999]}],
 paint:[{resource:'gold',radius:.02,phase:1,centers:[[0,0,1]],breaks:[]}],
 rivers:[makeRiver('r1',[[1950,1000],[1970,1020]],{name:'Rebuilt river'})]};

test('a portable migrated raster retains binary terrain, source records and authored modules',async()=>{
 const foundation=rasterFoundation(surface,'legacy-cache');
 const project=newProject({surface,foundation,description:'The Great Return'});
 const file=await exportArchive({project,foundation,edits});
 const result=await importArchive(file);
 assert.equal(result.project.id,project.id);
 assert.equal(result.project.description,'The Great Return');
 assert.deepEqual(result.surface,surface);
 assert.deepEqual(result.edits,edits);
});

test('a source archive retains the original cells and rivers independently of the authored overrides',async()=>{
 const fmg=new File(['{"pack":{"cells":[{"i":42,"v":[0,1,2]}],"vertices":[0,1,2]},"info":{}}'],'source.json');
 const rivers=new File(['{"type":"FeatureCollection","features":[]}'],'rivers.geojson');
 const foundation=sourceFoundation([fmg,rivers],surface);
 const project=newProject({surface,foundation});
 const file=await exportArchive({project,foundation,edits});
 const copy=await importArchive(file);
 assert.equal(copy.surface,undefined);
 assert.equal(copy.files[0].name,fmg.name);
 assert.equal(await copy.files[0].text(),await fmg.text());
 assert.equal(await copy.files[1].text(),await rivers.text());
 assert.deepEqual(copy.edits.rivers,edits.rivers);
});

test('a legacy resource generator remains portable and invalid rules are rejected',async()=>{
 const foundation=rasterFoundation(surface,'legacy-cache');
 const project=newProject({surface,foundation});
 const legacy={...edits,generation:{resources:LEGACY_RESOURCE_GENERATION}};
 const copy=await importArchive(await exportArchive({project,foundation,edits:legacy}));
 assert.deepEqual(copy.edits,legacy);
 const invalid=structuredClone(edits);
 invalid.generation.rules.overrides.copper.frequency=500;
 assert.throws(()=>validateEdits(invalid),/resource generation rules/);
});

test('truncation, invalid check sums, and unsupported versions are rejected',async()=>{
 const foundation=rasterFoundation(surface,'legacy-cache');
 const project=newProject({surface,foundation});
 const archive=await exportArchive({project,foundation,edits});
 await assert.rejects(importArchive(archive.slice(0,-3)),/directory/);
 const corrupt=new Uint8Array(await archive.arrayBuffer());
 const header=new DataView(corrupt.buffer);
 const directory=header.getUint32(corrupt.length-6,true);
 corrupt[directory+16]^=1;
 await assert.rejects(importArchive(new Blob([corrupt])),/Corrupt project data/);
 assert.throws(()=>validateManifest({...project,formatVersion:2}),/Unsupported world format/);
 assert.throws(()=>validateManifest({...project,modules:{...project.modules,geography:2}}),/module versions/);
});

test('source imports reserve room for authored edits in portable exports',()=>{
 assert.doesNotThrow(()=>validateSourceFiles([{size:384*MiB},{size:192*MiB}]));
 assert.throws(()=>validateSourceFiles([{size:384*MiB},{size:192*MiB+1}]),/576 MiB/);
 assert.throws(()=>validateSourceFiles([{size:384*MiB+1}]),/384 MiB/);
});

test('portable studio data preserves authored IDs, anchors, media, and relationships',async()=>{
 const foundation=rasterFoundation(surface,'legacy-cache');
 const project=newProject({surface,foundation});
 const studio={
  places:[{id:'coast',type:'region',name:'Bleeding Coast',position:[179,0],points:[[178,0],[-179,0],[179,1]]}],
  entities:[],settlements:[],civilizations:[],territory:[],sourceMask:[],
  articles:[
   {id:'coast-note',title:'Coast',parent:'west-note',entity:'region:coast',position:[179,0],blocks:[
    {id:'1',type:'article',ref:'west-note'},
    {id:'2',type:'gallery',images:[{id:'sketch',alt:'Coast sketch',src:new Blob(['abc'],{type:'image/png'})}]},
    {id:'3',type:'text',content:['A <strong>weathered</strong> coast.']}
   ]},
   {id:'west-note',title:'Western kingdom',parent:null,entity:'state:1',position:[1,2],blocks:[
    {id:'4',type:'population',ref:'state:1'}
   ]}
  ],
  overrides:[{id:'state:1',name:'Western kingdom',population:3200,notes:'A new name',related:['region:coast']}],
  events:[{id:'treaty',title:'Treaty',date:'32',notes:'The first treaty.',article:'west-note'}]
 };
 const file=await exportArchive({project,foundation,edits:{...edits,studio}});
 const restored=await importArchive(file);
 assert.equal(restored.project.modules.studio,4);
 assert.deepEqual(restored.edits.studio,studio);
 assert.equal(await restored.edits.studio.articles[0].blocks[1].images[0].src.text(),'abc');
 const invalid=structuredClone(studio);
 invalid.articles[0].blocks[1].images[0].src='data:image/svg+xml;base64,YWJj';
 assert.throws(()=>validateEdits({...edits,studio:invalid}),/article data/);
 invalid.articles[0].blocks[1]=invalid.articles[0].blocks[0];
 assert.throws(()=>validateEdits({...edits,studio:invalid}),/article data/);
});

test('a 0.1.78 archive opens with an empty studio and retains its authored map edits',async()=>{
 const {zipSync,unzipSync}=await import('../src/vendor/fflate.js');
 const foundation=rasterFoundation(surface,'legacy-cache');
 const project=newProject({surface,foundation});
 const file=await exportArchive({project,foundation,edits});
 const entries=unzipSync(new Uint8Array(await file.arrayBuffer()));
 const legacy=JSON.parse(new TextDecoder().decode(entries['manifest.json']));
 legacy.appVersion='0.1.78';
 delete legacy.modules.studio;
 delete entries['studio/world.json'];
 entries['manifest.json']=new TextEncoder().encode(JSON.stringify(legacy));
 const restored=await importArchive(new Blob([zipSync(entries)]));
 assert.deepEqual(restored.edits,edits);
 const upgraded=await exportArchive({project:restored.project,foundation,edits:restored.edits});
 const upgradedManifest=(await importArchive(upgraded)).project;
 assert.equal(upgradedManifest.appVersion,APP_VERSION);
 assert.equal(upgradedManifest.modules.studio,4);
 const required=JSON.parse(new TextDecoder().decode(entries['manifest.json']));
 required.modules.studio=1;
 entries['manifest.json']=new TextEncoder().encode(JSON.stringify(required));
 await assert.rejects(importArchive(new Blob([zipSync(entries)])),/Missing studio\/world.json/);
});

test('0.1.82 archives turn folders into parent articles and extract embedded images',async()=>{
 const {zipSync,unzipSync}=await import('../src/vendor/fflate.js');
 const foundation=rasterFoundation(surface,'legacy-cache');
 const project=newProject({surface,foundation});
 const entries=unzipSync(new Uint8Array(await (await exportArchive({project,foundation,edits})).arrayBuffer()));
 const encoder=new TextEncoder();
 const manifest=JSON.parse(new TextDecoder().decode(entries['manifest.json']));
 manifest.modules.studio=1;
 manifest.appVersion='0.1.82';
 const legacy={...defaultEdits().studio,folders:[{id:'places',name:'Places'}],articles:[
  {id:'folder-0',title:'West',folder:'places',entity:null,position:null,blocks:[
   {id:'gallery',type:'gallery',images:[{alt:'Coast',src:'data:image/png;base64,YWJj'}]}
  ]}
 ]};
 entries['manifest.json']=encoder.encode(JSON.stringify(manifest));
 entries['studio/world.json']=encoder.encode(JSON.stringify(legacy));
 const result=await importArchive(new Blob([zipSync(entries)]));
 const [parent,child]=result.edits.studio.articles;
 assert.equal(parent.title,'Places');
 assert.equal(parent.blocks.length,0);
 assert.equal(child.id,'folder-0');
 assert.notEqual(parent.id,child.id);
 assert.equal(child.parent,parent.id);
 assert.equal(await child.blocks[0].images[0].src.text(),'abc');
});

test('large deep libraries validate and a text edit rewrites only its article row',async()=>{
 const {writeStudioRows,unpackStudioRows}=await import('../src/studio/storage.js');
 const articles=Array.from({length:12000},(_,i)=>({
  id:'a'+i,title:'Article '+i,parent:i?'a'+(i-1):null,entity:null,position:null,blocks:[]
 }));
 const blob=new Blob([new Uint8Array(6*MiB)],{type:'image/png'});
 articles[0].blocks=Array.from({length:510},(_,index)=>({id:'b'+index,type:'text',content:['Page content']}));
 articles[0].blocks.push({id:'gallery',type:'gallery',images:Array.from({length:9},(_,index)=>({id:'image'+index,alt:'Illustration',src:blob}))});
 const studio={...defaultEdits().studio,articles};
 validateEdits({...edits,studio});
 const rows=new Map();
 writeStudioRows(studio,undefined,(id,value)=>rows.set(id,value),id=>rows.delete(id));
 assert.equal(unpackStudioRows(rows).articles.length,12000);
 const next={...studio,articles:articles.map((article,index)=>index===0?{...article,title:'Renamed'}:article)};
 const writes=[];
 writeStudioRows(next,studio,(id,value)=>{writes.push(id);rows.set(id,value);},id=>rows.delete(id));
 assert.deepEqual(writes,['studio:article:a0']);
 const restored=unpackStudioRows(rows);
 assert.equal(restored.articles[0].title,'Renamed');
 assert.equal(restored.articles[0].blocks.at(-1).images[0].src.size,6*MiB);
 const cyclic={...studio,articles:[{...articles[0],parent:articles.at(-1).id},...articles.slice(1)]};
 assert.throws(()=>validateEdits({...edits,studio:cyclic}),/ancestor/);
});

test('0.1.83 archives hydrate an empty settlement layer before saving 0.1.85 changes',async()=>{
 const {zipSync,unzipSync}=await import('../src/vendor/fflate.js');
 const {archiveUsage}=await import('../src/projects/project-archive.js');
 const foundation=rasterFoundation(surface,'legacy-cache');
 const project=newProject({surface,foundation});
 const encoded=new TextEncoder(), decoded=new TextDecoder();
 const backup=await exportArchive({project,foundation,edits});
 const entries=unzipSync(new Uint8Array(await backup.arrayBuffer()));
 const manifest=JSON.parse(decoded.decode(entries['manifest.json']));
 const studio=JSON.parse(decoded.decode(entries['studio/world.json']));
 manifest.modules.studio=2;
 manifest.appVersion='0.1.83';
 for(const field of ['settlements','civilizations','territory','sourceMask'])delete studio[field];
 entries['manifest.json']=encoded.encode(JSON.stringify(manifest));
 entries['studio/world.json']=encoded.encode(JSON.stringify(studio));
 const migrated=await importArchive(new Blob([zipSync(entries)]));
 assert.deepEqual(migrated.edits.studio.settlements,[]);
 const id='wb-0b3b48ae-1fe5-47a8-812c-410774c57147';
 migrated.edits.studio.settlements=[
  {id,name:'Slate Harbor',population:0,position:[179.8,-43],capital:false,port:true},
  {id:'12',deleted:true,position:[-43,75]}
 ];
 migrated.edits.labels.push(['burg:'+id,[177.5,-41]]);
 const record={project:migrated.project,foundation,edits:migrated.edits};
 const current=await exportArchive(record);
 const restored=await importArchive(current);
 assert.deepEqual(restored.edits,migrated.edits);
 const contents=unzipSync(new Uint8Array(await current.arrayBuffer()));
 const size=Object.values(contents).reduce((sum,bytes)=>sum+bytes.byteLength,0);
 assert.equal(archiveUsage(record).total,size);
 const invalid=JSON.parse(decoded.decode(contents['studio/world.json']));
 delete invalid.settlements;
 contents['studio/world.json']=encoded.encode(JSON.stringify(invalid));
 await assert.rejects(importArchive(new Blob([zipSync(contents)])),/Invalid studio settlements/);
});

test('portable worlds reproduce every biological layer without storing rasters per species',async()=>{
 const source={...surface,width:3,data:Uint8Array.of(33,6,1,0,10,0,2,0,0,0,0,0),
  temperature:undefined,politics:undefined};
 const foundation=rasterFoundation(source,'legacy-cache');
 const project=newProject({surface:source,foundation});
 const saved=structuredClone(edits);
 const species=RESOURCES.filter(r=>r.kind==='wild');
 saved.generation.rules.ecosystem.guarantee=true;
 saved.generation.rules.ecosystem.species=Object.fromEntries(species.map(r=>[r.id,1]));
 const copy=await importArchive(await exportArchive({project,foundation,edits:saved}));
 for(const r of species){
  const before=generateField(source,r,128,64,null,saved.generation);
  const after=generateField(copy.surface,r,128,64,null,copy.edits.generation);
  assert.deepEqual(after,before,r.id);
 }
});
