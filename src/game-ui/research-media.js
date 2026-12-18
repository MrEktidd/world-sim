import {element} from './ui.js';

function creditLink(label,href){
 const link=element('a',label);
 link.href=href;link.target='_blank';link.rel='noopener noreferrer';
 return link;
}

export function technologyPhotograph(photo){
 if(!photo)return null;
 const figure=element('figure',null,'tech-photograph');
 const img=element('img'),caption=element('figcaption');
 img.width=photo.width;img.height=photo.height;
 img.alt=photo.alt;img.decoding='async';
 img.addEventListener('error',()=>figure.remove(),{once:true});
 img.src=new URL('../../assets/research/'+photo.filename,import.meta.url).href;
 caption.append(creditLink(photo.title+' · '+photo.creator,photo.source),
  document.createTextNode(' · '),creditLink(photo.license,photo.licenseUrl),
  document.createTextNode(' · Cropped'));
 figure.append(img,caption);
 return figure;
}
