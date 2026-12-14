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
export const species=groups.flatMap(([group,medium,unit,icon,rows])=>
 rows.map(([id,temperature,moisture=.5,density])=>{
  const name=id[0].toUpperCase()+id.slice(1).replaceAll('-',' ');
  const plant=unit==='% cover';
  return {id,name,group,unit,icon,kind:'wild',province:medium==='land'?'land':'water',
   description:group==='Plants'?'Wild precursor of '+id:'Native '+name.toLowerCase(),
   tags:group==='Plants'?['cultivable']:group==='Trees'?['timber']:[],
   components:{habitat:{medium,temperature,moisture,forestAffinity:group==='Trees' ? .48 : 0},capacity:density??(plant?100:medium==='land'?20:800),
    ...(plant?{growth:{}}:{reproduction:{}})}};
 }));
