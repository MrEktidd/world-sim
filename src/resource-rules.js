export const LEGACY_RESOURCE_GENERATION = 2;
export const RESOURCE_GENERATION_VERSION = 3;

export const RULE_SLIDERS = [
 {key:'frequency', label:'Frequency', min:25, max:300,
  hint:'More deposits, or more common rich habitats.'},
 {key:'size', label:'Size', min:25, max:250,
  hint:'Wider deposits and broader habitat patterns.'},
 {key:'richness', label:'Richness', min:0, max:300,
  hint:'Higher resource intensity. At 0%, this resource is not generated.'}
];
const neutral = Object.freeze({frequency:100,size:100,richness:100});

export function defaultResourceRules(){
 return {layout:0,world:{...neutral},overrides:{}};
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function validSliders(value) {
 return object(value) && RULE_SLIDERS.every(({key,min,max}) =>
  Number.isInteger(value[key]) && value[key] >= min && value[key] <= max);
}
export function ecosystemDefaults(){
 return {version:1,abundance:100,diversity:100,isolation:50,guarantee:false,categories:{},offsets:{}};
}
function validProfile(p){
 return object(p)&&Number.isInteger(p.layout)&&p.layout>=0&&p.layout<=0xffffffff&&validSliders(p.world)&&
  object(p.overrides)&&Object.keys(p.overrides).length<=10000&&Object.values(p.overrides).every(validSliders);
}
export function splitResourceRules(rules){
 const copy=structuredClone(rules??defaultResourceRules());
 const eco=copy.ecosystem??=ecosystemDefaults();
 eco.profile??=structuredClone({layout:copy.layout,world:copy.world,overrides:copy.overrides});
 eco.version=2;
 copy.offsets??=structuredClone(eco.offsets);
 copy.categories??=structuredClone(eco.categories);
 copy.abundance??=eco.abundance;
 return copy;
}
const bounded=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max;
const validMap=(m,max)=>object(m)&&Object.keys(m).length<=10000&&Object.values(m).every(x=>bounded(x,max));
function validEcosystem(e){
 return object(e)&&[1,2].includes(e.version)&&(e.version===1||validProfile(e.profile))&&bounded(e.diversity,150)&&bounded(e.isolation,100)&&
  (e.species===undefined||validMap(e.species,1))&&bounded(e.abundance??100,300)&&
  typeof e.guarantee==='boolean'&&validMap(e.categories,300)&&validMap(e.offsets,0xffffffff);
}
export function validResourceGeneration(generation) {
 if (!object(generation)) return false;
 if (generation.resources === LEGACY_RESOURCE_GENERATION) return generation.rules === undefined;
 if (generation.resources !== RESOURCE_GENERATION_VERSION) return false;
 if (generation.rules === undefined) return true;
 const rules = generation.rules;
 if (!object(rules) || !Number.isInteger(rules.layout) || rules.layout < 0 || rules.layout > 0xffffffff ||
  !validSliders(rules.world) || !object(rules.overrides)) return false;
 if(rules.ecosystem?.version===2&&(!validMap(rules.categories,300)||!validMap(rules.offsets,0xffffffff)||!bounded(rules.abundance,300)))return false;
 const overrides = Object.entries(rules.overrides);
 return (rules.ecosystem===undefined||validEcosystem(rules.ecosystem)) && overrides.length <= 10000 && overrides.every(([id, values]) => /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) && validSliders(values));
}

export function rulesFor(generation, id, biological=false, group){
 const root = generation?.rules;
 const rules = biological ? root?.ecosystem?.profile??root : root;
 const {frequency,size,richness} = rules && Object.hasOwn(rules.overrides,id) ? rules.overrides[id] : rules?.world ?? neutral;
 const eco=root?.ecosystem;
 const modifiers=biological||!eco?.profile?eco:root;
 return {layout:rules?.layout ?? 0,frequency,size,richness,
  abundance:modifiers?.abundance??100, category:modifiers?.categories?.[group]??100,
  offset:modifiers?.offsets?.[id]??0};
}

export function ruleKey(generation,id,kind,group){
 const wild=kind==='wild',eco=generation?.rules?.ecosystem;
 return JSON.stringify([rulesFor(generation,id,wild,group),
  wild?[eco?.version,eco?.diversity,eco?.isolation,eco?.guarantee,eco?.species?.[id],!!eco?.species]:null,
  kind==='legacy'&&!!eco]);
}
export function changedResourceFields(resources,current,next){
 return resources.filter(({id,kind,group})=>ruleKey(current,id,kind,group)!==ruleKey(next,id,kind,group));
}
export function sameResourceRules(a,b){
 return JSON.stringify(a?.rules??defaultResourceRules())===JSON.stringify(b?.rules??defaultResourceRules());
}
