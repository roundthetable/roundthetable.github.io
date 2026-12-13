import { esc, act, who, shuffle } from '../util.js';
import { DESCRIBE, THINGS } from '../data/pair-cards.js';

// Perfect Pair (plays like Apples to Apples): a judge turns over a describing word ("Cozy").
// Everyone else secretly plays the card from their hand that fits it best (or is funniest).
// The judge picks a winner without knowing who played what; the winner keeps the describing card.
// The judge job passes around the table. First to the target number of cards wins.
// Everything happens the moment someone acts, so nothing waits on the host's timer.

const HAND = 7;

if (typeof document !== 'undefined' && !document.getElementById('pair-css')) {
  const st = document.createElement('style');
  st.id = 'pair-css';
  st.textContent = `
.pp-desc { background: linear-gradient(160deg, #3fa34d, #2b7a36); color: #fff; border-radius: 16px; padding: 14px 16px; text-align: center; margin: 8px auto; max-width: 26em; box-shadow: 0 4px 10px rgba(0,0,0,.35); border: 3px solid #fff; }
.pp-desc b { display: block; font-size: 2em; line-height: 1.1; }
.pp-desc small { display: block; opacity: .92; margin-top: 4px; font-style: italic; }
.pp-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 8px; margin: 8px 0; }
.pp-card { min-height: 4.6em; padding: 10px 8px; border-radius: 12px; background: linear-gradient(160deg, #e5484d, #b72d33); color: #fff; font-weight: 800; font-size: 1.05em; line-height: 1.2;
  border: 3px solid #fff; box-shadow: 0 3px 6px rgba(0,0,0,.3); display: flex; align-items: center; justify-content: center; text-align: center; margin: 0; }
.pp-card.own { background: linear-gradient(160deg, #7e57c2, #5e35b1); }
.pp-card.sel { box-shadow: 0 0 0 4px #ffd54a, 0 6px 12px rgba(0,0,0,.4); transform: translateY(-3px); }
.pp-card.win { box-shadow: 0 0 0 5px #ffd54a, 0 6px 14px rgba(0,0,0,.45); }
.pp-card .by { display: block; font-size: .72em; font-weight: 600; opacity: .95; margin-top: 4px; }
.pp-card { flex-direction: column; }
.pp-status { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin: 8px 0; }
.pp-status span { border: 1px solid var(--line); border-radius: 999px; padding: 3px 10px; }
.pp-status span.done { background: var(--good-bg); color: var(--good-ink); border-color: transparent; }
.pp-own { display: flex; gap: 6px; margin: 6px 0; } .pp-own input { flex: 1; min-width: 0; }
.pp-board { display: flex; flex-wrap: wrap; gap: 6px 14px; justify-content: center; margin: 6px 0; }
body.tv .pp-desc { font-size: 1.5em; max-width: 30em; } body.tv .pp-cards { grid-template-columns: repeat(auto-fill, minmax(17vw, 1fr)); } body.tv .pp-card { font-size: 1.5em; min-height: 4em; }`;
  document.head.append(st);
}

// ---------------- game rules (run by the host) ----------------
function norm(s) {
  s.order = s.order || []; s.hands = s.hands || {}; s.deck = s.deck || []; s.dDeck = s.dDeck || []; s.won = s.won || {};
  s.subs = s.subs || {}; s.shown = s.shown || []; s.discard = s.discard || [];
  for (const pid of s.order) { s.hands[pid] = s.hands[pid] || []; s.won[pid] = s.won[pid] || []; }
  return s;
}
const nameOf = (ctx, pid) => (ctx.allPlayers || ctx.players || []).find((p) => p.id === pid)?.name || 'Someone';
function drawThing(s) {
  if (!s.deck.length) { s.deck = shuffle(s.discard); s.discard = []; }
  return s.deck.length ? s.deck.pop() : null;
}
function fill(s, pid) {
  while (s.hands[pid].length < HAND) { const c = drawThing(s); if (c === null) break; s.hands[pid].push(c); }
}
// who still needs to play this round (online players who aren't judging)
const playersIn = (ctx, s) => s.order.filter((pid) => pid !== s.judge && ctx.isOnline(pid));

function newRound(ctx, s) {
  // anyone who joined the room since last round gets a hand
  for (const p of ctx.players || []) if (!s.order.includes(p.id)) { s.order.push(p.id); s.hands[p.id] = []; s.won[p.id] = []; }
  for (const pid of s.order) fill(s, pid);
  // the judge job moves to the next person who's here
  const start = s.judge ? s.order.indexOf(s.judge) : -1;
  for (let k = 1; k <= s.order.length; k++) {
    const pid = s.order[(start + k + s.order.length) % s.order.length];
    if (ctx.isOnline(pid) || k === s.order.length) { s.judge = pid; break; }
  }
  if (!s.dDeck.length) s.dDeck = shuffle([...DESCRIBE.keys()]);
  s.desc = s.dDeck.pop();
  s.subs = {}; s.shown = []; s.winner = null; s.phase = 'pick'; s.round++;
}
function reveal(s) {
  s.shown = shuffle(Object.keys(s.subs));
  s.phase = 'judge';
}
function pickWinner(ctx, s, pid) {
  s.winner = pid;
  s.won[pid].push(s.desc);
  // played cards go to the discard pile
  for (const [p, sub] of Object.entries(s.subs)) {
    if (sub.t !== undefined && sub.t !== null) { const i = s.hands[p].indexOf(sub.t); if (i >= 0) s.hands[p].splice(i, 1); s.discard.push(sub.t); }
  }
  s.phase = s.won[pid].length >= s.target ? 'over' : 'show';
}
const ranking = (s) => [...s.order].sort((a, b) => s.won[b].length - s.won[a].length);
const nightScores = (s) => Object.fromEntries(ranking(s).map((pid, i) => [pid, [50, 30, 20][i] ?? 10]));

export default {
  id: 'pair',
  name: 'Perfect Pair',
  emoji: '🍏',
  blurb: 'Plays like Apples to Apples: the judge flips a word like "Cozy", everyone plays the card from their hand that fits best (or funniest), and the judge picks a winner.',
  minPlayers: 3,
  setup: [
    { key: 'target', label: 'How long?', default: '5', options: [['3', 'Quick: first to 3 cards'], ['5', 'First to 5 cards'], ['8', 'Long: first to 8 cards']] },
    { key: 'blanks', label: 'Write your own answers?', default: 'yes', options: [['yes', 'Yes, anyone can type in their own answer'], ['no', 'No, only cards from your hand']] },
  ],

  init(ctx, st) {
    const s = { order: shuffle(ctx.players.map((p) => p.id)), target: +st.target || 5, blanks: st.blanks !== 'no', round: 0, deck: shuffle([...THINGS.keys()]), dDeck: shuffle([...DESCRIBE.keys()]) };
    norm(s);
    s.judge = s.order[s.order.length - 1]; // so the first judge is order[0]
    newRound(ctx, s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    const judgeHere = ctx.isOnline(s.judge);
    const canJudge = from === s.judge || (ctx.isControl(from) && !judgeHere);
    if (s.phase === 'pick') {
      if (a.type === 'play' && s.order.includes(from) && from !== s.judge) {
        if (a.value !== undefined) {
          if (!s.blanks) return null;
          const w = String(a.value).replace(/\s+/g, ' ').trim().slice(0, 60);
          if (!w) return null;
          s.subs[from] = { w };
        } else {
          const t = +a.t;
          if (!s.hands[from].includes(t)) return null;
          s.subs[from] = { t };
        }
        const need = playersIn(ctx, s);
        if (need.length && need.every((pid) => s.subs[pid])) reveal(s);
        return { state: s };
      }
      if (a.type === 'reveal' && (from === s.judge || ctx.isControl(from)) && Object.keys(s.subs).length) { reveal(s); return { state: s }; }
      if (a.type === 'newjudge' && ctx.isControl(from) && !judgeHere) { s.subs = {}; s.round--; newRound(ctx, s); return { state: s }; }
      return null;
    }
    if (s.phase === 'judge') {
      if (a.type === 'pick' && canJudge && s.subs[a.pid]) { pickWinner(ctx, s, a.pid); return { state: s, scores: s.phase === 'over' ? nightScores(s) : null }; }
      return null;
    }
    if (s.phase === 'show') {
      if (a.type === 'next' && (from === s.judge || ctx.isControl(from))) { newRound(ctx, s); return { state: s }; }
      return null;
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    // someone dropped out while everyone else had already played
    if (s.phase === 'pick') {
      const need = playersIn(ctx, s);
      if (need.length && Object.keys(s.subs).length && need.every((pid) => s.subs[pid])) { reveal(s); return { state: s }; }
    }
    return null;
  },

  local(d) {
    if (d.g === 'card') L.t = L.t === +d.t ? null : +d.t;
    else if (d.g === 'ans') L.pick = L.pick === d.pid ? null : d.pid;
  },

  view(v) {
    const { s, me, control, player, tv, isOnline } = v;
    norm(s);
    const name = (pid) => esc(player(pid)?.name || 'Someone');
    const D = DESCRIBE[s.desc] || ['?', ''];
    const descCard = `<div class="pp-desc"><b>${esc(D[0])}</b><small>${esc(D[1])}</small></div>`;
    const subText = (sub) => (sub.w !== undefined ? esc(sub.w) : esc(THINGS[sub.t] || '?'));
    const judgeHere = isOnline ? isOnline(s.judge) : true;
    const imJudge = me === s.judge;
    const board = `<div class="card"><h3>Cards won <small class="muted">(first to ${s.target})</small></h3><div class="pp-board">${ranking(s).map((pid) => `<span>${who(player(pid))} <b>${s.won[pid].length}</b>${pid === s.judge && s.phase !== 'over' ? ' ⚖️' : ''}</span>`).join('')}</div></div>`;
    const rules = tv ? '' : `<details class="card th-rules"><summary><b>How to play</b> (first time? tap here)</summary><ol>
      <li>Each round one person is the <b>judge</b> ⚖️. Their green card shows a describing word, like <i>Cozy</i>.</li>
      <li>Everyone else picks the red card from their hand that fits that word best${s.blanks ? ' (or types in their own answer)' : ''}. Funny counts too!</li>
      <li>The judge sees all the answers without knowing who played what, and picks a favorite.</li>
      <li>The winner keeps the green card. The judge job passes to the next person. First to ${s.target} green cards wins.</li></ol></details>`;

    if (s.phase === 'over' || s.phase === 'show') {
      const wonDesc = DESCRIBE[s.desc] || ['?'];
      const all = s.shown.map((pid) => `<div class="pp-card ${s.subs[pid]?.w !== undefined ? 'own' : ''} ${pid === s.winner ? 'win' : ''}">${subText(s.subs[pid])}<span class="by">${pid === s.winner ? '🏆 ' : ''}${name(pid)}</span></div>`).join('');
      const head = s.phase === 'over'
        ? `<div class="result good">🏆 ${who(player(s.winner))} wins with ${s.won[s.winner].length} green cards!</div>`
        : `<div class="result good">🍏 ${who(player(s.winner))} wins <b>${esc(wonDesc[0])}</b>!</div>`;
      const btn = s.phase === 'over'
        ? (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '<p class="muted center">Thanks for playing!</p>')
        : (imJudge || control ? `<button class="big primary" ${act('next')}>Next round</button>` : `<p class="muted center">Waiting for ${name(s.judge)} to start the next round…</p>`);
      return head + descCard + `<div class="pp-cards">${all}</div>` + btn + board;
    }

    const need = s.order.filter((pid) => pid !== s.judge);
    const status = `<div class="pp-status">${need.map((pid) => `<span class="${s.subs[pid] ? 'done' : ''}">${s.subs[pid] ? '✅' : '🤔'} ${name(pid)}</span>`).join('')}</div>`;
    const judgeLine = `<p class="center turnmsg">⚖️ ${who(player(s.judge))} is the judge${judgeHere ? '' : ' <span class="muted">(away)</span>'}</p>`;
    const answers = (tap) => `<div class="pp-cards">${s.shown.map((pid) => `<button class="pp-card ${s.subs[pid].w !== undefined ? 'own' : ''} ${L.pick === pid ? 'sel' : ''}" ${tap ? `data-g="ans" data-pid="${esc(pid)}"` : 'tabindex="-1"'}>${subText(s.subs[pid])}</button>`).join('')}</div>`;

    // TV, or someone watching
    if (!me || !s.order.includes(me) || tv) {
      if (s.phase === 'judge') return judgeLine + descCard + `<p class="center turnmsg">The answers are in! ${name(s.judge)} is choosing…</p>` + answers(false) + board +
        (control && !judgeHere ? `<p class="center muted">The judge is away, so the captain can pick on a phone.</p>` : '');
      return judgeLine + descCard + `<p class="center">Everyone is choosing a card on their phone…</p>` + status + board +
        (control && Object.keys(s.subs).length ? `<button class="small ghost" ${act('reveal')}>Show the answers now</button>` : '');
    }

    // ---- my phone
    if (s.phase === 'judge') {
      if (imJudge || (control && !judgeHere)) {
        return descCard + `<p class="center turnmsg mine">⚖️ ${imJudge ? 'You' : `${name(s.judge)} is away, so you`} pick the winner! Tap your favorite.</p>` + answers(true) +
          (L.pick && s.subs[L.pick] ? `<button class="big primary" ${act('pick', { pid: L.pick })}>This one wins!</button>` : '<p class="center muted">Tap an answer, then confirm.</p>') + board;
      }
      return descCard + `<p class="center turnmsg">The answers are in! ${name(s.judge)} is choosing…</p>` + answers(false) + board;
    }

    // picking cards
    if (imJudge) {
      const n = Object.keys(s.subs).length;
      return `<p class="center turnmsg mine">⚖️ You're the judge this round!</p>` + descCard + `<p class="center">Everyone is picking a card that fits your word. ${n} in so far.</p>` + status +
        (n ? `<button class="small ghost" ${act('reveal')} data-confirm="Tap again to show the answers without waiting for everyone">Show the answers now (${n})</button>` : '') + board + rules;
    }
    const mySub = s.subs[me];
    const hand = s.hands[me] || [];
    if (L.t !== null && !hand.includes(L.t)) L.t = null;
    const cards = `<div class="pp-cards">${hand.map((t) => `<button class="pp-card ${L.t === t || (mySub && mySub.t === t) ? 'sel' : ''}" data-g="card" data-t="${t}">${esc(THINGS[t])}</button>`).join('')}</div>`;
    const own = s.blanks ? `<div class="card"><b>Or write your own answer</b><div class="pp-own"><input id="pp-own-${s.round}" maxlength="60" placeholder="Type something that fits…" autocomplete="off"><button class="primary" data-act="play" data-input="pp-own-${s.round}" data-clear>Play it</button></div></div>` : '';
    return descCard + judgeLine +
      (mySub ? `<p class="center turnmsg mine">✅ You played: <b>${subText(mySub)}</b>. Tap another card to change it.</p>` : `<p class="center turnmsg mine">👉 Pick the card that fits <b>${esc(D[0])}</b> best.</p>`) +
      cards + (L.t !== null && (!mySub || mySub.t !== L.t) ? `<button class="big primary" ${act('play', { t: L.t })}>${mySub ? 'Switch to this card' : 'Play this card'}</button>` : '') +
      own + status + board + rules;
  },
};

// this device only: the card you've tapped, and (judge) the answer you've tapped
const L = { t: null, pick: null };
export const _test = { DESCRIBE, THINGS };
