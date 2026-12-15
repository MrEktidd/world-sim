const worksite=(id,name,department,terrain,maxAreaM2,maxDistanceM,resource,capabilities,extra)=>({
 id,name,category:'worksite',department,terrain,limits:{maxAreaM2,maxDistanceM},resource,capabilities,...extra
});
const building=(id,name,department,capabilities,extra)=>({
 id,name,department,category:'building',terrain:'land',spacingM:12,correctionM:100,
 capabilities:['Construction',...capabilities],...extra
});

export const geographicDefinitions=new Map([
 {id:'settlement',name:'Settlement',category:'settlement',department:'holdings',terrain:'land',
  spacingM:75,correctionM:250,capabilities:['Population','Abstract housing']},
 worksite('food-gathering','Food gathering ground','stockpile','land',2e6,12000,'blueberries',['Gathering']),
 worksite('hunting','Hunting ground','stockpile','land',20e6,24000,'deer',['Hunting']),
 worksite('fishing','Fishing ground','stockpile','water',5e6,16000,'trout',['Fishing']),
 worksite('wood-gathering','Wood gathering area','stockpile','land',3e6,12000,'oak',['Gathering']),
 worksite('stone-gathering','Surface stone gathering area','stockpile','land',2e6,10000,'limestone',['Gathering']),
 building('logging-camp','Logging camp','stockpile',['Employment','Storage','Worksite support'],{resource:'oak'}),
 building('worker-camp','Worker camp','workforce',['Accommodation','Worksite support']),
 building('stockpile','Basic stockpile','stockpile',['Storage','Worksite support']),
 building('warehouse','Warehouse','stockpile',['Storage','Worksite support'],{technology:['Permanent storage']}),
 worksite('farm','Farm','stockpile','land',2e6,8000,null,['Cultivation','Employment'],{technology:['Cultivation']}),
 worksite('quarry','Quarry','stockpile','land',1e6,16000,'limestone',['Extraction','Employment'],
  {deposit:'limestone',technology:['Stone extraction']}),
 {id:'road',name:'Road',category:'infrastructure',department:'holdings',upcoming:true,
  technology:['Route surveying','Road construction'],capabilities:['Transport']}
].map(definition=>[definition.id,definition]));

export const geographicRules=Object.freeze({automaticSearchM:12000});
