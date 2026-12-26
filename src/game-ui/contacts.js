// Keep placement and the simulation authoritative. Only map and chronicle
// projections filter undiscovered nations. Reuse geometry between discoveries.
const cache=new WeakMap();
export function visibleCampaign(state){
 if(state.nations.length<2)return state;
 const contacts=state.council?.relations??{};
 const key=state.playerId+'|'+Object.keys(contacts).join('|');
 const visible=id=>!id||id===state.playerId||Object.hasOwn(contacts,id);
 function select(source,filter){
  const prior=cache.get(source);
  if(prior?.key===key)return prior.rows;
  const rows=filter(source);
  cache.set(source,{key,rows});
  return rows;
 }
 const owned=rows=>rows.filter(a=>visible(a.ownerId));
 return {...state,nations:select(state.nations,rows=>rows.filter(n=>visible(n.id))),
  facilities:select(state.facilities,owned),settlements:select(state.settlements,owned),
  owners:select(state.owners,table=>Object.fromEntries(Object.entries(table).filter(([,id])=>visible(id)))),
  events:select(state.events,rows=>rows.filter(e=>visible(e.nationId??e.ownerId)&&
   (e.type!=='military'||visible(e.actorId)&&visible(e.otherId))))};
}

// The player chose whether to populate their campaign with rivals. Do not
// reveal their identities or positions until the existing projection does.
export function firstContactHint(state,mode,visible){
 return Boolean(mode===4&&state?.playerId&&state.nations.length>1&&
  (visible??visibleCampaign(state)).nations.length===1);
}
