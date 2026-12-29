# Scarlet Gambit Advisor

A small web page for the Scarlet Gambit card minigame in Silver Palace. Enter your hand and the items you own, and it tells you the highest-scoring play or which cards to discard.

**Live site:** https://windkeeper4-sudo.github.io/scarlet-guide/

## How to use it

1. **Round:** the target fills in with the minimum to clear your Lounge and round (all eight Lounges, from the release 1.0 table), and updates when you change either or press **Next round**. Set it to 0 to go for the highest score instead. With a target, it won't spend Discards chasing points you don't need. **Next round** also clears the Table Service offers. Keep Plays left and Discards left in sync with the game.
2. **Your hand:** tap cards in the grid to add them. Chaos cards have their own button under the grid, because they have no rank or suit. Setting Chaos on a card moves it there, and in Edit deck mode the button adds a new Chaos card (for Chaos Summoner). Use the dropdown under a card to set its Insignia (Seize, Bellow, Sacrifice, Lurk and so on).
3. **Informants:** all 72 known Informants are in one alphabetical list. Add yours in the same top-to-bottom order as in game. "Sort them for me" moves × multipliers to the bottom. Informants that grow over a run (Wax Collector, Thief, Spy and so on) get a box for their current count. Anything missing can be added as a custom Informant.
4. **Hand levels:** press + each time you buy a Lager, or type the Chips and Integrity the game shows.
5. **Table Service:** between rounds, add what the shop offers and your Insider Info, then press **What should I buy?** It ranks single purchases and combinations of up to 3 by how much they raise your average best hand, and says which Informant to sell when you're full. Wax Seals are rated by the boost they give the hand you use them in (spread over the rest of the run) plus their lasting effect on your deck. **I bought this** applies it all and puts bought seals in your held slots.
6. **Wax Seals you're holding** (under Your hand): during a round, press **Where should I use it?** It tries the seal on every allowed set of cards in your current hand and picks the one that most raises your best play. If none does, it picks the hand cards where the seal helps most in later rounds. Held seals are also checked automatically each time your hand changes: a banner at the top of **What to do** flags a seal when using it now beats its average boost on a random hand, or when it turns your best play into a round win.
7. **What to do** shows the advice. After you act, press **I played this** or **I discarded these**, then tap the cards you drew. **Next round** resets the hand and deck.

Insider Info is tracked too: purchases are subtracted, and pressing **Next round** after clearing a round adds the payout (4, +1 per unused Play, +1 per 5 held up to 5, −1 from Lounge IV on, +4 with Silverium Insight; Bentham pays for leftover Plays and Discards instead of the holding bonus). Bind, Double Dealer and Professional Quaffer payouts aren't counted, so correct the number when they pay out.

Everything is saved in your browser, so a refresh keeps your run.

## How the advice works

- **Play:** it tries every way to play 1 to 5 of your cards and scores each one with your hand levels, Insignias and Informants.
- **Discard:** for every set of cards you could discard, it simulates hundreds of redraws from what's left of your deck and measures how often you'd clear the round on your next play and how high your best hand would be on average.
- It recommends discarding only when that beats playing now by more than 5%. Discards don't use up a Play, and each Play you save pays 1 extra Insider Info.

Deck tracking matters for the odds. Played and discarded cards are tracked automatically when you use the buttons. Use **Edit deck** if suit Wax Seals or Sacrifice changed your deck. Opponent presets set up Lorin's no-face deck, Gratia's Moon and Feather deck, Argos's bigger hand and Alf's fewer Plays.

## Assumptions

Numbers come from community guides (Icy Veins, Silver Palace Meta, GMTreks, AllThings.How) and may differ from the current patch.

- Informant, Wax Seal and Insignia data comes from [tooltip.gg's Scarlet Gambit planner](https://tooltip.gg/silver-palace/scarlet-gambit-planner/). Prices differ between sources, so treat them as a guide.
- Effect data was checked against nuada.app and tooltip.gg (release 1.0) in December 2026.
- The Chance Insignia (20% for +20 Integrity) is scored at its average, +4 Integrity.
- Each card with the Fervour emotion adds one Informant slot.
- Tick **Fated** on an Informant you own or one on offer. Fated Informants take a normal slot and can't be sold, so Table Service never suggests selling one and warns you before you buy one.
- Only Red Rose (Lone Thorn) plays Lounges I to VIII. The other decks play the Velvet Chamber, Candlelit Dais and Scarlet Depths, so the Lounge menu only lists those for them. The Candlelit Dais and Scarlet Depths take away one Discard per round.
- Rule-changing Informants are modelled as: Clemency (4-card Flushes and Straights), Leap of Faith (Straights may skip one rank), Alliance (Moon+Rose and Snowflake+Feather count as one suit), Radiatio (all played cards score), Ensemble (all cards are face cards), Odd/Even Supremacy and Encore (scoring cards trigger again), Devouring Crown (ignores Insignias).
- Chaos cards have no rank or suit, add 50 Chips and always score. Morph cards count as any suit.
- Informants that only affect money, hand size or discards have no score effect here. Change Hand size, Plays or Discards in the settings yourself.
- Scoring follows Balatro-style rules: only the cards that make the hand score, Informants that say "with a Two Pair" also fire on Full Houses, and per-card effects fire for each scoring card.
- Cards you give an Insignia or emotion are remembered as part of your deck, so draws and shop advice include them.
- Shop advice measures the average best single play from a fresh deal. It doesn't count money effects or discards.

## Running locally

It's a static site with no build step. Serve the folder with any web server (for example `npx http-server .`) and open it. Opening `index.html` straight from disk works too; the advice then runs on the main thread.

Engine tests: `node tests/engine.test.js`
