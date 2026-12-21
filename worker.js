/* Runs the advisor off the main thread so the page stays responsive. */
importScripts('engine.js');

const sealAvgCache = new Map();

self.onmessage = (e) => {
  const { id, type, state, opts } = e.data;
  try {
    const E = self.Engine;
    let result;
    if (type === 'shop') result = E.shopAdvise(state, opts);
    else if (type === 'sealCheck') result = E.sealCheck(state, sealAvgCache);
    else if (type === 'sealHand') result = E.sealOnHand(E.SEAL_BY_ID[state.sealId], state.hand, state.ctx, { deck: state.deck, build: state.build, base: state.base });
    else result = E.advise(state, opts);
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
