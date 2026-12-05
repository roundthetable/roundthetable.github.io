import { esc, act, who } from '../util.js';

// Yacht Night: the classic five-dice scorecard game (Yacht is the public-domain game Yahtzee grew from).
// Two ways to play:
//   turns    - one player at a time, everyone watches the dice (best for 1-6 players)
//   together - everyone rolls their own dice on their own phone at the same time (any number of players, ~15 minutes)
// The host does all the rolling, so nobody can cheat.

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const roll1 = () => 1 + Math.floor(Math.random() * 6);

export const CATS = [
  { k: 'ones', n: 'Ones', hint: 'Add up the 1s' },
  { k: 'twos', n: 'Twos', hint: 'Add up the 2s' },
  { k: 'threes', n: 'Threes', hint: 'Add up the 3s' },
  { k: 'fours', n: 'Fours', hint: 'Add up the 4s' },
  { k: 'fives', n: 'Fives', hint: 'Add up the 5s' },
  { k: 'sixes', n: 'Sixes', hint: 'Add up the 6s' },
  { k: 'three', n: '3 of a kind', hint: 'Three the same: add all dice' },
  { k: 'four', n: '4 of a kind', hint: 'Four the same: add all dice' },
  { k: 'full', n: 'Full house', hint: 'Three + a pair = 25' },
  { k: 'small', n: 'Small straight', hint: 'Four in a row = 30' },
  { k: 'large', n: 'Large straight', hint: 'Five in a row = 40' },
  { k: 'yacht', n: 'Yacht!', hint: 'All five the same = 50' },
  { k: 'chance', n: 'Chance', hint: 'Anything: add all dice' },
];
const UPPER = CATS.slice(0, 6).map((c) => c.k);
const CAT_KEYS = CATS.map((c) => c.k);
const UPPER_BONUS_AT = 63, UPPER_BONUS = 35, YACHT_BONUS = 100;
const PLACE_POINTS = [50, 30, 20, 10];

const counts = (d) => { const c = [0, 0, 0, 0, 0, 0, 0]; d.forEach((v) => c[v]++); return c; };
const isYacht = (d) => d.length === 5 && d.every((v) => v === d[0]);

// Points this roll would score in a box. A second Yacht (when the Yacht box is already filled) is a "joker":
// it counts as a full house or straight too.
export function score(cat, d, card = {}) {
  if (d.length !== 5) return 0;
  const c = counts(d), sum = d.reduce((a, b) => a + b, 0);
  const joker = isYacht(d) && card.yacht !== undefined;
  const run = (n) => [1, 2, 3, 4, 5, 6].some((start) => start + n - 1 <= 6 && [...Array(n).keys()].every((i) => c[start + i] > 0));
  const ui = UPPER.indexOf(cat);
  if (ui >= 0) return c[ui + 1] * (ui + 1);
  switch (cat) {
    case 'three': return c.some((x) => x >= 3) ? sum : 0;
    case 'four': return c.some((x) => x >= 4) ? sum : 0;
    case 'full': return joker || (c.includes(3) && c.includes(2)) ? 25 : 0;
    case 'small': return joker || run(4) ? 30 : 0;
    case 'large': return joker || run(5) ? 40 : 0;
    case 'yacht': return isYacht(d) ? 50 : 0;
    case 'chance': return sum;
  }
  return 0;
}

export function totals(p) {
  const card = p.card || {};
  const upper = UPPER.reduce((a, k) => a + (card[k] || 0), 0);
  const bonus = upper >= UPPER_BONUS_AT ? UPPER_BONUS : 0;
  const lower = CAT_KEYS.slice(6).reduce((a, k) => a + (card[k] || 0), 0);
  const yb = (p.yb || 0) * YACHT_BONUS;
  return { upper, bonus, lower, yb, total: upper + bonus + lower + yb, filled: CAT_KEYS.filter((k) => card[k] !== undefined).length };
}
const full = (p) => totals(p).filled === CAT_KEYS.length;

function norm(s) {
  s.order = s.order || []; s.p = s.p || {}; s.feed = s.feed || [];
  for (const pid of s.order) {
    const p = (s.p[pid] = s.p[pid] || {});
    p.dice = p.dice || []; p.held = p.held || []; p.card = p.card || {}; p.rolls = p.rolls || 0; p.rid = p.rid || 0; p.yb = p.yb || 0;
  }
  return s;
}
const fresh = () => ({ dice: [], held: [false, false, false, false, false], rolls: 0 });
const feed = (s, item) => { s.feed = [item, ...(s.feed || [])].slice(0, 4); };

function doRoll(p) {
  p.dice = [0, 1, 2, 3, 4].map((i) => (p.rolls && p.held[i] ? p.dice[i] : roll1()));
  p.rolls++;
  p.rid++;
}

function scoreBox(s, pid, cat) {
  const p = s.p[pid];
  const before = totals(p);
  const pts = score(cat, p.dice, p.card);
  let bonusYacht = false;
  if (isYacht(p.dice) && p.card.yacht === 50) { p.yb++; bonusYacht = true; }
  p.card[cat] = pts;
  const after = totals(p);
  const label = CATS.find((c) => c.k === cat).n;
  if (bonusYacht) feed(s, { pid, t: 'yb', txt: `rolled another Yacht! +${YACHT_BONUS} bonus` });
  else if (cat === 'yacht' && pts) feed(s, { pid, t: 'yacht', txt: 'rolled a Yacht! ⛵ +50' });
  else if (cat === 'large' && pts) feed(s, { pid, t: 'big', txt: 'got a large straight! +40' });
  else if (!before.bonus && after.bonus) feed(s, { pid, t: 'big', txt: `earned the +${UPPER_BONUS} top-section bonus!` });
  else if (s.mode === 'turns') feed(s, { pid, t: pts ? 'ok' : 'zero', txt: pts ? `put ${pts} in ${label}` : `took a 0 in ${label}` });
  Object.assign(p, fresh());
}

// Best open box for these dice (used when someone's turn is played for them)
function bestBox(p) {
  const open = CAT_KEYS.filter((k) => p.card[k] === undefined);
  return open.sort((a, b) => score(b, p.dice, p.card) - score(a, p.dice, p.card) || CAT_KEYS.indexOf(b) - CAT_KEYS.indexOf(a))[0];
}
function autoTurn(s, pid) {
  const p = s.p[pid];
  if (!p || full(p)) return;
  if (!p.rolls) doRoll(p);
  scoreBox(s, pid, bestBox(p));
}

function nextTurn(ctx, s) {
  const n = s.order.length;
  let i = s.order.indexOf(s.turn);
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    const pid = s.order[i];
    if (ctx.isOnline(pid) && !full(s.p[pid])) { s.turn = pid; return; }
  }
  finish(s);
}
function finish(s) { s.phase = 'over'; s.turn = null; }
const ranked = (s) => [...s.order].sort((a, b) => totals(s.p[b]).total - totals(s.p[a]).total);
function nightScores(s) {
  const sc = {};
  ranked(s).forEach((pid, i) => (sc[pid] = PLACE_POINTS[i] ?? 5));
  return sc;
}
function allDone(ctx, s) { return s.order.filter((pid) => ctx.isOnline(pid)).every((pid) => full(s.p[pid])); }

function howToHtml(mode) {
  return `<div class="sh-how">
    <p><b>🎯 Goal:</b> the highest score after filling all 13 boxes on your scorecard.</p>
    <p><b>🎲 Your turn:</b> roll five dice up to 3 times. Between rolls, tap any dice you want to <b>hold</b>; the rest get rolled again.</p>
    <p><b>📝 Then score:</b> pick one empty box for those dice. Each box is used once, so sometimes you take a 0 in a box you don't need.</p>
    <p><b>⬆ Top boxes</b> (Ones to Sixes) add up just that number. Get 63 or more up top for a <b>+35 bonus</b> (that's three of each).</p>
    <p><b>⬇ Bottom boxes:</b></p><ul>
      <li><b>3 / 4 of a kind:</b> add up all five dice</li><li><b>Full house</b> (three + a pair): 25</li>
      <li><b>Small straight</b> (four in a row): 30 · <b>Large</b> (five in a row): 40</li>
      <li><b>Yacht</b> (all five the same): 50 · each extra Yacht: +100</li><li><b>Chance:</b> anything, add them all up</li></ul>
    <p class="muted small">${mode === 'together' ? 'Everyone plays at the same time on their own phone. ' : ''}The scorecard shows what each box would score with the dice you have, so just tap the best one.</p>
  </div>`;
}

const die = (v, cls, attrs = 'tabindex="-1"') => `<button class="die ${cls}" ${attrs}>${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<i class="${PIPS[v].includes(k) ? 'on' : ''}"></i>`).join('')}</button>`;

let animated = {}; // roll ids this device already animated, per player
let ui = { help: null };

export default {
  id: 'yacht',
  name: 'Yacht Night',
  emoji: '⛵',
  blurb: 'Five dice, three rolls, 13 boxes to fill. Go for straights, full houses and the big one: a Yacht! Play solo or with the whole family.',
  minPlayers: 1,
  setup: [
    { key: 'mode', label: 'How to play', default: 'auto', options: [['auto', 'Pick for me (take turns up to 4 players)'], ['turns', 'Take turns, everyone watches (best for 1-6)'], ['together', 'Everyone rolls at once (any number, about 15 min)']] },
  ],
  howTo: (st) => howToHtml(st.mode),

  init(ctx, st) {
    const order = ctx.players.map((p) => p.id);
    const mode = st.mode === 'turns' || st.mode === 'together' ? st.mode : order.length <= 4 ? 'turns' : 'together';
    const s = { mode, order, p: {}, feed: [], phase: 'play', turn: mode === 'turns' ? order[0] : null };
    for (const pid of order) s.p[pid] = { ...fresh(), card: {}, rid: 0, yb: 0 };
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (s.phase !== 'play') return null;
    if (a.type === 'skip' && ctx.isControl(from)) {
      if (s.mode === 'turns' && s.turn) { autoTurn(s, s.turn); nextTurn(ctx, s); }
      else if (s.mode === 'together') finish(s); // "end the game now" for slowpokes
      return { state: s, scores: s.phase === 'over' ? nightScores(s) : null };
    }
    const p = s.p[from];
    if (!p || full(p)) return null;
    if (s.mode === 'turns' && from !== s.turn) return null;
    if (a.type === 'roll' && p.rolls < 3) { doRoll(p); return { state: s }; }
    if (a.type === 'hold' && p.rolls > 0 && p.rolls < 3 && a.i >= 0 && a.i < 5) { p.held[a.i] = !p.held[a.i]; return { state: s }; }
    if (a.type === 'score' && p.rolls > 0 && CAT_KEYS.includes(a.cat) && p.card[a.cat] === undefined) {
      scoreBox(s, from, a.cat);
      if (s.mode === 'turns') nextTurn(ctx, s);
      else if (allDone(ctx, s)) finish(s);
      return { state: s, scores: s.phase === 'over' ? nightScores(s) : null };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase !== 'play') return null;
    if (s.mode === 'turns' && s.turn && !ctx.isOnline(s.turn)) { nextTurn(ctx, s); return { state: s, scores: s.phase === 'over' ? nightScores(s) : null }; }
    if (s.mode === 'together' && s.order.some((pid) => ctx.isOnline(pid)) && allDone(ctx, s)) { finish(s); return { state: s, scores: nightScores(s) }; }
    return null;
  },

  // Tumble the dice that were just rolled (held dice stay still). Also keep a solo personal best on this device.
  after(root, g) {
    const s = g.s || {};
    if (s.phase === 'over' && s.order && s.order.length === 1 && s.order[0] === g.me && s.p?.[g.me]) {
      try { const t = totals(s.p[g.me]).total, best = +localStorage.getItem('yachtBest') || 0; if (t > best) localStorage.setItem('yachtBest', String(t)); } catch (e) { /* storage blocked */ }
    }
    const el = root.querySelector('.dice-row[data-rid]');
    if (!el) return;
    const key = el.dataset.pid, rid = +el.dataset.rid;
    if (animated[key] === undefined) { animated[key] = rid; return; }
    if (rid <= animated[key]) return;
    animated[key] = rid;
    [...el.querySelectorAll('.die:not(.sel)')].forEach((d, n) => {
      d.classList.add('rolling');
      d.style.animationDelay = n * 60 + 'ms';
      const pips = [...d.querySelectorAll('i')];
      const final = pips.map((p) => p.className);
      const t = setInterval(() => { const f = PIPS[roll1()]; pips.forEach((p, k) => (p.className = f.includes(k + 1) ? 'on' : '')); }, 90);
      setTimeout(() => { clearInterval(t); pips.forEach((p, k) => (p.className = final[k])); d.classList.remove('rolling'); }, 800 + n * 60);
    });
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const name = (pid) => esc(player(pid)?.name || 'Someone');
    const playing = me && s.order.includes(me);
    const together = s.mode === 'together';

    // ---- leaderboard
    const board = (big) => `<div class="card fk-scores yt-board">${ranked(s).map((pid) => {
      const t = totals(s.p[pid]);
      return `<div class="fk-row ${pid === s.turn ? 'now' : ''} ${v.isOnline(pid) ? '' : 'off'}">${who(player(pid))}
        <div class="rbar" title="${t.filled} of 13 boxes"><i style="width:${(100 * t.filled) / 13}%"></i></div>
        <b>${t.total}</b></div>`;
    }).join('')}
      <p class="muted small">${together ? 'Bar = boxes filled (13 to finish)' : `Turn ${Math.min(13, Math.max(...s.order.map((pid) => totals(s.p[pid]).filled)) + (s.phase === 'over' ? 0 : 1))} of 13`}</p></div>`;
    const feedBox = s.feed.length ? `<div class="yt-feed">${s.feed.slice(0, together ? 3 : 1).map((f) => `<div class="msg ${f.t === 'zero' ? 'bad' : f.t === 'ok' ? '' : 'good'}">${f.t === 'yacht' || f.t === 'yb' ? '⛵ ' : f.t === 'big' ? '🎉 ' : ''}${name(f.pid)} ${esc(f.txt)}</div>`).join('')}</div>` : '';

    // ---- scorecard (with what each open box would score right now, if it's tappable)
    const card = (pid, canScore) => {
      const p = s.p[pid], t = totals(p);
      const row = (c) => {
        const val = p.card[c.k];
        if (val !== undefined) return `<div class="yt-box done ${val ? '' : 'zero'}"><span>${c.n}</span><b>${val}</b></div>`;
        if (canScore) { const pts = score(c.k, p.dice, p.card); return `<button class="yt-box open ${pts ? 'pos' : 'nil'}" ${act('score', { cat: c.k })}><span>${c.n}<small>${c.hint}</small></span><b>${pts}</b></button>`; }
        return `<div class="yt-box"><span>${c.n}<small>${c.hint}</small></span><b></b></div>`;
      };
      return `<div class="yt-card"><div class="yt-col">${CATS.slice(0, 6).map(row).join('')}
          <div class="yt-sub"><span>Top total</span><b>${t.upper} / 63</b></div><div class="yt-sub ${t.bonus ? 'got' : ''}"><span>Bonus</span><b>${t.bonus ? '+35' : t.upper >= 63 ? '' : `${63 - t.upper} to go`}</b></div></div>
        <div class="yt-col">${CATS.slice(6).map(row).join('')}${t.yb ? `<div class="yt-sub got"><span>Yacht bonus</span><b>+${t.yb}</b></div>` : ''}
          <div class="yt-sub total"><span>Total</span><b>${t.total}</b></div></div></div>`;
    };

    const diceRow = (pid, tappable) => {
      const p = s.p[pid];
      if (!p.rolls) return `<div class="dice-row empty">${[1, 2, 3, 4, 5].map((x) => die(x, 'ghost')).join('')}</div>`;
      return `<div class="dice-row" data-pid="${esc(pid)}" data-rid="${p.rid}">${p.dice.map((x, i) => die(x, p.held[i] ? 'sel' : '', tappable && p.rolls < 3 ? act('hold', { i }) : 'tabindex="-1"')).join('')}</div>`;
    };
    const helpBtn = (open) => `<button class="small ghost sh-helpbtn" data-g="help" data-open="${open ? 1 : 0}">📖 ${open ? 'Hide the rules' : 'How to play'}</button>${open ? `<div class="card">${howToHtml(s.mode)}</div>` : ''}`;

    // ---- game over
    if (s.phase === 'over') {
      const r = ranked(s), w = r[0];
      const solo = s.order.length === 1;
      let best = 0; try { best = +localStorage.getItem('yachtBest') || 0; } catch (e) { /* ignore */ }
      const t0 = w ? totals(s.p[w]).total : 0;
      return `<h2 class="center">⛵ ${solo ? `You scored ${t0}!` : `${w ? who(player(w)) : 'Nobody'} wins Yacht Night!`}</h2>` +
        (solo && me === w ? `<p class="center">${t0 >= best ? '🏆 New personal best on this device!' : `Your best on this device: ${best}`}</p>` : '') +
        board(true) + (playing ? `<details class="rules"><summary>Your scorecard</summary>${card(me, false)}</details>` : '') +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : `<p class="muted center">Waiting for the captain…</p>`);
    }

    const firstTurn = (pid) => totals(s.p[pid]).filled === 0 && !s.p[pid].rolls;

    // ---- TV, or someone watching who isn't in this game
    if (!playing) {
      if (together) {
        const anyStarted = s.order.some((pid) => !firstTurn(pid));
        return `<p class="center turnmsg">⛵ Everyone's rolling on their own phone!</p>` +
          `<div class="sh-tvgrid"><div>${feedBox || ''}${anyStarted ? '' : `<div class="card sh-tvhow"><h3>📖 How to play</h3>${howToHtml(s.mode)}</div>`}</div>${board(true)}</div>` +
          (control ? `<button class="small ghost" ${act('skip')} data-confirm="Tap again to end the game for everyone">End the game now</button>` : '');
      }
      const p = s.p[s.turn];
      const status = p.rolls ? `${who(player(s.turn))} · roll ${p.rolls} of 3` : `🎲 ${who(player(s.turn))}'s turn`;
      return `<p class="center turnmsg">${status}</p>` +
        `<div class="sh-tvgrid"><div><div class="felt yt-felt">${diceRow(s.turn, false)}</div>${feedBox}${s.order.every(firstTurn) ? `<div class="card sh-tvhow"><h3>📖 How to play</h3>${howToHtml(s.mode)}</div>` : card(s.turn, false)}</div>${board(true)}</div>` +
        (control ? `<button class="small ghost" ${act('skip')}>Play ${name(s.turn)}'s turn for them</button>` : '');
    }

    // ---- my phone
    const p = s.p[me];
    const myTurn = together ? !full(p) : s.turn === me;
    const helpOpen = ui.help ?? firstTurn(me);
    let status, buttons = '';
    if (full(p)) status = `<p class="center turnmsg mine">✅ Your card is full! Total: <b>${totals(p).total}</b>. Waiting for the others…</p>`;
    else if (!myTurn) status = `<p class="center turnmsg">Waiting for ${who(player(s.turn))}${s.p[s.turn]?.rolls ? ` · roll ${s.p[s.turn].rolls} of 3` : ''}…</p>`;
    else if (!p.rolls) { status = `<p class="center turnmsg mine">👉 ${together ? `Turn ${totals(p).filled + 1} of 13. ` : "Your turn! "}Roll the dice.</p>`; buttons = `<button class="big primary" ${act('roll')}>🎲 Roll</button>`; }
    else if (p.rolls < 3) {
      status = `<p class="center turnmsg mine">Tap dice to <b>hold</b> them, then roll again, or tap a box below to score.</p>`;
      buttons = `<button class="big primary" ${act('roll')}>🎲 Roll again (${3 - p.rolls} left)</button>`;
    } else status = `<p class="center turnmsg mine">📝 That's 3 rolls. Tap a box below to score.</p>`;

    const watching = !myTurn && !full(p) && s.turn;
    const felt = `<div class="felt yt-felt">${watching ? diceRow(s.turn, false) : diceRow(me, myTurn)}</div>`;
    return helpBtn(helpOpen) + (together ? '' : feedBox) + felt + status + buttons +
      `<div class="card yt-mine"><p class="muted small">Your scorecard${myTurn && p.rolls ? ' · tap a box to score' : ''}</p>${card(me, myTurn && p.rolls > 0)}</div>` +
      (together ? feedBox : '') + board(false) +
      (control && together ? `<button class="small ghost" ${act('skip')} data-confirm="Tap again to end the game for everyone">End the game now</button>` : '') +
      (control && !together && !myTurn && s.turn ? `<button class="small ghost" ${act('skip')}>Play ${name(s.turn)}'s turn for them</button>` : '');
  },

  local(d) {
    if (d.g === 'help') ui.help = d.open !== '1';
  },
};

export const _test = { score, totals, CATS, bestBox };
