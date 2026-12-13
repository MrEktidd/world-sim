import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCellData} from '../src/world/cell-data.js';
import {generateLakes,buildHydrology} from '../src/world/hydrology-generation.js';
import {defaultHydrology,lakeAt,lakeDistance,landArea,landFraction,visitLakeArea} from '../src/world/hydrology.js';
import {buildLakeAtlas,LAKE_ATLAS_HEADER} from '../src/world/lake-atlas.js';
import {sample} from '../src/geo.js';
import {foundation,claim,settlementPosition} from '../src/simulation/foundation.js';
import {command,restore,totals} from '../src/simulation/engine.js';
import {territoryWeights} from '../src/nation-resource-report.js';
import {defaultEdits,newProject,sourceFoundation} from '../src/projects/project-schema.js';
import {exportArchive,importArchive} from '../src/projects/project-archive.js';

const polygon=(id,left,right,type,neighbors)=>({
 type:'Feature',properties:{id,type,neighbors},
 geometry:{type:'Polygon',coordinates:[[[left,-25],[right,-25],[right,25],[left,25],[left,-25]]]}
});
function worldSurface(){
 const width=720,height=360,data=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const lon=(x+.5)/width*360-180,lat=90-(y+.5)/height*180;
  const covered=Math.abs(lat)<25&&lon>-60&&lon<55;
  const imported=covered&&lon>45;
  data.set([covered?42+Math.round(6*Math.sin(lon/6)*Math.cos(lat/4)):0,6,imported?2:Number(covered),0],4*(y*width+x));
 }
 return {name:'Wet valley',source:'Cells GeoJSON',planet:{seed:'valley'},data,width,height,
  cellData:buildCellData({features:[
   polygon(7,-60,0,'land',[13]),polygon(13,0,45,'land',[7,17]),polygon(17,45,55,'lake',[13])
  ]})};
}

test('the seeded lake catalog favors mapped land and keeps imported lakes untouched',async()=>{
 const surface=worldSurface(),settings={...defaultHydrology,size:'large',seed:'test'};
 const first=await generateLakes(surface,6371,settings);
 assert.ok(first.length>10);
 assert.deepEqual(first,await generateLakes(surface,6371,settings));
 assert.notDeepEqual(first,await generateLakes(surface,6371,{...settings,seed:'second'}));
 assert.deepEqual(await generateLakes(surface,6371,{...settings,enabled:false}),[]);
 const fewer=await generateLakes(surface,6371,{...settings,abundance:10});
 assert.ok(fewer.length<first.length);
 const ponds=await generateLakes(surface,6371,{...settings,size:'ponds'});
 assert.ok(ponds.length>0&&ponds.every(l=>l.major<=.55));
 const {hydrology,lakeArea}=buildHydrology(surface.cellData,first);
 assert.ok(!lakeArea.has(2),'imported lake cells do not get generated water');
 assert.equal(sample({...surface,hydrology},50,0).type,2);
 assert.equal(sample({...surface,hydrology},first[0].lon,first[0].lat).type,2);
 assert.equal(buildLakeAtlas(hydrology).data[0],LAKE_ATLAS_HEADER);
});

test('mixed cells retain land area, prevent underwater founding and survive campaign replay',()=>{
 const surface=worldSurface();
 const lake={lon:-30,lat:0,major:3,minor:2,angle:.6,phase:1.2,level:.31,origin:'spillway'};
 const {hydrology,lakeArea}=buildHydrology(surface.cellData,[lake]);
 assert.equal(lakeAt(hydrology,-30,0),lake);
 assert.equal(lakeAt(hydrology,-35,0),null);
 // Directions of the same normalized radius straddle the irregular contour.
 const edge=theta=>lakeDistance({...lake,lon:0,angle:0},3*Math.cos(theta),2*Math.sin(theta));
 const rim=Array.from({length:24},(_,i)=>edge(i*Math.PI/12));
 assert.ok(Math.min(...rim)<0&&Math.max(...rim)>0);
 let area=0;
 visitLakeArea(lake,(_lon,_lat,share)=>area+=share);
 assert.ok(Math.abs(lakeArea.get(0)-area)<1e-12);
 const data={...surface.cellData,lakeArea};
 assert.ok(landFraction(data,0)>0&&landFraction(data,0)<1);
 assert.equal(landFraction(data,2),0);
 const world=foundation(data,40,hydrology);
 const site=settlementPosition(world.cells,7);
 assert.equal(lakeAt(hydrology,...site),null);
 assert.notDeepEqual(site,[-30,0]);
 const initial=command(null,{type:'initialize',id:'lakes',seed:35},world);
 const state=command(initial,{type:'found',nation:'Banks',capital:'Port',color:'#806941',cell:7},world);
 const claimArea=claim(world,7,initial.rules,initial.owners).area;
 assert.equal(totals(state,world).area,claimArea);
 assert.ok(claimArea<(surface.cellData.areas[0]+surface.cellData.areas[1])*40**2);
 assert.ok(landArea(data,0)<surface.cellData.areas[0]);
 assert.deepEqual(restore(state,world),state);
 const territory={...surface,ownership:new Uint16Array(surface.width*surface.height).fill(1)};
 assert.ok(territoryWeights({...territory,hydrology},1,72,36).land<territoryWeights(territory,1,72,36).land);
});

test('lake footprints wrap the dateline and portable saves retain the catalog',async()=>{
 const lake={lon:179.4,lat:2,major:2,minor:1.1,angle:0,phase:.5,level:.2,origin:'basin'};
 const surface=worldSurface();
 const catalog={...defaultHydrology,features:[lake]};
 const hydrology=buildHydrology(surface.cellData,catalog.features).hydrology;
 assert.equal(lakeAt(hydrology,-179.8,2),lake);
 const source=new File(['{}'],'cells.geojson');
 const foundation=sourceFoundation([source],surface);
 const project=newProject({surface,foundation});
 const edits=defaultEdits();
 edits.planet.hydrology=catalog;
 const {edits:roundTrip}=await importArchive(await exportArchive({project,foundation,edits}));
 assert.deepEqual(roundTrip.planet.hydrology,catalog);
 edits.planet.hydrology.features[0].minor=0;
 await assert.rejects(exportArchive({project,foundation,edits}),/lake catalog/);
});
