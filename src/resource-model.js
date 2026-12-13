import {sample, toUV} from './geo.js';
import {DAMIA_PLANET, validRadius} from './planet-model.js';
import {buildOceanShelfField} from './render-fields.js?v=0.1.77-r4';
import {rulesFor} from './resource-rules.js';

export const GOODS_VERSION = 1, W = 1024, H = 512;
export const RESOURCES = [
 ['copper', 'Copper', '#ed915b', 'Metals', 'belt', 54, 310],
 ['iron', 'Iron', '#db7464', 'Metals', 'shield', 76, 390],
 ['gold', 'Gold', '#f5cb5e', 'Metals', 'belt', 38, 205],
 ['silver', 'Silver', '#cdddf5', 'Metals', 'belt', 44, 225],
 ['tin', 'Tin', '#9cbbd7', 'Metals', 'granite', 44, 250],
 ['platinum', 'Platinum', '#baabf4', 'Metals', 'shield', 26, 200],
 ['nickel', 'Nickel', '#a3cca3', 'Metals', 'shield', 52, 275],
 ['zinc', 'Zinc', '#a6c7df', 'Metals', 'belt', 52, 260],
 ['lead', 'Lead', '#aa9dc6', 'Metals', 'belt', 46, 255],
 ['bauxite', 'Bauxite', '#e89470', 'Metals', 'weathered', 48, 315],
 ['diamonds', 'Diamonds', '#9eeaff', 'Gemstones', 'shield', 25, 155],
 ['emeralds', 'Emeralds', '#4ddb9c', 'Gemstones', 'granite', 27, 175],
 ['rubies', 'Rubies', '#fa6484', 'Gemstones', 'belt', 27, 155],
 ['sapphires', 'Sapphires', '#7d99ff', 'Gemstones', 'volcanic', 29, 175],
 ['amethyst', 'Amethyst', '#ca93f3', 'Gemstones', 'volcanic', 35, 190],
 ['opal', 'Opal', '#a3e6dc', 'Gemstones', 'basin', 32, 180],
 ['coal', 'Coal', '#c1976d', 'Fuels', 'basin', 55, 350],
 ['oil', 'Oil', '#c7a575', 'Fuels', 'basin', 43, 370],
 ['natural-gas', 'Natural gas', '#80d8e5', 'Fuels', 'basin', 46, 330],
 ['salt', 'Salt', '#efdebc', 'Stone and soil', 'salt', 58, 310],
 ['limestone', 'Limestone', '#c8c4a9', 'Stone and soil', 'basin', 80, 405],
 ['clay', 'Clay', '#e2a078', 'Stone and soil', 'clay'],
 ['gypsum', 'Gypsum', '#ead2ab', 'Stone and soil', 'salt', 46, 250],
 ['phosphate', 'Phosphate', '#d7bc9c', 'Stone and soil', 'basin', 45, 270],
 ['obsidian', 'Obsidian', '#a399c6', 'Stone and soil', 'volcanic', 36, 205],
 ['timber', 'Timber', '#74d894', 'Living resources', 'forest'],
 ['fish', 'Fish', '#5bc8ed', 'Living resources', 'water']
].map(([id, name, color, group, province, count, radiusKm]) => ({id, name, color, group, province, count, radiusKm}));

export function importGoods(j,position){
 const p=j.pack,defs=p.goods??j.settings?.options?.map?.goods??j.settings?.options?.goods;
 if(!Array.isArray(defs)&&!p.cells.some(c=>Object.hasOwn(c,'good')))return null;
 const goods=(Array.isArray(defs)?defs:[]).filter(g=>g?.i!=null&&String(g.i)!=='0');
 const known=new Set(goods.map(g=>String(g.i))),deposits=[];
 for(const [index,c] of p.cells.entries()){
  const id=c.good;if(id==null||String(id)==='0'||id==='')continue;
  if(!known.has(String(id))){goods.push({i:id,name:'Unknown good '+id});known.add(String(id));}
  if(!Array.isArray(c.p)||c.p.length!==2||!c.p.every(Number.isFinite))continue;
  const point=position(c.p);if(!point.every(Number.isFinite))continue;
  deposits.push({cellId:c.i??index,goodId:id,position:point});
 }
 return {version:GOODS_VERSION,goods,deposits};
}

const radians = Math.PI / 180;
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const smooth = x => x * x * (3 - 2 * x);
const mix = (a, b, t) => a + (b - a) * t;

function seedHash(seed) {
 let hash = 2166136261;
 for (const character of seed) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
 return hash;
}

function randomSource(state) {
 return () => {
  state = state + 0x6d2b79f5 | 0;
  let value = Math.imul(state ^ state >>> 15, state | 1);
  value ^= value + Math.imul(value ^ value >>> 7, value | 61);
  return ((value ^ value >>> 14) >>> 0) / 4294967296;
 };
}

function lattice(x, y, z, seed) {
 let hash = seed ^ Math.imul(x, 0x165667b1) ^ Math.imul(y, 0x27d4eb2f) ^ Math.imul(z, 0x85ebca77);
 hash = Math.imul(hash ^ hash >>> 15, 0x2c1b3c6d);
 return ((hash ^ hash >>> 12) >>> 0) / 4294967295;
}

// Sample in 3D so bands and patch texture agree across the dateline and poles.
function noise(x, y, z, scale, seed) {
 x *= scale;
 y *= scale;
 z *= scale;
 const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
 const a = smooth(x - ix), b = smooth(y - iy), c = smooth(z - iz);
 const plane = layer => mix(
  mix(lattice(ix, iy, layer, seed), lattice(ix + 1, iy, layer, seed), a),
  mix(lattice(ix, iy + 1, layer, seed), lattice(ix + 1, iy + 1, layer, seed), a), b);
 return mix(plane(iz), plane(iz + 1), c);
}

function vector(lon, lat) {
 const horizontal = Math.cos(lat);
 return [Math.sin(lon) * horizontal, Math.sin(lat), Math.cos(lon) * horizontal];
}

function rockSuitability(cell, province, lat) {
 if (cell.type !== 1) return 0;
 const height = clamp((cell.height - 20) / 64);
 switch (province) {
  case 'belt': return .18 + .82 * Math.sqrt(height);
  case 'granite': return .20 + .80 * height;
  case 'shield': return .52 + .38 * height;
  case 'basin': return .14 + .86 * (1 - height) ** 2;
  case 'volcanic': return .12 + .88 * height ** .8;
  case 'weathered': return Math.abs(lat) < .65 && [3, 5, 7, 8].includes(cell.biome) ? .85 - .48 * height : .04;
  case 'salt': return [1, 2, 12].includes(cell.biome) ? .95 - .5 * height : .10 * (1 - height);
  default: return 0;
 }
}

function depositPatches(surface, resource, radius, seed, rules) {
 const layoutSeed = rules.layout ? seed+'|layout-'+rules.layout : seed;
 const random = randomSource(seedHash(layoutSeed + '|deposit-v2|' + resource.id));
 const geology = seedHash(seed + '|province-v2|' + resource.province);
 const patches = [];
 const count = Math.max(1,Math.round(resource.count*rules.frequency/100));
 for (let index = 0; index < count; index++) {
  let best = null;
  for (let attempt = 0; attempt < 32; attempt++) {
   const lon = (random() * 2 - 1) * Math.PI, lat = Math.asin(random() * 2 - 1);
   const cell = sample(surface, lon / radians, lat / radians);
   const suitability = rockSuitability(cell, resource.province, lat);
   if (!suitability) continue;
   const center = vector(lon, lat);
   // Families share favorable regions. Deposit centers, proportions and boundaries are independent.
   const province = noise(...center, radius / 1100, geology);
   const score = suitability * (.20 + .80 * province ** 1.7) * (.42 + .58 * random());
   if (!best || score > best.score) best = {lon, lat, center, score};
  }
  if (!best) continue;
  const {lon, lat, center} = best;
  const heading = random() * 2 * Math.PI;
  const e = [Math.cos(lon), 0, -Math.sin(lon)];
  const n = [-Math.sin(lon) * Math.sin(lat), Math.cos(lat), -Math.cos(lon) * Math.sin(lat)];
  const axis = e.map((v, i) => v * Math.cos(heading) + n[i] * Math.sin(heading));
  const cross = e.map((v, i) => -v * Math.sin(heading) + n[i] * Math.cos(heading));
  const base = resource.radiusKm * (.64 + .65 * random()) / radius;
  // Cap growth on tiny bodies while preserving the original size at 100%.
  const major = Math.min(Math.max(.35,base),base*rules.size/100);
  patches.push({lon, lat, center, axis, cross, major, minor: major * (.42 + .48 * random()),
   strength: .55 + .43 * random(), phase: random() * 2 * Math.PI});
 }
 return patches;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Precompute eligible raster samples once per resource. A small planet can
// make a deposit cover most of the atlas; iterating every ocean texel for
// every deposit made national resource reports exceptionally expensive.
function paintDeposits(data, surface, resource, radius, seed, width, height, rules, mask) {
 const step = 2 * Math.PI / width;
 const patches=depositPatches(surface,resource,radius,seed,rules);
 if(!patches.length)return;
 const lons=Float64Array.from({length:width},(_,x)=>(x+.5)*step-Math.PI);
 const sinLon=lons.map(Math.sin),cosLon=lons.map(Math.cos);
 const rows=[];
 const suitability=new Float64Array(width*height);
 for(let y=0;y<height;y++){
  const lat=Math.PI/2-(y+.5)*Math.PI/height;
  const eligible=[];
  for(let x=0;x<width;x++){
   const i=y*width+x;
   if(mask&&!mask[i])continue;
   const value=rockSuitability(sample(surface,lons[x]/radians,lat/radians),resource.province,lat);
   if(!value)continue;
   suitability[i]=value;
   eligible.push(x);
  }
  rows.push({eligible,sin:Math.sin(lat),cos:Math.cos(lat)});
 }
 for (const patch of patches) {
  const reach = patch.major * 1.22;
  const north = Math.max(0, Math.floor((Math.PI / 2 - patch.lat - reach) * height / Math.PI));
  const south = Math.min(height - 1, Math.floor((Math.PI / 2 - patch.lat + reach) * height / Math.PI));
  const fullLongitude = Math.abs(patch.lat) + reach >= Math.PI / 2;
  const center = (patch.lon + Math.PI) / step;
  const span = fullLongitude ? 0 : Math.asin(Math.sin(reach) / Math.cos(patch.lat)) / step;
  const west = fullLongitude ? 0 : Math.floor(center - span);
  const east = fullLongitude ? width - 1 : Math.floor(center + span);
  const threshold=Math.cos(reach);
  const [cx,cy,cz]=patch.center,[ax,ay,az]=patch.axis,[bx,by,bz]=patch.cross;
  for (let y = north; y <= south; y++) {
   const {eligible,sin,cos}=rows[y];
   if(!eligible.length)continue;
   const offset=y*width;
   const paint=x=>{
    const index=offset+x,rock=suitability[index];
    if(!rock)return;
    const dx=sinLon[x]*cos,dz=cosLon[x]*cos;
    if(dx*cx+sin*cy+dz*cz<threshold)return;
    const a=(dx*ax+sin*ay+dz*az)/patch.major;
    const b=(dx*bx+sin*by+dz*bz)/patch.minor;
    const ripple=1+.14*Math.sin(6*a+4*b+patch.phase)+.07*Math.cos(8*b-3*a+patch.phase);
    const distance=(a*a+b*b)/(ripple*ripple);
    if(distance>=1)return;
    const value=(1-distance)**1.6*patch.strength*(.50+.50*Math.sqrt(rock));
    data[index]=Math.max(data[index],Math.round(value*255));
   };
   // Use the cheaper of walking the bounding interval or eligible samples.
   if(east-west+1<eligible.length){
    for(let col=west;col<=east;col++)paint((col+width)%width);
   }else{
    for(const x of eligible){
     const col=x<west?x+width:x>east?x-width:x;
     if(col>=west&&col<=east)paint(x);
    }
   }
  }
 }
}

function linearSample({width,height,data},u,v){
 const x=u*width-.5,y=v*height-.5;
 const col=Math.floor(x),row=Math.floor(y);
 const left=(col+width)%width,right=(col+1)%width;
 const top=clamp(row,0,height-1)*width,bottom=clamp(row+1,0,height-1)*width;
 return mix(mix(data[top+left],data[top+right],x-col),mix(data[bottom+left],data[bottom+right],x-col),y-row);
}

function shoreProximity(coast, surface, u, v, radius, interpolate) {
 if (!coast) return 0;
 const x = Math.min(coast.width - 1, Math.floor(u * coast.width));
 const y = Math.min(coast.height - 1, Math.floor(v * coast.height));
 const distance = interpolate ? linearSample(coast,u,v) : coast.data[y * coast.width + x];
 const texels = Math.abs(distance / 255 * 2 - 1) * 32;
 // The terrain coast field is cylindrical. Treat it as a shelf/lowland proxy.
 const km = texels * (2 * Math.PI * radius / surface.width);
 return 1 - smooth(clamp(km / 210));
}

const forestPotential = [0, 0, 0, .21, .24, .78, .92, 1, .97, .79, .065, 0, .44];

function habitatValue(cell, province, lat, patch, coastalInfluence) {
 if (province === 'water') {
  if (cell.type === 1) return 0;
  const temperate = .58 + .42 * Math.sin(2 * Math.abs(lat) + .4);
  if (cell.type === 2) return .20 + .62 * patch * temperate;
  return .075 + .25 * patch ** 1.7 * temperate + .65 * coastalInfluence * (.30 + .70 * patch) * temperate;
 }
 if (cell.type !== 1 || cell.biome === 11) return 0;
 const lowland = 1 - clamp((cell.height - 24) / 56);
 if (province === 'forest') {
  const vegetation = forestPotential[cell.biome] ?? 0;
  const stands = smooth(clamp((patch - .19) / .72));
  return vegetation * (.15 + .83 * stands) * (.53 + .47 * lowland);
 }
 const sediment = Math.max(cell.river / 255, cell.biome === 12 ? .88 : 0, coastalInfluence * .52);
 return (.09 + .47 * lowland * patch ** 1.25 + .44 * sediment * (.4 + .6 * patch)) *
  ([1, 2, 10].includes(cell.biome) ? .66 : 1);
}

function habitatAt(surface, u, v, province, lat, patch, shore) {
 const {width, height, data} = surface;
 const x = u * width - .5, y = v * height - .5;
 const col = Math.floor(x), row = Math.floor(y);
 const a = x - col, b = y - row;
 const water = province === 'water';
 let result = 0, total = 0;
 for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
  const index = (clamp(row + dy, 0, height - 1) * width + (col + dx + width) % width) * 4;
  const cell = {height: data[index], biome: data[index + 1], type: data[index + 2], river: data[index + 3]};
  if ((cell.type === 1) === water) continue;
  const weight = (dx ? a : 1 - a) * (dy ? b : 1 - b);
  result += habitatValue(cell, province, lat, patch, shore) * weight;
  total += weight;
 }
 return total ? result / total : 0;
}

function paintHabitat(data, surface, resource, radius, seed, width, height, coast, rules, mask) {
 const layoutSeed = rules.layout ? seed+'|layout-'+rules.layout : seed;
 const salt = seedHash(layoutSeed + '|habitat-v2|' + resource.id);
 const scale = radius/(rules.size/100);
 const frequency = 100/rules.frequency;
 const water=resource.province==='water';
 const shelf=water?buildOceanShelfField(surface):null;
 for (let y = 0; y < height; y++) {
  const v = (y + .5) / height, lat = (.5 - v) * Math.PI;
  for (let x = 0; x < width; x++) {
   if(mask&&!mask[y*width+x])continue;
   const u = (x + .5) / width, lon = (u * 2 - 1) * Math.PI;
   const cell = sample(surface, lon / radians, lat / radians);
   if ((cell.type === 1) === water) continue;
   const p = vector(lon, lat);
   const variation = .63 * noise(...p, scale / 390, salt) + .27 * noise(...p, scale / 145, salt + 1) +
    .10 * noise(...p, scale / 68, salt + 2);
   const patch = frequency===1 ? variation : variation**frequency;
   const shore = resource.province === 'forest' ? 0 : shoreProximity(coast, surface, u, v, radius, water);
   const coastalInfluence=shelf?Math.max(shore,.66*linearSample(shelf,u,v)):shore;
   data[y * width + x] = Math.round(255 * clamp(habitatAt(surface, u, v, resource.province, lat, patch, coastalInfluence)));
  }
 }
}

export function generateField(surface, resource, width = W, height = H, coast, generation, mask) {
 const rules = rulesFor(generation,resource.id);
 const data = new Uint8Array(width * height);
 if (!rules.richness) return data;
 const planet = surface.planet ?? (surface.source === 'Built-in overview' ? DAMIA_PLANET : null);
 const radius = validRadius(planet?.radiusKm) ? planet.radiusKm : 6371;
 const seed = String(planet?.seed || planet?.id || surface.name || 'world');
 if (resource.count) paintDeposits(data, surface, resource, radius, seed, width, height, rules,mask);
 else paintHabitat(data, surface, resource, radius, seed, width, height, coast, rules,mask);
 if (rules.richness !== 100) {
  const richness = rules.richness/100;
  for (let i=0;i<data.length;i++)data[i]=Math.min(255,Math.round(data[i]*richness));
 }
 return data;
}

export function fieldAt(field, lon, lat, width = W, height = H) {
 const [u, v] = toUV(lon, lat);
 return field[Math.min(height - 1, Math.floor(v * height)) * width + Math.min(width - 1, Math.floor(u * width))] / 255;
}

export function compositeFields(entries, width = W, height = H) {
 const out = new Uint8Array(width * height * 4);
 const colors = entries.map(({resource, field}) => ({field, rgb: [1, 3, 5].map(i => parseInt(resource.color.slice(i, i + 2), 16))}));
 if (!colors.length) return out;
 for (let i = 0; i < width * height; i++) {
  let sum = 0, r = 0, g = 0, b = 0, peak = 0;
  for (const color of colors) {
   const value = color.field[i] / 255;
   if (!value) continue;
   const weight = value ** 1.35;
   sum += weight;
   peak = Math.max(peak, value);
   r += color.rgb[0] * weight;
   g += color.rgb[1] * weight;
   b += color.rgb[2] * weight;
  }
  if (!sum) continue;
  // Premultiply before upload so bilinear filtering keeps the color at soft edges.
  const alpha = .76 * peak ** .88;
  const o = i * 4, weight = alpha / sum;
  out[o] = Math.round(r * weight);
  out[o + 1] = Math.round(g * weight);
  out[o + 2] = Math.round(b * weight);
  out[o + 3] = Math.round(255 * alpha);
 }
 return out;
}
