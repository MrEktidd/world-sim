// Formation sizes and costs are content, not command-specific branches.
export const formationTypes=new Map([
 ['warband',{name:'Warband',members:4,knowledge:'stone-tools',equipment:{tools:2},strength:1}],
 ['spearmen',{name:'Spearmen',members:8,knowledge:'armoury',equipment:{'spear-kit':2},strength:1.5}]
]);
export const militaryRules=Object.freeze({
 maxPerTown:6,stationDays:15,rangeM:85000,minimumPeaceDays:15,truceDays:90,
 reserveDays:3,reviewDays:12
});
