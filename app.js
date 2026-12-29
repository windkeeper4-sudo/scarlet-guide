/* Scarlet Gambit Advisor: page logic. Depends on engine.js (global Engine). */
(function () {
  'use strict';
  const E = window.Engine;
  const STORE_KEY = 'scarlet-gambit-advisor-v1';

  // ---------- Reference data ----------

  // Minimum score to clear each round (Lone Thorn table, release 1.0; nuada.app and tooltip.gg agree).
  const T_EARLY = [150, 225, 300, 1000, 1500, 2000, 3000, 4500, 6000, 7000, 10500, 14000, 16000, 24000, 32000, 35000, 52500, 70000, 75000, 112500];
  const T_MID = [150, 225, 300, 1100, 1650, 2200, 3500, 5250, 7000, 8000, 12000, 16000, 20000, 30000, 40000, 43000, 64500, 86000, 95000, 142500, 190000, 210000, 315000, 420000];
  const T_VIII = [150, 225, 300, 1500, 2250, 3000, 4000, 6000, 8000, 10000, 15000, 20000, 25000, 37500, 50000, 60000, 90000, 120000, 110000, 165000, 220000, 230000, 345000, 460000];
  const LOUNGES = [
    { id: 'I', name: "I · Outsiders' Hall", targets: [120, 225, 300, 1000, 1500, 2000], regular: 6 },
    { id: 'II', name: 'II · Public Parlour', targets: T_EARLY.slice(0, 8), regular: 8 },
    { id: 'III', name: 'III · Silent Corridor', targets: T_EARLY.slice(0, 10), regular: 10 },
    { id: 'IV', name: 'IV · Contender Lounge', targets: T_EARLY, regular: 12 },
    { id: 'V', name: 'V · Round Table Hall', targets: T_MID.slice(0, 20), regular: 12 },
    { id: 'VI', name: 'VI · Velvet Chamber', targets: T_MID.slice(0, 22), regular: 12 },
    { id: 'VII', name: 'VII · Candlelit Dais', targets: T_MID, regular: 14, discardMod: -1 },
    { id: 'VIII', name: 'VIII · Scarlet Depths', targets: T_VIII, regular: 14, discardMod: -1 },
  ];
  // regular = rounds before the Scarlet Finale; the rest of the targets are Finale rounds.
  for (const l of LOUNGES) l.rounds = l.targets.length;

  // Each deck belongs to one opponent. Only Lone Thorn (Red Rose) plays every Lounge; the other decks
  // start at the Velvet Chamber, then the Candlelit Dais, then the Scarlet Depths.
  const LATE = ['VI', 'VII', 'VIII'];
  const OPPONENTS = [
    { id: 'red', name: 'Red Rose · Lone Thorn (+10 Insider Info)', handSize: 8, plays: 4, discards: 4, maxInf: 5, deck: 'standard', lounges: LOUNGES.map((l) => l.id) },
    { id: 'alf', name: 'Alf · Unsated Curiosity (+1 Informant slot, −1 Play)', handSize: 8, plays: 3, discards: 4, maxInf: 6, deck: 'standard', lounges: LATE },
    { id: 'lorin', name: 'Lorin · The Crownless (no face cards)', handSize: 8, plays: 4, discards: 4, maxInf: 5, deck: 'noFaces', lounges: LATE },
    { id: 'bentham', name: 'Bentham · Flowing Source (leftovers become Insider Info)', handSize: 8, plays: 4, discards: 4, maxInf: 5, deck: 'standard', lounges: LATE },
    { id: 'argos', name: 'Argos · Hearty Banquet (+2 hand size, −1 Informant slot)', handSize: 10, plays: 4, discards: 4, maxInf: 4, deck: 'standard', lounges: LATE },
    { id: 'gratia', name: 'Gratia · Pure of Heart (26 Moon + 26 Feather deck)', handSize: 8, plays: 4, discards: 4, maxInf: 5, deck: 'gratia', lounges: LATE },
  ];

  // Display order for suits: Moon, Rose, Snowflake, Feather.
  const SUIT_ORDER = [3, 0, 2, 1];
  const suitRank = (s) => SUIT_ORDER.indexOf(s);
  const sortHand = () => state.hand.sort((a, b) => (a.ins === 'chaos') - (b.ins === 'chaos') || suitRank(a.s) - suitRank(b.s) || b.r - a.r);

  const CUSTOM_TRIGGERS = [
    { v: 'always', label: 'Always', t: { kind: 'always' } },
    ...[1, 2, 3, 4, 5, 6, 7].map((h) => ({ v: 'contains' + h, label: 'Hand contains ' + E.HANDS[h].name, t: { kind: 'contains', hand: h } })),
    ...SUIT_ORDER.map((i) => [E.SUITS[i], i]).map(([s, i]) => ({ v: 'suit' + i, label: 'Per scoring ' + s + ' card', t: { kind: 'card', suits: [i] } })),
    { v: 'face', label: 'Per scoring J, Q or K', t: { kind: 'card', face: true } },
    { v: 'ace', label: 'Per scoring Ace', t: { kind: 'card', ranks: [14] } },
    { v: 'even', label: 'Per scoring even card (2–10)', t: { kind: 'card', ranks: [2, 4, 6, 8, 10] } },
    { v: 'odd', label: 'Per scoring A, 3, 5, 7, 9', t: { kind: 'card', ranks: [14, 3, 5, 7, 9] } },
    { v: 'disc2', label: 'With 2+ Discards left', t: { kind: 'discards', min: 2 } },
    { v: 'perDisc', label: 'Per Discard left', t: { kind: 'perDiscard' } },
    { v: 'last', label: 'On the last Play of the round', t: { kind: 'lastPlay' } },
    { v: 'all5', label: 'All 5 played cards score', t: { kind: 'allscore' } },
    { v: 'perUnscored', label: 'Per played card that doesn\'t score', t: { kind: 'perUnscored' } },
    { v: 'perInf', label: 'Per Informant owned', t: { kind: 'perInformant' } },
  ];

  const key = (r, s) => r + '-' + s;

  function deckPreset(kind) {
    const comp = {};
    for (const r of E.RANKS) for (let s = 0; s < 4; s++) comp[key(r, s)] = 0;
    for (const r of E.RANKS) {
      if (kind === 'noFaces' && r >= 11 && r <= 13) continue;
      if (kind === 'gratia') { comp[key(r, 1)] = 2; comp[key(r, 3)] = 2; continue; }
      for (let s = 0; s < 4; s++) comp[key(r, s)] = 1;
    }
    return comp;
  }

  function defaultLevels() {
    return E.HANDS.map((h) => ({ lvl: 1, chips: h.chips, int: h.int, step: h.step.slice() }));
  }

  function defaultState() {
    return {
      lounge: 'I', roundNo: 1, target: 120, scored: 0, playsLeft: 4, discardsLeft: 4,
      hand: [], gone: {}, goneMods: [], deckComp: deckPreset('standard'), deckMods: [],
      money: 15, offers: [], heldSeals: [],
      chaosCards: [], chaosGone: 0, v: 2,
      informants: [], levels: defaultLevels(),
      opponent: 'red', handSize: 8, playsPerRound: 4, discardsPerRound: 4, maxDiscard: 5,
      pickMode: 'hand',
    };
  }

  let state = load();
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return migrate(Object.assign(defaultState(), JSON.parse(raw)));
    } catch (_) { /* ignore */ }
    return defaultState();
  }
  // Older saves: drop removed Informants and Insignias, convert old custom Informants.
  function migrate(st) {
    st.informants = (st.informants || []).map((e) => {
      if (e.custom && !e.fx && e.trigger) {
        const fx = Object.assign({}, e.trigger, { [e.effect]: e.amount });
        return Object.assign({}, e, { fx: [fx], count: 1 });
      }
      return e;
    }).filter((e) => e.custom || E.INFORMANT_BY_ID[e.id]);
    st.deckMods = st.deckMods || []; st.goneMods = st.goneMods || []; st.offers = st.offers || []; st.heldSeals = st.heldSeals || [];
    st.chaosCards = st.chaosCards || []; st.chaosGone = st.chaosGone || 0;
    // Chaos cards used to be stored as ordinary enhanced cards: move them to their own list.
    st.deckMods = st.deckMods.filter((m) => {
      if (m.ins !== 'chaos') return true;
      const k = m.r + '-' + m.s;
      st.deckComp[k] = Math.max(0, (st.deckComp[k] || 0) - 1);
      st.chaosCards.push({ r: m.r, s: m.s, emo: m.emo || '' });
      return false;
    });
    // Version 2: aim for the highest score by default (no target).
    if (!st.v || st.v < 2) { st.target = 0; st.v = 2; }
    // Version 3: the target follows the known minimum for the lounge and round.
    if (st.v < 3) { if (!st.target) st.target = targetFor(st.lounge, st.roundNo) || 0; st.v = 3; }
    for (const c of st.hand || []) {
      if (c.ins && !E.INSIGNIAS[c.ins]) c.ins = c.ins === 'seize50' ? '' : '';
      if (!c.emo) c.emo = '';
    }
    return st;
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) { /* ignore */ }
  }

  // ---------- Helpers ----------

  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined) n.append(kid.nodeType ? kid : String(kid));
    return n;
  };
  const fmt = (n) => Math.round(n).toLocaleString();
  const opponent = () => OPPONENTS.find((o) => o.id === state.opponent) || OPPONENTS[0];
  // Keep the Lounge valid for the opponent and set Discards per round: the Candlelit Dais and Scarlet Depths take one away.
  function applyLoungeRules() {
    const o = opponent();
    if (!o.lounges.includes(state.lounge)) { state.lounge = o.lounges[0]; state.roundNo = 1; }
    const l = LOUNGES.find((x) => x.id === state.lounge);
    state.discardsPerRound = Math.max(0, o.discards + (l.discardMod || 0));
    state.discardsLeft = Math.min(state.discardsLeft, state.discardsPerRound);
    state.target = targetFor(state.lounge, state.roundNo) || 0;
  }
  // Older saves may have a Lounge this opponent never plays.
  if (!opponent().lounges.includes(state.lounge)) applyLoungeRules();
  // Each card with the Fervour emotion in your deck adds one Informant slot.
  const fervourSlots = () => state.deckMods.concat(state.chaosCards).filter((m) => m.emo === 'fervour').length;
  const maxInformants = () => opponent().maxInf + fervourSlots();

  const informantsAZ = () => E.INFORMANTS.slice().sort((a, b) => a.name.localeCompare(b.name));

  function informantDef(entry) {
    return entry.custom ? entry : E.INFORMANT_BY_ID[entry.id];
  }

  const isChaosCard = (c) => c.ins === 'chaos';
  function handCount(r, s) { return state.hand.filter((c) => c.r === r && c.s === s && !isChaosCard(c)).length; }
  // Chaos cards have no rank or suit, so they are tracked in their own list.
  const chaosInHand = () => state.hand.filter(isChaosCard).length;
  const chaosLeft = () => Math.max(0, state.chaosCards.length - chaosInHand() - state.chaosGone);
  function chaosPile() {
    // Pick the Chaos cards not already in hand (matching emotions where known).
    const left = state.chaosCards.slice();
    for (const c of state.hand.filter(isChaosCard)) {
      const i = left.findIndex((m) => (m.emo || '') === (c.emo || ''));
      left.splice(i >= 0 ? i : 0, 1);
    }
    return left.slice(0, chaosLeft());
  }
  function available(r, s) {
    const k = key(r, s);
    return (state.deckComp[k] || 0) - (state.gone[k] || 0) - handCount(r, s);
  }
  const isMod = (c) => !!(c.ins || c.emo);
  const sameMod = (a, b) => (a.ins || '') === (b.ins || '') && (a.emo || '') === (b.emo || '');
  function modsFor(r, s) { return state.deckMods.filter((m) => m.r === r && m.s === s); }

  // Enhanced copies of (r, s) still in the draw pile.
  function pileMods(r, s) {
    const left = modsFor(r, s).slice();
    const used = state.hand.filter((c) => c.r === r && c.s === s && isMod(c) && !isChaosCard(c)).concat(state.goneMods.filter((c) => c.r === r && c.s === s));
    for (const u of used) { const i = left.findIndex((m) => sameMod(m, u)); if (i >= 0) left.splice(i, 1); }
    return left;
  }

  function drawPile() {
    const pile = [];
    for (const r of E.RANKS) for (let s = 0; s < 4; s++) {
      const n = available(r, s);
      if (n <= 0) continue;
      const mods = pileMods(r, s).slice(0, n);
      for (const m of mods) pile.push({ r, s, ins: m.ins || '', emo: m.emo || '' });
      for (let i = mods.length; i < n; i++) pile.push({ r, s, ins: '', emo: '' });
    }
    for (const ch of chaosPile()) pile.push({ r: ch.r || 2, s: ch.s || 0, ins: 'chaos', emo: ch.emo || '' });
    return pile;
  }

  // Whole deck as it is at the start of a round (for the shop advisor).
  function fullDeck() {
    const deck = [];
    for (const r of E.RANKS) for (let s = 0; s < 4; s++) {
      const n = state.deckComp[key(r, s)] || 0;
      const mods = modsFor(r, s).slice(0, n);
      for (const m of mods) deck.push({ r, s, ins: m.ins || '', emo: m.emo || '' });
      for (let i = mods.length; i < n; i++) deck.push({ r, s, ins: '', emo: '' });
    }
    for (const ch of state.chaosCards) deck.push({ r: ch.r || 2, s: ch.s || 0, ins: 'chaos', emo: ch.emo || '' });
    return deck;
  }

  // Keep deckMods in step when a card's Insignia or emotion is changed by hand.
  function setCardMod(c, field, value) {
    const before = { ins: c.ins || '', emo: c.emo || '' };
    const wasChaos = before.ins === 'chaos';
    const nowChaos = field === 'ins' ? value === 'chaos' : wasChaos;
    if (wasChaos || nowChaos) {
      const k = key(c.r, c.s);
      if (wasChaos) {
        const i = state.chaosCards.findIndex((m) => (m.emo || '') === before.emo);
        state.chaosCards.splice(i >= 0 ? i : 0, 1);
      }
      if (wasChaos && !nowChaos) state.deckComp[k] = (state.deckComp[k] || 0) + 1;
      if (!wasChaos && nowChaos) {
        state.deckComp[k] = Math.max(0, (state.deckComp[k] || 0) - 1);
        const mi = state.deckMods.findIndex((m) => m.r === c.r && m.s === c.s && sameMod(m, before));
        if (mi >= 0) state.deckMods.splice(mi, 1);
      }
      c[field] = value;
      if (nowChaos) { state.chaosCards.push({ r: c.r, s: c.s, emo: c.emo || '' }); return; }
      if (!isMod(c)) return;
      state.deckMods.push({ r: c.r, s: c.s, ins: c.ins || '', emo: c.emo || '' });
      return;
    }
    c[field] = value;
    const mods = state.deckMods;
    const i = mods.findIndex((m) => m.r === c.r && m.s === c.s && sameMod(m, before));
    if (i >= 0) {
      if (isMod(c)) mods[i] = { r: c.r, s: c.s, ins: c.ins || '', emo: c.emo || '' };
      else mods.splice(i, 1);
    } else if (isMod(c)) {
      mods.push({ r: c.r, s: c.s, ins: c.ins || '', emo: c.emo || '' });
    }
  }

  // Line icons for suits and Chaos (Lucide, see icons.js).
  const SUIT_ICON_KEYS = ['rose', 'feather', 'snowflake', 'moon'];
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'icon');
    svg.innerHTML = (window.ICONS || {})[name] || '';
    return svg;
  }
  const suitIcon = (s) => icon(SUIT_ICON_KEYS[s]);

  function cardFace(c, extraClass, chaos) {
    if (chaos || c.ins === 'chaos') {
      return el('span', { class: 'card chaos' + (c.emo ? ' has-ins' : '') + (extraClass ? ' ' + extraClass : ''), title: 'Chaos card', role: 'img', 'aria-label': 'Chaos card' },
        icon('chaos'), el('span', { class: 'label' }, 'Chaos'));
    }
    const enhanced = c.ins || c.emo;
    return el('span', { class: 'card suit-' + c.s + (c.ins === 'morph' ? ' wild' : '') + (enhanced ? ' has-ins' : '') + (extraClass ? ' ' + extraClass : ''), role: 'img', 'aria-label': cardText(c) },
      el('span', { class: 'rank' }, E.rankLabel(c.r)),
      suitIcon(c.s));
  }

  function cardText(c) { return c.ins === 'chaos' ? 'Chaos card' : E.rankLabel(c.r) + ' of ' + E.SUITS[c.s]; }

  // ---------- Rendering: inputs ----------

  function renderRound() {
    const lounge = $('lounge');
    const allowed = opponent().lounges;
    if (lounge.dataset.opp !== state.opponent) {
      lounge.replaceChildren(...LOUNGES.filter((l) => allowed.includes(l.id)).map((l) => el('option', { value: l.id }, l.name)));
      lounge.dataset.opp = state.opponent;
    }
    lounge.value = state.lounge;
    $('roundNo').value = state.roundNo;
    $('target').value = state.target;
    $('scored').value = state.scored;
    $('playsLeft').value = state.playsLeft;
    $('discardsLeft').value = state.discardsLeft;
    const need = Math.max(0, state.target - state.scored);
    const typical = targetFor(state.lounge, state.roundNo);
    const th = $('typicalTarget');
    th.replaceChildren();
    const lg = LOUNGES.find((x) => x.id === state.lounge);
    if (lg && lg.rounds > lg.regular) {
      th.append(state.roundNo <= lg.regular
        ? `Round ${state.roundNo} of ${lg.regular}, then the Scarlet Finale (${lg.rounds - lg.regular} rounds). `
        : `Scarlet Finale, round ${state.roundNo - lg.regular} of ${lg.rounds - lg.regular}. `);
    } else if (lg) th.append(`Round ${state.roundNo} of ${lg.rounds}. `);
    if (typical && state.target !== typical) {
      th.append(`The minimum to clear this round is usually ${fmt(typical)}. `,
        el('button', { class: 'mini wide', onclick: () => { state.target = typical; changed(); } }, 'Use it'));
    } else if (!typical && state.target === 0) {
      th.append('No known minimum for this lounge and round. Enter the target from the game to aim for it.');
    }
    $('roundMoney').textContent = state.money + ' Insider Info';
    $('needed').textContent = state.target > 0
      ? (need === 0 ? 'Round cleared. Press Next round.' : 'You still need ' + fmt(need) + ' points.')
      : 'Going for the highest score.';
  }

  function renderHand() {
    const box = $('hand');
    box.replaceChildren();
    $('handCount').textContent = '(' + state.hand.length + ' of ' + state.handSize + ')';
    if (!state.hand.length) box.append(el('p', { class: 'muted' }, 'No cards yet.'));
    state.hand.forEach((c, i) => {
      const sel = el('select', { 'aria-label': 'Insignia for ' + cardText(c), onchange: (e) => { setCardMod(c, 'ins', e.target.value); changed(); } },
        Object.entries(E.INSIGNIAS).map(([k, v]) => el('option', { value: k }, k ? v.name : 'Insignia')));
      sel.value = c.ins || '';
      const emo = el('select', { 'aria-label': 'Emotion for ' + cardText(c), onchange: (e) => { setCardMod(c, 'emo', e.target.value); changed(); } },
        Object.entries(E.EMOTIONS).map(([k, v]) => el('option', { value: k }, k ? v.name : 'Emotion')));
      emo.value = c.emo || '';
      box.append(el('div', { class: 'hand-card' },
        cardFace(c, '', c.ins === 'chaos'),
        sel, emo,
        el('button', { class: 'x', title: 'Remove', 'aria-label': 'Remove ' + cardText(c), onclick: () => { state.hand.splice(i, 1); changed(); } }, '×')));
    });
  }

  function renderPicker() {
    const box = $('picker');
    box.replaceChildren();
    for (const s of SUIT_ORDER) {
      const row = el('div', { class: 'picker-row' }, el('span', { class: 'suit-name suit-' + s }, suitIcon(s), E.SUITS[s]));
      for (const r of E.RANKS.slice().reverse()) {
        const k = key(r, s);
        const comp = state.deckComp[k] || 0;
        const av = available(r, s);
        const inHand = handCount(r, s);
        const gone = state.gone[k] || 0;
        const cls = ['pick', 'suit-' + s];
        if (comp === 0) cls.push('absent');
        if (inHand) cls.push('in-hand');
        if (gone && av <= 0 && !inHand) cls.push('gone');
        if (modsFor(r, s).length) cls.push('enhanced');
        const badge = comp > 1 || state.pickMode === 'edit' ? el('sup', {}, String(Math.max(av, 0)) + '/' + comp) : null;
        const btn = el('button', {
          class: cls.join(' '),
          title: `${cardText({ r, s })}: ${av} in draw pile, ${inHand} in hand, ${gone} gone, ${comp} in deck`,
          onclick: (e) => pickCard(r, s, e.shiftKey ? -1 : 1),
          oncontextmenu: (e) => { e.preventDefault(); pickCard(r, s, -1); },
        }, E.rankLabel(r), badge);
        row.append(btn);
      }
      box.append(row);
    }
    const nChaos = state.chaosCards.length;
    const chaosRow = el('div', { class: 'picker-row' }, el('span', { class: 'suit-name chaos-name' }, icon('chaos'), 'Chaos'),
      el('button', {
        class: 'pick chaos-pick' + (chaosInHand() ? ' in-hand' : '') + (nChaos === 0 && state.pickMode !== 'edit' ? ' absent' : ''),
        title: `Chaos cards: ${chaosLeft()} in draw pile, ${chaosInHand()} in hand, ${state.chaosGone} gone, ${nChaos} in deck`,
        onclick: (e) => pickChaos(e.shiftKey ? -1 : 1),
        oncontextmenu: (e) => { e.preventDefault(); pickChaos(-1); },
      }, icon('chaos'), chaosLeft() + '/' + nChaos),
      el('span', { class: 'muted small chaos-hint' }, state.pickMode === 'edit' ? 'Tap to add a Chaos card to your deck (e.g. from Chaos Summoner).' : 'Tap when you draw a Chaos card.'));
    box.append(chaosRow);
    const pile = drawPile().length;
    const total = Object.values(state.deckComp).reduce((a, b) => a + b, 0) + nChaos;
    $('deckInfo').textContent = `Draw pile: ${pile} cards (deck ${total}).`;
    for (const r of document.querySelectorAll('input[name=pickMode]')) r.checked = r.value === state.pickMode;
  }

  function pickChaos(dir) {
    if (state.pickMode === 'edit') {
      if (dir > 0) state.chaosCards.push({ r: 0, s: 0, emo: '' });
      else {
        // Remove a Chaos card that isn't in hand.
        if (chaosLeft() > 0 || state.chaosGone > 0) {
          if (state.chaosGone > 0 && chaosLeft() === 0) state.chaosGone--;
          state.chaosCards.splice(state.chaosCards.length - 1, 1);
        }
      }
    } else if (state.pickMode === 'gone') {
      if (dir < 0) state.chaosGone = Math.max(0, state.chaosGone - 1);
      else if (chaosLeft() > 0) state.chaosGone++;
    } else if (dir < 0 || chaosLeft() <= 0) {
      const i = state.hand.findIndex(isChaosCard);
      if (i >= 0) state.hand.splice(i, 1);
    } else {
      if (state.hand.length >= 12) return;
      const ch = chaosPile()[0];
      state.hand.push({ r: ch.r || 2, s: ch.s || 0, ins: 'chaos', emo: ch.emo || '' });
      sortHand();
    }
    changed();
  }

  function pickCard(r, s, dir) {
    const k = key(r, s);
    if (state.pickMode === 'edit') {
      state.deckComp[k] = Math.max(0, (state.deckComp[k] || 0) + dir);
    } else if (state.pickMode === 'gone') {
      if (dir < 0 || (state.gone[k] || 0) >= (state.deckComp[k] || 0) - handCount(r, s)) {
        state.gone[k] = Math.max(0, (state.gone[k] || 0) - 1);
      } else {
        state.gone[k] = (state.gone[k] || 0) + 1;
      }
    } else {
      if (dir < 0) {
        const i = state.hand.findIndex((c) => c.r === r && c.s === s);
        if (i >= 0) state.hand.splice(i, 1);
      } else if (available(r, s) <= 0 && handCount(r, s) > 0) {
        // Tapping a card already in hand with no spare copies removes it.
        const i = state.hand.findIndex((c) => c.r === r && c.s === s);
        state.hand.splice(i, 1);
      } else {
        if (state.hand.length >= 12) return;
        if (available(r, s) <= 0) state.deckComp[k] = (state.deckComp[k] || 0) + 1; // a card the deck didn't list (e.g. a suit seal)
        // If every copy left in the draw pile is enhanced, the drawn card must be one of them.
        const mods = pileMods(r, s);
        const m = mods.length && mods.length >= available(r, s) ? mods[0] : null;
        state.hand.push({ r, s, ins: m ? m.ins || '' : '', emo: m ? m.emo || '' : '' });
        sortHand();
      }
    }
    changed();
  }

  function renderInformants() {
    const list = $('informants');
    list.replaceChildren();
    $('infMax').textContent = maxInformants();
    state.informants.forEach((entry, i) => {
      const def = informantDef(entry);
      if (!def) return;
      const counter = (def.fx || []).find((f) => f.kind === 'counter' && f.label);
      list.append(el('li', {},
        el('div', { class: 'inf-text' }, el('strong', {}, def.name), el('span', { class: 'muted' }, ' ' + def.desc),
          counter ? el('label', { class: 'counter' }, counter.label.charAt(0).toUpperCase() + counter.label.slice(1) + ': ',
            el('input', { type: 'number', min: 0, step: 1, value: entry.count || 0, 'aria-label': def.name + ' ' + counter.label,
              onchange: (e) => { entry.count = Math.max(0, +e.target.value || 0); changed(); } })) : null,
          (def.fx || []).length === 0 && !def.custom ? el('span', { class: 'muted small' }, ' (counts for Acquaintances only)') : null,
          el('label', { class: 'fated', title: "Fated Informants can't be sold or destroyed" },
            el('input', { type: 'checkbox', checked: entry.fated ? '' : null, onchange: (e) => { entry.fated = e.target.checked; changed(); } }), ' Fated')),
        el('div', { class: 'inf-btns' },
          el('button', { class: 'mini', title: 'Move up', 'aria-label': 'Move ' + def.name + ' up', disabled: i === 0 ? '' : null, onclick: () => move(i, -1) }, '↑'),
          el('button', { class: 'mini', title: 'Move down', 'aria-label': 'Move ' + def.name + ' down', disabled: i === state.informants.length - 1 ? '' : null, onclick: () => move(i, 1) }, '↓'),
          el('button', { class: 'mini', title: 'Remove', 'aria-label': 'Remove ' + def.name, onclick: () => { state.informants.splice(i, 1); changed(); } }, '×'))));
    });
    if (state.informants.length > maxInformants()) {
      list.append(el('li', { class: 'warn' }, `You have more than ${maxInformants()} Informants listed. The game only lets you hold ${maxInformants()}.`));
    }
    const sel = $('addInformant');
    if (!sel.options.length) {
      for (const inf of informantsAZ()) sel.append(el('option', { value: inf.id }, inf.name + ' (' + inf.rarity + ', ' + inf.price + '): ' + inf.desc));
    }
    const ct = $('cTrigger');
    if (!ct.options.length) for (const t of CUSTOM_TRIGGERS) ct.append(el('option', { value: t.v }, t.label));
    $('suggestOrder') && $('suggestOrder').remove();
    const ideal = idealOrder(state.informants);
    if (ideal.some((x, i) => x !== state.informants[i])) {
      list.after(el('p', { id: 'suggestOrder', class: 'hint' },
        'Tip: flat adders should come before × multipliers. ',
        el('button', { class: 'mini wide', onclick: () => { state.informants = ideal; changed(); } }, 'Sort them for me')));
    }
  }

  function idealOrder(list) {
    const rank = (e) => { const d = informantDef(e); return d && (d.fx || []).some((f) => f.xint && f.kind !== 'card') ? 1 : 0; };
    return list.map((e, i) => [e, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
  }

  function move(i, d) {
    const j = i + d;
    if (j < 0 || j >= state.informants.length) return;
    [state.informants[i], state.informants[j]] = [state.informants[j], state.informants[i]];
    changed();
  }

  function renderLevels() {
    const body = $('levels');
    body.replaceChildren();
    state.levels.forEach((lv, h) => {
      const H = E.HANDS[h];
      const num = (field, val, onset) => el('input', { type: 'number', value: val, step: 1, min: 0, 'aria-label': H.name + ' ' + field, onchange: (e) => { onset(+e.target.value || 0); changed(); } });
      body.append(el('tr', {},
        el('td', {}, H.name, el('div', { class: 'muted small' }, H.lager + ' Lager')),
        el('td', { class: 'lvl' },
          el('button', { class: 'mini', 'aria-label': 'Remove a ' + H.name + ' level', onclick: () => levelUp(h, -1) }, '−'),
          ' ' + lv.lvl + ' ',
          el('button', { class: 'mini', 'aria-label': 'Add a ' + H.name + ' level', onclick: () => levelUp(h, 1) }, '+')),
        el('td', {}, num('chips', lv.chips, (v) => (lv.chips = v))),
        el('td', {}, num('integrity', lv.int, (v) => (lv.int = v))),
        el('td', { class: 'step' },
          '+', num('chips per level', lv.step[0], (v) => (lv.step[0] = v)),
          ' / +', num('integrity per level', lv.step[1], (v) => (lv.step[1] = v)),
          H.verified ? '' : el('span', { class: 'muted', title: 'Guessed value, check it in game' }, '*'))));
    });
  }

  function levelUp(h, d, silent) {
    const lv = state.levels[h];
    if (d < 0 && lv.lvl <= 1) return;
    lv.lvl += d;
    lv.chips = Math.max(0, lv.chips + d * lv.step[0]);
    lv.int = Math.max(0, lv.int + d * lv.step[1]);
    if (!silent) changed();
  }

  function renderSettings() {
    const sel = $('opponent');
    if (!sel.options.length) for (const o of OPPONENTS) sel.append(el('option', { value: o.id }, o.name));
    sel.value = state.opponent;
    $('handSize').value = state.handSize;
    $('playsPerRound').value = state.playsPerRound;
    $('discardsPerRound').value = state.discardsPerRound;
    $('maxDiscard').value = state.maxDiscard;
    $('settingsSummary').textContent = opponent().name.split(' (')[0] + ', ' + state.handSize + ' cards, ' + state.playsPerRound + ' Plays, ' + state.discardsPerRound + ' Discards';
  }

  // ---------- Advice ----------

  let worker = null;
  try { worker = new Worker('worker.js'); } catch (_) { worker = null; }
  let reqId = 0;
  const pending = new Map();
  if (worker) {
    worker.onmessage = (e) => {
      const cb = pending.get(e.data.id);
      pending.delete(e.data.id);
      if (cb) cb(e.data);
    };
    worker.onerror = () => { worker = null; runAdvice(); };
  }

  function engineState() {
    const informants = state.informants.map((e) => ({ def: informantDef(e), count: e.custom ? 1 : (e.count || 0) })).filter((x) => x.def);
    return {
      hand: state.hand.map((c) => ({ r: c.r, s: c.s, ins: c.ins || '', emo: c.emo || '' })),
      deck: drawPile(),
      hands: state.levels.map((l) => ({ chips: l.chips, int: l.int })),
      informants,
      discardsLeft: state.discardsLeft,
      playsLeft: state.playsLeft,
      needed: state.target > 0 ? Math.max(0, state.target - state.scored) : 0,
      maxDiscard: state.maxDiscard,
      handSize: state.handSize,
    };
  }

  function runAdvice() {
    const es = engineState();
    const box = $('result');
    if (!es.hand.length) { box.replaceChildren(el('p', { class: 'muted' }, 'Add your cards to get advice.')); return; }
    if (state.target > 0 && state.scored >= state.target) { box.replaceChildren(el('p', { class: 'verdict play-v' }, 'Round cleared'), el('p', {}, 'Press Next round, then add your new hand.')); return; }
    if (state.playsLeft <= 0) { box.replaceChildren(el('p', { class: 'warn' }, 'No Plays left this round. Press Next round, or fix the Plays left box.')); return; }
    box.classList.add('busy');
    const id = ++reqId;
    const done = async (data) => {
      if (id !== reqId) return; // a newer request superseded this one
      if (data.error) { box.classList.remove('busy'); box.replaceChildren(el('p', { class: 'warn' }, 'Something went wrong: ' + data.error)); return; }
      // Check held seals before drawing anything, so the banner doesn't push the advice down after it appears.
      const found = await checkSeals(es);
      if (id !== reqId) return;
      box.classList.remove('busy');
      renderResult(data.result, es);
      renderSealAlerts(found);
    };
    if (worker) {
      pending.set(id, done);
      worker.postMessage({ id, type: 'advise', state: es, opts: {} });
    } else {
      setTimeout(() => {
        try { done({ result: E.advise(es, {}) }); } catch (err) { done({ error: err.message }); }
      }, 10);
    }
  }

  function cardsRow(idxs, highlight) {
    return el('span', { class: 'cards-row' }, idxs.map((i) => cardFace(state.hand[i], highlight)));
  }

  function renderResult(res, es) {
    const box = $('result');
    box.replaceChildren();
    const rec = res.recommendation;
    const now = res.now;
    if (!now) { box.append(el('p', { class: 'muted' }, rec.reason)); return; }

    const playBlock = (p, isMain) => {
      const fill = p.fillers || [];
      const scoringIdx = p.scoring.map((i) => p.pick[i]);
      const others = p.pick.filter((i) => !scoringIdx.includes(i));
      return el('div', { class: 'play' + (isMain ? ' main' : '') },
        el('div', { class: 'play-cards' }, cardsRow(scoringIdx, 'scoring'), others.length ? cardsRow(others, 'kicker') : null, fill.length ? cardsRow(fill, 'filler') : null),
        el('div', { class: 'play-score' },
          el('strong', {}, E.HANDS[p.type].name), ': ',
          fmt(p.chips) + ' Chips × ' + (Math.round(p.int * 100) / 100) + ' Integrity = ',
          el('strong', { class: 'big' }, fmt(p.score))),
        fill.length ? el('p', { class: 'hint' }, 'Add the faded cards too. They don\'t change the score, and playing them cycles them out for free.') : null,
        hasXCards(p) ? el('p', { class: 'hint' }, 'Put the × Integrity cards (Sacrifice, Delight, Coronation) last in the order you play them.') : null);
    };

    if (rec.action === 'discard') {
      const d = res.discards[0];
      box.append(el('div', { class: 'verdict discard' }, 'Discard'));
      box.append(el('div', { class: 'play main' },
        el('div', { class: 'play-cards' }, cardsRow(d.discard, 'discarding')),
        el('p', {}, 'Keep: ', cardsRow(d.keep, 'kept'))));
      box.append(el('p', {}, rec.reason));
      box.append(el('div', { class: 'row' },
        el('button', { onclick: () => applyDiscard(d.discard) }, 'I discarded these')));
      box.append(el('h3', {}, 'If you play now instead'));
      box.append(playBlock(now, false));
      box.append(el('div', { class: 'row' }, el('button', { class: 'secondary', onclick: () => applyPlay(now) }, 'I played this')));
    } else {
      box.append(el('div', { class: 'verdict play-v' }, 'Play'));
      box.append(playBlock(now, true));
      box.append(el('p', {}, rec.reason));
      box.append(el('div', { class: 'row' }, el('button', { onclick: () => applyPlay(now) }, 'I played this')));
    }

    if (res.topPlays.length > 1) {
      box.append(el('h3', {}, 'Other plays'));
      const ul = el('ul', { class: 'alts' });
      for (const p of res.topPlays.slice(1)) {
        ul.append(el('li', {}, cardsRow(p.scoring.map((i) => p.pick[i]), 'scoring'), ' ', E.HANDS[p.type].name, ': ', el('strong', {}, fmt(p.score)),
          ' ', el('button', { class: 'mini wide', onclick: () => applyPlay(p) }, 'I played this')));
      }
      box.append(ul);
    }

    if (res.discards.length) {
      box.append(el('h3', {}, 'Best discards'));
      const tbl = el('table', { class: 'discards' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Discard'), el('th', {}, 'Avg best hand after'), res.needed ? el('th', {}, 'Chance to clear next play') : null, el('th', {}, ''))));
      const tb = el('tbody');
      for (const d of res.discards) {
        tb.append(el('tr', {},
          el('td', {}, cardsRow(d.discard, 'discarding')),
          el('td', {}, fmt(d.mean)),
          res.needed ? el('td', {}, Math.round(d.winChance * 100) + '%') : null,
          el('td', {}, el('button', { class: 'mini wide', onclick: () => applyDiscard(d.discard) }, 'I discarded these'))));
      }
      tbl.append(tb);
      box.append(tbl);
      box.append(el('p', { class: 'hint' }, `Play now: ${fmt(now.score)} points${res.needed ? (now.score >= res.needed ? ' (clears the round)' : ', ' + fmt(res.needed) + ' still needed') : ''}.`));
    }
  }

  function hasXCards(p) {
    return p.scoring.some((i) => {
      const c = state.hand[p.pick[i]];
      return c.ins === 'sacrifice' || c.emo === 'delight' || (state.informants.some((e) => e.id === 'coronation') && (c.r === 12 || c.r === 13));
    });
  }

  function removeFromHand(idxs) {
    const set = new Set(idxs);
    const removed = state.hand.filter((_, i) => set.has(i));
    state.hand = state.hand.filter((_, i) => !set.has(i));
    for (const c of removed) {
      if (isChaosCard(c)) { state.chaosGone++; continue; }
      const k = key(c.r, c.s);
      state.gone[k] = (state.gone[k] || 0) + 1;
      if (isMod(c)) state.goneMods.push({ r: c.r, s: c.s, ins: c.ins || '', emo: c.emo || '' });
    }
  }

  function applyPlay(p) {
    removeFromHand(p.pick.concat(p.fillers || []));
    state.scored += p.score;
    state.playsLeft = Math.max(0, state.playsLeft - 1);
    changed();
    flash(`Played for ${fmt(p.score)}. Now add the cards you drew.`);
  }

  function applyDiscard(idxs) {
    removeFromHand(idxs);
    state.discardsLeft = Math.max(0, state.discardsLeft - 1);
    changed();
    flash('Discarded. Now add the cards you drew.');
  }

  // One toast at a time: a new message replaces the old one instead of stacking.
  let toastTimer = null;
  function flash(msg) {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    clearTimeout(toastTimer);
    const n = el('div', { class: 'toast', role: 'status' }, msg);
    document.body.append(n);
    toastTimer = setTimeout(() => {
      n.classList.add('leaving');
      setTimeout(() => n.remove(), 200);
    }, 2600);
  }


  // ---------- Table Service (shop) ----------

  let jobId = 0;
  const sealAvgCache = new Map();
  function callWorker(type, payload, opts) {
    return new Promise((resolve, reject) => {
      const finish = (data) => (data.error ? reject(new Error(data.error)) : resolve(data.result));
      if (worker) {
        const id = 'job-' + (++jobId);
        pending.set(id, finish);
        worker.postMessage({ id, type, state: payload, opts: opts || {} });
      } else {
        setTimeout(() => {
          try {
            let result;
            if (type === 'shop') result = E.shopAdvise(payload, opts);
            else if (type === 'sealCheck') result = E.sealCheck(payload, sealAvgCache);
            else result = E.sealOnHand(E.SEAL_BY_ID[payload.sealId], payload.hand, payload.ctx, { deck: payload.deck, build: payload.build, base: payload.base });
            resolve(result);
          } catch (err) { reject(err); }
        }, 10);
      }
    });
  }

  function engineBuild() {
    return {
      hands: state.levels.map((l) => ({ chips: l.chips, int: l.int, step: l.step.slice() })),
      informants: state.informants.map((e, i) => ({ def: informantDef(e), count: e.custom ? 1 : (e.count || 0), key: 'own-' + i, fated: !!e.fated })).filter((x) => x.def),
    };
  }
  const baseParams = () => ({ handSize: state.handSize, discards: state.discardsPerRound, plays: state.playsPerRound });

  function offerName(o) {
    if (o.kind === 'informant') return (E.INFORMANT_BY_ID[o.id] || {}).name || o.id;
    if (o.kind === 'seal') return (E.SEAL_BY_ID[o.id] || {}).name || o.id;
    return E.HANDS[o.hand].lager + ' Lager';
  }
  function offerDesc(o) {
    if (o.kind === 'informant') return (E.INFORMANT_BY_ID[o.id] || {}).desc || '';
    if (o.kind === 'seal') return (E.SEAL_BY_ID[o.id] || {}).desc || '';
    const lv = state.levels[o.hand];
    return `${E.HANDS[o.hand].name} +${lv.step[0]} Chips / +${lv.step[1]} Integrity`;
  }
  const KIND_LABEL = { informant: 'Informant', seal: 'Wax Seal', lager: 'Lager' };

  function renderShop() {
    $('money').value = state.money;
    if (!$('offerInformant').options.length) {
      for (const inf of informantsAZ()) $('offerInformant').append(el('option', { value: inf.id }, inf.name + ' (' + inf.price + '): ' + inf.desc));
      for (const w of E.SEALS.slice().sort((a, b) => a.name.localeCompare(b.name))) $('offerSeal').append(el('option', { value: w.id }, w.name + ' (' + w.price + '): ' + w.desc));
      E.HANDS.forEach((h, i) => $('offerLager').append(el('option', { value: i }, h.lager + ' Lager (' + h.name + ')')));
    }
    const held = $('addHeld');
    if (!held.options.length) for (const w of E.SEALS.slice().sort((a, b) => a.name.localeCompare(b.name))) held.append(el('option', { value: w.id }, w.name + ': ' + w.desc));

    const list = $('offers');
    list.replaceChildren();
    if (!state.offers.length) list.append(el('li', { class: 'muted' }, 'Nothing added yet.'));
    state.offers.forEach((o, i) => {
      list.append(el('li', {},
        el('div', {}, el('span', { class: 'kind' }, KIND_LABEL[o.kind]), el('strong', {}, offerName(o)), el('span', { class: 'muted small' }, ' ' + offerDesc(o)),
          o.kind === 'informant' ? el('label', { class: 'fated', title: "Fated Informants can't be sold or destroyed" },
            el('input', { type: 'checkbox', checked: o.fated ? '' : null, onchange: (e) => { o.fated = e.target.checked; changed(); } }), ' Fated') : null),
        el('div', { class: 'inf-btns' },
          el('input', { class: 'price', type: 'number', min: 0, value: o.price, 'aria-label': 'Price of ' + offerName(o), title: 'Price in Insider Info', onchange: (e) => { o.price = Math.max(0, +e.target.value || 0); changed(); } }),
          el('button', { class: 'mini', 'aria-label': 'Remove ' + offerName(o), onclick: () => { state.offers.splice(i, 1); changed(); } }, '×'))));
    });

    const hl = $('held');
    hl.replaceChildren();
    if (!state.heldSeals.length) hl.append(el('li', { class: 'muted' }, 'None.'));
    state.heldSeals.forEach((id, i) => {
      const w = E.SEAL_BY_ID[id];
      if (!w) return;
      hl.append(el('li', {},
        el('div', {}, el('strong', {}, w.name), el('span', { class: 'muted small' }, ' ' + w.desc)),
        el('div', { class: 'inf-btns' },
          w.apply.money ? el('span', { class: 'muted small' }, 'money only') : el('button', { class: 'mini wide', onclick: () => suggestHeld(i) }, 'Where should I use it?'),
          el('button', { class: 'mini', 'aria-label': 'Remove ' + w.name, onclick: () => { state.heldSeals.splice(i, 1); $('heldResult').replaceChildren(); changed(); } }, '×'))));
    });
  }

  function renderDeckMods() {
    const ul = $('deckMods');
    ul.replaceChildren();
    if (state.chaosCards.length) ul.append(el('li', {}, el('span', {}, cardFace({ ins: 'chaos' }, 'small-card'), ` ${state.chaosCards.length} Chaos card${state.chaosCards.length > 1 ? 's' : ''}`)));
    if (!state.deckMods.length) { if (!state.chaosCards.length) ul.append(el('li', { class: 'muted' }, 'None yet.')); return; }
    state.deckMods.forEach((m, i) => {
      const parts = [m.ins ? E.INSIGNIAS[m.ins] && E.INSIGNIAS[m.ins].name : '', m.emo ? E.EMOTIONS[m.emo] && E.EMOTIONS[m.emo].name : ''].filter(Boolean).join(' + ');
      ul.append(el('li', {}, el('span', {}, cardFace(m, 'small-card'), ' ', parts),
        el('button', { class: 'mini', 'aria-label': 'Remove enhancement', onclick: () => { state.deckMods.splice(i, 1); changed(); } }, '×')));
    });
  }

  function cardsInline(cards) { return el('span', { class: 'cards-row' }, cards.map((c) => cardFace(c))); }

  function sealActionText(seal, targets) {
    if (seal.apply.money) return [`Use ${seal.name} right away for extra Insider Info.`];
    if (!targets.length) return [`No card gains from ${seal.name} with your current build, so skip it.`];
    const verb = seal.apply.destroy ? 'destroy' : seal.apply.duplicate ? 'duplicate'
      : seal.apply.suit !== undefined ? 'turn into ' + E.SUITS[seal.apply.suit] + ':' : 'use it on';
    return [`${seal.name}: ${verb} `, cardsInline(targets)];
  }

  // Automatic held-seal check: flags a seal when using it on this hand beats holding it.
  async function checkSeals(es) {
    const ids = state.heldSeals.filter((x) => { const w = E.SEAL_BY_ID[x]; return w && !w.apply.money && !w.apply.destroy && !w.apply.duplicate; });
    if (!ids.length || !es.hand.length) return [];
    const build = engineBuild();
    const buildKey = JSON.stringify([build.hands.map((h) => [h.chips, h.int]), build.informants.map((e) => [e.def.id || e.def.name, e.count]), state.handSize, state.deckMods.length, state.chaosCards.length]);
    const ctx = { hands: es.hands, informants: es.informants, discardsLeft: es.discardsLeft, playsLeft: es.playsLeft };
    let found;
    try {
      found = await callWorker('sealCheck', { sealIds: ids, hand: es.hand, ctx, deck: fullDeck(), build, base: baseParams(), buildKey, needed: es.needed });
    } catch (_) { return []; }
    return found;
  }

  function renderSealAlerts(found) {
    if (!found.length) return;
    const box = $('result');
    const handSnap = state.hand.slice();
    for (const f of found.reverse()) {
      const seal = E.SEAL_BY_ID[f.id];
      const cards = f.targets.map((t) => handSnap[t]);
      box.prepend(el('div', { class: 'seal-alert' },
        el('div', {}, el('strong', {}, 'Use a Wax Seal before you play. '), ...sealActionText(seal, cards)),
        el('p', {}, `Your best play goes from ${fmt(f.before)} to `, el('strong', {}, fmt(f.after)), ' points',
          f.wins ? ', which clears the round.' : `. That's more than it adds on an average hand (about +${fmt(f.avg)}), so it's worth using now.`,
          ' The advice below updates once you mark it used.'),
        el('div', { class: 'row' }, el('button', { onclick: () => {
          if (state.hand.length !== handSnap.length || handSnap.some((c, j) => c !== state.hand[j])) { flash('Your hand changed.'); return; }
          applySealToHand(seal, f.targets);
          const hi = state.heldSeals.indexOf(f.id);
          if (hi >= 0) state.heldSeals.splice(hi, 1);
          changed();
          flash(`Used ${seal.name}.`);
        } }, 'I used it there'))));
    }
  }

  async function runShop() {
    const box = $('shopResult');
    if (!state.offers.length) { box.replaceChildren(el('p', { class: 'muted' }, 'Add the items on offer first.')); return; }
    box.replaceChildren(el('p', { class: 'muted' }, 'Trying every purchase… this takes a few seconds.'));
    const offers = state.offers.map((o) => (o.kind === 'informant' ? { kind: 'informant', def: E.INFORMANT_BY_ID[o.id], price: o.price, fated: !!o.fated }
      : o.kind === 'seal' ? { kind: 'seal', seal: E.SEAL_BY_ID[o.id], price: o.price } : { kind: 'lager', hand: o.hand, price: o.price }));
    const payload = Object.assign({ deck: fullDeck(), build: engineBuild(), offers, money: state.money, maxInf: maxInformants() }, baseParams());
    let res;
    const lounge = LOUNGES.find((l) => l.id === state.lounge) || LOUNGES[0];
    const roundsLeft = Math.max(1, lounge.rounds - state.roundNo);
    try { res = await callWorker('shop', payload, { horizonHands: roundsLeft * state.playsPerRound }); } catch (err) { box.replaceChildren(el('p', { class: 'warn' }, 'Something went wrong: ' + err.message)); return; }
    const snapshot = state.offers.slice();
    box.replaceChildren();
    box.append(el('p', {}, 'Your average best hand right now: ', el('strong', {}, fmt(res.baseValue)), ' points.'));
    const useful = res.plans.filter((p) => p.gain > 0.5 || p.moneyBonus > 0);
    const full = state.informants.length >= maxInformants();
    const allFated = full && state.informants.every((e) => e.fated);
    if (allFated && state.offers.some((o) => o.kind === 'informant')) {
      box.append(el('p', { class: 'warn' }, "Every Informant slot holds a Fated Informant, so you can't make room for a new one."));
    }
    if (!useful.length) { box.append(el('p', {}, 'Nothing here improves your hands enough to be worth it. Save your Insider Info.')); }
    useful.forEach((p, n) => {
      const items = p.actions.map((a) => {
        const o = snapshot[a.offer];
        if (a.kind === 'lager') return el('li', {}, `Buy ${offerName(o)} (${E.HANDS[o.hand].name} level up)`);
        if (a.kind === 'informant') {
          const rep = a.replaces && a.replaces.startsWith('own-') ? informantDef(state.informants[+a.replaces.slice(4)]) : null;
          return el('li', {}, `Buy ${offerName(o)}`, rep ? ` and sell ${rep.name} to make room` : '',
            a.fated ? el('span', { class: 'warn-text' }, '. It is Fated, so it keeps this slot for the rest of the run') : '');
        }
        const seal = E.SEAL_BY_ID[o.id];
        if (seal.apply.money) return el('li', {}, `Buy ${seal.name} and use it right away for extra Insider Info`);
        return el('li', {}, `Buy ${seal.name} and hold it. Use it during a round on the cards this page picks`,
          a.once > 0.5 ? ` (about +${fmt(a.once)} points on that hand)` : '', '.');
      });
      const pct = res.baseValue ? Math.round((p.gain / res.baseValue) * 100) : 0;
      box.append(el('div', { class: 'plan' + (n === 0 ? ' best' : '') },
        el('div', {}, el('strong', {}, n === 0 ? 'Best buy' : 'Option ' + (n + 1)), ` · costs ${p.cost}, leaves ${state.money - p.cost + (p.moneyBonus || 0)} Insider Info`),
        el('ul', {}, items),
        el('div', {}, 'Average best hand: ', el('strong', {}, fmt(p.value)), ` (+${fmt(p.gain)}, +${pct}%)`, p.moneyBonus ? ` · Data Leak adds about ${p.moneyBonus} Insider Info` : ''),
        el('div', { class: 'row' }, el('button', { class: n === 0 ? '' : 'secondary', onclick: () => buyPlan(p, snapshot) }, 'I bought this'))));
    });
    box.append(el('p', { class: 'hint' }, 'Remember that every 5 Insider Info you keep pays 1 more at the end of the next round (up to 5). A small gain may not be worth breaking a multiple of 5.'));
  }

  function buyPlan(p, snapshot) {
    const removeIdx = [];
    for (const a of p.actions) {
      const o = snapshot[a.offer];
      if (a.kind === 'lager') levelUp(o.hand, 1, true);
      else if (a.kind === 'informant') {
        if (a.replaces && a.replaces.startsWith('own-')) removeIdx.push(+a.replaces.slice(4));
        state.informants.push(o.fated ? { id: o.id, count: 0, fated: true } : { id: o.id, count: 0 });
      } else if (a.kind === 'seal') {
        const seal = E.SEAL_BY_ID[o.id];
        if (!seal.apply.money) {
          if (state.heldSeals.length < 2) state.heldSeals.push(o.id);
          else flash(`You already hold 2 Wax Seals, so ${seal.name} wasn't added.`);
        }
      }
    }
    state.informants = idealOrder(state.informants.filter((_, i) => !removeIdx.includes(i)));
    state.money = Math.max(0, state.money - p.cost + (p.moneyBonus || 0));
    const bought = new Set(p.offers.map((i) => snapshot[i]));
    state.offers = state.offers.filter((o) => !bought.has(o));
    $('shopResult').replaceChildren(el('p', {}, 'Done. Your Informants and hand levels are updated, and any Wax Seals are in your held slots under Your hand.'));
    changed();
  }

  async function suggestHeld(i) {
    const id = state.heldSeals[i];
    const seal = E.SEAL_BY_ID[id];
    const box = $('heldResult');
    if (!state.hand.length) { box.replaceChildren(el('p', { class: 'muted' }, 'Add the cards in your hand first. Seals go on cards you are holding.')); return; }
    box.replaceChildren(el('p', { class: 'muted' }, 'Trying it on every card in your hand…'));
    const es = engineState();
    const ctx = { hands: es.hands, informants: es.informants, discardsLeft: es.discardsLeft, playsLeft: es.playsLeft };
    let res;
    try { res = await callWorker('sealHand', { sealId: id, hand: es.hand, ctx, deck: fullDeck(), build: engineBuild(), base: baseParams() }); } catch (err) { box.replaceChildren(el('p', { class: 'warn' }, err.message)); return; }
    box.replaceChildren();
    const handSnap = state.hand.slice();
    if (!res.targets.length) { box.append(el('p', {}, `No card in this hand gains from ${seal.name}. Hold it for a later hand.`)); return; }
    const cards = res.targets.map((t) => handSnap[t]);
    const why = res.mode === 'now'
      ? el('p', {}, `Your best play goes from ${fmt(res.before)} to `, el('strong', {}, fmt(res.after)), ' points. Use it before you play.')
      : el('p', {}, `It doesn't raise this hand's best play, but these are the cards in your hand where it helps most in later rounds.` + (res.mode === 'future' && seal.apply.destroy ? '' : ' You could also hold it for a better hand.'));
    box.append(el('div', { class: 'plan best' },
      el('div', {}, ...sealActionText(seal, cards)),
      why,
      el('div', { class: 'row' }, el('button', { onclick: () => {
        if (state.hand.length !== handSnap.length || handSnap.some((c, j) => c !== state.hand[j])) { flash('Your hand changed. Ask again.'); return; }
        applySealToHand(seal, res.targets);
        state.heldSeals.splice(i, 1);
        box.replaceChildren(el('p', {}, `Used ${seal.name}.`));
        changed();
      } }, 'I used it there'))));
  }

  // Applies a seal to cards in your hand (and keeps the saved deck in step).
  function applySealToHand(seal, idxs) {
    const a = seal.apply;
    const removeIdx = [];
    for (const i of idxs) {
      const c = state.hand[i];
      if (isChaosCard(c) && (a.destroy || a.duplicate)) {
        const ci = state.chaosCards.findIndex((m) => (m.emo || '') === (c.emo || ''));
        if (a.destroy) { state.chaosCards.splice(ci >= 0 ? ci : 0, 1); removeIdx.push(i); }
        else state.chaosCards.push({ r: c.r, s: c.s, emo: c.emo || '' });
        continue;
      }
      const k = key(c.r, c.s);
      const mi = isMod(c) ? state.deckMods.findIndex((m) => m.r === c.r && m.s === c.s && sameMod(m, c)) : -1;
      if (a.destroy) {
        state.deckComp[k] = Math.max(0, (state.deckComp[k] || 0) - 1);
        if (mi >= 0) state.deckMods.splice(mi, 1);
        removeIdx.push(i);
      } else if (a.duplicate) {
        state.deckComp[k] = (state.deckComp[k] || 0) + 1;
        if (isMod(c)) state.deckMods.push({ r: c.r, s: c.s, ins: c.ins || '', emo: c.emo || '' });
      } else if (a.suit !== undefined) {
        state.deckComp[k] = Math.max(0, (state.deckComp[k] || 0) - 1);
        const k2 = key(c.r, a.suit);
        state.deckComp[k2] = (state.deckComp[k2] || 0) + 1;
        if (mi >= 0) state.deckMods[mi].s = a.suit;
        c.s = a.suit;
      } else {
        if (a.ins) setCardMod(c, 'ins', a.ins);
        if (a.emo) setCardMod(c, 'emo', a.emo);
      }
    }
    state.hand = state.hand.filter((_, i) => !removeIdx.includes(i));
    sortHand();
    const wc = state.informants.find((e) => e.id === 'waxCollector');
    if (wc) wc.count = (wc.count || 0) + 1;
  }


  // ---------- Wiring ----------

  let timer = null;
  function changed() {
    save();
    renderRound(); renderHand(); renderPicker(); renderInformants(); renderLevels(); renderSettings(); renderShop(); renderDeckMods();
    clearTimeout(timer);
    timer = setTimeout(runAdvice, 250);
  }

  function targetFor(loungeId, round) {
    const l = LOUNGES.find((x) => x.id === loungeId);
    if (!l || !l.targets) return null;
    return l.targets[round - 1] || null;
  }

  function bindNumber(id, field, after) {
    $(id).addEventListener('change', (e) => { state[field] = Math.max(0, Math.floor(+e.target.value || 0)); if (after) after(); changed(); });
  }

  $('lounge').addEventListener('change', (e) => { state.lounge = e.target.value; applyLoungeRules(); changed(); });
  bindNumber('roundNo', 'roundNo', () => { state.roundNo = Math.max(1, state.roundNo); state.target = targetFor(state.lounge, state.roundNo) || 0; });
  bindNumber('target', 'target');
  bindNumber('scored', 'scored');
  bindNumber('playsLeft', 'playsLeft');
  bindNumber('discardsLeft', 'discardsLeft');
  bindNumber('handSize', 'handSize');
  bindNumber('playsPerRound', 'playsPerRound');
  bindNumber('discardsPerRound', 'discardsPerRound');
  bindNumber('maxDiscard', 'maxDiscard', () => { state.maxDiscard = Math.max(1, state.maxDiscard); });

  // Insider Info for winning a round: 4, +1 per unused Play, +1 per 5 held (max 5).
  // Lounge IV and up pay 1 less. Bentham turns leftover Plays and Discards into Insider Info instead of the holding bonus.
  function roundPayout() {
    const parts = [['win', 4]];
    if (state.opponent === 'bentham') {
      parts.push(['unused Plays', state.playsLeft], ['unused Discards', state.discardsLeft]);
    } else {
      parts.push(['unused Plays', state.playsLeft], ['holding bonus', Math.min(5, Math.floor(state.money / 5))]);
    }
    if (['IV', 'V', 'VI', 'VII', 'VIII'].includes(state.lounge)) parts.push(['Lounge penalty', -1]);
    if (state.informants.some((e) => e.id === 'silverium')) parts.push(['Silverium Insight', 4]);
    const total = Math.max(0, parts.reduce((t, p) => t + p[1], 0));
    return { total, parts: parts.filter((p) => p[1]) };
  }

  $('newRound').addEventListener('click', () => {
    // With no target set, pressing Next round means you won the round.
    const cleared = state.target > 0 ? state.scored >= state.target : true;
    let payMsg = '';
    if (cleared) {
      const pay = roundPayout();
      state.money += pay.total;
      payMsg = ` +${pay.total} Insider Info (${pay.parts.map((p) => p[0] + ' ' + (p[1] > 0 ? '+' : '') + p[1]).join(', ')}).`;
    }
    state.roundNo += 1;
    state.target = targetFor(state.lounge, state.roundNo) || 0;
    resetTableService();
    state.scored = 0;
    state.playsLeft = state.playsPerRound;
    state.discardsLeft = state.discardsPerRound;
    state.hand = [];
    state.gone = {}; state.goneMods = []; state.chaosGone = 0;
    changed();
    flash('New round: deck reshuffled.' + payMsg + ' Add your new hand.');
  });

  for (const r of document.querySelectorAll('input[name=pickMode]')) {
    r.addEventListener('change', (e) => { state.pickMode = e.target.value; changed(); });
  }
  $('clearHand').addEventListener('click', () => { state.hand = []; changed(); });

  $('addInformantBtn').addEventListener('click', () => {
    state.informants.push({ id: $('addInformant').value });
    changed();
  });
  $('cAdd').addEventListener('click', () => {
    const trig = CUSTOM_TRIGGERS.find((t) => t.v === $('cTrigger').value);
    const effect = $('cEffect').value;
    const amount = +$('cAmount').value || 0;
    const name = $('cName').value.trim() || 'Custom Informant';
    const sign = effect === 'xint' ? '×' + amount + ' Integrity' : '+' + amount + (effect === 'chips' ? ' Chips' : ' Integrity');
    const fx = Object.assign({}, trig.t, { [effect]: amount });
    state.informants.push({ custom: true, id: 'custom-' + Date.now(), name, fx: [fx], desc: sign + ' · ' + trig.label.toLowerCase() });
    $('cName').value = '';
    changed();
  });

  $('money').addEventListener('change', (e) => { state.money = Math.max(0, Math.floor(+e.target.value || 0)); changed(); });
  $('offerInformantBtn').addEventListener('click', () => {
    const id = $('offerInformant').value;
    state.offers.push({ kind: 'informant', id, price: E.INFORMANT_BY_ID[id].price || 5 });
    changed();
  });
  $('offerSealBtn').addEventListener('click', () => {
    const id = $('offerSeal').value;
    state.offers.push({ kind: 'seal', id, price: E.SEAL_BY_ID[id].price });
    changed();
  });
  $('offerLagerBtn').addEventListener('click', () => {
    state.offers.push({ kind: 'lager', hand: +$('offerLager').value, price: 3 });
    changed();
  });
  // Table Service offers change every round, so clear what was entered and put the menus back to their first item.
  function resetTableService() {
    state.offers = [];
    $('shopResult').replaceChildren();
    for (const id of ['offerInformant', 'offerSeal', 'offerLager']) $(id).selectedIndex = 0;
  }
  $('clearOffers').addEventListener('click', () => { resetTableService(); changed(); });
  $('shopGo').addEventListener('click', runShop);
  $('addHeldBtn').addEventListener('click', () => {
    if (state.heldSeals.length >= 2) { flash('You can only hold 2 Wax Seals.'); return; }
    state.heldSeals.push($('addHeld').value); changed();
  });

  $('opponent').addEventListener('change', (e) => {
    state.opponent = e.target.value;
    const o = opponent();
    state.handSize = o.handSize;
    state.playsPerRound = o.plays;
    state.discardsPerRound = o.discards;
    state.deckComp = deckPreset(o.deck);
    state.deckMods = [];
    state.chaosCards = [];
    state.gone = {}; state.goneMods = []; state.chaosGone = 0;
    state.hand = [];
    state.playsLeft = Math.min(state.playsLeft, o.plays);
    state.discardsLeft = o.discards;
    applyLoungeRules();
    changed();
  });
  // Opponent and deck starts closed and closes again when you tap anywhere outside it.
  const settingsPanel = $('settings-panel');
  settingsPanel.open = false;
  document.addEventListener('pointerdown', (e) => {
    if (settingsPanel.open && !settingsPanel.contains(e.target)) settingsPanel.open = false;
  });
  document.addEventListener('focusin', (e) => {
    if (settingsPanel.open && !settingsPanel.contains(e.target)) settingsPanel.open = false;
  });
  $('resetDeck').addEventListener('click', () => { state.deckComp = deckPreset(opponent().deck); state.deckMods = []; state.chaosCards = []; state.gone = {}; state.goneMods = []; state.chaosGone = 0; changed(); });
  $('resetLevels').addEventListener('click', () => { state.levels = defaultLevels(); changed(); });
  $('resetAll').addEventListener('click', () => {
    if (!confirm('Reset everything, including Informants and hand levels?')) return;
    state = defaultState();
    changed();
  });

  changed();
})();
