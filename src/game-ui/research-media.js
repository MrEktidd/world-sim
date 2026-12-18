import {element} from './ui.js';

// Editorial photos are optional. They are not campaign data or prerequisites.
const photographs=new Map([
 ['cultivation',{
  filename:'cultivation-barley.webp',width:720,height:270,
  title:'Golden Barley',alt:'Close-up of ripe six-row barley with long, pale awns',
  creator:'Alexander von Halem',
  source:'https://commons.wikimedia.org/wiki/File:Hordeum_vulgare_f._hexastichon,_ripe_ear.jpg',
  license:'CC BY 2.0',licenseUrl:'https://creativecommons.org/licenses/by/2.0/'
 }]
]);

function creditLink(label,href){
 const link=element('a',label);
 link.href=href;link.target='_blank';link.rel='noopener noreferrer';
 return link;
}

export function technologyPhotograph(id){
 const photo=photographs.get(id);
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
