import {newStockModel,stockKey,stockTile} from '../src/resources/stocks.js';
import {advanceCampaign,command} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';

export function game({densities={oak:5500},model=newStockModel}={}){
 const features=[0,1,2].map(id=>{
  const west=id*.2,east=(id+1)*.2;
  return {properties:{id,type:'land',neighbors:[id-1,id+1].filter(i=>i>=0&&i<3)},geometry:{type:'Polygon',
   coordinates:[[[west,0],[east,0],[east,.2],[west,.2],[west,0]]]}};
 });
 const radius=1180,world=foundation(buildCellData({features}),radius);
 const resolution=250;
 const resources={radius,point({lon,lat},{ids}){
  return [...ids].flatMap(id=>densities[id]?[{id,density:densities[id],habitat:'land',stockKey:stockKey(lon,lat,radius,resolution)}]:[]);
 }};
 world.geography={resources:()=>resources,hasDeposit:id=>Boolean(densities[id])};
 const run=(state,input)=>command(state,input,world);
 const init=run(null,{type:'initialize',id:'shared-pools',seed:53,stockResolutionM:resolution,stockModel:model});
 const founded=run({...init,rules:{...init.rules,maxCells:1}},{type:'found',cell:0,nation:'West',capital:'Haven',color:'#79ac91',rivals:1});
 if(founded.nations.length!==2)throw Error('Fixture requires two nations.');
 // Use the day after the rival planning slot so the test controls both crews.
 const state={...founded,day:1};
 const pool=stockKey(.3,.1,radius,1000),tile=stockTile(pool,radius),position=[tile.lon,tile.lat];
 if(Object.keys(state.owners).join(',')!=='0,2')throw Error('Fixture requires one neutral district.');
 function add(current,definitionId,resourceId,{town=state.settlements[0],at=position,metres=400,workers=8}={}){
  const next=run(current,{type:'place-entity',definitionId,position:at,resourceTargets:[resourceId],
   region:{type:'circle',radiusM:metres},ownerId:town.ownerId,settlementId:town.id,associationMode:'manual'});
  return run(next,{type:'assign-workers',holderId:next.facilities.at(-1).id,ownerId:town.ownerId,workers});
 }
 const day=(state,days=1)=>advanceCampaign(state,days,world,{rivalPlanningInterval:1000});
 return {world,state,run,day,add,position,pool,tile};
}

export function contestedFood(){
 const fixture=game({densities:{rabbits:200}});
 const {world,state,run,add,position,tile}=fixture;
 const [lon,lat]=position;
 const low=run(state,{type:'set-resource-stock',lon,lat,id:'rabbits',fraction:1.7/(200*tile.areaKm2)});
 const populated=add(add(low,'hunting','rabbits',{metres:475}),'hunting','rabbits',{town:state.settlements[1],metres:475});
 const ready={...populated,worksiteActivity:Object.fromEntries(populated.facilities.map(site=>[site.id,{progress:{rabbits:.99999999}}]))};
 return {...fixture,ready};
}
