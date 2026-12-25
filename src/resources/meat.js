// Harvested meat is a commodity of the species, not its source. Preserve the
// established hunting IDs as canonical IDs so existing campaigns keep stock,
// recipes, economic history and colors without changing their identity.
export const retiredMeatGoods=Object.freeze({
 'cattle-meat':'wild-cattle-meat',
 'sheep-meat':'wild-sheep-meat',
 'goats-meat':'wild-goats-meat'
});
export const canonicalMeatGood=id=>Object.hasOwn(retiredMeatGoods,id)?retiredMeatGoods[id]:id;
export const meatGood=animal=>{
 const wild='wild-'+animal+'-meat';
 return Object.hasOwn(meatNames,wild)?wild:canonicalMeatGood(animal+'-meat');
};
export const meatNames=Object.freeze({
 'wild-cattle-meat':'Beef','wild-sheep-meat':'Mutton','wild-goats-meat':'Goat meat',
 'wild-horses-meat':'Horse meat','wild-boar-meat':'Pork','wild-chickens-meat':'Chicken meat',
 'wild-ducks-meat':'Duck meat','rabbits-meat':'Rabbit meat'
});
