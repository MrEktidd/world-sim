import {registry} from '../resources/registry.js';
// Settlement inventory IDs reference goods in the resource catalogue.
export const goods=Object.freeze(Object.fromEntries(
 [...registry.definitions.values()].filter(r=>['harvest','domestic','processed','manufactured'].includes(r.kind)||r.id==='timber')
  .map(r=>[r.id,r.name])));
export const dawn=Object.freeze({
 population:240, workforceFraction:.6, inventory:Object.freeze({food:480,timber:80,stone:40,tools:20}),
 maxCells:7, areaKm2:2500, millisecondsPerDay:1000
});
