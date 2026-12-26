import { createRequire } from 'node:module';

let engine;

function startEngine() {
  const { Worker } = createRequire(import.meta.url)('elkjs/lib/elk-worker.min.js');
  const worker = new Worker();
  let reply;
  worker.onmessage = event => { reply = event.data; };
  const dispatch = message => {
    reply = undefined;
    worker.dispatcher.saveDispatch({ data: message });
    if (!reply) throw new Error('ELK returned no layout.');
    if (reply.error) throw new Error(`ELK layout failed: ${reply.error.message ?? reply.error}`);
    return reply.data;
  };
  dispatch({ id: 0, cmd: 'register', algorithms: ['layered'] });
  return dispatch;
}

export function layoutWithElk(graph, layoutOptions = {}) {
  engine ??= startEngine();
  return engine({ id: 1, cmd: 'layout', graph: structuredClone(graph), layoutOptions, options: {} });
}
