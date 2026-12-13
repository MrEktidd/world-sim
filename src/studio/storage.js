import {emptyStudio,MAX_IMAGE_SIZE,IMAGE_TYPES} from './model.js?v=0.2.0';

export const ARTICLE_ROW='studio:article:';
export const IMAGE_ROW='studio:image:';
export const INDEX_ROW='studio:index';

export function articleImage(file) {
 if(!IMAGE_TYPES.has(file.type)||!file.size||file.size>MAX_IMAGE_SIZE)
  throw Error('Choose a PNG, JPEG, WebP or GIF image up to 8 MiB.');
 return {id:crypto.randomUUID(),alt:file.name.slice(0,160),src:file.slice(0,file.size,file.type)};
}

export function imageBlob(src) {
 const comma=src.indexOf(',');
 const type=src.slice(5,comma-7).toLowerCase();
 if(!IMAGE_TYPES.has(type)||src.length>Math.ceil(MAX_IMAGE_SIZE/3)*4+32)
  throw Error('Invalid article image.');
 const bytes=Uint8Array.from(atob(src.slice(comma+1)),character=>character.charCodeAt(0));
 return new Blob([bytes],{type});
}

function reviseImages(article, transform) {
 let changed=false;
 const blocks=article.blocks.map(block=>{
  if(block.type!=='gallery')return block;
  const images=block.images.map(transform);
  if(images.every((image,index)=>image===block.images[index]))return block;
  changed=true;
  return {...block,images};
 });
 const cover=article.cover?transform(article.cover):article.cover;
 if(cover!==article.cover)return {...article,cover,blocks};
 return changed?{...article,blocks}:article;
}

const additions=()=>({settlements:[],civilizations:[],territory:[],sourceMask:[]});

export function upgradeStudio(studio) {
 if(!Object.hasOwn(studio,'folders'))return Object.keys(additions()).every(key=>Object.hasOwn(studio,key))?studio:{...additions(),...studio};
 const {folders,articles,...rest}=studio;
 const used=new Set(articles.map(article=>article.id));
 const parentIds=new Map();
 const parents=folders.map(({id,name},index)=>{
  let key='folder-'+index;
  while(used.has(key))key='_'+key;
  used.add(key);
  parentIds.set(id,key);
  return {id:key,title:name,parent:null,entity:null,position:null,blocks:[]};
 });
 return {...additions(),...rest,articles:[...parents,...articles.map(({folder,...article})=>reviseImages({
  ...article,parent:parentIds.get(folder)??null
 },image=>({id:crypto.randomUUID(),alt:image.alt,src:imageBlob(image.src)})))]};
}

export function splitArticle(article, writeImage) {
 return reviseImages(article,image=>{
  writeImage(image.id,image.src);
  return {id:image.id,alt:image.alt,type:image.src.type};
 });
}

export function hydrateArticle(article, readImage) {
 return reviseImages(article,({id,alt,type})=>{
  const src=readImage(id,type);
  if(!(src instanceof Blob)||src.type!==type)throw Error('Missing or invalid article image.');
  return {id,alt,src};
 });
}

export function unpackStudioRows(rows) {
 const index=rows.get(INDEX_ROW);
 if(!index)return upgradeStudio(rows.get('studio')??emptyStudio());
 const articles=[];
 for(const [key,article] of rows)if(key.startsWith(ARTICLE_ROW))articles.push(article);
 const byId=new Map(articles.map(article=>[article.id,article]));
 return {...additions(),...index.metadata,articles:index.order.map(id=>{
  const article=byId.get(id);
  if(!article)throw Error('A saved article is missing.');
  return hydrateArticle(article,id=>rows.get(IMAGE_ROW+id));
 })};
}

export function writeStudioRows(studio,previous,put,remove) {
 const {articles,...metadata}=studio;
 const prior=new Map((previous?.articles??[]).map(article=>[article.id,article]));
 const priorImages=new Map(), nextImages=new Set();
 let orderChanged=!previous||previous.articles.length!==articles.length;
 for(const [index,article] of articles.entries()){
  const old=prior.get(article.id);
  if(article!==old){
   if(old)splitArticle(old,(id,blob)=>priorImages.set(id,blob));
   const value=splitArticle(article,(id,blob)=>{
    nextImages.add(id);
    if(priorImages.get(id)!==blob)put(IMAGE_ROW+id,blob);
   });
   put(ARTICLE_ROW+article.id,value);
  }
  prior.delete(article.id);
  if(!orderChanged&&previous.articles[index].id!==article.id)orderChanged=true;
 }
 for(const article of prior.values()){
  splitArticle(article,(id,blob)=>priorImages.set(id,blob));
  remove(ARTICLE_ROW+article.id);
 }
 for(const id of priorImages.keys())if(!nextImages.has(id))remove(IMAGE_ROW+id);
 if(orderChanged||Object.keys(metadata).some(key=>metadata[key]!==previous?.[key])){
  put(INDEX_ROW,{metadata,order:articles.map(article=>article.id)});
 }
 remove('studio');
}
