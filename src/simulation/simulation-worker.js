import {createWorkerRuntime} from './worker-runtime.js';

const runtime=createWorkerRuntime();
self.onmessage=event=>self.postMessage(runtime.handle(event.data));
