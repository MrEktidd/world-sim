// A harvested commodity belongs to its species, not its production source.
// Keep the established hunting IDs so live stock, recipes, and colors retain
// their identity. The old domestic placeholders only exist as migration aliases.
export const retiredAnimalGoods=Object.freeze({
 'cattle-meat':'wild-cattle-meat',
 'sheep-meat':'wild-sheep-meat',
 'goats-meat':'wild-goats-meat',
 'cattle-hide':'wild-cattle-hide',
 'sheep-hide':'wild-sheep-hide',
 'goats-hide':'wild-goats-hide'
});
export const canonicalAnimalGood=id=>Object.hasOwn(retiredAnimalGoods,id)?retiredAnimalGoods[id]:id;
export const meatNames=Object.freeze({
 'wild-cattle-meat':'Beef','wild-sheep-meat':'Mutton','wild-goats-meat':'Goat meat',
 'wild-horses-meat':'Horse meat','wild-boar-meat':'Pork','wild-chickens-meat':'Chicken meat',
 'wild-ducks-meat':'Duck meat','rabbits-meat':'Rabbit meat'
});
export const hideNames=Object.freeze({
 'wild-cattle-hide':'Cattle hide','wild-sheep-hide':'Sheep hide','wild-goats-hide':'Goat hide',
 'wild-horses-hide':'Horse hide','wild-boar-hide':'Boar hide','rabbits-hide':'Rabbit hide'
});
export const featherNames=Object.freeze({
 'wild-chickens-feathers':'Chicken feathers','wild-ducks-feathers':'Duck feathers'
});
const productGood=(animal,product,names)=>{
 const wild='wild-'+animal+'-'+product;
 return Object.hasOwn(names,wild)?wild:canonicalAnimalGood(animal+'-'+product);
};
export const meatGood=animal=>productGood(animal,'meat',meatNames);
export const hideGood=animal=>productGood(animal,'hide',hideNames);
export const featherGood=animal=>productGood(animal,'feathers',featherNames);
