export const mapLayers=['clouds','atmosphere','sunlight','grid','rivers','cell-boundaries',
 'layer-logistics-journeys','living-towns','living-sites','living-roads','living-motion','geographic-buildings','geographic-worksites','geographic-settlements','politics-borders','politics-labels',
 'politics-colors','layer-routes','layer-markers','layer-zones'];
export const defaultMapView=()=>({mode:0,layers:{},overlayOpacity:100});
const validIds=ids=>Array.isArray(ids)&&ids.length<=256&&new Set(ids).size===ids.length&&
 ids.every(id=>typeof id==='string'&&/^[a-z0-9-]{1,64}$/.test(id));
export function validMapView(view){
 return view&&Number.isInteger(view.mode)&&view.mode>=0&&view.mode<=8&&
  Number.isInteger(view.overlayOpacity)&&view.overlayOpacity>=20&&view.overlayOpacity<=100&&
  view.layers&&typeof view.layers==='object'&&!Array.isArray(view.layers)&&
  Object.entries(view.layers).every(([id,value])=>mapLayers.includes(id)&&typeof value==='boolean')&&
  (view.routeGroup===undefined||typeof view.routeGroup==='string'&&view.routeGroup.length<=120)&&
  (view.resources===undefined||view.resources&&typeof view.resources.generated==='boolean'&&
  validIds(view.resources.natural)&&validIds(view.resources.imported));
}
export function foundingBoundaries(view,founded){
 return view.layers['cell-boundaries']??!founded;
}
