// Node shim for the actual browser worker entry; it does not implement a
// substitute simulation runtime.
import {parentPort} from 'node:worker_threads';
globalThis.self={postMessage:message=>parentPort.postMessage(message)};
await import('../src/simulation/simulation-worker.js');
parentPort.on('message',data=>self.onmessage({data}));
