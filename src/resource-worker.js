import {validResourceGeneration} from './resource-rules.js';
import {generateField, RESOURCES, W, H} from './resource-model.js';

const resources = new Map(RESOURCES.map(resource => [resource.id, resource]));
let surface, coast;

self.onmessage = ({data}) => {
 if (data.surface) {
  ({surface, coast} = data);
  return;
 }
 const {id,generation} = data;
 try {
  if(!validResourceGeneration(generation))throw Error('Unsupported resource generation rules.');
  const field = generateField(surface, resources.get(id), W, H, coast,generation);
  self.postMessage({id, field}, [field.buffer]);
 } catch {
  self.postMessage({id, error: true});
 }
};
