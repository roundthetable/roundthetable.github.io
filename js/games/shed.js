import { esc, act, who, shuffle } from '../util.js';

// S^itH%*d (also known as Palace / Karma / Shed): get rid of all your cards; the last one holding cards loses.
// Each player has 3 face-down cards, 3 face-up cards on top of them, and a hand of 3.
// Play a card equal or higher than the pile, draw back to 3. Can't play? Pick up the whole pile.
// Specials: 2 resets, 10 burns the pile (play again), four of a kind burns too.
// House-rule switches: 7 = next plays 7 or lower, 3 = see-through, 8 = skip the next player.

const SUITS = ['♠', '♥', '♦', '♣'];
const RN = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const R = (id) => 2 + ((id % 52) % 13);
const SU = (id) => Math.floor((id % 52) / 13);
const red = (id) => SU(id) === 1 || SU(id) === 2;
const rn = (r) => RN[r] || String(r);
const byRank = (a, b) => R(a) - R(b) || SU(a) - SU(b);

function norm(s) {
  for (const k of ['hands', 'up', 'down', 'ready']) s[k] = s[k] || {};
  for (const pid of s.order || []) { s.hands[pid] = s.hands[pid] || []; s.up[pid] = s.up[pid] || []; s.down[pid] = s.down[pid] || []; }
  s.deck = s.deck || []; s.pile = s.pile || []; s.out = s.out || []; s.order = s.order || [];
  return s;
}
const active = (s) => s.order.filter((p) => !s.out.includes(p));
const source = (s, pid) => (s.hands[pid].length ? 'hand' : s.up[pid].length ? 'up' : s.down[pid].length ? 'down' : null);

// The card that decides what may be played next (see-through 3s are skipped when that rule is on)
function topCard(s) {
  for (let i = s.pile.length - 1; i >= 0; i--) { if (s.rules.three && R(s.pile[i]) === 3) continue; return s.pile[i]; }
  return null;
}
function legal(s, r) {
  if (r === 2 || r === 10 || (s.rules.three && r === 3)) return true;
  const t = topCard(s);
  if (t === null) return true;
  const tr = R(t);
  if (tr === 2) return true;
  if (s.rules.seven && tr === 7) return r <= 7;
  return r >= tr;
}
function need(s) {
  const t = topCard(s);
  if (t === null || R(t) === 2) return 'Anything goes';
  if (s.rules.seven && R(t) === 7) return 'Next card: 7 or lower';
  return `Next card: ${rn(R(t))} or higher`;
}
const canPlayFrom = (s, cards) => cards.some((id) => legal(s, R(id)));

function nextFrom(s, pid, skip) {
  const act_ = active(s);
  if (!act_.length) return null;
  let i = s.order.indexOf(pid);
  let steps = 0, n = 0;
  while (steps < s.order.length * 3) {
    i = (i + 1) % s.order.length; steps++;
    const p = s.order[i];
    if (s.out.includes(p)) continue;
    if (n < skip) { n++; continue; }
    return p;
  }
  return act_[0];
}

function finishCheck(s, pid) {
  if (!s.hands[pid].length && !s.up[pid].length && !s.down[pid].length && !s.out.includes(pid)) {
    s.out.push(pid);
    if (active(s).length <= 1) { s.loser = active(s)[0] || null; s.phase = 'over'; }
    return true;
  }
  return false;
}

// Put cards on the pile and work out burns, skips and whose turn is next
function play(s, pid, ids, from) {
  const list = from === 'hand' ? s.hands[pid] : from === 'up' ? s.up[pid] : s.down[pid];
  for (const id of ids) list.splice(list.indexOf(id), 1);
  s.pile.push(...ids);
  const r = R(ids[0]);
  let burn = r === 10;
  if (!burn && s.pile.length >= 4) { const t4 = s.pile.slice(-4); burn = t4.every((x) => R(x) === R(t4[0])); }
  if (from === 'hand') while (s.hands[pid].length < 3 && s.deck.length) s.hands[pid].push(s.deck.pop());
  s.last = { pid, cards: ids, burn: burn || null, skip: s.rules.eight && r === 8 ? ids.length : null };
  if (burn) { s.burned = (s.burned || 0) + s.pile.length; s.pile = []; }
  const out = finishCheck(s, pid);
  if (s.phase === 'over') return;
  if (burn && !out) { s.turn = pid; return; } // burned it: go again
  s.turn = nextFrom(s, pid, s.rules.eight && r === 8 ? ids.length : 0);
}
function pickup(s, pid, extra) {
  const n = s.pile.length + (extra ? 1 : 0);
  s.hands[pid].push(...s.pile, ...(extra !== undefined ? [extra] : []));
  s.pile = [];
  s.last = { pid, pickup: n, flipped: extra ?? null };
  s.turn = nextFrom(s, pid, 0);
}

function autoTurn(s) {
  const pid = s.turn, src = source(s, pid);
  if (!src) { s.turn = nextFrom(s, pid, 0); return; }
  if (src === 'down') return blind(s, pid, 0);
  const cards = src === 'hand' ? s.hands[pid] : s.up[pid];
  const ok = cards.filter((id) => legal(s, R(id)));
  if (!ok.length) return pickup(s, pid);
  const special = (r) => r === 2 || r === 10 || (s.rules.three && r === 3);
  const pickR = [...ok].sort((a, b) => (special(R(a)) - special(R(b))) || R(a) - R(b))[0];
  play(s, pid, cards.filter((id) => R(id) === R(pickR)), src);
}
function blind(s, pid, i) {
  const id = s.down[pid][i];
  if (id === undefined) return;
  if (legal(s, R(id))) { play(s, pid, [id], 'down'); s.last.blind = true; }
  else { s.down[pid].splice(i, 1); pickup(s, pid, id); }
}

function startPlay(s) {
  s.phase = 'play';
  // whoever holds the lowest ordinary card starts
  let best = null;
  for (const pid of s.order) for (const id of s.hands[pid]) {
    const r = R(id); if (r === 2 || r === 10) continue;
    if (!best || r < best.r) best = { pid, r };
  }
  s.turn = best ? best.pid : s.order[0];
}

// Plain-English rules for first-timers. Shown on the setup screen, on the TV while everyone swaps, and behind a button on each phone.
function howToHtml(r) {
  const sp = ['<li><b>2 ↺</b> resets the pile. Anything can go on it.</li>',
    '<li><b>10 🔥</b> burns the pile away, and you go again.</li>',
    '<li><b>Four of the same number</b> in a row also burns the pile 🔥.</li>'];
  if (r.seven) sp.push('<li><b>7 ⬇</b> means the next player has to play a 7 or lower.</li>');
  if (r.three) sp.push('<li><b>3 👻</b> is see-through: it goes on anything, and the next player plays on the card under it.</li>');
  if (r.eight) sp.push('<li><b>8 ⏭</b> skips the next player (two 8s skip two players).</li>');
  return `<div class="sh-how">
    <p><b>🎯 Goal:</b> get rid of all your cards. The last person still holding cards is the 💩 S^itH%*d.</p>
    <p><b>🃏 Your cards:</b> 3 face-down (secret, even from you), 3 face-up on top of them, and 3 in your hand.${r.swap === false ? '' : ' Before the game starts, swap your best cards (high cards, 2s and 10s) into your face-up spots. You will need them later.'}</p>
    <p><b>👉 Your turn:</b> play a card the <b>same or higher</b> than the top of the pile. You can play several of the same number at once. Your hand refills to 3 from the deck.</p>
    <p><b>😬 Can't play?</b> You pick up the whole pile into your hand.</p>
    <p><b>✨ Special cards:</b></p><ul>${sp.join('')}</ul>
    <p><b>🏁 End game:</b> once the deck and your hand are gone, play your face-up cards. Then flip your face-down cards one at a time, blind. If the flipped card can't go on the pile, you pick up the pile with it.</p>
    <p class="muted small">Tip: cards you can't play are dimmed, and the line under the pile always says what can go next. The lowest card starts.</p>
  </div>`;
}

function nightScores(s) {
  const award = [50, 30, 20, 10];
  const sc = {};
  s.out.forEach((pid, i) => (sc[pid] = award[i] ?? 5));
  if (s.loser) sc[s.loser] = 0;
  return sc;
}

export default {
  id: 'shed',
  name: 'S^itH%*d',
  emoji: '💩',
  blurb: "Get rid of every card. Play equal or higher, or pick up the whole pile. 2 resets, 10 burns. Don't be the last one holding cards!",
  minPlayers: 2,
  howTo: (st) => howToHtml({ seven: st.seven !== 'off', three: st.three === 'on', eight: st.eight === 'on', swap: st.swap !== 'off' }),
  setup: [
    { key: 'seven', label: '7 = next player plays 7 or lower', default: 'on', options: [['on', 'On'], ['off', 'Off']] },
    { key: 'three', label: '3 = see-through (plays on anything)', default: 'off', options: [['on', 'On'], ['off', 'Off']] },
    { key: 'eight', label: '8 = skip the next player', default: 'off', options: [['on', 'On'], ['off', 'Off']] },
    { key: 'swap', label: 'Swap cards before starting', default: 'on', options: [['on', 'Yes'], ['off', 'No']] },
  ],

  init(ctx, st) {
    const order = shuffle(ctx.players.map((p) => p.id));
    const deck = shuffle([...Array(order.length > 5 ? 104 : 52).keys()]);
    const s = { order, rules: { seven: st.seven !== 'off', three: st.three === 'on', eight: st.eight === 'on' }, hands: {}, up: {}, down: {}, ready: {}, pile: [], out: [], burned: 0 };
    for (const pid of order) { s.down[pid] = deck.splice(0, 3); s.up[pid] = deck.splice(0, 3); s.hands[pid] = deck.splice(0, 3); }
    s.deck = deck;
    if (st.swap === 'off') startPlay(s); else s.phase = 'swap';
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (!s.order.includes(from) && a.type !== 'skip') return null;
    if (s.phase === 'swap') {
      if (a.type === 'swap' && !s.ready[from]) {
        const h = s.hands[from], u = s.up[from], hi = h.indexOf(+a.h), ui = u.indexOf(+a.u);
        if (hi < 0 || ui < 0) return null;
        [h[hi], u[ui]] = [u[ui], h[hi]];
        return { state: s };
      }
      if (a.type === 'ready') { s.ready[from] = 1; if (s.order.every((p) => s.ready[p] || !ctx.isOnline(p))) startPlay(s); return { state: s }; }
      if (a.type === 'skip' && ctx.isControl(from)) { startPlay(s); return { state: s }; }
      return null;
    }
    if (s.phase !== 'play') return null;
    const wasOver = () => (s.phase === 'over' ? nightScores(s) : null);
    if (a.type === 'skip' && ctx.isControl(from) && from !== s.turn) { autoTurn(s); return { state: s, scores: wasOver() }; }
    if (from !== s.turn) return null;
    const src = source(s, from);
    if (a.type === 'play' && (src === 'hand' || src === 'up')) {
      const list = src === 'hand' ? s.hands[from] : s.up[from];
      const ids = [...new Set((a.ids || []).map(Number))].filter((id) => list.includes(id));
      if (!ids.length || !ids.every((id) => R(id) === R(ids[0])) || !legal(s, R(ids[0]))) return null;
      play(s, from, ids, src);
      return { state: s, scores: wasOver() };
    }
    if (a.type === 'blind' && src === 'down') { blind(s, from, Math.max(0, Math.min(s.down[from].length - 1, +a.i || 0))); return { state: s, scores: wasOver() }; }
    if (a.type === 'pickup' && (src === 'hand' || src === 'up') && s.pile.length) {
      const cards = src === 'hand' ? s.hands[from] : s.up[from];
      if (canPlayFrom(s, cards)) return null;
      // picking up from the face-up stage: the face-up cards stay on the table
      pickup(s, from);
      return { state: s };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'swap' && s.order.every((p) => s.ready[p] || !ctx.isOnline(p))) { startPlay(s); return { state: s }; }
    if (s.phase === 'play' && s.turn && !ctx.isOnline(s.turn)) { autoTurn(s); return { state: s, scores: s.phase === 'over' ? nightScores(s) : null }; }
    return null;
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const icon = (r) => (r === 2 ? '↺' : r === 10 ? '🔥' : s.rules.seven && r === 7 ? '⬇' : s.rules.three && r === 3 ? '👻' : s.rules.eight && r === 8 ? '⏭' : '');
    const card = (id, cls = '', attrs = 'tabindex="-1"') => `<button class="shc ${red(id) ? 'red' : ''} ${cls}" ${attrs}><span class="r">${rn(R(id))}</span><span class="s">${SUITS[SU(id)]}</span>${icon(R(id)) ? `<i class="sp">${icon(R(id))}</i>` : ''}</button>`;
    const back = (cls = '', attrs = '') => `<div class="shc back ${cls}" ${attrs}></div>`;
    const name = (pid) => (player(pid) ? esc(player(pid).name) : 'Someone');

    const helpOpen = L.help ?? s.phase === 'swap';
    const help = `<button class="small ghost sh-helpbtn" data-g="help" data-open="${helpOpen ? 1 : 0}">📖 ${helpOpen ? 'Hide the rules' : 'How to play'}</button>${helpOpen ? `<div class="card">${howToHtml(s.rules)}</div>` : ''}`;
    const rules = `<div class="sh-rules"><span>2 ↺ reset</span><span>10 🔥 burn</span><span>4 of a kind 🔥</span>${s.rules.seven ? '<span>7 ⬇ 7 or lower</span>' : ''}${s.rules.three ? '<span>3 👻 see-through</span>' : ''}${s.rules.eight ? '<span>8 ⏭ skip</span>' : ''}</div>`;

    // ---- the pile in the middle
    const t = s.pile.slice(-3);
    const pileView = `<div class="sh-mid">
      <div class="sh-deck">${s.deck.length ? back('', '') : '<div class="shc empty"></div>'}<small>Deck ${s.deck.length}</small></div>
      <div class="sh-pile">${s.pile.length ? t.map((id, i) => card(id, `stack s${t.length - 1 - i}`)).join('') : '<div class="shc empty">🔥</div>'}<small>Pile ${s.pile.length}</small></div>
    </div><p class="center sh-need">${s.phase === 'play' ? need(s) : ''}</p>`;

    let lastMsg = '';
    if (s.last && player(s.last.pid)) {
      const L0 = s.last;
      if (L0.pickup) lastMsg = `${name(L0.pid)} ${L0.flipped !== null && L0.flipped !== undefined ? `flipped a ${rn(R(L0.flipped))} 😬 and ` : ''}picked up the pile (${L0.pickup} cards)`;
      else lastMsg = `${name(L0.pid)} ${L0.blind ? 'flipped and ' : ''}played ${L0.cards.length > 1 ? L0.cards.length + ' × ' : ''}${rn(R(L0.cards[0]))}${L0.burn ? ' — 🔥 BURN! Goes again' : ''}${L0.skip ? ` — ⏭ skips ${L0.skip > 1 ? L0.skip + ' players' : 'the next player'}` : ''}`;
    }
    const lastBox = lastMsg ? `<div class="msg ${s.last.pickup ? 'bad' : 'good'}">${lastMsg}</div>` : '';

    // ---- everyone's table
    const table = (pid, mine) => {
      const slots = [0, 1, 2].map((i) => {
        const d = s.down[pid][i], u = s.up[pid][i];
        return `<div class="sh-slot">${d !== undefined ? back('under') : ''}${u !== undefined ? card(u, 'over') : ''}</div>`;
      }).join('');
      return `<div class="sh-table">${slots}</div>`;
    };
    const place = (pid) => { const i = s.out.indexOf(pid); return i < 0 ? '' : ['🥇', '🥈', '🥉'][i] || '🏁'; };
    const others = (exceptMe) => `<div class="card sh-others">${s.order.filter((p) => !(exceptMe && p === me)).map((pid) => `
      <div class="sh-op ${pid === s.turn && s.phase === 'play' ? 'now' : ''} ${s.out.includes(pid) ? 'done' : ''}">
        <div class="sh-opname">${who(player(pid))} ${place(pid)}${pid === s.turn && s.phase === 'play' ? ' <b class="turnflag">◀ turn</b>' : ''}${s.phase === 'swap' ? (s.ready[pid] ? ' ✅' : ' <small class="muted">swapping…</small>') : ''}</div>
        <div class="sh-oprow">${table(pid)}<span class="sh-hand-n">✋ ${s.hands[pid].length}</span></div>
      </div>`).join('')}</div>`;

    if (s.phase === 'over') {
      const res = `<div class="card"><h3>Results</h3>${s.out.map((pid, i) => `<p>${place(pid)} ${who(player(pid))}</p>`).join('')}
        ${s.loser ? `<p class="sh-loser">💩 ${who(player(s.loser))} is the <b>S^itH%*d</b>!</p>` : ''}</div>`;
      return `<h2 class="center">💩 Game over!</h2>` + res + (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : `<p class="muted center">Waiting for the captain…</p>`);
    }

    // TV or a watcher
    if (!me || !s.order.includes(me)) {
      return rules + (s.phase === 'swap' ? `<p class="center turnmsg">🔄 Everyone is choosing their face-up cards…</p><div class="card sh-tvhow"><h3>📖 How to play</h3>${howToHtml(s.rules)}</div>` : `<p class="center turnmsg">🎴 ${who(player(s.turn))}'s turn</p>`) +
        `<div class="sh-tvgrid"><div>${pileView}${lastBox}</div>${others(false)}</div>` +
        (control ? `<button class="small ghost" ${act('skip')}>${s.phase === 'swap' ? 'Start now' : `Play ${esc(player(s.turn)?.name || '')}'s turn for them`}</button>` : '');
    }

    // ---- my phone
    const hand = [...s.hands[me]].sort(byRank);
    const mineTurn = s.turn === me && s.phase === 'play';
    const src = source(s, me);
    let body = '';

    if (s.phase === 'swap') {
      const h = L.sh;
      const done = s.ready[me];
      body = `<div class="card"><h3>🔄 Set up your table</h3>
        <p>${done ? '✅ Ready! Waiting for the others…' : 'Put your best cards face-up. Tap a card in your hand, then a face-up card to swap them.'}</p>
        <p class="muted small">Face-up cards</p><div class="sh-table big">${[0, 1, 2].map((i) => `<div class="sh-slot">${back('under')}${card(s.up[me][i], 'over', done ? 'tabindex="-1"' : `data-g="swapup" data-id="${s.up[me][i]}"`)}</div>`).join('')}</div>
        <p class="muted small">Your hand</p><div class="sh-hand">${hand.map((id) => card(id, h === id ? 'sel' : '', done ? 'tabindex="-1"' : `data-g="swaphand" data-id="${id}"`)).join('')}</div>
        ${done ? '' : `<button class="big primary" ${act('ready')}>I'm ready</button>`}</div>`;
      return help + rules + pileView + body + others(true) + (control ? `<button class="small ghost" ${act('skip')}>Start now (don't wait)</button>` : '');
    }

    const sel = (L.sel || []).filter((id) => (src === 'hand' ? s.hands[me] : s.up[me]).includes(id));
    let status, buttons = '';
    if (s.out.includes(me)) status = `<p class="center turnmsg mine">${place(me)} You're out! Nice.</p>`;
    else if (!mineTurn) status = `<p class="center turnmsg">Waiting for ${who(player(s.turn))}…</p>`;
    else if (src === 'down') status = `<p class="center turnmsg mine">👉 Your turn! Tap one of your face-down cards to flip it. Good luck!</p>`;
    else {
      const cards = src === 'hand' ? s.hands[me] : s.up[me];
      const stuck = !canPlayFrom(s, cards);
      if (stuck) {
        status = `<p class="center turnmsg mine">😬 You can't play anything. Pick up the pile.</p>`;
        buttons = `<button class="big primary" ${act('pickup')}>Pick up the pile (${s.pile.length})</button>`;
      } else {
        status = `<p class="center turnmsg mine">👉 Your turn! Tap ${src === 'up' ? 'a face-up card' : 'a card'} to play${src === 'hand' ? ' (tap more of the same number to play them together)' : ''}.</p>`;
        const ok = sel.length && legal(s, R(sel[0]));
        buttons = `<button class="big primary" ${ok ? act('play', { ids: sel }) : 'disabled'}>${sel.length ? (ok ? `Play ${sel.length > 1 ? sel.length + ' × ' : ''}${rn(R(sel[0]))}` : `Can't play a ${rn(R(sel[0]))} now`) : 'Pick a card'}</button>`;
      }
    }
    const tapHand = mineTurn && src === 'hand';
    const tapUp = mineTurn && src === 'up';
    const tapDown = mineTurn && src === 'down';
    const myTable = `<div class="sh-table big">${[0, 1, 2].map((i) => {
      const d = s.down[me][i], u = s.up[me][i];
      const dAttr = tapDown && u === undefined && d !== undefined ? act('blind', { i: s.down[me].indexOf(d) }) : '';
      return `<div class="sh-slot">${d !== undefined ? (dAttr ? `<button class="shc back pickable" ${dAttr}></button>` : back('under')) : ''}${u !== undefined ? card(u, `over ${sel.includes(u) ? 'sel' : ''} ${tapUp && legal(s, R(u)) ? 'pickable' : ''}`, tapUp ? `data-g="pick" data-id="${u}"` : 'tabindex="-1"') : ''}</div>`;
    }).join('')}</div>`;
    body = `<div class="card sh-me"><p class="muted small">Your table</p>${myTable}
      <p class="muted small">Your hand (${hand.length})</p><div class="sh-hand">${hand.length ? hand.map((id) => card(id, `${sel.includes(id) ? 'sel' : ''} ${tapHand && !legal(s, R(id)) ? 'dim' : ''}`, tapHand ? `data-g="pick" data-id="${id}"` : 'tabindex="-1"')).join('') : '<span class="muted">empty</span>'}</div></div>`;
    return help + rules + pileView + lastBox + status + buttons + body + others(true) +
      (control && !mineTurn ? `<button class="small ghost" ${act('skip')}>Play ${esc(player(s.turn)?.name || '')}'s turn for them</button>` : '');
  },

  local(d, g) {
    if (d.g === 'help') { L.help = d.open !== '1'; return; }
    const id = +d.id;
    if (d.g === 'pick') {
      const cur = L.sel || [];
      if (cur.includes(id)) L.sel = cur.filter((x) => x !== id);
      else if (cur.length && R(cur[0]) === R(id)) L.sel = [...cur, id];
      else L.sel = [id];
    } else if (d.g === 'swaphand') L.sh = L.sh === id ? null : id;
    else if (d.g === 'swapup') { if (L.sh !== null && L.sh !== undefined) { g.send({ type: 'swap', h: L.sh, u: id }); L.sh = null; } }
  },
};

// This device's selection (not shared)
const L = { sel: [], sh: null, help: null };

export const _test = { R, legal, topCard };
