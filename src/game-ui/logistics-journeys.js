import {angle,vector} from '../planet-model.js';
import {validPosition} from '../world/operating-region.js';

const EMPTY=Object.freeze([]),radians=Math.PI/180;
const phaseProgress={
 outbound:f=>1-f,returning:f=>f,recalling:f=>f,blocked:()=>1,'recall-blocked':()=>0
};
const zeroProgress={outbound:0,returning:1,recalling:0,blocked:1,'recall-blocked':0};
const arcs=new WeakMap();

function arcTable(points){
 if(!arcs.has(points)){
  if(points.length<2||!points.every(validPosition)){arcs.set(points,null);return null;}
  const directions=points.map(([lon,lat])=>vector({lon,lat}));
  const lengths=new Float64Array(points.length);
  for(let i=1;i<lengths.length;i++){
   const arc=angle(directions[i-1],directions[i]);
   // Land-trail legs are always shorter than a hemisphere.
   if(arc>=Math.PI-1e-8){arcs.set(points,null);return null;}
   lengths[i]=lengths[i-1]+arc;
  }
  arcs.set(points,{directions,lengths,total:lengths.at(-1)});
 }
 return arcs.get(points);
}

/** Approximation along the saved polyline, weighted by geographic length. */
export function pointOnLogisticsTrail(points,progress){
 if(!Array.isArray(points)||!Number.isFinite(progress))return null;
 const chart=arcTable(points);
 if(!chart)return null;
 if(progress<=0||chart.total===0)return [...points[0]];
 if(progress>=1)return [...points.at(-1)];
 const target=chart.total*progress;
 let lo=1,hi=points.length-1;
 while(lo<hi){const mid=(lo+hi)>>1;if(chart.lengths[mid]<target)lo=mid+1;else hi=mid;}
 const start=chart.lengths[lo-1],segment=chart.lengths[lo]-start;
 if(segment<1e-12)return [...points[lo]];
 const t=(target-start)/segment;
 const a=chart.directions[lo-1],b=chart.directions[lo];
 const u=Math.sin((1-t)*segment),v=Math.sin(t*segment);
 const [x,y,z]=a.map((value,i)=>value*u+b[i]*v);
 return [Math.atan2(x,z)/radians,Math.atan2(y,Math.hypot(x,z))/radians];
}

export function createLogisticsJourneyModel(){
 let lastRoutes,lastSettlements,lastPlayer,lastRouteId,result=EMPTY,owners=new Map();
 const byRoute=new WeakMap();
 return (state,onlyRouteId=null)=>{
  const routes=state?.transportRoutes,settlements=state?.settlements,player=state?.playerId;
  if(routes===lastRoutes&&settlements===lastSettlements&&player===lastPlayer&&onlyRouteId===lastRouteId)return result;
  if(settlements!==lastSettlements)owners=new Map((settlements??EMPTY).map(town=>[town.id,town.ownerId]));
  lastRoutes=routes;lastSettlements=settlements;lastPlayer=player;lastRouteId=onlyRouteId;
  if(!routes||!player)return result=EMPTY;
  const journeys=[];
  const candidates=onlyRouteId?[routes.find(route=>route?.id===onlyRouteId)]:routes;
  for(const route of candidates){
   if(!route?.trip||owners.get(route.originId)!==player||owners.get(route.destinationId)!==player)continue;
   if(!byRoute.has(route)){
    const {phase,remainingHours,cargo}=route.trip;
    const travelHours=route.trip.travelHours??route.travelHours;
    let marker=null;
    if(Object.hasOwn(phaseProgress,phase)&&Number.isFinite(remainingHours)&&remainingHours>=0&&
       Number.isFinite(travelHours)&&travelHours>=0){
     const progress=travelHours===0?zeroProgress[phase]:phaseProgress[phase](Math.min(1,remainingHours/travelHours));
     const position=pointOnLogisticsTrail(route.trail?.points,progress);
     if(position)marker=Object.freeze({id:route.id,phase,position:Object.freeze(position),progress,
      resourceId:route.resourceId,cargo,workers:route.workers,originId:route.originId,destinationId:route.destinationId,
      transportMode:'foot',trail:route.trail,dispatchDay:route.lastDispatchDay??null});
    }
    byRoute.set(route,marker);
   }
   const marker=byRoute.get(route);
   if(marker)journeys.push(marker);
  }
  if(result.length===journeys.length&&journeys.every((journey,i)=>result[i]===journey))return result;
  return result=journeys.length?Object.freeze(journeys):EMPTY;
 };
}
