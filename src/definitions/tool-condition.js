// Store condition as integer ticks so divvying cargo and saving cannot round it.
export const conditionTicksPerHour=100;
export const toolCondition=new Map([
 ['hafted-stone-axe',Object.freeze({workHours:700})]
]);
export const conditionMax=id=>(toolCondition.get(id)?.workHours??0)*conditionTicksPerHour;
