import { createRequire } from 'node:module';

const ELK_WORKER = 'elkjs/lib/elk-worker.min.js';
let dispatcher = null;

// The GWT bundle writes an empty `goog` onto the global object while it loads.
function withoutNewGlobals(load) {
  const before = new Set(Object.getOwnPropertyNames(globalThis));
  const loaded = load();
  for (const name of Object.getOwnPropertyNames(globalThis)) if (!before.has(name)) delete globalThis[name];
  return loaded;
}

export function createDispatcher(Worker) {
  if (typeof Worker !== 'function') throw new Error(`${ELK_WORKER} does not export a Worker; check the pinned elkjs version.`);
  const worker = new Worker();
  let requestId = 0;
  const send = message => {
    let reply = null;
    const id = requestId++;
    worker.onmessage = event => { reply = event.data; };
    worker.dispatcher.saveDispatch({ data: { id, ...message } });
    if (reply?.id !== id) throw new Error('elkjs did not reply synchronously; its worker protocol has changed.');
    if (reply.error) throw new Error(`Graph layout failed: ${reply.error.message ?? reply.error}`);
    return reply.data;
  };
  send({ cmd: 'register', algorithms: ['layered'] });
  return send;
}

// elkjs only documents an async API. Its fake worker answers before saveDispatch returns, which keeps render() synchronous.
export function layoutWithElk(graph, layoutOptions = {}) {
  dispatcher ??= createDispatcher(withoutNewGlobals(() => createRequire(import.meta.url)(ELK_WORKER).Worker));
  return dispatcher({ cmd: 'layout', graph: structuredClone(graph), layoutOptions, options: {} });
}
