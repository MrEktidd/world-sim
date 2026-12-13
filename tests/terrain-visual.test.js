import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainGLSL} from '../src/terrain-shader.js';
import {fragment} from '../src/shader.js';
test('mountain relief is independent of cellular vegetation features',()=>{
 const shape=terrainGLSL.slice(terrainGLSL.indexOf('ReliefShape shapeAt('),terrainGLSL.indexOf('struct Ground'));
 assert.ok(shape.includes('reliefFromAtlas('));
 assert.ok(!shape.includes('featureBand('));
 assert.ok(!shape.includes('featureVolume'));
});
test('sample land and shoreline depth in every mode sample identical coordinates',()=>{
 assert.ok(fragment.includes('Material mat=material(coastUV)'));
 assert.ok(fragment.includes('shoreUnits(coastUV)'));
 assert.ok(fragment.includes('vec2 coastUV=naturalShoreUV(wn,t,fp,sourceShore);'));
});

test('bedrock and snow have no periodic height or world-position color waves',()=>{
 const ground=terrainGLSL.slice(terrainGLSL.indexOf('// Bedrock follows'),terrainGLSL.indexOf('return Ground('));
 assert.ok(!/\bsin\s*\(/.test(ground));
});
