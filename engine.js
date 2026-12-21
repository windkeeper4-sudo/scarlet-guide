/*
 * Scarlet Gambit scoring engine and play/discard advisor.
 * Plain script: works in the browser (window/worker global `Engine`) and in Node (module.exports).
 */
(function (root) {
  'use strict';

  // ---------- Static game data ----------

  const SUITS = ['Rose', 'Feather', 'Snowflake', 'Moon'];
  const SUIT_ICONS = ['🌹', '🪶', '❄️', '🌙'];
  const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  const RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  const rankLabel = (r) => RANK_LABEL[r] || String(r);
  const cardValue = (r) => (r === 14 ? 11 : r > 10 ? 10 : r);

  // Hand types, weakest to strongest.
  const HC = 0, PAIR = 1, TWO_PAIR = 2, THREE = 3, STRAIGHT = 4, FLUSH = 5, FULL_HOUSE = 6, QUADS = 7, STRAIGHT_FLUSH = 8;
  const HANDS = [
    { name: 'High Card', chips: 10, int: 1, lager: 'Solo', step: [10, 1], verified: false },
    { name: 'One Pair', chips: 30, int: 2, lager: 'Golden', step: [15, 1], verified: false },
    { name: 'Two Pair', chips: 40, int: 2, lager: 'Double Strength', step: [20, 2], verified: true },
    { name: 'Three of a Kind', chips: 40, int: 3, lager: 'Triple Brew', step: [20, 2], verified: false },
    { name: 'Straight', chips: 40, int: 4, lager: 'Five Moons', step: [30, 3], verified: false },
    { name: 'Flush', chips: 50, int: 6, lager: 'Unity', step: [15, 3], verified: true },
    { name: 'Full House', chips: 60, int: 6, lager: 'Smokey', step: [25, 2], verified: false },
    { name: 'Four of a Kind', chips: 80, int: 8, lager: 'Quadra', step: [30, 3], verified: false },
    { name: 'Straight Flush', chips: 100, int: 10, lager: 'Ambrosia', step: [40, 4], verified: false },
  ];

  // Which hand types "contain" a given hand (Balatro-style), used by Informant conditions.
  const CONTAINS = {
    [PAIR]: [PAIR, TWO_PAIR, THREE, FULL_HOUSE, QUADS],
    [TWO_PAIR]: [TWO_PAIR, FULL_HOUSE],
    [THREE]: [THREE, FULL_HOUSE, QUADS],
    [STRAIGHT]: [STRAIGHT, STRAIGHT_FLUSH],
    [FLUSH]: [FLUSH, STRAIGHT_FLUSH],
    [FULL_HOUSE]: [FULL_HOUSE],
    [QUADS]: [QUADS],
    [STRAIGHT_FLUSH]: [STRAIGHT_FLUSH],
    [HC]: [HC, PAIR, TWO_PAIR, THREE, STRAIGHT, FLUSH, FULL_HOUSE, QUADS, STRAIGHT_FLUSH],
  };

  // Insignias that change scoring. Others (Bind, Data Leak) only affect money.
  const INSIGNIAS = {
    '': { name: 'None' },
    seize: { name: 'Seize (+30 Chips)', chips: 30 },
    seize50: { name: 'Seize+ (+50 Chips)', chips: 50 },
    bellow: { name: 'Bellow (+4 Integrity)', int: 4 },
    sacrifice: { name: 'Sacrifice (×2 Integrity, 25% break)', xint: 2 },
    lurk: { name: 'Lurk (×1.5 Integrity while held)', heldX: 1.5 },
    bind: { name: 'Bind (+3 Insider Info if held)' },
    dataleak: { name: 'Data Leak (money)' },
  };

  /*
   * Informant definitions. effect: 'chips' | 'int' | 'xint'.
   * trigger.kind:
   *   'card'      – once per scoring card matching filter {suits?, ranks?}
   *   'contains'  – played hand contains hand type trigger.hand
   *   'always'
   *   'discards'  – discards left >= trigger.min
   *   'allscore'  – 5 cards played and all 5 score
   *   'perInformant' – amount × number of Informants owned
   */
  const ODD = [14, 3, 5, 7, 9];
  const EVEN = [2, 4, 6, 8, 10];
  const INFORMANTS = [
    { id: 'synergy', name: 'Synergy Crown', price: 9, effect: 'chips', amount: 60, trigger: { kind: 'contains', hand: TWO_PAIR }, desc: '+60 Chips if the hand contains a Two Pair' },
    { id: 'synergyDelight', name: 'Synergy Crown (Delight)', price: null, effect: 'xint', amount: 1.5, trigger: { kind: 'contains', hand: TWO_PAIR }, desc: '×1.5 Integrity if the hand contains a Two Pair' },
    { id: 'crescent', name: 'Crescent Crown', price: 8, effect: 'int', amount: 3, trigger: { kind: 'card', suits: [3] }, desc: '+3 Integrity per scoring Moon card' },
    { id: 'bloodrose', name: 'Bloodrose Crown', price: null, effect: 'int', amount: 3, trigger: { kind: 'card', suits: [0] }, desc: '+3 Integrity per scoring Rose card' },
    { id: 'frost', name: 'Frost Crown', price: null, effect: 'int', amount: 3, trigger: { kind: 'card', suits: [2] }, desc: '+3 Integrity per scoring Snowflake card' },
    { id: 'twin', name: 'Twin Crown', price: 5, effect: 'int', amount: 8, trigger: { kind: 'contains', hand: PAIR }, desc: '+8 Integrity if the hand contains a Pair' },
    { id: 'acquaintances', name: 'Acquaintances', price: 4, effect: 'int', amount: 3, trigger: { kind: 'perInformant' }, desc: '+3 Integrity per Informant owned' },
    { id: 'convergence', name: 'Convergence Crown', price: null, effect: 'int', amount: 4, trigger: { kind: 'card', ranks: EVEN }, desc: '+4 Integrity per scoring even card (2–10)' },
    { id: 'cornered', name: 'Cornered Crown', price: null, effect: 'int', amount: 15, trigger: { kind: 'discards', min: 2 }, desc: '+15 Integrity with 2+ Discards left' },
    { id: 'completeSet', name: 'Complete Set', price: null, effect: 'int', amount: 4, trigger: { kind: 'allscore' }, desc: '+4 Integrity if all 5 played cards score' },
    { id: 'wonder', name: 'Wonder Crown', price: null, effect: 'chips', amount: 31, trigger: { kind: 'card', ranks: ODD }, desc: '+31 Chips per scoring A, 3, 5, 7 or 9' },
    { id: 'mirror', name: 'Mirror Crown (beta)', price: null, effect: 'int', amount: 10, trigger: { kind: 'contains', hand: TWO_PAIR }, desc: '+10 Integrity if the hand contains a Two Pair' },
    { id: 'coronation', name: 'Coronation (beta)', price: null, effect: 'xint', amount: 2, trigger: { kind: 'card', ranks: [12, 13] }, desc: '×2 Integrity per scoring King or Queen' },
  ];
  const INFORMANT_BY_ID = Object.fromEntries(INFORMANTS.map((i) => [i.id, i]));

  // ---------- Hand evaluation ----------

  // cards: array of {r, s}. Returns {type, scoring: [indices into cards]}.
  function evaluate(cards) {
    const n = cards.length;
    const byRank = new Map();
    for (let i = 0; i < n; i++) {
      const r = cards[i].r;
      if (!byRank.has(r)) byRank.set(r, []);
      byRank.get(r).push(i);
    }
    let isFlush = false, isStraight = false;
    if (n === 5) {
      const s0 = cards[0].s;
      isFlush = cards.every((c) => c.s === s0);
      if (byRank.size === 5) {
        const rs = [...byRank.keys()].sort((a, b) => a - b);
        if (rs[4] - rs[0] === 4) isStraight = true;
        else if (rs[4] === 14 && rs[0] === 2 && rs[3] === 5) isStraight = true; // A-2-3-4-5
      }
    }
    const all = [...Array(n).keys()];
    if (isStraight && isFlush) return { type: STRAIGHT_FLUSH, scoring: all };
    const groups = [...byRank.values()].sort((a, b) => b.length - a.length || cards[b[0]].r - cards[a[0]].r);
    if (groups[0].length >= 4) return { type: QUADS, scoring: groups[0].slice(0, 4) };
    if (groups[0].length === 3 && groups[1] && groups[1].length >= 2) return { type: FULL_HOUSE, scoring: all };
    if (isFlush) return { type: FLUSH, scoring: all };
    if (isStraight) return { type: STRAIGHT, scoring: all };
    if (groups[0].length === 3) return { type: THREE, scoring: groups[0] };
    if (groups[0].length === 2 && groups[1] && groups[1].length === 2) return { type: TWO_PAIR, scoring: groups[0].concat(groups[1]) };
    if (groups[0].length === 2) return { type: PAIR, scoring: groups[0] };
    return { type: HC, scoring: groups[0] ? [groups[0][0]] : [] };
  }

  function cardMatches(card, t) {
    if (t.suits && !t.suits.includes(card.s)) return false;
    if (t.ranks && !t.ranks.includes(card.r)) return false;
    return true;
  }

  /*
   * Score a play.
   * played: cards played; held: cards left in hand.
   * ctx: { hands: [{chips,int}], informants: [def,...] (in order), discardsLeft }
   * Assumes the player orders played cards with ×Integrity cards last (best order).
   */
  function scorePlay(played, held, ctx) {
    const ev = evaluate(played);
    const base = ctx.hands[ev.type];
    let chips = base.chips;
    let int = base.int;
    const cardInf = [], handInf = [];
    for (const inf of ctx.informants) (inf.trigger.kind === 'card' ? cardInf : handInf).push(inf);
    const xs = [];
    for (const idx of ev.scoring) {
      const c = played[idx];
      chips += cardValue(c.r);
      const ins = INSIGNIAS[c.ins || ''];
      if (ins) {
        if (ins.chips) chips += ins.chips;
        if (ins.int) int += ins.int;
        if (ins.xint) xs.push(ins.xint);
      }
      for (const inf of cardInf) {
        if (!cardMatches(c, inf.trigger)) continue;
        if (inf.effect === 'chips') chips += inf.amount;
        else if (inf.effect === 'int') int += inf.amount;
        else xs.push(inf.amount);
      }
    }
    for (const x of xs) int *= x;
    for (const c of held) {
      const ins = INSIGNIAS[c.ins || ''];
      if (ins && ins.heldX) int *= ins.heldX;
    }
    const contained = (h) => CONTAINS[h].includes(ev.type);
    for (const inf of handInf) {
      const t = inf.trigger;
      let times = 0;
      if (t.kind === 'always') times = 1;
      else if (t.kind === 'contains') times = contained(t.hand) ? 1 : 0;
      else if (t.kind === 'discards') times = ctx.discardsLeft >= t.min ? 1 : 0;
      else if (t.kind === 'allscore') times = played.length === 5 && ev.scoring.length === 5 ? 1 : 0;
      else if (t.kind === 'perInformant') times = ctx.informants.length;
      if (!times) continue;
      if (inf.effect === 'chips') chips += inf.amount * times;
      else if (inf.effect === 'int') int += inf.amount * times;
      else int *= Math.pow(inf.amount, times);
    }
    return { type: ev.type, scoring: ev.scoring, chips, int, score: Math.floor(chips * int) };
  }

  // Precomputed index subsets of an n-card hand, sizes lo..hi.
  const subsetCache = new Map();
  function subsets(n, lo, hi) {
    const key = n + ':' + lo + ':' + hi;
    if (subsetCache.has(key)) return subsetCache.get(key);
    const out = [];
    for (let m = 1; m < 1 << n; m++) {
      let k = 0;
      for (let x = m; x; x &= x - 1) k++;
      if (k < lo || k > hi) continue;
      const pick = [], rest = [];
      for (let i = 0; i < n; i++) (m & (1 << i) ? pick : rest).push(i);
      out.push({ pick, rest });
    }
    subsetCache.set(key, out);
    return out;
  }

  // Best play from a hand. Returns {pick, rest, score, ...} or null for an empty hand.
  function bestPlay(hand, ctx, keepTop) {
    const n = hand.length;
    if (!n) return keepTop ? [] : null;
    const subs = subsets(n, 1, Math.min(5, n));
    let best = null;
    const top = [];
    for (const sub of subs) {
      const played = sub.pick.map((i) => hand[i]);
      const held = sub.rest.map((i) => hand[i]);
      const res = scorePlay(played, held, ctx);
      // Tie-break: higher score, then fewer cards (fillers are chosen separately).
      if (!best || res.score > best.score || (res.score === best.score && sub.pick.length < best.pick.length)) {
        best = { pick: sub.pick, rest: sub.rest, ...res };
      }
      if (keepTop) top.push({ pick: sub.pick, rest: sub.rest, ...res });
    }
    if (keepTop) {
      // Best play of each hand type, best first.
      top.sort((a, b) => b.score - a.score || a.pick.length - b.pick.length);
      const seen = new Set(), uniq = [];
      for (const t of top) {
        const key = t.type;
        if (seen.has(key)) continue;
        seen.add(key);
        uniq.push(t);
        if (uniq.length >= keepTop) break;
      }
      return uniq;
    }
    return best;
  }

  // Fast best score only (used inside simulations).
  function bestScore(hand, ctx) {
    const n = hand.length;
    if (!n) return 0;
    const subs = subsets(n, 1, Math.min(5, n));
    let best = 0;
    for (const sub of subs) {
      const played = new Array(sub.pick.length);
      for (let i = 0; i < sub.pick.length; i++) played[i] = hand[sub.pick[i]];
      const held = new Array(sub.rest.length);
      for (let i = 0; i < sub.rest.length; i++) held[i] = hand[sub.rest[i]];
      const s = scorePlay(played, held, ctx).score;
      if (s > best) best = s;
    }
    return best;
  }

  // ---------- Random helpers ----------

  function rng(seed) {
    let a = seed >>> 0 || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function drawInto(deck, k, rand, out) {
    // Partial Fisher-Yates on a copy-free scratch array.
    const n = deck.length;
    const idx = drawInto.scratch && drawInto.scratch.length >= n ? drawInto.scratch : (drawInto.scratch = new Array(n));
    for (let i = 0; i < n; i++) idx[i] = i;
    const m = Math.min(k, n);
    for (let i = 0; i < m; i++) {
      const j = i + Math.floor(rand() * (n - i));
      const t = idx[i]; idx[i] = idx[j]; idx[j] = t;
      out.push(deck[idx[i]]);
    }
    return out;
  }

  // ---------- Advisor ----------

  /*
   * state: {
   *   hand: [{r,s,ins}], deck: [{r,s}] (draw pile), hands, informants (defs), discardsLeft,
   *   playsLeft, needed (score still needed this round, or 0 if unknown), maxDiscard, handSize
   * }
   * opts: { sims1, sims2, finalists, seed }
   */
  function advise(state, opts) {
    opts = Object.assign({ sims1: 40, sims2: 400, finalists: 10, seed: 12345 }, opts || {});
    const ctx = { hands: state.hands, informants: state.informants, discardsLeft: state.discardsLeft };
    const hand = state.hand;
    const needed = state.needed > 0 ? state.needed : 0;
    const cap = (s) => (needed ? Math.min(s, needed) : s);

    const topPlays = bestPlay(hand, ctx, 5);
    const now = topPlays[0] || null;
    const result = { now, topPlays, discards: [], recommendation: null, needed };
    if (!now) {
      result.recommendation = { action: 'none', reason: 'Add the cards in your hand first.' };
      return result;
    }
    now.fillers = fillerCards(hand, now, ctx);

    if (needed && now.score >= needed) {
      result.recommendation = { action: 'play', reason: 'This play clears the round now.' };
      return result;
    }
    if (state.discardsLeft <= 0 || !state.deck.length) {
      result.recommendation = { action: 'play', reason: state.discardsLeft <= 0 ? 'No Discards left, so play your best hand.' : 'The draw pile is empty.' };
      return result;
    }

    // Discard simulation.
    const ctxAfter = { hands: state.hands, informants: state.informants, discardsLeft: state.discardsLeft - 1 };
    const maxD = Math.min(state.maxDiscard || 5, hand.length, state.deck.length);
    const options = subsets(hand.length, 1, maxD).map((sub) => ({ discard: sub.pick, keep: sub.rest, n: 0, sum: 0, capSum: 0, wins: 0 }));
    const rand = rng(opts.seed);
    const refill = (state.handSize || hand.length);
    function simulate(opt, sims) {
      const kept = opt.keep.map((i) => hand[i]);
      const k = Math.max(0, refill - kept.length);
      for (let t = 0; t < sims; t++) {
        const h = kept.slice();
        drawInto(state.deck, k, rand, h);
        const s = bestScore(h, ctxAfter);
        opt.n++; opt.sum += s; opt.capSum += cap(s);
        if (needed && s >= needed) opt.wins++;
      }
    }
    for (const o of options) simulate(o, opts.sims1);
    const val = (o) => o.capSum / o.n;
    options.sort((a, b) => val(b) - val(a));
    const finalists = options.slice(0, opts.finalists);
    for (const o of finalists) { o.n = 0; o.sum = 0; o.capSum = 0; o.wins = 0; simulate(o, opts.sims2); }
    finalists.sort((a, b) => val(b) - val(a) || a.discard.length - b.discard.length);
    result.discards = finalists.slice(0, 5).map((o) => ({
      discard: o.discard, keep: o.keep,
      mean: o.sum / o.n, capped: o.capSum / o.n,
      winChance: needed ? o.wins / o.n : null,
    }));

    const bestD = result.discards[0];
    const nowVal = cap(now.score);
    const margin = 1.05;
    if (bestD && bestD.capped > nowVal * margin) {
      result.recommendation = {
        action: 'discard',
        reason: needed
          ? `Discarding these gives a ${Math.round(bestD.winChance * 100)}% chance to clear the round on your next play and an average best hand of ${Math.round(bestD.mean).toLocaleString()} points, versus ${now.score.toLocaleString()} if you play now. Discards don't cost a Play, and every Play you save pays 1 extra Insider Info.`
          : `Discarding these raises your expected best hand to about ${Math.round(bestD.mean).toLocaleString()} points, versus ${now.score.toLocaleString()} if you play now.`,
      };
    } else {
      result.recommendation = {
        action: 'play',
        reason: `No discard improves on this by more than 5% on average${needed ? ' toward the points you still need' : ''}, so play it and keep your Discards.`,
      };
    }
    return result;
  }

  // Extra non-scoring cards to add to a play so they get cycled out for free (score unchanged).
  function fillerCards(hand, play, ctx) {
    const space = 5 - play.pick.length;
    if (space <= 0) return [];
    const candidates = play.rest
      .filter((i) => !(INSIGNIAS[hand[i].ins || ''] || {}).heldX)
      .sort((a, b) => hand[a].r - hand[b].r);
    let pick = play.pick.slice(), rest = play.rest.slice();
    const fillers = [];
    for (const i of candidates) {
      if (fillers.length >= space) break;
      const p2 = pick.concat(i), r2 = rest.filter((x) => x !== i);
      const s = scorePlay(p2.map((x) => hand[x]), r2.map((x) => hand[x]), ctx).score;
      if (s >= play.score) { pick = p2; rest = r2; fillers.push(i); }
    }
    return fillers;
  }

  const Engine = {
    SUITS, SUIT_ICONS, RANKS, rankLabel, cardValue, HANDS, INSIGNIAS, INFORMANTS, INFORMANT_BY_ID,
    HAND_TYPES: { HC, PAIR, TWO_PAIR, THREE, STRAIGHT, FLUSH, FULL_HOUSE, QUADS, STRAIGHT_FLUSH },
    evaluate, scorePlay, bestPlay, bestScore, advise, subsets, rng,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  else root.Engine = Engine;
})(typeof self !== 'undefined' ? self : this);
