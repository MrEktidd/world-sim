// The opening-region cohort is finite. Each band describes an application
// opportunity, not a daily population or a renewable source of workers.
export const immigrationRules=Object.freeze({
 technologyId:'welcoming-customs',minimumLeadAge:18,maximumLeadAge:120,
 maximumPercentage:25,minimumFoodDays:21,regionRangeM:100_000,
 trailSearch:Object.freeze({maxNodes:1500,maxSamples:24000}),maximumTrailCacheEntries:32,
 householdsPerWave:3,waveMonths:2,waves:48,availableMonths:36,
 minimumInitialLeadAge:18,maximumInitialLeadAge:72,
 // Adult partners, dependent children, and/or an older relative.
 householdProfiles:Object.freeze([
  Object.freeze({partner:false,children:0,elder:false}),
  Object.freeze({partner:true,children:0,elder:false}),
  Object.freeze({partner:true,children:1,elder:false}),
  Object.freeze({partner:true,children:2,elder:false}),
  Object.freeze({partner:false,children:1,elder:false}),
  Object.freeze({partner:true,children:1,elder:true})
 ])
});
