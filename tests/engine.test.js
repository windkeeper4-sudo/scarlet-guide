// Run with: node tests/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
const T = E.HAND_TYPES;
const hands = E.HANDS.map((h) => ({ chips: h.chips, int: h.int }));
const c = (r, s, ins, emo) => ({ r, s, ins: ins || '', emo: emo || '' });
const ctx = (ids = [], o = {}) => ({
  hands,
  informants: ids.map((x) => (typeof x === 'string' ? { def: E.INFORMANT_BY_ID[x], count: 0 } : { def: E.INFORMANT_BY_ID[x[0]], count: x[1] })),
  discardsLeft: o.discardsLeft ?? 4,
  playsLeft: o.playsLeft ?? 4,
});
const score = (played, held, x) => E.scorePlay(played, held || [], x || ctx()).score;

// Base hands
assert.strictEqual(score([c(13, 0), c(13, 1), c(5, 0), c(5, 2), c(2, 3)]), 140); // (40+10+10+5+5)×2
assert.strictEqual(score([c(2, 3), c(5, 3), c(9, 3), c(11, 3), c(14, 3)]), 522); // (50+37)×6
assert.strictEqual(E.evaluate([c(14, 0), c(2, 1), c(3, 2), c(4, 3), c(5, 0)]).type, T.STRAIGHT);
assert.strictEqual(score([c(13, 0), c(13, 1)]), 100); // tooltip example: KK = 50 × 2

// Suit and hand Informants, held Lurk, Acquaintances, × last
const r = E.scorePlay([c(13, 3), c(13, 1), c(5, 3), c(5, 2)], [c(2, 0, 'lurk')], ctx(['synergy', 'crescent', 'acquaintances', 'familyTies']));
assert.strictEqual(r.chips, 130);
assert.strictEqual(r.score, Math.floor(130 * ((2 + 6) * 1.5 + 12)), "Acquaintances counts all 4; Family Ties needs a Flush");
// Cornered needs 2+ discards
assert.strictEqual(score([c(14, 0)], [], ctx(['cornered'], { discardsLeft: 1 })), 21);
assert.strictEqual(score([c(14, 0)], [], ctx(['cornered'], { discardsLeft: 2 })), 21 * 16);
// Emotions: Fear +50 chips, Cunning +10, Delight ×1.5
assert.strictEqual(score([c(14, 0, '', 'fear')]), (10 + 11 + 50) * 1);
assert.strictEqual(score([c(14, 0, '', 'cunning')]), 21 * 11);
assert.strictEqual(score([c(14, 0, 'bellow', 'delight')]), Math.floor(21 * 5 * 1.5));
// Chaos: no rank, +50 chips, always scores
const ch = E.scorePlay([c(13, 0), c(13, 1), c(2, 0, 'chaos')], [], ctx());
assert.strictEqual(ch.type, T.PAIR);
assert.strictEqual(ch.score, (30 + 20 + 50) * 2);
// Morph counts as any suit for a Flush
assert.strictEqual(E.evaluate([c(2, 3), c(5, 3), c(9, 3), c(11, 3), c(14, 0, 'morph')]).type, T.FLUSH);
// Retriggers: Odd Supremacy re-adds an odd card
assert.strictEqual(score([c(7, 0)], [], ctx(['oddSupremacy'])), 10 + 14);
// Clemency: 4-card Flush and Straight
const x4 = ctx(['clemency']);
assert.strictEqual(E.scorePlay([c(2, 1), c(6, 1), c(9, 1), c(12, 1)], [], x4).type, T.FLUSH);
assert.strictEqual(E.scorePlay([c(3, 0), c(4, 1), c(5, 2), c(6, 3)], [], x4).type, T.STRAIGHT);
// Leap of Faith: straight with gaps
assert.strictEqual(E.scorePlay([c(2, 0), c(4, 1), c(6, 2), c(8, 3), c(10, 0)], [], ctx(['leap'])).type, T.STRAIGHT);
assert.strictEqual(E.evaluate([c(2, 0), c(4, 1), c(6, 2), c(8, 3), c(10, 0)]).type, T.HC);
// Alliance: Moon + Rose flush
assert.strictEqual(E.scorePlay([c(2, 0), c(5, 3), c(9, 0), c(11, 3), c(13, 0)], [], ctx(['alliance'])).type, T.FLUSH);
// Radiatio: all played cards score
assert.strictEqual(score([c(13, 0), c(13, 1), c(5, 2)], [], ctx(['radiatio'])), (30 + 25) * 2);
// Ensemble + Elite Privilege: every card is a face card
assert.strictEqual(score([c(2, 0)], [], ctx(['ensemble', 'elite'])), 10 + 2 + 30);
// Counter Informants
assert.strictEqual(score([c(14, 0)], [], ctx([['waxCollector', 5]])), Math.floor(21 * 1.5));
assert.strictEqual(score([c(14, 0)], [], ctx([['thief', 2]])), 21 + 40);
// Final Throes on last play
assert.strictEqual(score([c(14, 0)], [], ctx(['finalThroes'], { playsLeft: 1 })), 63);
assert.strictEqual(score([c(14, 0)], [], ctx(['finalThroes'], { playsLeft: 2 })), 21);
// Duality / Solitary / Sacrificial
assert.strictEqual(score([c(13, 0), c(13, 1), c(4, 2)], [], ctx(['duality', 'solitary', 'sacrificial'])), (50 + 20) * (2 + 15 + 4));

// Advisor: a winning play is recommended immediately
const hand = [c(13, 0), c(13, 1), c(13, 2), c(5, 0), c(5, 2), c(2, 3), c(7, 1), c(9, 0)];
const deck = [];
for (const rr of E.RANKS) for (let s = 0; s < 4; s++) if (!hand.some((h) => h.r === rr && h.s === s)) deck.push({ r: rr, s });
const adv = E.advise({ hand, deck, hands, informants: [], discardsLeft: 4, playsLeft: 4, needed: 200, maxDiscard: 5, handSize: 8 });
assert.strictEqual(adv.recommendation.action, 'play');
assert.strictEqual(adv.now.type, T.FULL_HOUSE);
// Shop: a Two Pair Lager beats nothing; seal targets respect J/Q/K rule for suit seals
const fullDeck = [];
for (const rr of E.RANKS) for (let s = 0; s < 4; s++) fullDeck.push(c(rr, s));
const build = { hands: E.HANDS.map((h) => ({ chips: h.chips, int: h.int, step: h.step })), informants: [] };
const shop = E.shopAdvise({ deck: fullDeck, build, offers: [{ kind: 'lager', hand: T.TWO_PAIR, price: 3 }, { kind: 'informant', def: E.INFORMANT_BY_ID.silverium, price: 6 }], money: 10, maxInf: 5, handSize: 8, discards: 4, plays: 4 }, { samples: 60 });
assert.ok(shop.plans[0].gain > 0);
const st = E.chooseSealTargets(E.SEAL_BY_ID.moonlightFervour, fullDeck, build, { handSize: 8, discards: 4, plays: 4 }, 10, 1);
assert.ok(st.targets.every((t) => t.r < 11 || t.r === 14));
// Seals go on hand cards: Moonlight Fervour turns 3 cards into Moons to finish a Flush
const sh = [c(3, 3), c(7, 3), c(9, 3), c(5, 0), c(10, 2), c(2, 1), c(12, 0), c(6, 2)];
const use = E.sealOnHand(E.SEAL_BY_ID.moonlightFervour, sh, ctx(), null);
assert.strictEqual(use.mode, 'now');
assert.strictEqual(use.after, 522);
assert.ok(!use.targets.includes(6), 'suit seals skip face cards');
console.log('All engine tests passed.');

// Fated Informants are never replaced in the shop.
{
  const E = require('../engine.js');
  const deck = []; for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) deck.push({ r, s });
  const hands = E.HANDS.map((h) => ({ chips: h.chips, int: h.int, step: h.step.slice() }));
  const ids = ['frost', 'bloodrose', 'crescent', 'windswept', 'pair'];
  const mk = (fatedAll) => ids.map((id, i) => ({ def: E.INFORMANT_BY_ID[id], count: 0, key: 'own-' + i, fated: fatedAll || id !== 'pair' }));
  const offer = [{ kind: 'informant', def: E.INFORMANT_BY_ID['familyTies'], price: 8 }];
  const base = { deck, offers: offer, money: 20, maxInf: 5, handSize: 8, discards: 4, plays: 4 };
  const r1 = E.shopAdvise(Object.assign({ build: { hands, informants: mk(false) } }, base), { samples: 30, sealSamples: 10 });
  const a = r1.plans[0] && r1.plans[0].actions[0];
  assert.ok(a && a.replaces === 'own-4', 'only the non-Fated Informant can be replaced');
  const r2 = E.shopAdvise(Object.assign({ build: { hands, informants: mk(true) } }, base), { samples: 30, sealSamples: 10 });
  assert.strictEqual(r2.plans.length, 0, 'no room when every slot is Fated');
  console.log('Fated tests passed.');
}
