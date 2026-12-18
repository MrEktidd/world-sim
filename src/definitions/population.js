// Scenario balance, not a historical demographic model. Fertility is expressed
// per resident in each age band; the simulation does not infer anyone's sex.
const bands=rows=>Object.freeze(rows.map(row=>Object.freeze(row)));
export const populationRules=Object.freeze({
 historyMonths:120,
 staffingDetails:16,
 minimumBirthPopulation:2,
 housing:Object.freeze({
  crowdingDays:30,
  // Keep the previous light effect through 25% unhoused, then increase
  // the loss smoothly for sustained, more serious exposure.
  lossCurve:bands([
   {unhousedShare:0,loss:0},{unhousedShare:.25,loss:.05},{unhousedShare:.5,loss:.14},
   {unhousedShare:.75,loss:.24},{unhousedShare:1,loss:.30}
  ])
 }),
 fertility:bands([
  {through:14,annual:0},{through:19,annual:.047},{through:34,annual:.148},
  {through:39,annual:.100},{through:44,annual:.031},{through:49,annual:.006},
  {through:Infinity,annual:0}
 ]),
 mortality:bands([
  {through:0,annual:.12},{through:4,annual:.026},{through:14,annual:.007},
  {through:39,annual:.012},{through:54,annual:.025},{through:64,annual:.048},
  {through:74,annual:.09},{through:84,annual:.16},{through:99,annual:.28},
  {through:Infinity,annual:.48}
 ]),
 food:Object.freeze({
  fertility:6,severe:18,maximum:45,recoveryPerDay:.5,
  recoveryMealShare:.15,severeShare:.40,fertilityLoss:.9,
  severeMonthlyMortality:.12,
  vulnerability:bands([
   {through:4,multiplier:1.5},{through:64,multiplier:1},
   {through:Infinity,multiplier:1.35}
  ])
 })
});
