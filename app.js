/* Scarlet Gambit Advisor: page logic. Depends on engine.js (global Engine). */
(function () {
  'use strict';
  const E = window.Engine;
  const STORE_KEY = 'scarlet-gambit-advisor-v1';

  // ---------- Reference data ----------

  const TARGETS_I = [120, 225, 300, 1000, 1500, 2000];
  const TARGETS_II_IV = [150, 225, 300, 1000, 1500, 2000, 3000, 4500, 6000, 7000, 10500, 14000, 16000];
  const LOUNGES = [
    { id: 'I', name: "I · Outsiders' Hall", rounds: 6, targets: TARGETS_I },
    { id: 'II', name: 'II · Public Parlour', rounds: 8, targets: TARGETS_II_IV },
    { id: 'III', name: 'III · Silent Corridor', rounds: 10, targets: TARGETS_II_IV },
    { id: 'IV', name: 'IV · Contender Lounge', rounds: 12, targets: TARGETS_II_IV },
    { id: 'V', name: 'V · Round Table Hall (targets higher, type yours)', rounds: 12, targets: null },
    { id: 'VI', name: 'VI · Velvet Chamber (type targets)', rounds: 12, targets: null },
    { id: 'VII', name: 'VII · Candlelit Dais (type targets)', rounds: 12, targets: null },
    { id: 'VIII', name: 'VIII · Scarlet Depths (type targets)', rounds: 12, targets: null },
  ];

  const OPPONENTS = [
    { id: 'red', name: 'Red Rose (+10 Insider Info)', handSize: 8, plays: 4, discards: 4, maxInf: 5, deck: 'standard' },
    { id: 'alf', name: 'Alf (+1 Informant slot, −1 Play)', handSize: 8, plays: 3, discards: 4, maxInf: 6, deck: 'standard' },
    { id: 'lorin', name: 'Lorin (no face cards)', handSize: 8, plays: 4, discards: 4, maxInf: 5, deck: 'noFaces' },
    { id: 'bentham', name: 'Bentham (leftovers become money)', handSize: 8, plays: 4, discards: 4, maxInf: 5, deck: 'standard' },
    { id: 'argos', name: 'Argos (+2 hand size, −1 Informant slot)', handSize: 10, plays: 4, discards: 4, maxInf: 4, deck: 'standard' },
    { id: 'gratia', name: 'Gratia (26 Moon + 26 Feather deck)', handSize: 8, plays: 4, discards: 4, maxInf: 5, deck: 'gratia' },
  ];

  const CUSTOM_TRIGGERS = [
    { v: 'always', label: 'Always', t: { kind: 'always' } },
    ...[1, 2, 3, 4, 5, 6, 7].map((h) => ({ v: 'contains' + h, label: 'Hand contains ' + E.HANDS[h].name, t: { kind: 'contains', hand: h } })),
    ...E.SUITS.map((s, i) => ({ v: 'suit' + i, label: 'Per scoring ' + s + ' card', t: { kind: 'card', suits: [i] } })),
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
      hand: [], gone: {}, deckComp: deckPreset('standard'),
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
  const maxInformants = () => opponent().maxInf;

  function informantDef(entry) {
    return entry.custom ? entry : E.INFORMANT_BY_ID[entry.id];
  }

  function handCount(r, s) { return state.hand.filter((c) => c.r === r && c.s === s).length; }
  function available(r, s) {
    const k = key(r, s);
    return (state.deckComp[k] || 0) - (state.gone[k] || 0) - handCount(r, s);
  }
  function drawPile() {
    const pile = [];
    for (const r of E.RANKS) for (let s = 0; s < 4; s++) {
      const n = available(r, s);
      for (let i = 0; i < n; i++) pile.push({ r, s });
    }
    return pile;
  }

  function cardFace(c, extraClass, chaos) {
    if (chaos || c.ins === 'chaos') {
      return el('span', { class: 'card chaos' + (extraClass ? ' ' + extraClass : ''), title: 'Chaos card' }, el('span', { class: 'rank' }, '✦'), el('span', { class: 'suit' }, 'Chaos'));
    }
    return el('span', { class: 'card suit-' + c.s + (c.ins === 'morph' ? ' wild' : '') + (extraClass ? ' ' + extraClass : '') },
      el('span', { class: 'rank' }, E.rankLabel(c.r)),
      el('span', { class: 'suit' }, E.SUIT_ICONS[c.s]));
  }

  function cardText(c) { return E.rankLabel(c.r) + E.SUIT_ICONS[c.s]; }

  // ---------- Rendering: inputs ----------

  function renderRound() {
    const lounge = $('lounge');
    if (!lounge.options.length) for (const l of LOUNGES) lounge.append(el('option', { value: l.id }, l.name));
    lounge.value = state.lounge;
    $('roundNo').value = state.roundNo;
    $('target').value = state.target;
    $('scored').value = state.scored;
    $('playsLeft').value = state.playsLeft;
    $('discardsLeft').value = state.discardsLeft;
    const need = Math.max(0, state.target - state.scored);
    $('needed').textContent = state.target > 0
      ? (need === 0 ? 'Round cleared. Press Next round.' : 'You still need ' + fmt(need) + ' points.')
      : 'No target set, so advice maximises points.';
  }

  function renderHand() {
    const box = $('hand');
    box.replaceChildren();
    $('handCount').textContent = '(' + state.hand.length + ' of ' + state.handSize + ')';
    if (!state.hand.length) box.append(el('p', { class: 'muted' }, 'No cards yet.'));
    state.hand.forEach((c, i) => {
      const sel = el('select', { 'aria-label': 'Insignia for ' + cardText(c), onchange: (e) => { c.ins = e.target.value; changed(); } },
        Object.entries(E.INSIGNIAS).map(([k, v]) => el('option', { value: k }, v.name)));
      sel.value = c.ins || '';
      const emo = el('select', { 'aria-label': 'Emotion for ' + cardText(c), onchange: (e) => { c.emo = e.target.value; changed(); } },
        Object.entries(E.EMOTIONS).map(([k, v]) => el('option', { value: k }, v.name)));
      emo.value = c.emo || '';
      box.append(el('div', { class: 'hand-card' },
        cardFace(c, c.ins || c.emo ? 'has-ins' : '', c.ins === 'chaos'),
        sel, emo,
        el('button', { class: 'x', title: 'Remove', 'aria-label': 'Remove ' + cardText(c), onclick: () => { state.hand.splice(i, 1); changed(); } }, '×')));
    });
  }

  function renderPicker() {
    const box = $('picker');
    box.replaceChildren();
    for (let s = 0; s < 4; s++) {
      const row = el('div', { class: 'picker-row' }, el('span', { class: 'suit-name suit-' + s }, E.SUIT_ICONS[s] + ' ' + E.SUITS[s]));
      for (const r of E.RANKS) {
        const k = key(r, s);
        const comp = state.deckComp[k] || 0;
        const av = available(r, s);
        const inHand = handCount(r, s);
        const gone = state.gone[k] || 0;
        const cls = ['pick', 'suit-' + s];
        if (comp === 0) cls.push('absent');
        if (inHand) cls.push('in-hand');
        if (gone && av <= 0 && !inHand) cls.push('gone');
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
    const pile = drawPile().length;
    const total = Object.values(state.deckComp).reduce((a, b) => a + b, 0);
    $('deckInfo').textContent = `Draw pile: ${pile} cards (deck ${total}).`;
    for (const r of document.querySelectorAll('input[name=pickMode]')) r.checked = r.value === state.pickMode;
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
        state.hand.push({ r, s, ins: '', emo: '' });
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
          (def.fx || []).length === 0 && !def.custom ? el('span', { class: 'muted small' }, ' (counts for Acquaintances only)') : null),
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
      for (const rar of ['Common', 'Rare', 'Epic', 'Supreme']) {
        const g = el('optgroup', { label: rar });
        for (const inf of E.INFORMANTS.filter((i) => i.rarity === rar).sort((a, b) => a.name.localeCompare(b.name))) {
          g.append(el('option', { value: inf.id }, inf.name + ' (' + inf.price + '): ' + inf.desc));
        }
        sel.append(g);
      }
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

  function levelUp(h, d) {
    const lv = state.levels[h];
    if (d < 0 && lv.lvl <= 1) return;
    lv.lvl += d;
    lv.chips = Math.max(0, lv.chips + d * lv.step[0]);
    lv.int = Math.max(0, lv.int + d * lv.step[1]);
    changed();
  }

  function renderSettings() {
    const sel = $('opponent');
    if (!sel.options.length) for (const o of OPPONENTS) sel.append(el('option', { value: o.id }, o.name));
    sel.value = state.opponent;
    $('handSize').value = state.handSize;
    $('playsPerRound').value = state.playsPerRound;
    $('discardsPerRound').value = state.discardsPerRound;
    $('maxDiscard').value = state.maxDiscard;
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
    const done = (data) => {
      if (id !== reqId) return; // a newer request superseded this one
      box.classList.remove('busy');
      if (data.error) { box.replaceChildren(el('p', { class: 'warn' }, 'Something went wrong: ' + data.error)); return; }
      renderResult(data.result, es);
    };
    if (worker) {
      pending.set(id, done);
      worker.postMessage({ id, state: es, opts: {} });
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
    for (const c of removed) { const k = key(c.r, c.s); state.gone[k] = (state.gone[k] || 0) + 1; }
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

  function flash(msg) {
    const n = el('div', { class: 'toast', role: 'status' }, msg);
    document.body.append(n);
    setTimeout(() => n.remove(), 2600);
  }

  // ---------- Wiring ----------

  let timer = null;
  function changed() {
    save();
    renderRound(); renderHand(); renderPicker(); renderInformants(); renderLevels(); renderSettings();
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

  $('lounge').addEventListener('change', (e) => {
    state.lounge = e.target.value;
    const t = targetFor(state.lounge, state.roundNo);
    if (t) state.target = t;
    changed();
  });
  bindNumber('roundNo', 'roundNo', () => { state.roundNo = Math.max(1, state.roundNo); const t = targetFor(state.lounge, state.roundNo); if (t) state.target = t; });
  bindNumber('target', 'target');
  bindNumber('scored', 'scored');
  bindNumber('playsLeft', 'playsLeft');
  bindNumber('discardsLeft', 'discardsLeft');
  bindNumber('handSize', 'handSize');
  bindNumber('playsPerRound', 'playsPerRound');
  bindNumber('discardsPerRound', 'discardsPerRound');
  bindNumber('maxDiscard', 'maxDiscard', () => { state.maxDiscard = Math.max(1, state.maxDiscard); });

  $('newRound').addEventListener('click', () => {
    state.roundNo += 1;
    const t = targetFor(state.lounge, state.roundNo);
    if (t) state.target = t;
    state.scored = 0;
    state.playsLeft = state.playsPerRound;
    state.discardsLeft = state.discardsPerRound;
    state.hand = [];
    state.gone = {};
    changed();
    flash('New round: deck reshuffled. Add your new hand.');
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

  $('opponent').addEventListener('change', (e) => {
    state.opponent = e.target.value;
    const o = opponent();
    state.handSize = o.handSize;
    state.playsPerRound = o.plays;
    state.discardsPerRound = o.discards;
    state.deckComp = deckPreset(o.deck);
    state.gone = {};
    state.hand = [];
    state.playsLeft = Math.min(state.playsLeft, o.plays);
    changed();
  });
  $('resetDeck').addEventListener('click', () => { state.deckComp = deckPreset(opponent().deck); state.gone = {}; changed(); });
  $('resetLevels').addEventListener('click', () => { state.levels = defaultLevels(); changed(); });
  $('resetAll').addEventListener('click', () => {
    if (!confirm('Reset everything, including Informants and hand levels?')) return;
    state = defaultState();
    changed();
  });

  changed();
})();
