import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildCellData} from '../src/world/cell-data.js';
import {ResolvedCells,applyTerritory,RESTORE} from '../src/world/territory.js';
import {politicalGeometry} from '../src/world/political-geometry.js';
import {rasterizeCellSlots,themePixels} from '../src/world/thematic-data.js';
import {WorldEntities} from '../src/world-entities.js';
import {SOURCE_SYSTEMS,validCivilizations,validTerritory} from '../src/world/civilization.js';
import {importArchive,exportArchive} from '../src/projects/project-archive.js';
import {defaultEdits,newProject,sourceFoundation} from '../src/projects/project-schema.js';
import {inspectorFixture} from './world-inspector-smoke.mjs';

const west='wb-43affca0-b964-4ee6-a838-e910908288fa';
const east='wb-10d7146f-bb13-477d-a416-88057cba9844';
const culture='wb-77dae520-f875-457e-a2b3-5f60c038b612';
const burg='wb-a6294eee-7a8a-4f87-bbfc-39a437359b4c';
function fixture(){
 const json=structuredClone(inspectorFixture);
 Object.assign(json.pack.cells[0],{c:[11],pop:8});
 Object.assign(json.pack.cells[1],{c:[10],pop:4});
 return json;
}
const build=()=>buildCellData(fixture(),([x,y])=>[x-180,90-y]);

test('sparse territory paints independent layers and restores sparse source IDs',()=>{
 const data=build();
 let edits=[];
 const cells=new ResolvedCells(data,edits,[]);
 edits=applyTerritory(edits,cells,'state',new Map([[0,west],[1,east]]));
 cells.update(edits,[]);
 assert.equal(cells.value(0,'culture'),1);
 assert.equal(cells.value(0,'religion'),1);
 const oldEast=cells.stats(east,10);
 assert.ok(oldEast.neighbours.has(west));
 edits=applyTerritory(edits,cells,'culture',new Map([[0,culture]]));
 cells.update(edits,[]);
 assert.equal(cells.stats(east,10),oldEast,'An unrelated cultural patch retains the neighbouring nation report');
 assert.ok(cells.stats(west,10).culture.has(culture));
 edits=applyTerritory(edits,cells,'population',new Map([[0,3]]));
 cells.update(edits,[]);
 assert.equal(cells.stats(west,10).rural,3*data.areas[0]*100);
 edits=applyTerritory(edits,cells,'state',new Map([[0,RESTORE]]));
 cells.update(edits,[]);
 assert.equal(cells.value(0,'state'),7);
 assert.ok(cells.stats(east,10).neighbours.has(7));
 assert.deepEqual(edits,[[10,{culture,population:3}],[11,{state:east}]]);
 assert.deepEqual([...data.columns.state],[7,81]);
 assert.ok(validTerritory(edits));
 assert.equal(validTerritory([[10,{nation:west}]]),false);
});

test('editable political boundaries and thematic pixels support authored IDs',()=>{
 const data=build(),raster=rasterizeCellSlots(data,72,36);
 const options={states:[west,east],masked:true,patches:[[0,west],[1,east]]};
 const politics=politicalGeometry(data,raster,options);
 assert.deepEqual(new Set(politics.ownership),new Set([0,1,2]));
 assert.ok(politics.boundaryOwners.some((owner,i)=>(owner===west&&politics.boundaryOwners[i+1]===east)||
  (owner===east&&politics.boundaryOwners[i+1]===west)));
 const pixels=themePixels(data,raster,{kind:'state',radius:10,colors:{[west]:'#ff0033'},selected:west,...options});
 assert.ok(pixels.some((color,i)=>i%4===0&&color===255));
});

test('political strokes retain land borders against unclaimed cells and omit coastal edges',()=>{
 const data=build(),raster=rasterizeCellSlots(data,72,36);
 const settings={states:[west],masked:true,patches:[[0,west]]};
 const land=politicalGeometry(data,raster,settings);
 assert.equal(land.coastalEdges.filter(flag=>flag===0).length,1);
 assert.ok(land.coastalEdges.includes(1));
 data.kinds[1]=2;
 const lake=politicalGeometry(data,raster,settings);
 assert.ok(lake.coastalEdges.every(Boolean));
 assert.deepEqual(lake.boundaries,land.boundaries);
});

test('authored civilizations calculate population, support unowned nations, and round-trip in an archive',async()=>{
 const source=fixture(),data=build();
 const surface={name:'Coast',source:'FMG full JSON',cellData:data};
 const edits=defaultEdits(),studio=edits.studio;
 studio.sourceMask=Object.keys(SOURCE_SYSTEMS);
 studio.civilizations=[
  {id:'state:'+west,name:'West Shore',shortName:'Shore',populationMode:'calculated',color:'#ac521c'},
  {id:'state:'+east,name:'Exiles',populationMode:'manual',population:42}
 ];
 studio.territory=[[10,{state:west,population:0}]];
 studio.settlements=[{id:burg,name:'Harbor',position:[-40,9],stateId:west,population:75,capital:true}];
 const directory=new WorldEntities(null);
 directory.update(surface,studio);
 assert.equal(directory.states.size,2);
 assert.equal(directory.burgs.size,1);
 assert.equal(directory.population(directory.get('state:'+west)),75);
 assert.equal(directory.population(directory.get('state:'+east)),42);
 assert.equal(directory.capital(directory.states.get(west)).id,burg);
 assert.equal(directory.geography.has(east),false);
 assert.equal(directory.cells.value(0,'culture'),0);
 assert.equal(directory.cells.population(1,6371),0);
 assert.ok(validCivilizations(studio.civilizations));
 const foundation=sourceFoundation([new File([JSON.stringify(source)],'original.json')],surface);
 const project=newProject({surface,foundation});
 const restored=await importArchive(await exportArchive({project,foundation,edits}));
 assert.deepEqual(restored.edits,edits);
 assert.deepEqual(JSON.parse(await restored.files[0].text()),source);
});

test('GeoJSON terrain scan conversion preserves polygon holes',async()=>{
 globalThis.self={};
 const output=[];
 globalThis.postMessage=message=>output.push(message);
 await import('../src/import-worker.js');
 const geometry={type:'Polygon',coordinates:[[[0,0],[5,0],[5,5],[0,5],[0,0]],[[1,1],[4,1],[4,4],[1,4],[1,1]]]};
 await self.onmessage({data:{files:[new File([JSON.stringify({type:'FeatureCollection',
  features:[{type:'Feature',geometry,properties:{id:2,type:'island',height:300}}]})],'cells.geojson')]}});
 const surface=output.at(-1).result.surface;
 const type=(lon,lat)=>surface.data[(Math.floor((90-lat)/180*surface.height)*surface.width+
  Math.floor((180+lon)/360*surface.width))*4+2];
 assert.equal(type(.5,.5),1);
 assert.equal(type(2.5,2.5),0);
 delete globalThis.self;
 delete globalThis.postMessage;
});

test('cancelling a brush pointer discards only the interrupted stroke',async()=>{
 const {TerritoryEditor}=await import('../src/world/territory-editor.js');
 const editor=Object.create(TerritoryEditor.prototype);
 editor.panel={hidden:false};
 editor.pointer=9;
 editor.draft=new Map([[4,'previous'],[5,'interrupted'],[10,'interrupted']]);
 editor.strokeRows=[5,10];
 let updates=0;
 editor.status=()=>updates++;
 editor.cancelPointer();
 assert.deepEqual([...editor.draft],[[4,'previous']]);
 assert.equal(editor.pointer,null);
 assert.equal(updates,1);
});

test('an uninhabited copy of a raster-only project hides its original political borders',async()=>{
 const {PoliticalLayer}=await import('../src/world/political-layer.js');
 let display;
 const layer=new PoliticalLayer(model=>{display=model;},()=>{},()=>{});
 const source={width:1,height:1,politics:{ownership:Uint16Array.of(1),boundaries:Float32Array.of(0,0,1,1)}};
 layer.reset(source);
 layer.update({states:new Map(),cells:new ResolvedCells(null,[],['state'])});
 assert.equal(display.ownership.length,0);
 assert.equal(display.boundaries.length,0);
 assert.equal(source.politics.ownership[0],1);
});
