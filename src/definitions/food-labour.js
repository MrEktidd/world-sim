// Gross worker-day targets before terrain, abundance and hauling. Animal
// catches scale sublinearly with live mass: big game yields more per outing,
// but requires more time per kill. Exact meat, hides and stocks stay physical.
export const foodLabour=Object.freeze({
 hunting:{referenceMassKg:90,referenceCatchPerDay:.033,massExponent:.96,abundanceShare:.20,
  referenceRecoveryDays:175,underReferenceRecoveryExponent:.35,overReferenceRecoveryExponent:.60},
 gathering:{grossRationsPerDay:18,abundanceShare:.24},
 fishing:{catchKgPerDay:1.35,productiveAreaShare:.035,freshwaterRecoveryDays:14},
 deliveryHistoryDays:14,
 firstDeliveryHorizon:180,
 declineFraction:.2,
 earlyWarningDays:10,
 comparisonMinimumDays:4
});
