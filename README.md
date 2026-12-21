# Scarlet Gambit Advisor

A small web page for the Scarlet Gambit card minigame in Silver Palace. Enter your hand and the items you own, and it tells you the highest-scoring play or which cards to discard.

**Live site:** https://windkeeper4-sudo.github.io/scarlet-guide/

## How to use it

1. **Round:** pick your Lounge and round. The target score fills in for Lounges I to IV; type it yourself on V and up. Keep Plays left and Discards left in sync with the game.
2. **Your hand:** tap cards in the grid to add them. Use the dropdown under a card to set its Insignia (Seize, Bellow, Sacrifice, Lurk and so on).
3. **Informants:** add the ones you own in the same top-to-bottom order as in game. "Sort them for me" moves × multipliers to the bottom. Anything missing from the list can be added as a custom Informant.
4. **Hand levels:** press + each time you buy a Lager, or type the Chips and Integrity the game shows.
5. **What to do** shows the advice. After you act, press **I played this** or **I discarded these**, then tap the cards you drew. **Next round** resets the hand and deck.

Everything is saved in your browser, so a refresh keeps your run.

## How the advice works

- **Play:** it tries every way to play 1 to 5 of your cards and scores each one with your hand levels, Insignias and Informants.
- **Discard:** for every set of cards you could discard, it simulates hundreds of redraws from what's left of your deck and measures how often you'd clear the round on your next play and how high your best hand would be on average.
- It recommends discarding only when that beats playing now by more than 5%. Discards don't use up a Play, and each Play you save pays 1 extra Insider Info.

Deck tracking matters for the odds. Played and discarded cards are tracked automatically when you use the buttons. Use **Edit deck** if suit Wax Seals or Sacrifice changed your deck. Opponent presets set up Lorin's no-face deck, Gratia's Moon and Feather deck, Argos's bigger hand and Alf's fewer Plays.

## Assumptions

Numbers come from community guides (Icy Veins, Silver Palace Meta, GMTreks, AllThings.How) and may differ from the current patch.

- Per-Lager gains are confirmed only for Two Pair (+20 / +2) and Flush (+15 / +3). The others are marked * and are guesses, so check them in game.
- Scoring follows Balatro-style rules: only the cards that make the hand score, Informants that say "with a Two Pair" also fire on Full Houses, and per-card effects fire for each scoring card.
- Drawn cards are assumed to have no Insignia.

## Running locally

It's a static site with no build step. Serve the folder with any web server (for example `npx http-server .`) and open it. Opening `index.html` straight from disk works too; the advice then runs on the main thread.

Engine tests: `node tests/engine.test.js`
