// Temperature optimum (°C), moisture (0..1). Water species use temperature only.
const groups=[
 ['Trees','land','% cover','♣',[
  ['oak',15,.6],['pine',8,.44],['birch',6,.62],['spruce',2,.7],['cedar',14,.48],
  ['maple',11,.72],['willow',16,.95],['acacia',26,.22],['palm',28,.68],['mahogany',27,.9]]],
 ['Plants','land','% cover','❧',[
  ['wheat',16,.42],['barley',11,.35],['rice',25,.97],['maize',23,.56],['potatoes',12,.65],
  ['tomatoes',22,.54],['flax',14,.58],['cotton',25,.44],['blueberries',9,.8],
  ['strawberries',16,.68],['apples',13,.56],['grapes',19,.36],['dates',29,.16],['olives',20,.27],['carrots',12,.51]]],
 ['Wildlife','land','animals/km²','◆',[
  ['wild-cattle',18,.46],['wild-goats',13,.3],['wild-sheep',10,.36],['wild-boar',16,.7],
  ['deer',12,.62],['elk',6,.62],['bison',10,.39],['wild-horses',15,.35],['wild-chickens',24,.76],
  ['rabbits',15,.46],['wild-ducks',14,.95],['bees',20,.6,5000]]],
 ['Freshwater','fresh','kg/km²','≈',[['salmon',8],['trout',6],['pike',11],['perch',15],['carp',21]]],
 ['Marine','sea','kg/km²','≈',[
  ['cod',6],['tuna',24],['herring',10],['mackerel',17],['sardines',20],['crab',14],
  ['lobster',10],['oysters',19],['mussels',13],['shrimp',25]]]
];
const traits={
 salmon:[900,.95,.72,10],trout:[540,1,.65,9],pike:[260,.58,1,13],perch:[740,.66,1,13],carp:[1600,.53,1,15],
 cod:[700,.95,.82,9],tuna:[350,.38,1,11],herring:[1800,1,.78,11],mackerel:[1000,.75,1,13],
 sardines:[2300,1,.68,12],crab:[350,1,.15,12],lobster:[270,1,.09,10],oysters:[3200,1,.03,9],
 mussels:[2400,1,.06,12],shrimp:[1350,1,.57,13],
 'wild-cattle':[4], 'wild-goats':[17], 'wild-sheep':[12], 'wild-boar':[8], deer:[14],elk:[3],bison:[5],
 'wild-horses':[6],'wild-chickens':[95],rabbits:[180],'wild-ducks':[47],bees:[12000]
};
const wildlifeMass=[620,55,68,95,90,380,720,350,1.4,1.7,1.1,.00011];
const seafoodMass=[5,1.4,4,.65,3,6,40,.23,.6,.09,.55,.8,.09,.05,.02];
const timber=[175,145,105,165,155,150,88,75,52,220];
const plantYield=[160,130,210,220,300,190,85,100,70,95,210,165,145,110,230];
export const species=groups.flatMap(([group,medium,unit,icon,rows])=>
 rows.map(([id,temperature,moisture=.5,density],index)=>{
  const name=id[0].toUpperCase()+id.slice(1).replaceAll('-',' ');
  const [reference,first,second,temperatureRange]=traits[id]??[];
  const plant=unit==='% cover';
  return {id,name,group,unit,icon,kind:'wild',province:medium==='land'?'land':'water',
   description:group==='Plants'?'Wild precursor of '+id:'Native '+name.toLowerCase(),
   tags:group==='Plants'?['cultivable']:group==='Trees'?['timber']:[],
   components:{habitat:{medium,temperature,moisture,temperatureRange,preferences:medium==='fresh'?{river:first,lake:second}:medium==='sea'?{coast:first,ocean:second}:undefined,forestAffinity:group==='Trees' ? .48 : 0},capacity:density??(plant?100:medium==='land'?20:800),
    quantity:{density:reference??(group==='Trees'?timber[index]*100:group==='Plants'?plantYield[index]*100:density),
     unit:group==='Trees'?'m³':unit==='animals/km²'?'animals':'kg',fraction:group==='Trees'?.45:group==='Plants'?.3:.2},
    ...(plant?{growth:{}}:{reproduction:{},physical:{
     typicalMassKg:group==='Wildlife'?wildlifeMass[index]:seafoodMass[index+(medium==='sea'?5:0)]
    }})}};
 }));
