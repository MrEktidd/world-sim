import {readSurface,readResourcePaint} from '../surface-cache.js';
import {legacyPlanetKey,readLegacyPlanetSettings} from '../planet-settings.js';
import {loadGeology} from '../geology.js';
import {loadLabelPositions} from '../politics-model.js';
import {loadPreview} from '../preview.js';
import {DAMIA_PLANET} from '../planet-model.js';
import {defaultEdits,newProject,rasterFoundation} from './project-schema.js';
import {migrationDone,migrateLibrary} from './project-store.js';

async function legacyEdits(surface) {
 const key=legacyPlanetKey(surface);
 return {...defaultEdits(),planet:readLegacyPlanetSettings(surface),paint:await readResourcePaint(key),
  geology:loadGeology(surface),labels:[...loadLabelPositions(key)],
  rivers:surface.riverEdited&&surface.riverModel?surface.riverModel:null};
}

function migrated(surface,edits,description) {
 const foundation=rasterFoundation(surface,'legacy-cache');
 const project=newProject({surface,foundation,description});
 if(edits.planet.radius)project.planet.radiusKm=edits.planet.radius;
 return {project,foundation,edits};
}

export async function migrateLegacyLibrary(){
 if(await migrationDone())return;
 const records=[];
 const latest=await readSurface();
 if(latest)records.push(migrated(latest,await legacyEdits(latest),
  'Recovered from the previous atlas save. This copy includes cached geography and edits.'));
 const overview={...await loadPreview(),planet:DAMIA_PLANET};
 const edits=await legacyEdits(overview);
 const sameKey=latest&&legacyPlanetKey(latest)===legacyPlanetKey(overview);
 // The old overview and the detailed Damia import could share a paint/label key,
 // while their geological zones used separate keys. Preserve both if necessary.
 if(edits.geology.length||(!sameKey&&(edits.paint.length||edits.labels.length||Object.keys(edits.planet).length))){
  records.push(migrated(overview,edits,'Recovered edits made on the bundled Damia overview.'));
 }
 await migrateLibrary(records);
}
