import {registry} from '../resources/registry.js';
// Settlement inventory IDs reference goods in the resource catalogue.
export const goods=Object.freeze(Object.fromEntries(
 [...registry.definitions.values()].filter(r=>['harvest','domestic','processed','manufactured'].includes(r.kind)||r.id==='timber')
  .map(r=>[r.id,r.name])));
export const dawn=Object.freeze({
 maxCells:7, areaKm2:2500, millisecondsPerDay:1000
});
