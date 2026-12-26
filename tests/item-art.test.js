import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {goods} from '../src/resources/goods.js';
import {pixelItemIconIds} from '../src/definitions/item-art.js';
import {resolveItemIcon} from '../src/game-ui/content-icons.js';
import {OFFLINE_FILES} from '../offline-files.js';

test('each current Food and Seafood good has its own native 32×32 PNG and offline entry',()=>{
 const foods=goods.filter(good=>['Food','Seafood'].includes(good.group)&&!good.tags?.includes('retired-inventory-alias'));
 const ids=new Set(pixelItemIconIds);
 assert.equal(ids.size,pixelItemIconIds.length);
 for(const good of foods){
  assert.ok(ids.has(good.id),good.id);
  const path='./assets/icons/items/'+good.id+'.png';
  const {src}=resolveItemIcon(good);
  assert.equal(src,new URL(path,new URL('../',import.meta.url)).href);
  assert.ok(OFFLINE_FILES.includes(path),good.id+' offline');
  const png=readFileSync(fileURLToPath(src));
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),32,good.id+' width');
  assert.equal(png.readUInt32BE(20),32,good.id+' height');
  assert.equal(png[25],6,good.id+' RGBA color type');
 }
 assert.equal(new Set(foods.map(good=>resolveItemIcon(good).src)).size,foods.length);
 const authoredFiles=readdirSync(new URL('../assets/icons/items/',import.meta.url)).filter(file=>file.endsWith('.png')).map(file=>file.slice(0,-4));
 assert.deepEqual(authoredFiles.sort(),[...ids].sort());
 assert.equal(resolveItemIcon({id:'missing',group:'Food'}).src,null);
 assert.match(resolveItemIcon({id:'stone',group:'Materials'}).src,/01-materials\/stone\.png$/);
 assert.match(resolveItemIcon({id:'tunics',group:'Equipment'}).src,/industry\/tunics\.svg$/);
 assert.match(resolveItemIcon({id:'hafted-stone-axe',iconFile:'hafted-axe.svg'}).src,/equipment\/hafted-axe\.svg$/);
});
