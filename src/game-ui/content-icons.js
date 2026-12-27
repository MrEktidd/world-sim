import {pixelItemIconIds,naturalItemIconAliases} from '../definitions/item-art.js';

const pixelItemRoot=new URL('../../assets/icons/items/',import.meta.url);
const pixelItems=new Set(pixelItemIconIds);
const itemRoot=new URL('../../assets/icons/01-materials/',import.meta.url);
const equipmentRoot=new URL('../../assets/icons/equipment/',import.meta.url);
const industryRoot=new URL('../../assets/icons/industry/',import.meta.url);
const industryIcons=new Set(['tunics','footwear','blankets','housewares','stone-pick','smoked-meat']);
const nodeRoot=new URL('../../assets/icons/map-nodes/',import.meta.url);
const files={
 amethyst:'amethyst',diamonds:'diamond',emeralds:'emerald',rubies:'ruby',sapphires:'sapphire',
 coal:'coal',charcoal:'coal',leather:'cured_leather',cordage:'rope',stone:'stone',water:'water',cotton:'raw_cotton',
 iron:'iron_chunk',copper:'copper_chunk',gold:'gold_chunk',silver:'silver_chunk',
 'iron-refined':'iron_bar','copper-refined':'copper_bar','gold-refined':'gold_bar','silver-refined':'silver_bar',
 oak:'oak_logs',birch:'birch_logs',spruce:'spruce_logs','cotton-crop':'raw_cotton','woven-cloth':'cloth'
};
const fallbackAssets={Timber:'wood_scrap',Trees:'wood_scrap','Stone and soil':'stone',Materials:'stone',Fibre:'raw_cotton',Hides:'leather','Raw materials':'stone'};
const fallbackGlyphs={Food:'◉',Seafood:'≈',Equipment:'⚒',Livestock:'●',Plants:'❧',Wildlife:'◆',worksite:'◇',building:'□'};
let manifestPromise;
const images=new Map();
let revision=0;
export const markerRevision=()=>revision;

export function mapIconManifest(){
 manifestPromise??=fetch(new URL('manifest.json',nodeRoot)).then(response=>{
  if(!response.ok)throw Error('Map icon manifest unavailable');
  return response.json();
 }).catch(()=>null);
 return manifestPromise;
}

export function resolveItemIcon({id,group,category,icon,iconFile}){
 const artId=naturalItemIconAliases[id]??id;
 const base=artId?.replace(/-(logs|ore|raw|planks)$/,'');
 const file=files[artId]??(artId?.endsWith('-billets')?'sticks':null)??files[base]??(artId?.endsWith('-feathers')?'feather':fallbackAssets[group]);
 return {src:pixelItems.has(artId)?new URL(artId+'.png',pixelItemRoot).href:iconFile?new URL(iconFile,equipmentRoot).href:industryIcons.has(id)?new URL(id+'.svg',industryRoot).href:file?new URL(file+'.png',itemRoot).href:null,glyph:fallbackGlyphs[group]??fallbackGlyphs[category]??icon??'◆'};
}

export function contentIcon(definition,{item=Boolean(definition.kind)}={}){
 const icon=document.createElement('span');
 icon.className=item?'content-icon content-icon--item':'content-icon';
 icon.setAttribute('aria-hidden','true');
 icon.dataset.contentIcon=definition.id??'';
 const {src,glyph}=resolveItemIcon(definition);
 icon.textContent=glyph;
 function showImage(path){
  const img=document.createElement('img');
  img.alt='';
  img.onload=()=>{icon.replaceChildren(img);};
  img.src=path;
 }
 if(src)showImage(src);
 else if(definition.category)mapIconManifest().then(manifest=>{
  const file=manifest?.icons[definition.id]?.file;
  if(file)showImage(new URL(file,nodeRoot).href);
 });
 return icon;
}

export function preloadMapMarkers(refresh){
 mapIconManifest().then(manifest=>{
  for(const [id,{file}] of Object.entries(manifest?.icons??{})){
   if(images.has(id))continue;
   const image=new Image();
   image.onload=()=>{images.set(id,image);revision++;refresh();};
   images.set(id,null);
   image.src=new URL(file,nodeRoot).href;
  }
 });
}

export function drawMapMarker(context,id,{x,y},color,{selected=false,hovered=false,planned=false}={}){
 const image=images.get(id);
 if(!image)return false;
 const size=selected||hovered?11:id==='capital'?9:8;
 context.beginPath();
 context.arc(x,y,size,0,2*Math.PI);
 context.fillStyle='#181c1b';
 context.fill();
 context.strokeStyle=color;
 context.lineWidth=selected?2.4:1.6;
 if(planned)context.setLineDash([2,2]);
 context.stroke();
 if(planned)context.setLineDash([]);
 context.drawImage(image,x-size+2,y-size+2,2*size-4,2*size-4);
 return true;
}
