export const smooth = x => x * x * (3 - 2 * x);
export const mix = (a, b, t) => a + (b - a) * t;

export function seedHash(seed) {
 let hash = 2166136261;
 for (const character of seed) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
 return hash;
}

export function randomSource(state) {
 return () => {
  state = state + 0x6d2b79f5 | 0;
  let value = Math.imul(state ^ state >>> 15, state | 1);
  value ^= value + Math.imul(value ^ value >>> 7, value | 61);
  return ((value ^ value >>> 14) >>> 0) / 4294967296;
 };
}

export function lattice(x, y, z, seed) {
 let hash = seed ^ Math.imul(x, 0x165667b1) ^ Math.imul(y, 0x27d4eb2f) ^ Math.imul(z, 0x85ebca77);
 hash = Math.imul(hash ^ hash >>> 15, 0x2c1b3c6d);
 return ((hash ^ hash >>> 12) >>> 0) / 4294967295;
}

// Sample in 3D so bands and patch texture agree across the dateline and poles.
export function noise(x, y, z, scale, seed) {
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

export function vector(lon, lat) {
 const horizontal = Math.cos(lat);
 return [Math.sin(lon) * horizontal, Math.sin(lat), Math.cos(lon) * horizontal];
}
