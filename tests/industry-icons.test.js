import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolveItemIcon} from '../src/game-ui/content-icons.js';
import {industrialGoods} from '../src/definitions/industry.js';
import {OFFLINE_FILES} from '../offline-files.js';

test('industry goods have distinct meaningful inventory assets available offline',()=>{
 for(const good of industrialGoods){
  const {src}=resolveItemIcon(good);
  assert.ok(src&&existsSync(fileURLToPath(src)),good.id);
  assert.ok(OFFLINE_FILES.some(path=>new URL(path,new URL('../',import.meta.url)).href===src),good.id+' offline');
 }
 const urls=industrialGoods.map(good=>resolveItemIcon(good).src);
 assert.equal(new Set(urls).size,urls.length);
});
