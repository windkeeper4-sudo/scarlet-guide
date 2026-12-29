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
  const ODD = [14, 3, 5, 7, 9];
  const EVEN = [2, 4, 6, 8, 10];
  const FACE = [11, 12, 13];

  // Hand types, weakest to strongest.
  const HC = 0, PAIR = 1, TWO_PAIR = 2, THREE = 3, STRAIGHT = 4, FLUSH = 5, FULL_HOUSE = 6, QUADS = 7, STRAIGHT_FLUSH = 8;
  const HANDS = [
    { name: 'High Card', chips: 10, int: 1, lager: 'Solo', step: [10, 2], verified: true },
    { name: 'One Pair', chips: 30, int: 2, lager: 'Golden', step: [15, 2], verified: true },
    { name: 'Two Pair', chips: 40, int: 2, lager: 'Double Strength', step: [20, 2], verified: true },
    { name: 'Three of a Kind', chips: 40, int: 3, lager: 'Triple Brew', step: [20, 2], verified: true },
    { name: 'Straight', chips: 40, int: 4, lager: 'Five Moons', step: [30, 3], verified: true },
    { name: 'Flush', chips: 50, int: 6, lager: 'Unity', step: [15, 3], verified: true },
    { name: 'Full House', chips: 60, int: 6, lager: 'Smokey', step: [25, 3], verified: true },
    { name: 'Four of a Kind', chips: 80, int: 8, lager: 'Quadra', step: [40, 4], verified: true },
    { name: 'Straight Flush', chips: 100, int: 10, lager: 'Ambrosia', step: [40, 5], verified: true },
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
  };

  // Insignias (one per card). Effects without numbers in any guide have no scoring effect here.
  const INSIGNIAS = {
    '': { name: 'No Insignia' },
    seize: { name: 'Seize (+30 Chips)', chips: 30 },
    bellow: { name: 'Bellow (+4 Integrity)', int: 4 },
    sacrifice: { name: 'Sacrifice (×2 Integrity)', xint: 2 },
    lurk: { name: 'Lurk (×1.5 while held)', heldX: 1.5 },
    chaos: { name: 'Chaos (+50 Chips, no rank/suit)', chips: 50, chaos: true },
    morph: { name: 'Morph (counts as any suit)', wild: true },
    bind: { name: 'Bind (3 Insider Info if held at round end)' },
    // Opportune Chance: 20% for +20 Integrity, scored here at its average of +4.
    chance: { name: 'Chance (20%: +20 Integrity, about +4)', int: 4 },
  };
  // Emotions (from Deterrence, Affectation, Ingratiation seals), tracked separately from the Insignia.
  const EMOTIONS = {
    '': { name: 'No emotion' },
    fear: { name: 'Fear (+50 Chips)', chips: 50 },
    cunning: { name: 'Cunning (+10 Integrity)', int: 10 },
    delight: { name: 'Delight (×1.5 Integrity)', xint: 1.5 },
    fervour: { name: 'Fervour (+1 Informant slot)', slot: 1 },
  };

  /*
   * Informants. Data from tooltip.gg's Scarlet Gambit planner (Dec 2026).
   * fx: list of effects. Each effect has a kind and chips / int / xint amounts.
   *   card      – per scoring card (and per retrigger) matching filter {suits, ranks, face, plain}
   *   contains  – played hand contains hand type `hand`
   *   perDiscard – × discards left
   *   discards  – discards left >= min
   *   perInformant – × Informants owned
   *   allscore  – 5 cards played and all score
   *   scored    – exactly `eq` played cards score
   *   unscoredEq – exactly `eq` played cards don't score
   *   perUnscored – × played cards that don't score
   *   diversity – 2+ scoring cards with different point values
   *   cajoling  – contains Straight and 3 cards of one suit
   *   lastPlay  – this is the last Play of the round
 *   always    – every hand (custom Informants)
   *   counter   – scales with a number the player enters (count); xint is +per×count
   *   retrigger – scoring cards matching filter trigger once more
   *   rule      – changes hand rules: radiatio, clemency, leap, alliance, ensemble, devouring
   * Informants with no fx have no direct effect on a hand's score.
   */
  const C = 'Common', R = 'Rare', EP = 'Epic', SU = 'Supreme';
  const INFORMANTS = [
    { id: 'frost', name: 'Frost Crown', rarity: C, price: 5, desc: '+3 Integrity per scoring Snowflake card', fx: [{ kind: 'card', suits: [2], int: 3 }] },
    { id: 'bloodrose', name: 'Bloodrose Crown', rarity: C, price: 5, desc: '+3 Integrity per scoring Rose card', fx: [{ kind: 'card', suits: [0], int: 3 }] },
    { id: 'crescent', name: 'Crescent Crown', rarity: C, price: 5, desc: '+3 Integrity per scoring Moon card', fx: [{ kind: 'card', suits: [3], int: 3 }] },
    { id: 'windswept', name: 'Windswept Crown', rarity: C, price: 5, desc: '+3 Integrity per scoring Feather card', fx: [{ kind: 'card', suits: [1], int: 3 }] },
    { id: 'pair', name: 'Pair Crown', rarity: C, price: 3, desc: '+8 Integrity if the hand contains a Pair', fx: [{ kind: 'contains', hand: PAIR, int: 8 }] },
    { id: 'twin', name: 'Twin Crown', rarity: C, price: 5, desc: '+8 Integrity if the hand contains a Pair', fx: [{ kind: 'contains', hand: PAIR, int: 8 }] },
    { id: 'trio', name: 'Trio Crown', rarity: C, price: 4, desc: '+12 Integrity if the hand contains Three of a Kind', fx: [{ kind: 'contains', hand: THREE, int: 12 }] },
    { id: 'mirror', name: 'Mirror Crown', rarity: C, price: 5, desc: '+10 Integrity if the hand contains a Two Pair', fx: [{ kind: 'contains', hand: TWO_PAIR, int: 10 }] },
    { id: 'flow', name: 'Flow Crown', rarity: C, price: 4, desc: '+12 Integrity if the hand contains a Straight', fx: [{ kind: 'contains', hand: STRAIGHT, int: 12 }] },
    { id: 'family', name: 'Family Crown', rarity: C, price: 4, desc: '+10 Integrity if the hand contains a Flush', fx: [{ kind: 'contains', hand: FLUSH, int: 10 }] },
    { id: 'gemini', name: 'Gemini Crown', rarity: C, price: 3, desc: '+50 Chips if the hand contains a Pair', fx: [{ kind: 'contains', hand: PAIR, chips: 50 }] },
    { id: 'triple', name: 'Triple Crown', rarity: C, price: 4, desc: '+80 Chips if the hand contains Three of a Kind', fx: [{ kind: 'contains', hand: THREE, chips: 80 }] },
    { id: 'synergy', name: 'Synergy Crown', rarity: C, price: 4, desc: '+60 Chips if the hand contains a Two Pair', fx: [{ kind: 'contains', hand: TWO_PAIR, chips: 60 }] },
    { id: 'consecutive', name: 'Consecutive Crown', rarity: C, price: 4, desc: '+60 Chips if the hand contains a Straight', fx: [{ kind: 'contains', hand: STRAIGHT, chips: 60 }] },
    { id: 'lineage', name: 'Lineage Crown', rarity: C, price: 4, desc: '+60 Chips if the hand contains a Flush', fx: [{ kind: 'contains', hand: FLUSH, chips: 60 }] },
    { id: 'rhythm', name: 'Rhythm Crown', rarity: C, price: 5, desc: '+15 Chips if the hand contains a Straight', fx: [{ kind: 'contains', hand: STRAIGHT, chips: 15 }] },
    { id: 'radiatio', name: 'Radiatio', rarity: C, price: 3, desc: 'Every played card scores', fx: [{ kind: 'rule', rule: 'radiatio' }] },
    { id: 'silverium', name: 'Silverium Insight', rarity: C, price: 6, desc: '+4 Insider Info at round end (no score effect)', fx: [] },
    { id: 'frugality', name: 'Frugality', rarity: C, price: 5, desc: '+25 Chips per Discard left', fx: [{ kind: 'perDiscard', chips: 25 }] },
    { id: 'chronicle', name: "Commoner's Chronicle", rarity: C, price: 5, desc: '+5 Insider Info for discarding 2+ Insignia cards at once (no score effect)', fx: [] },
    { id: 'elite', name: 'Elite Privilege', rarity: C, price: 4, desc: '+30 Chips per scoring face card', fx: [{ kind: 'card', face: true, chips: 30 }] },
    { id: 'debut', name: 'Grand Debut', rarity: C, price: 5, desc: '+6 Integrity per scoring face card', fx: [{ kind: 'card', face: true, int: 6 }] },
    { id: 'cornered', name: 'Cornered Crown', rarity: C, price: 5, desc: '+15 Integrity with 2+ Discards left', fx: [{ kind: 'discards', min: 2, int: 15 }] },
    { id: 'acquaintances', name: 'Acquaintances', rarity: C, price: 4, desc: '+3 Integrity per Informant owned', fx: [{ kind: 'perInformant', int: 3 }] },
    { id: 'convergence', name: 'Convergence Crown', rarity: C, price: 4, desc: '+4 Integrity per scoring 2, 4, 6, 8 or 10', fx: [{ kind: 'card', ranks: EVEN, int: 4 }] },
    { id: 'wonder', name: 'Wonder Crown', rarity: C, price: 4, desc: '+31 Chips per scoring A, 3, 5, 7 or 9', fx: [{ kind: 'card', ranks: ODD, chips: 31 }] },
    { id: 'privileged', name: 'The Privileged', rarity: C, price: 4, desc: 'Hand size +1 (set Hand size below)', fx: [{ kind: 'meta', handSize: 1 }] },
    { id: 'fastidious', name: 'The Fastidious', rarity: C, price: 4, desc: 'Discards +1 (set Discards below)', fx: [{ kind: 'meta', discards: 1 }] },
    { id: 'ouroboros', name: 'Ouroboros Crown', rarity: C, price: 4, desc: '+1 Discard per 2 Insignia cards played this round', fx: [] },
    { id: 'doubleDealer', name: 'Double Dealer', rarity: C, price: 5, desc: '+0.1× Integrity each time you win in 1 Play', fx: [{ kind: 'counter', xint: 0.1, label: 'one-Play wins so far' }] },
    { id: 'diversity', name: 'Diversity Set', rarity: C, price: 3, desc: '+60 Chips if 2+ scoring cards have different values', fx: [{ kind: 'diversity', chips: 60 }] },
    { id: 'cajoling', name: 'Cajoling', rarity: C, price: 5, desc: '+50 Chips with a Straight that has 3 cards of one suit', fx: [{ kind: 'cajoling', chips: 50 }] },
    { id: 'completeSet', name: 'Complete Set', rarity: C, price: 5, desc: '+4 Integrity if all 5 played cards score', fx: [{ kind: 'allscore', int: 4 }] },
    { id: 'duality', name: 'Duality Crown', rarity: C, price: 4, desc: '+15 Integrity if exactly 2 played cards score', fx: [{ kind: 'scored', eq: 2, int: 15 }] },
    { id: 'sacrificial', name: 'Sacrificial Crown', rarity: C, price: 3, desc: '+20 Chips per played card that does not score', fx: [{ kind: 'perUnscored', chips: 20 }] },
    { id: 'heir', name: 'Heir Crown', rarity: C, price: 5, desc: '+3 Chips and +2 Integrity per scoring card with no Insignia', fx: [{ kind: 'card', plain: true, chips: 3, int: 2 }] },
    { id: 'waxCollector', name: 'Wax Collector', rarity: R, price: 6, desc: '+0.1× Integrity per Wax Seal used', fx: [{ kind: 'counter', xint: 0.1, label: 'Wax Seals used' }] },
    { id: 'clemency', name: 'Clemency', rarity: R, price: 7, desc: 'Flushes and Straights can be made with 4 cards', fx: [{ kind: 'rule', rule: 'clemency' }] },
    { id: 'alliance', name: 'Alliance', rarity: R, price: 7, desc: 'Moon and Rose count as one suit, Snowflake and Feather as another', fx: [{ kind: 'rule', rule: 'alliance' }] },
    { id: 'theDeal', name: 'The Deal', rarity: R, price: 7, desc: 'Hand size −1, Discards +3 (set them below)', fx: [{ kind: 'meta', handSize: -1, discards: 3 }] },
    { id: 'betrayal', name: 'Betrayal', rarity: R, price: 6, desc: '+5 Chips per face card discarded', fx: [{ kind: 'counter', chips: 5, label: 'face cards discarded' }] },
    { id: 'oddSupremacy', name: 'Odd Supremacy', rarity: R, price: 8, desc: 'Scoring A, 3, 5, 7, 9 trigger one extra time', fx: [{ kind: 'retrigger', ranks: ODD }] },
    { id: 'evenSupremacy', name: 'Even Supremacy', rarity: R, price: 6, desc: 'Scoring 2, 4, 6, 8, 10 trigger one extra time', fx: [{ kind: 'retrigger', ranks: EVEN }] },
    { id: 'leap', name: 'Leap of Faith', rarity: R, price: 7, desc: 'Straights can skip one rank between cards', fx: [{ kind: 'rule', rule: 'leap' }] },
    { id: 'chaosCrown', name: 'Chaos Crown', rarity: R, price: 6, desc: '+25 Chips per Chaos card in deck', fx: [{ kind: 'counter', chips: 25, label: 'Chaos cards in deck' }] },
    { id: 'benevolent', name: 'The Benevolent', rarity: R, price: 7, desc: '+0.2× Integrity per card added to the deck', fx: [{ kind: 'counter', xint: 0.2, label: 'cards added to deck' }] },
    { id: 'chaosSummoner', name: 'Chaos Summoner', rarity: R, price: 6, desc: 'Adds a Chaos card to the deck each round', fx: [] },
    { id: 'fortune', name: 'Fortune Crown', rarity: R, price: 5, desc: '25% chance to level up played hands', fx: [] },
    { id: 'finalThroes', name: 'Final Throes', rarity: R, price: 6, desc: '×3 Integrity on the last Play of each round', fx: [{ kind: 'lastPlay', xint: 3 }] },
    { id: 'quaffer', name: 'Professional Quaffer', rarity: R, price: 6, desc: '+1 Insider Info per Lager drunk (no score effect)', fx: [] },
    { id: 'lurker', name: 'The Lurker', rarity: R, price: 7, desc: '+0.15× Integrity per 2 Insignia cards in deck', fx: [{ kind: 'counter', xint: 0.15, label: 'pairs of Insignia cards in deck' }] },
    { id: 'devouring', name: 'Devouring Crown', rarity: R, price: 7, desc: 'Played cards lose Insignia effects; grows +0.1× Integrity', fx: [{ kind: 'rule', rule: 'devouring' }, { kind: 'counter', xint: 0.1, label: 'Insignias devoured' }] },
    { id: 'goodwill', name: 'Goodwill Crown', rarity: R, price: 6, desc: 'Adds (level total × 2) Integrity (enter its current bonus)', fx: [{ kind: 'counter', int: 1, label: 'current Integrity bonus' }] },
    { id: 'favoured', name: 'Favoured Crown', rarity: R, price: 7, desc: '+1 Two Pair level per 4 Two Pairs played (press + under Hand levels)', fx: [] },
    { id: 'streak', name: 'Streak Crown', rarity: R, price: 4, desc: '+12 Insider Info for High Cards played in a row (no score effect)', fx: [] },
    { id: 'higherEd', name: 'Higher Education', rarity: R, price: 5, desc: 'More Chips per level of the hand played (enter its current bonus)', fx: [{ kind: 'counter', chips: 1, label: 'current Chips bonus' }] },
    { id: 'thief', name: 'Thief', rarity: R, price: 6, desc: '+20 Chips per destroyed card', fx: [{ kind: 'counter', chips: 20, label: 'cards destroyed' }] },
    { id: 'assassin', name: 'Assassin', rarity: R, price: 6, desc: '+10 Integrity per card your deck is short of 52', fx: [{ kind: 'counter', int: 10, label: 'cards missing from deck' }] },
    { id: 'speculator', name: 'Speculator', rarity: R, price: 6, desc: '+0.2× Integrity per Chance Insignia triggered', fx: [{ kind: 'counter', xint: 0.2, label: 'Chance triggers' }] },
    { id: 'miser', name: 'Miser', rarity: R, price: 6, desc: 'Hand size +2, Plays −1 (set them below)', fx: [{ kind: 'meta', handSize: 2, plays: -1 }] },
    { id: 'highStability', name: 'High Stability', rarity: R, price: 6, desc: '+10 Integrity if exactly 2 played cards don\'t score', fx: [{ kind: 'unscoredEq', eq: 2, int: 10 }] },
    { id: 'familyTies', name: 'Family Ties', rarity: EP, price: 8, desc: '×2 Integrity if the hand contains a Flush', fx: [{ kind: 'contains', hand: FLUSH, xint: 2 }] },
    { id: 'narrow', name: 'Straight and Narrow', rarity: EP, price: 8, desc: '×3 Integrity if the hand contains a Straight', fx: [{ kind: 'contains', hand: STRAIGHT, xint: 3 }] },
    { id: 'ensemble', name: 'Ensemble', rarity: EP, price: 5, desc: 'All cards count as face cards', fx: [{ kind: 'rule', rule: 'ensemble' }] },
    { id: 'encore', name: 'Encore', rarity: EP, price: 6, desc: 'Scoring face cards trigger one extra time', fx: [{ kind: 'retrigger', face: true }] },
    { id: 'solitary', name: 'Solitary Crown', rarity: EP, price: 8, desc: '+4 Integrity per played card that does not score', fx: [{ kind: 'perUnscored', int: 4 }] },
    { id: 'horned', name: 'Horned Crown', rarity: EP, price: 8, desc: 'High Card plays give scored cards a random Insignia', fx: [] },
    { id: 'collector', name: 'Collector', rarity: EP, price: 8, desc: '+0.3× Integrity per different Insignia type in starting deck', fx: [{ kind: 'counter', xint: 0.3, label: 'Insignia types in deck' }] },
    { id: 'austerity', name: 'Austerity', rarity: SU, price: 8, desc: '+0.3× Integrity each round ended with 3+ Discards left', fx: [{ kind: 'counter', xint: 0.3, label: 'rounds ended with 3+ Discards' }] },
    { id: 'coronation', name: 'Coronation', rarity: SU, price: 8, desc: '×2 Integrity per scoring King or Queen', fx: [{ kind: 'card', ranks: [12, 13], xint: 2 }] },
    { id: 'refreshing', name: 'Refreshing Approach', rarity: SU, price: 8, desc: '+20 Chips and +0.1× Integrity per shop reroll', fx: [{ kind: 'counter', chips: 20, xint: 0.1, label: 'shop rerolls' }] },
    { id: 'spy', name: 'Spy', rarity: SU, price: 8, desc: '+0.3× Integrity per face card destroyed', fx: [{ kind: 'counter', xint: 0.3, label: 'face cards destroyed' }] },
  ];
  const INFORMANT_BY_ID = Object.fromEntries(INFORMANTS.map((i) => [i.id, i]));

  // ---------- Preparing a context ----------

  /*
   * ctx: { hands, informants: [{def, count}], discardsLeft, playsLeft }
   * Splits Informant effects once so scoring inside simulations is fast.
   */
  function prep(ctx) {
    if (ctx._p) return ctx._p;
    const p = { card: [], hand: [], retrig: [], rules: {} };
    for (const entry of ctx.informants) {
      const def = entry.def || entry;
      const count = entry.count || 0;
      for (const fx of def.fx || []) {
        if (fx.kind === 'card') p.card.push(fx);
        else if (fx.kind === 'retrigger') p.retrig.push(fx);
        else if (fx.kind === 'rule') p.rules[fx.rule] = true;
        else p.hand.push({ fx, count });
      }
    }
    p.nInf = ctx.informants.length;
    Object.defineProperty(ctx, '_p', { value: p, enumerable: false });
    return p;
  }

  // ---------- Hand evaluation ----------

  const isChaos = (c) => c.ins === 'chaos';
  const isWild = (c) => c.ins === 'morph';

  // Longest run of consecutive ranks (with optional 1-rank gaps). Returns indices or null.
  function findStraight(cards, need, leap) {
    const idxByRank = new Map();
    cards.forEach((c, i) => {
      if (isChaos(c)) return;
      if (!idxByRank.has(c.r)) idxByRank.set(c.r, i);
      if (c.r === 14 && !idxByRank.has(1)) idxByRank.set(1, i);
    });
    const ranks = [...idxByRank.keys()].sort((a, b) => a - b);
    const maxGap = leap ? 2 : 1;
    let best = null, run = [];
    for (let i = 0; i < ranks.length; i++) {
      if (run.length && ranks[i] - ranks[i - 1] <= maxGap) run.push(ranks[i]);
      else run = [ranks[i]];
      if (run.length >= need) {
        const idx = run.slice(-5).map((r) => idxByRank.get(r));
        if (new Set(idx).size >= need && (!best || idx.length >= best.length)) best = [...new Set(idx)];
      }
    }
    return best;
  }

  function findFlush(cards, need, alliance) {
    const group = (s) => (alliance ? (s === 0 || s === 3 ? 0 : 1) : s);
    let best = null;
    for (let g = 0; g < 4; g++) {
      const idx = [];
      cards.forEach((c, i) => { if (!isChaos(c) && (isWild(c) || group(c.s) === g)) idx.push(i); });
      if (idx.length >= need && (!best || idx.length > best.length)) best = idx;
    }
    return best;
  }

  // cards: array of {r, s, ins}. Returns {type, scoring: [indices into cards]}.
  function evaluate(cards, rules) {
    rules = rules || {};
    const n = cards.length;
    const need = rules.clemency ? 4 : 5;
    const byRank = new Map();
    for (let i = 0; i < n; i++) {
      if (isChaos(cards[i])) continue;
      const r = cards[i].r;
      if (!byRank.has(r)) byRank.set(r, []);
      byRank.get(r).push(i);
    }
    const chaosIdx = [];
    for (let i = 0; i < n; i++) if (isChaos(cards[i])) chaosIdx.push(i);
    const withChaos = (idx) => [...new Set(idx.concat(chaosIdx))].sort((a, b) => a - b);
    const all = [...Array(n).keys()];
    const out = (type, idx) => ({ type, scoring: rules.radiatio ? all : withChaos(idx) });

    const fl = n >= need ? findFlush(cards, need, rules.alliance) : null;
    const st = n >= need ? findStraight(cards, need, rules.leap) : null;
    if (fl && st) return out(STRAIGHT_FLUSH, fl.concat(st));
    const groups = [...byRank.values()].sort((a, b) => b.length - a.length || cards[b[0]].r - cards[a[0]].r);
    const g0 = groups[0] || [], g1 = groups[1] || [];
    if (g0.length >= 4) return out(QUADS, g0.slice(0, 4));
    if (g0.length === 3 && g1.length >= 2) return out(FULL_HOUSE, g0.concat(g1.slice(0, 2)));
    if (fl) return out(FLUSH, fl);
    if (st) return out(STRAIGHT, st);
    if (g0.length === 3) return out(THREE, g0);
    if (g0.length === 2 && g1.length === 2) return out(TWO_PAIR, g0.concat(g1));
    if (g0.length === 2) return out(PAIR, g0);
    return out(HC, g0.length ? [g0[0]] : []);
  }

  function matches(card, f, rules) {
    if (isChaos(card)) return false;
    if (f.suits && !(isWild(card) || f.suits.includes(card.s))) return false;
    if (f.ranks && !f.ranks.includes(card.r)) return false;
    if (f.face && !(rules.ensemble || FACE.includes(card.r))) return false;
    if (f.plain && (card.ins || card.emo)) return false;
    return true;
  }

  /*
   * Score a play. played: cards played; held: cards left in hand.
   * Order: hand base, then each scoring card (with retriggers) adds its Chips, Insignia, emotion and
   * per-card Informant bonuses; card × effects apply after the adds (cards with × go last);
   * held Lurk cards; then hand-level Informants top to bottom.
   */
  function scorePlay(played, held, ctx) {
    const p = prep(ctx);
    const rules = p.rules;
    const ev = evaluate(played, rules);
    const base = ctx.hands[ev.type];
    let chips = base.chips;
    let int = base.int;
    const xs = [];
    for (const idx of ev.scoring) {
      const c = played[idx];
      let times = 1;
      for (const rt of p.retrig) if (matches(c, rt, rules)) times++;
      for (let t = 0; t < times; t++) {
        if (!isChaos(c)) chips += cardValue(c.r);
        if (!rules.devouring) {
          const ins = INSIGNIAS[c.ins || ''];
          if (ins) {
            if (ins.chips) chips += ins.chips;
            if (ins.int) int += ins.int;
            if (ins.xint) xs.push(ins.xint);
          }
        }
        const emo = EMOTIONS[c.emo || ''];
        if (emo) {
          if (emo.chips) chips += emo.chips;
          if (emo.int) int += emo.int;
          if (emo.xint) xs.push(emo.xint);
        }
        for (const fx of p.card) {
          if (!matches(c, fx, rules)) continue;
          if (fx.chips) chips += fx.chips;
          if (fx.int) int += fx.int;
          if (fx.xint) xs.push(fx.xint);
        }
      }
    }
    for (const x of xs) int *= x;
    if (!rules.devouring) {
      for (const c of held) {
        const ins = INSIGNIAS[c.ins || ''];
        if (ins && ins.heldX) int *= ins.heldX;
      }
    }
    const nScored = ev.scoring.length;
    const nUnscored = played.length - nScored;
    const contains = (h) => CONTAINS[h].includes(ev.type);
    for (const { fx, count } of p.hand) {
      let times = 0;
      switch (fx.kind) {
        case 'always': times = 1; break;
        case 'contains': times = contains(fx.hand) ? 1 : 0; break;
        case 'perDiscard': times = ctx.discardsLeft; break;
        case 'discards': times = ctx.discardsLeft >= fx.min ? 1 : 0; break;
        case 'perInformant': times = p.nInf; break;
        case 'allscore': times = played.length === 5 && nScored === 5 ? 1 : 0; break;
        case 'scored': times = nScored === fx.eq ? 1 : 0; break;
        case 'unscoredEq': times = nUnscored === fx.eq ? 1 : 0; break;
        case 'perUnscored': times = nUnscored; break;
        case 'diversity': times = new Set(ev.scoring.map((i) => (isChaos(played[i]) ? 0 : cardValue(played[i].r)))).size >= 2 ? 1 : 0; break;
        case 'cajoling': {
          if (!contains(STRAIGHT)) break;
          const bySuit = [0, 0, 0, 0];
          for (const c of played) if (!isChaos(c)) bySuit[c.s]++;
          times = Math.max(...bySuit) >= 3 ? 1 : 0;
          break;
        }
        case 'lastPlay': times = ctx.playsLeft === 1 ? 1 : 0; break;
        case 'counter': {
          if (!count) break;
          if (fx.chips) chips += fx.chips * count;
          if (fx.int) int += fx.int * count;
          if (fx.xint) int *= 1 + fx.xint * count;
          continue;
        }
        default: times = 0;
      }
      if (!times) continue;
      if (fx.chips) chips += fx.chips * times;
      if (fx.int) int += fx.int * times;
      if (fx.xint) int *= Math.pow(fx.xint, times);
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

  // Best play from a hand. With keepTop, returns the best play of each hand type (best first).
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
      top.sort((a, b) => b.score - a.score || a.pick.length - b.pick.length);
      const seen = new Set(), uniq = [];
      for (const t of top) {
        if (seen.has(t.type)) continue;
        seen.add(t.type);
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
    const ctx = { hands: state.hands, informants: state.informants, discardsLeft: state.discardsLeft, playsLeft: state.playsLeft };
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
    const ctxAfter = { hands: state.hands, informants: state.informants, discardsLeft: state.discardsLeft - 1, playsLeft: state.playsLeft };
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

  // ---------- Table Service (shop) advisor ----------

  /*
   * Wax Seals. apply: what the seal does to each chosen card.
   *   ins / emo – sets an Insignia or emotion; suit – changes suit (not J, Q, K);
   *   duplicate – copies the card; destroy – removes the card; money – Data Leak.
   * n: how many cards it can target.
   */
  const SEALS = [
    { id: 'empowerment', name: 'Empowerment', price: 3, n: 2, apply: { ins: 'bellow' }, desc: 'Bellow (+4 Integrity) on 2 cards' },
    { id: 'ascension', name: 'Ascension', price: 3, n: 2, apply: { ins: 'seize' }, desc: 'Seize (+30 Chips) on 2 cards' },
    { id: 'alchemy', name: 'Alchemy', price: 3, n: 1, apply: { ins: 'morph' }, desc: 'Morph (any suit) on 1 card' },
    { id: 'transformation', name: 'Transformation', price: 3, n: 1, apply: { ins: 'chaos' }, desc: 'Chaos (+50 Chips, no rank or suit) on 1 card' },
    { id: 'disappearance', name: 'Disappearance', price: 3, n: 1, apply: { ins: 'lurk' }, desc: 'Lurk (×1.5 while held) on 1 card' },
    { id: 'offering', name: 'Offering', price: 3, n: 1, apply: { ins: 'sacrifice' }, desc: 'Sacrifice (×2 Integrity, 25% break) on 1 card' },
    { id: 'chains', name: 'Chains', price: 3, n: 1, apply: { ins: 'bind' }, desc: 'Bind (3 Insider Info if held) on 1 card' },
    { id: 'opportunity', name: 'Opportunity', price: 3, n: 1, apply: { ins: 'chance' }, desc: 'Chance (20%: +20 Integrity) on 1 card' },
    { id: 'deterrence', name: 'Deterrence', price: 5, n: 1, apply: { emo: 'fear' }, desc: 'Fear (+50 Chips) on 1 card' },
    { id: 'affectation', name: 'Affectation', price: 6, n: 1, apply: { emo: 'cunning' }, desc: 'Cunning (+10 Integrity) on 1 card' },
    { id: 'ingratiation', name: 'Ingratiation', price: 7, n: 1, apply: { emo: 'delight' }, desc: 'Delight (×1.5 Integrity) on 1 card' },
    { id: 'frostOver', name: 'Frost Over', price: 2, n: 3, apply: { suit: 2 }, desc: 'Up to 3 cards become Snowflakes' },
    { id: 'spoutWings', name: 'Spout Wings', price: 2, n: 3, apply: { suit: 1 }, desc: 'Up to 3 cards become Feathers' },
    { id: 'verdantGrowth', name: 'Verdant Growth', price: 2, n: 3, apply: { suit: 0 }, desc: 'Up to 3 cards become Roses' },
    { id: 'moonlightFervour', name: 'Moonlight Fervour', price: 2, n: 3, apply: { suit: 3 }, desc: 'Up to 3 cards become Moons' },
    { id: 'fission', name: 'Fission', price: 5, n: 1, apply: { duplicate: true }, desc: 'Duplicates 1 card' },
    { id: 'decay', name: 'Decay', price: 3, n: 2, apply: { destroy: true }, desc: 'Destroys up to 2 cards' },
    { id: 'dataLeak', name: 'Data Leak', price: 4, n: 0, apply: { money: true }, desc: 'Doubles Insider Info (max +20)' },
  ];
  const SEAL_BY_ID = Object.fromEntries(SEALS.map((x) => [x.id, x]));

  const sameCard = (a, b) => a.r === b.r && a.s === b.s && (a.ins || '') === (b.ins || '') && (a.emo || '') === (b.emo || '');
  const cardSig = (c) => c.r + '-' + c.s + '-' + (c.ins || '') + '-' + (c.emo || '');

  function modifyCard(c, apply) {
    const d = { r: c.r, s: c.s, ins: c.ins || '', emo: c.emo || '' };
    if (apply.ins) d.ins = apply.ins;
    if (apply.emo) d.emo = apply.emo;
    if (apply.suit !== undefined) d.s = apply.suit;
    return d;
  }

  // Can this seal target the card at all?
  function sealCanTarget(seal, c) {
    const a = seal.apply;
    if (a.suit !== undefined) return c.s !== a.suit && !FACE.includes(c.r) && c.ins !== 'chaos';
    if (a.ins) return c.ins !== a.ins;
    if (a.emo) return c.emo !== a.emo;
    return true;
  }

  // Build: { hands, informants: [{def, count}] }. Meta Informants change hand size and discards.
  function buildCtx(build, base) {
    let handSize = base.handSize, discards = base.discards, plays = base.plays;
    for (const e of build.informants) for (const fx of (e.def.fx || [])) {
      if (fx.kind !== 'meta') continue;
      handSize += fx.handSize || 0; discards += fx.discards || 0; plays += fx.plays || 0;
    }
    return { ctx: { hands: build.hands, informants: build.informants, discardsLeft: Math.max(0, discards), playsLeft: Math.max(2, plays) }, handSize: Math.max(1, Math.min(12, handSize)) };
  }

  // Random hands as index lists into a deck of length L. Same seed → same hands (common random numbers).
  function sampleHands(L, size, count, seed) {
    const rand = rng(seed);
    const out = [];
    const idx = Array.from({ length: L }, (_, i) => i);
    const k = Math.min(size, L);
    for (let h = 0; h < count; h++) {
      for (let i = 0; i < k; i++) {
        const j = i + Math.floor(rand() * (L - i));
        const t = idx[i]; idx[i] = idx[j]; idx[j] = t;
      }
      out.push(idx.slice(0, k));
    }
    return out;
  }

  // Average best single-play score from a fresh hand.
  function buildValue(build, deck, base, samples, seed) {
    const { ctx, handSize } = buildCtx(build, base);
    const hands = sampleHands(deck.length, handSize, samples, seed);
    let sum = 0;
    for (const h of hands) sum += bestScore(h.map((i) => deck[i]), ctx);
    return sum / samples;
  }

  // How much changing one card (or removing it, mod = null) shifts the best score of hands that hold it.
  function cardMarginals(deck, build, base, transform, samples, seed, only) {
    const { ctx, handSize } = buildCtx(build, base);
    const rand = rng(seed);
    const seen = new Map();
    deck.forEach((c, i) => { const k = cardSig(c); if (!seen.has(k)) seen.set(k, i); });
    const results = [];
    for (const [sig, i] of seen) {
      if (only && !only.has(sig)) continue;
      const c = deck[i];
      const alt = transform(c);
      if (alt === undefined) continue;
      const others = deck.filter((_, j) => j !== i);
      let diff = 0;
      for (let t = 0; t < samples; t++) {
        const h = [];
        const pool = others.slice();
        for (let k = 0; k < handSize - 1 && pool.length; k++) {
          const j = Math.floor(rand() * pool.length);
          h.push(pool[j]); pool[j] = pool[pool.length - 1]; pool.pop();
        }
        const before = bestScore(h.concat([c]), ctx);
        let after;
        if (alt === null) after = bestScore(h.concat(pool.length ? [pool[Math.floor(rand() * pool.length)]] : []), ctx);
        else after = bestScore(h.concat([alt]), ctx);
        diff += after - before;
      }
      results.push({ index: i, card: c, gain: diff / samples });
    }
    return results.sort((a, b) => b.gain - a.gain);
  }

  // Chooses targets for a seal. Returns {targets: [cards], gain per card}.
  function chooseSealTargets(seal, deck, build, base, samples, seed, only) {
    const a = seal.apply;
    if (a.money) return { targets: [] };
    let marg;
    if (a.destroy) {
      // Gain from removing the card = (score with a random other card) − (score with it).
      marg = cardMarginals(deck, build, base, () => null, samples, seed, only);
      const picks = marg.filter((m) => m.gain > 0).slice(0, seal.n);
      return { targets: picks.map((m) => m.card), gains: picks.map((m) => m.gain) };
    }
    if (a.duplicate) {
      // Value of a card = how much better hands holding it are than hands holding a random card instead.
      marg = cardMarginals(deck, build, base, () => null, samples, seed, only).map((m) => ({ ...m, gain: -m.gain }));
      marg.sort((x, y) => y.gain - x.gain);
      const picks = marg.filter((m) => m.gain > 0).slice(0, seal.n);
      return { targets: picks.map((m) => m.card), gains: picks.map((m) => m.gain) };
    }
    marg = cardMarginals(deck, build, base, (c) => (sealCanTarget(seal, c) ? modifyCard(c, a) : undefined), samples, seed, only);
    const picks = marg.filter((m) => m.gain > 0).slice(0, seal.n);
    return { targets: picks.map((m) => m.card), gains: picks.map((m) => m.gain) };
  }

  // Applies a seal to deck (returns a new deck). targets are card objects matching deck entries.
  function applySeal(deck, seal, targets) {
    const out = deck.slice();
    for (const t of targets) {
      const i = out.findIndex((c) => sameCard(c, t));
      if (i < 0) continue;
      if (seal.apply.destroy) out.splice(i, 1);
      else if (seal.apply.duplicate) out.push({ ...out[i] });
      else out[i] = modifyCard(out[i], seal.apply);
    }
    return out;
  }

  /*
   * Best way to use a seal on the cards in your hand right now.
   * First tries every allowed set of hand cards and keeps the one that most raises your best play.
   * If nothing raises it (or the seal destroys/duplicates), falls back to long-term value in your deck.
   * extra: { deck, build, base } for the long-term fallback. Returns { targets: [hand indices], before, after, mode }.
   */
  function sealOnHand(seal, hand, ctx, extra) {
    const a = seal.apply;
    const before = bestScore(hand, ctx);
    if (a.money) return { targets: [], before, after: before, mode: 'money' };
    const future = () => {
      if (!extra || !extra.deck) return { targets: [], before, after: before, mode: 'future', gains: [] };
      const only = new Set(hand.map(cardSig));
      const ch = chooseSealTargets(seal, extra.deck, extra.build, extra.base, extra.samples || 30, 5, only);
      const used = new Set(), targets = [];
      for (const t of ch.targets) {
        const i = hand.findIndex((c, j) => !used.has(j) && sameCard(c, t));
        if (i >= 0) { used.add(i); targets.push(i); }
      }
      return { targets, before, after: before, mode: 'future', gains: ch.gains };
    };
    if (a.destroy || a.duplicate) return future();
    const eligible = [];
    hand.forEach((c, i) => { if (sealCanTarget(seal, c)) eligible.push(i); });
    let best = null;
    for (let k = 1; k <= Math.min(seal.n, eligible.length); k++) {
      for (const sub of subsets(eligible.length, k, k)) {
        const idx = sub.pick.map((j) => eligible[j]);
        const h2 = hand.slice();
        for (const i of idx) h2[i] = modifyCard(h2[i], a);
        const sc = bestScore(h2, ctx);
        if (!best || sc > best.after || (sc === best.after && k > best.targets.length)) best = { targets: idx, after: sc };
      }
    }
    if (best && best.after > before) return { targets: best.targets, before, after: best.after, mode: 'now' };
    return future();
  }

  // Average extra points a seal adds to the hand you use it in (for shop ratings).
  function sealHandGain(seal, deck, build, base, samples, seed) {
    if (seal.apply.money) return 0;
    const { ctx, handSize } = buildCtx(build, base);
    if (seal.apply.destroy || seal.apply.duplicate) {
      const ch = chooseSealTargets(seal, deck, build, base, 16, seed);
      return (ch.gains || []).reduce((t, g) => t + g, 0) * (handSize / Math.max(1, deck.length)) * Math.max(1, base.plays);
    }
    const hands = sampleHands(deck.length, handSize, samples, seed);
    let sum = 0;
    for (const h of hands) {
      const cards = h.map((i) => deck[i]);
      const r = sealOnHand(seal, cards, ctx, null);
      sum += r.after - r.before;
    }
    return sum / samples;
  }

  /*
   * Automatic check of held seals against the current hand.
   * A seal is flagged when using it now gives at least its average boost on a random hand
   * (so holding it isn't expected to do better), or when it turns a non-winning play into a win.
   * avgCache: optional Map to reuse average boosts between calls.
   */
  function sealCheck(input, avgCache) {
    const out = [];
    for (const id of input.sealIds) {
      const seal = SEAL_BY_ID[id];
      if (!seal || seal.apply.money || seal.apply.destroy || seal.apply.duplicate) continue;
      const r = sealOnHand(seal, input.hand, input.ctx, null);
      if (r.mode !== 'now') continue;
      const gain = r.after - r.before;
      const k = id + '|' + input.buildKey;
      let avg = avgCache && avgCache.get(k);
      if (avg === undefined) {
        avg = sealHandGain(seal, input.deck, input.build, input.base, 30, 4242);
        if (avgCache) avgCache.set(k, avg);
      }
      const wins = input.needed > 0 && r.before < input.needed && r.after >= input.needed;
      if (gain >= avg || wins) out.push({ id, targets: r.targets, before: r.before, after: r.after, avg, wins });
    }
    return out;
  }

  function orderInformants(list) {
    const isX = (e) => (e.def.fx || []).some((f) => f.xint && f.kind !== 'card');
    return list.map((e, i) => [e, i]).sort((a, b) => isX(a[0]) - isX(b[0]) || a[1] - b[1]).map((x) => x[0]);
  }

  /*
   * shop: {
   *   deck: [{r,s,ins,emo}] full deck at round start,
   *   build: { hands: [{chips,int,step:[c,i]}], informants: [{def, count, key}] },
   *   offers: [{kind:'informant', def} | {kind:'seal', seal} | {kind:'lager', hand}] each with price,
   *   money, maxInf, handSize, discards, plays
   * }
   * Returns ranked purchase plans by average best hand from a fresh deal.
   */
  function shopAdvise(shop, opts) {
    opts = Object.assign({ samples: 160, sealSamples: 40, seed: 777, maxPlan: 3, topForCombos: 6, horizonHands: 12 }, opts || {});
    const base = { handSize: shop.handSize, discards: shop.discards, plays: shop.plays };
    const value = (build, deck) => buildValue(build, deck, base, opts.samples, opts.seed);
    const baseBuild = { hands: shop.build.hands, informants: shop.build.informants };
    const baseValue = value(baseBuild, shop.deck);

    const sealCache = new Map();
    // Turn a set of offers into a concrete build + deck + actions.
    function applyPlan(offerIdxs) {
      let build = { hands: baseBuild.hands.map((h) => ({ ...h })), informants: baseBuild.informants.slice() };
      let deck = shop.deck;
      let moneyBonus = 0, sealGain = 0, blocked = false;
      const actions = [];
      // Lagers and Informants first, then seals so their targets suit the final build.
      const ordered = offerIdxs.slice().sort((a, b) => (shop.offers[a].kind === 'seal') - (shop.offers[b].kind === 'seal'));
      for (const oi of ordered) {
        const o = shop.offers[oi];
        if (o.kind === 'lager') {
          const h = build.hands[o.hand];
          build.hands[o.hand] = { ...h, chips: h.chips + h.step[0], int: h.int + h.step[1] };
          actions.push({ offer: oi, kind: 'lager', hand: o.hand });
        } else if (o.kind === 'informant') {
          const entry = { def: o.def, count: 0, key: 'new-' + oi, fated: !!o.fated };
          if (build.informants.length < shop.maxInf) {
            build.informants = orderInformants(build.informants.concat([entry]));
            actions.push({ offer: oi, kind: 'informant', fated: !!o.fated });
          } else {
            // Replace whichever owned Informant hurts least to lose. Fated Informants can't be sold.
            let best = null;
            for (let r = 0; r < build.informants.length; r++) {
              if (build.informants[r].fated) continue;
              const trial = orderInformants(build.informants.filter((_, j) => j !== r).concat([entry]));
              const v = buildValue({ hands: build.hands, informants: trial }, deck, base, Math.max(40, opts.samples >> 2), opts.seed + 1);
              if (!best || v > best.v) best = { v, r, trial };
            }
            if (!best) { blocked = true; continue; }
            actions.push({ offer: oi, kind: 'informant', replaces: build.informants[best.r].key, fated: !!o.fated });
            build.informants = best.trial;
          }
        } else if (o.kind === 'seal') {
          if (o.seal.apply.money) {
            moneyBonus += Math.min(20, Math.max(0, (shop.money || 0) - o.price));
            actions.push({ offer: oi, kind: 'seal', targets: [] });
            continue;
          }
          // Seals are held and used later on cards in your hand. Their value per hand is the one-off
          // boost to the hand you use them in, spread over the hands left in the run, plus the lasting
          // effect of the changed cards staying in your deck (worked out once per offer).
          if (!sealCache.has(oi)) {
            const once = sealHandGain(o.seal, shop.deck, baseBuild, base, opts.sealSamples, opts.seed + 7 + oi);
            let lasting = 0;
            if (!o.seal.apply.destroy && !o.seal.apply.duplicate) {
              const ch = chooseSealTargets(o.seal, shop.deck, baseBuild, base, 16, opts.seed + 11 + oi);
              // Cards in hand when you use it are random, so count half of the best-case lasting gain.
              lasting = 0.5 * Math.max(0, value(baseBuild, applySeal(shop.deck, o.seal, ch.targets)) - baseValue);
            }
            sealCache.set(oi, { once, perHand: once / Math.max(1, opts.horizonHands) + lasting });
          }
          const sv = sealCache.get(oi);
          sealGain += sv.perHand;
          actions.push({ offer: oi, kind: 'seal', hold: true, once: sv.once });
        }
      }
      return { build, deck, actions, moneyBonus, sealGain, blocked };
    }

    const affordable = (idxs) => idxs.reduce((s, i) => s + (shop.offers[i].price || 0), 0) <= (shop.money || 0);
    const plans = [];
    const evalPlan = (idxs) => {
      const a = applyPlan(idxs);
      const v = value(a.build, a.deck) + a.sealGain;
      const cost = idxs.reduce((s, i) => s + (shop.offers[i].price || 0), 0);
      return { offers: idxs, cost, value: v, gain: v - baseValue, actions: a.actions, moneyBonus: a.moneyBonus, blocked: a.blocked };
    };

    const singles = [];
    shop.offers.forEach((o, i) => {
      const p = evalPlan([i]);
      p.affordable = affordable([i]) && !p.blocked;
      singles.push(p);
    });
    for (const p of singles) if (p.affordable) plans.push(p);

    // Combos among the strongest affordable singles.
    const strong = singles.filter((p) => p.affordable).sort((a, b) => b.gain - a.gain).slice(0, opts.topForCombos).map((p) => p.offers[0]);
    const combos = [];
    for (let i = 0; i < strong.length; i++) for (let j = i + 1; j < strong.length; j++) {
      combos.push([strong[i], strong[j]]);
      if (opts.maxPlan >= 3) for (let k = j + 1; k < strong.length; k++) combos.push([strong[i], strong[j], strong[k]]);
    }
    for (const c of combos) if (affordable(c)) { const p = evalPlan(c); if (!p.blocked) plans.push(p); }
    plans.sort((a, b) => b.gain - a.gain || a.cost - b.cost);
    return { baseValue, plans: plans.slice(0, 6), singles };
  }

  const Engine = {
    SUITS, SUIT_ICONS, RANKS, rankLabel, cardValue, HANDS, INSIGNIAS, EMOTIONS, INFORMANTS, INFORMANT_BY_ID,
    HAND_TYPES: { HC, PAIR, TWO_PAIR, THREE, STRAIGHT, FLUSH, FULL_HOUSE, QUADS, STRAIGHT_FLUSH },
    evaluate, scorePlay, bestPlay, bestScore, advise, subsets, rng,
    SEALS, SEAL_BY_ID, shopAdvise, buildValue, applySeal, modifyCard, chooseSealTargets, sealOnHand,
    sealHandGain, sealCheck,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  else root.Engine = Engine;
})(typeof self !== 'undefined' ? self : this);
