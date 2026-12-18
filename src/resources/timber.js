import {species} from './species.js';

export const logGood=id=>id+'-logs';
export const plankGood=id=>id+'-planks';
export const billetGood=id=>id+'-billets';

// Definition order is stable so equivalent species can be chosen
// deterministically when only the material class matters.
export const timberSpecies=Object.freeze(species.filter(resource=>resource.group==='Trees').map(resource=>resource.id));
export const logGoods=Object.freeze(timberSpecies.map(logGood));
export const plankGoods=Object.freeze(timberSpecies.map(plankGood));
export const billetGoods=Object.freeze(timberSpecies.map(billetGood));
