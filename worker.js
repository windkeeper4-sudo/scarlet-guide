/* Runs the advisor off the main thread so the page stays responsive. */
importScripts('engine.js');

self.onmessage = (e) => {
  const { id, state, opts } = e.data;
  try {
    const result = self.Engine.advise(state, opts);
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
