// Inventory quantities are whole units, held by individual settlements.
export const goods=Object.freeze({food:'Food',timber:'Timber',stone:'Stone',tools:'Tools'});
export const dawn=Object.freeze({
 population:240, workforceFraction:.6, inventory:Object.freeze({food:480,timber:80,stone:40,tools:20}),
 maxCells:7, areaKm2:2500, millisecondsPerDay:1000
});
