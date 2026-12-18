// Stable IDs describe what a nation can do, independent of how it learned it.
const rows=[
 {id:'settlement-records',label:'Settlement trends',
  description:'Compare recorded population, workforce, births and deaths over time.'}
];
export const capabilities=new Map();
for(const row of rows){
 if(!/^[a-z][a-z0-9-]*$/.test(row.id)||!row.label.trim()||capabilities.has(row.id))
  throw Error('Duplicate or invalid capability: '+row.id);
 capabilities.set(row.id,Object.freeze(row));
}
