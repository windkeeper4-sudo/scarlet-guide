// Run with: node tests/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
const hands = E.HANDS.map((h) => ({ chips: h.chips, int: h.int }));
const c = (r, s, ins) => ({ r, s, ins });
const ctx = (informants = [], discardsLeft = 4) => ({ hands, informants: informants.map((id) => E.INFORMANT_BY_ID[id]), discardsLeft });

// Base Two Pair: (40 + 10 + 10 + 5 + 5) × 2
assert.strictEqual(E.scorePlay([c(13, 0), c(13, 1), c(5, 0), c(5, 2), c(2, 3)], [], ctx()).score, 140);
// Flush scores all five cards: (50 + 2 + 5 + 9 + 10 + 11) × 6
assert.strictEqual(E.scorePlay([c(2, 3), c(5, 3), c(9, 3), c(11, 3), c(14, 3)], [], ctx()).score, 522);
// Ace-low straight
assert.strictEqual(E.evaluate([c(14, 0), c(2, 1), c(3, 2), c(4, 3), c(5, 0)]).type, E.HAND_TYPES.STRAIGHT);
// Informants: +60 chips, Moon +3 each, Lurk held ×1.5, Acquaintances +3×3, then ×1.5
const r = E.scorePlay([c(13, 3), c(13, 1), c(5, 3), c(5, 2)], [c(2, 0, 'lurk')], ctx(['synergy', 'crescent', 'acquaintances', 'synergyDelight']));
assert.strictEqual(r.chips, 130);
assert.strictEqual(r.score, Math.floor(130 * ((2 + 6) * 1.5 + 12) * 1.5));
// Cornered Crown needs 2+ discards left
assert.strictEqual(E.scorePlay([c(14, 0)], [], ctx(['cornered'], 1)).score, 11 + 10);
assert.strictEqual(E.scorePlay([c(14, 0)], [], ctx(['cornered'], 2)).score, (11 + 10) * 16);
// Advisor: a winning play is recommended immediately
const hand = [c(13, 0), c(13, 1), c(13, 2), c(5, 0), c(5, 2), c(2, 3), c(7, 1), c(9, 0)];
const deck = [];
for (const rr of E.RANKS) for (let s = 0; s < 4; s++) if (!hand.some((h) => h.r === rr && h.s === s)) deck.push({ r: rr, s });
const adv = E.advise({ hand, deck, hands, informants: [], discardsLeft: 4, playsLeft: 4, needed: 200, maxDiscard: 5, handSize: 8 });
assert.strictEqual(adv.recommendation.action, 'play');
assert.strictEqual(adv.now.type, E.HAND_TYPES.FULL_HOUSE);
console.log('All engine tests passed.');
