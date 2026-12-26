import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {registry,isPlayerResource} from '../src/resources/registry.js';
import {geographicDefinitions} from '../src/definitions/geographic.js';
import {pixelItemIconIds,naturalItemIconAliases} from '../src/definitions/item-art.js';
import {resolveItemIcon} from '../src/game-ui/content-icons.js';
import {OFFLINE_FILES} from '../offline-files.js';

const root=new URL('../',import.meta.url);
const pathFor=id=>'./assets/icons/items/'+id+'.png';
const offline=new Set(OFFLINE_FILES.map(path=>new URL(path,root).href));
const current=[...registry.definitions.values()].filter(good=>isPlayerResource(good.id));
const inventory=current.filter(good=>good.components.storage);
const natural=current.filter(good=>!good.components.storage);
function checkImage(good){
 const {src}=resolveItemIcon(good);
 assert.ok(src&&existsSync(fileURLToPath(src)),good.id+' artwork exists');
 assert.ok(offline.has(src),good.id+' artwork offline');
 const png=readFileSync(fileURLToPath(src));
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a',good.id+' PNG');
 assert.equal(png.readUInt32BE(16),32,good.id+' width');
 assert.equal(png.readUInt32BE(20),32,good.id+' height');
 return src;
}
test('every current inventory good has its own 32×32 pixel image and offline entry',()=>{
 const urls=inventory.map(checkImage);
 assert.equal(new Set(urls).size,inventory.length,'no shared inventory artwork across distinct goods');
 const ids=new Set(pixelItemIconIds);
 assert.equal(ids.size,pixelItemIconIds.length);
 for(const id of ids){
  assert.ok(isPlayerResource(id),id+' a current catalogue id');
  const png=readFileSync(new URL(pathFor(id),root));
  assert.equal(png[25],6,id+' authored asset is RGBA');
  assert.ok(offline.has(new URL(pathFor(id),root).href),id+' authored asset offline');
 }
 const authoredFiles=readdirSync(new URL('../assets/icons/items/',import.meta.url)).filter(file=>file.endsWith('.png')).map(file=>file.slice(0,-4));
 assert.deepEqual(authoredFiles.sort(),[...ids].sort());
 assert.match(resolveItemIcon({id:'stone',group:'Materials'}).src,/01-materials\/stone\.png$/);
 assert.match(resolveItemIcon({id:'tunics',group:'Equipment'}).src,/items\/tunics\.png$/);
 assert.match(resolveItemIcon({id:'hafted-stone-axe',iconFile:'hafted-axe.svg'}).src,/items\/hafted-stone-axe\.png$/);
 assert.equal(resolveItemIcon({id:'missing',group:'Food'}).src,null,'future unknown goods retain fallback');
});
test('natural icons share purposeful subject aliases only; trees and wildlife have distinct artwork',()=>{
 const used=new Set(inventory.map(good=>resolveItemIcon(good).src));
 const distinct=new Set();
 for(const good of natural){
  const src=checkImage(good);
  if(Object.hasOwn(naturalItemIconAliases,good.id)){
   const match=registry.definitions.get(naturalItemIconAliases[good.id]);
   assert.ok(match?.components.storage,good.id+' matches actual commodity');
   assert.equal(src,resolveItemIcon(match).src,good.id+' shares exact same subject');
  }else{
   assert.ok(!used.has(src),good.id+' living source differs from harvested good');
   assert.ok(!distinct.has(src),good.id+' unique living-source icon');
   distinct.add(src);
  }
 }
 assert.equal(Object.keys(naturalItemIconAliases).length+distinct.size,natural.length);
});
test('every place has a dedicated offline SVG, retaining original map attribution',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../assets/icons/map-nodes/manifest.json',import.meta.url),'utf8')).icons;
 const seen=new Set();
 for(const place of geographicDefinitions.values()){
  const entry=manifest[place.id];
  assert.ok(entry?.file,place.id+' map icon mapped');
  assert.ok(!seen.has(entry.file),place.id+' distinct map icon');
  seen.add(entry.file);
  const url=new URL('./assets/icons/map-nodes/'+entry.file,root);
  assert.ok(existsSync(url)&&offline.has(url.href),place.id+' map icon offline');
  assert.match(readFileSync(url,'utf8'),/<svg\b/);
 }
 for(const entry of Object.values(manifest)){
  assert.ok(entry.author&&entry.title);
  assert.ok(entry.source||entry.license==='project-original','attribution or original art');
 }
 assert.ok(manifest.capital.source);
});
