import { esc, act, who, shuffle, pick } from '../util.js';
import { SUSPECTS, WEAPONS, ROOMS, LEGENDS } from '../data/uffda-cast.js';

// Uffda, He's Dead: a whodunit in Lake Uffda, Minnesota.
// One suspect, one weapon and one room are the secret answer; every other clue is dealt to the players.
// On your turn: make a guess. Going around the table, the first player holding one of those three clues
// secretly shows you one. Then accuse or pass. First correct accusation ends the game.
// After every full round the Lake Uffda Tattler rules one thing out. After the last round everyone accuses.
// Accomplice mode (4+ players): one player knows the answer, can plant 2 made-up Tattler stories,
// and wins if nobody solves it.

const KINDS = [['s', 'Who?', SUSPECTS], ['r', 'Where?', ROOMS], ['w', 'With what?', WEAPONS]];
const ITEMS = {};
for (const [k, , set] of KINDS) for (const [id, x] of Object.entries(set)) ITEMS[id] = { ...x, k };
const DEP = 'deputy'; // the computer's hand in a 2-player game
const SHOW_MS = 40000; // a slow player's clue is shown for them after this long
const ROLE_MIN = 4;
const inRoom = (id) => ITEMS[id]?.p || '';
const story = (a) => `${ITEMS[a.s].n}, ${inRoom(a.r)}, ${ITEMS[a.w].p}`;
const clears = (id) => ({ s: `${ITEMS[id].n} didn't do it.`, w: `It wasn't done ${ITEMS[id].p}.`, r: `It didn't happen ${ITEMS[id].p}.` }[ITEMS[id].k]);

if (typeof document !== 'undefined' && !document.getElementById('uffda-css')) {
  const st = document.createElement('style');
  st.id = 'uffda-css';
  st.textContent = `
.uf-paper { background: #f4ecd8; color: #2a2118; border-radius: 6px; padding: 10px 14px; margin: 12px 0; font-family: Georgia, 'Times New Roman', serif; box-shadow: 0 3px 10px #0006; text-align: center; }
.uf-paper .mast { font-weight: 900; font-size: 1.05rem; border-bottom: 3px double #2a2118; padding-bottom: 4px; margin-bottom: 8px; }
.uf-paper .hl { font-weight: 900; font-size: 1.35rem; line-height: 1.15; }
.uf-paper .sub { color: #4a3d2c; font-style: italic; margin: 6px 0 0; }
.uf-paper details { text-align: left; font-size: .9rem; margin-top: 8px; }
.uf-paper li { margin: 3px 0; }
.uf-h { font-weight: 800; margin: 10px 0 4px; }
.uf-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.uf-c { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; text-align: center; padding: 6px 4px; min-height: 76px; background: var(--card2); border: 3px solid transparent; border-radius: 12px; font-size: .85rem; font-weight: 700; line-height: 1.15; }
.uf-c .e { font-size: 1.6rem; line-height: 1.15; }
.uf-c small { font-weight: 600; color: var(--muted); font-size: .75rem; }
.uf-c.x { min-height: 76px; background: var(--card); color: var(--muted); } .uf-c.x .e { opacity: .35; } .uf-c.x .nm { text-decoration: line-through; }
.uf-c.sel { border-color: var(--accent); background: var(--sel); color: var(--ink); }
.uf-c.star { border-color: var(--good); }
.uf-c .mk { position: absolute; top: 2px; right: 6px; font-weight: 900; font-size: 1.05rem; color: var(--accent); } .uf-c.x .mk { color: var(--bad); }
.uf-hand { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; } .uf-hand .uf-c { width: 30%; min-width: 92px; }
.uf-log div { padding: 4px 0; border-bottom: 1px solid var(--line); } .uf-log div:last-child { border: 0; }
.uf-seats { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 10px 0; }
.uf-seat { padding: 4px 12px; border-radius: 999px; background: var(--card); border: 2px solid transparent; }
.uf-seat.now { border-color: var(--accent); } .uf-seat.out { opacity: .5; }
.uf-big { text-align: center; font-size: 1.25rem; font-weight: 800; margin: 10px 0; }
.uf-nh { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.uf-tv { display: grid; grid-template-columns: 1fr 1.15fr; gap: 0 2vw; align-items: start; }
.uf-tv .uf-grid { grid-template-columns: repeat(6, 1fr); } .uf-tv .uf-c { min-height: 5.4rem; }
.uf-tv .uf-paper .hl { font-size: 2rem; } .uf-tv .uf-big { font-size: 1.6rem; }
.uf-rev { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 14px 0; }
.uf-rev .uf-c { min-height: 130px; background: var(--bad-bg); color: var(--bad-ink); font-size: 1.05rem; animation: ufin .7s both; }
.uf-rev .uf-c .e { font-size: 3rem; }
.uf-rev .uf-c:nth-child(1) { animation-delay: 4.5s; } .uf-rev .uf-c:nth-child(2) { animation-delay: 1s; } .uf-rev .uf-c:nth-child(3) { animation-delay: 2.7s; }
.uf-late { animation: ufin .7s 5.6s both; }
@keyframes ufin { from { transform: rotateY(90deg) scale(.7); opacity: 0; } to { transform: none; opacity: 1; } }
body.tv .uf-rev .uf-c { min-height: 28vh; font-size: 1.5rem; } body.tv .uf-rev .uf-c .e { font-size: 5rem; }`;
  document.head.append(st);
}

// ---------------- game rules (run by the host) ----------------
function norm(s) { // the database drops empty lists, so put them back
  for (const k of ['order', 'log', 'table', 'news']) s[k] = s[k] || [];
  for (const k of ['hands', 'out', 'seen', 'finals']) s[k] = s[k] || {};
  for (const p of [...s.order, DEP]) { s.hands[p] = s.hands[p] || []; s.seen[p] = s.seen[p] || []; }
  s.round = s.round || 0; s.plants = s.plants || 0;
  return s;
}
const say = (s, t) => { s.log.push(t); if (s.log.length > 10) s.log.shift(); };
const nameOf = (ctx, pid) => (pid === DEP ? 'Deputy Dale' : (ctx.allPlayers || []).find((p) => p.id === pid)?.name || 'Someone');
const answerers = (s) => (s.deputy ? [...s.order, DEP] : s.order);
const asked = (a) => [a.s, a.r, a.w];
const isRight = (s, a) => a.s === s.sol.s && a.r === s.sol.r && a.w === s.sol.w;
const legal = (s, a) => ['s', 'r', 'w'].every((k) => (s.cast[k] || []).includes(a[k]));
const eligible = (s) => s.order.filter((p) => !s.out[p] && p !== s.acc); // people who can still solve it

function scoresFor(s) {
  const win = s.winners || [];
  return Object.fromEntries(s.order.map((p) => [p, win.includes(p) ? 50 : 10]));
}
function finish(ctx, s, winners) {
  s.phase = 'over'; s.ask = null; s.turn = null; s.deadline = null;
  s.solved = winners.length > 0;
  s.winners = winners.length ? winners : s.acc ? [s.acc] : [];
}
function endRound(ctx, s) {
  s.round++;
  const used = new Set([...s.news.map((n) => n.id), ...s.table]);
  if (s.plant && !used.has(s.plant)) { s.news.push({ id: s.plant, fake: true }); s.plants--; }
  else {
    const free = [...s.cast.s, ...s.cast.r, ...s.cast.w].filter((id) => !used.has(id) && !Object.values(s.sol).includes(id));
    if (free.length) s.news.push({ id: pick(free) });
  }
  s.plant = null;
  say(s, '📰 The new Lake Uffda Tattler is out!');
  if (s.round >= s.max) { s.phase = 'final'; s.turn = null; s.ask = null; say(s, '⏰ Last call! Everybody makes one final accusation.'); }
}
function advance(ctx, s) {
  s.ask = null; s.deadline = null; s.phase = 'guess';
  let i = s.order.indexOf(s.turn);
  for (let k = 0; k <= s.order.length; k++) {
    i++;
    if (i >= s.order.length) { i = 0; endRound(ctx, s); if (s.phase !== 'guess') return; }
    if (!s.out[s.order[i]]) { s.turn = s.order[i]; return; }
  }
}
function showClue(ctx, s, id) {
  const a = s.ask;
  a.card = id;
  if (!s.seen[a.by].includes(id)) s.seen[a.by].push(id);
  say(s, `🤫 ${nameOf(ctx, a.from)} secretly showed ${nameOf(ctx, a.by)} a clue.`);
  s.phase = 'decide'; s.deadline = null;
}
const canShow = (s) => asked(s.ask).filter((id) => s.hands[s.ask.from].includes(id));
function guess(ctx, s, a) {
  const by = s.turn, list = answerers(s), i = list.indexOf(by);
  s.ask = { by, s: a.s, r: a.r, w: a.w };
  say(s, `🔎 ${nameOf(ctx, by)} guessed: ${story(a)}.`);
  const passed = [];
  for (let k = 1; k < list.length; k++) {
    const p = list[(i + k) % list.length];
    if (asked(a).some((id) => s.hands[p].includes(id))) { s.ask.from = p; break; }
    passed.push(p);
  }
  s.ask.passed = passed;
  if (!s.ask.from) { say(s, '👀 Nobody could prove it wrong!'); s.phase = 'decide'; return; }
  if (s.ask.from === DEP) return showClue(ctx, s, pick(canShow(s)));
  s.phase = 'show'; s.deadline = ctx.now + SHOW_MS;
}
function tallyFinals(ctx, s) {
  finish(ctx, s, eligible(s).filter((p) => s.finals[p]?.s && isRight(s, s.finals[p])));
}
const result = (s) => ({ state: s, scores: s.phase === 'over' ? scoresFor(s) : null });

export default {
  id: 'uffda',
  name: "Uffda, He's Dead",
  emoji: '🕵️',
  blurb: 'A Minnesota murder mystery! Lars is dead and the hotdish is cold. Trade secret clues and be first to work out who, where and with what.',
  minPlayers: 2,
  setup: [
    { key: 'rounds', label: 'How long?', default: '8', options: [['5', 'Quick (up to 5 rounds, good for 6+ players)'], ['8', 'Regular (up to 8 rounds)'], ['12', 'Long (up to 12 rounds)']] },
    { key: 'acc', label: 'Secret accomplice? (4+ players)', default: 'no', options: [['no', 'No, just solve the crime'], ['yes', 'Yes, one of you is helping the killer']] },
  ],
  howTo: () => rulesHtml(true),

  init(ctx, st) {
    const order = shuffle(ctx.players.map((p) => p.id));
    const six = (set) => shuffle(Object.keys(set)).slice(0, 6);
    const locals = Object.keys(SUSPECTS).filter((x) => !LEGENDS.includes(x));
    const cast = { s: [...LEGENDS, ...shuffle(locals).slice(0, 3)], r: six(ROOMS), w: six(WEAPONS) };
    const sol = { s: pick(cast.s), r: pick(cast.r), w: pick(cast.w) };
    const s = norm({ order, cast, sol, deputy: order.length === 2, max: +st.rounds || 8, phase: 'guess', turn: order[0], gid: Math.random().toString(36).slice(2, 9) });
    const deck = shuffle([...cast.s, ...cast.r, ...cast.w].filter((id) => !Object.values(sol).includes(id)));
    const hands = answerers(s), each = Math.floor(deck.length / hands.length);
    for (const p of hands) s.hands[p] = deck.splice(0, each);
    // up to 3 spare clues go face up for everyone; with big groups the spares are dealt out instead
    if (deck.length <= 3) s.table = deck; else shuffle(hands).forEach((p) => { if (deck.length) s.hands[p].push(deck.pop()); });
    if (st.acc === 'yes' && order.length >= ROLE_MIN) { s.acc = pick(order); s.plants = 2; }
    say(s, `🥘 Lars Nordquist was found dead. His last words: "That hotdish was just okay."`);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'plant') {
      if (s.phase === 'over' || s.phase === 'final' || from !== s.acc || s.plants < 1) return null;
      if (!ITEMS[a.id] || !s.cast[ITEMS[a.id].k].includes(a.id) || s.table.includes(a.id) || s.news.some((n) => n.id === a.id)) return null;
      s.plant = a.id; return { state: s };
    }
    if (a.type === 'skip' && ctx.isControl(from)) {
      if (s.phase === 'show') showClue(ctx, s, pick(canShow(s)));
      else if (s.phase === 'guess' || s.phase === 'decide') { say(s, `⏭ ${nameOf(ctx, s.turn)}'s turn was skipped.`); advance(ctx, s); }
      else if (s.phase === 'final') tallyFinals(ctx, s);
      else return null;
      return result(s);
    }
    if (s.phase === 'guess' && a.type === 'guess' && from === s.turn && legal(s, a)) { guess(ctx, s, a); return result(s); }
    if (s.phase === 'show' && a.type === 'show' && from === s.ask.from && canShow(s).includes(a.id)) { showClue(ctx, s, a.id); return result(s); }
    if (s.phase === 'decide' && from === s.turn) {
      if (a.type === 'pass') { advance(ctx, s); return result(s); }
      if (a.type === 'accuse' && from !== s.acc && legal(s, a)) {
        if (isRight(s, a)) { finish(ctx, s, [from]); return result(s); }
        s.out[from] = true;
        say(s, `❌ ${nameOf(ctx, from)} accused ${story(a)}. Wrong!`);
        if (!eligible(s).length) finish(ctx, s, []); else advance(ctx, s);
        return result(s);
      }
    }
    if (s.phase === 'final' && a.type === 'final' && s.order.includes(from) && !s.out[from] && !s.finals[from] && legal(s, a)) {
      s.finals[from] = { s: a.s, r: a.r, w: a.w };
      if (s.order.every((p) => s.out[p] || s.finals[p] || !ctx.isOnline(p))) tallyFinals(ctx, s);
      return result(s);
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'show' && (ctx.now > s.deadline || !ctx.isOnline(s.ask.from))) { showClue(ctx, s, pick(canShow(s))); return result(s); }
    if (!s.order.some((p) => !s.out[p] && ctx.isOnline(p))) return null; // everyone left: wait for them
    if ((s.phase === 'guess' || s.phase === 'decide') && !ctx.isOnline(s.turn)) { say(s, `💤 ${nameOf(ctx, s.turn)} is away, so their turn is skipped.`); advance(ctx, s); return result(s); }
    if (s.phase === 'final' && s.order.every((p) => s.out[p] || s.finals[p] || !ctx.isOnline(p))) { tallyFinals(ctx, s); return result(s); }
    return null;
  },

  local(d, g) {
    if (d.g === 'pick') L.sel[d.k] = d.id;
    else if (d.g === 'accuse') { L.accuse = d.v === '1'; L.sel = {}; }
    else if (d.g === 'peek') { L.peek = !L.peek; L.plant = false; }
    else if (d.g === 'plant') L.plant = !L.plant;
    else if (d.g === 'mode') save('uffda-mode', mode() === 'easy' ? 'hard' : 'easy');
    else if (d.g === 'mark') {
      const key = noteKey(g.s, g.me), n = load(key) || {};
      n[d.id] = { '': 'x', x: '?', '?': '' }[n[d.id] || ''];
      save(key, n);
    }
  },

  view(v) {
    const { s, me, control, player, tv } = v;
    norm(s);
    const name = (pid) => (pid === DEP ? '<span class="who">🤠 Deputy Dale</span>' : who(player(pid)));
    const tile = (id, cls = '', attrs = '', extra = '') => { const t = attrs ? 'button' : 'div'; return `<${t} class="uf-c ${cls}" ${attrs}><span class="e">${ITEMS[id].e}</span><span class="nm">${esc(ITEMS[id].n)}</span>${extra}</${t}>`; };
    const grid = (fn) => KINDS.map(([k, label]) => `<div class="uf-h">${label}</div><div class="uf-grid">${s.cast[k].map((id) => fn(id, k)).join('')}</div>`).join('');
    const log = (n) => `<div class="card uf-log">${s.log.slice(-n).reverse().map((x) => `<div>${esc(x)}</div>`).join('')}</div>`;
    const last = s.news[s.news.length - 1];
    const older = s.news.slice(0, -1).reverse();
    const paper = `<div class="uf-paper"><div class="mast">📰 The Lake Uffda Tattler</div>
      <div class="hl">${last ? esc(ITEMS[last.id].h) : 'LOCAL MAN FOUND DEAD, HOTDISH UNTOUCHED'}</div>
      <div class="sub">${last ? esc(clears(last.id)) : 'Town population now 311. The sheriff asks everyone to stay put, and to bring bars.'}</div>
      ${s.acc && last ? '<div class="sub">Careful: up to 2 stories this game may be made up!</div>' : ''}
      ${older.length && !tv ? `<details><summary>Earlier stories (${older.length})</summary><ul>${older.map((n) => `<li>${esc(clears(n.id))}</li>`).join('')}</ul></details>` : ''}</div>`;
    const seats = `<div class="uf-seats">${s.order.map((p) => `<span class="uf-seat ${p === s.turn ? 'now' : ''} ${s.out[p] ? 'out' : ''}">${name(p)}${s.out[p] ? ' ❌' : s.phase === 'final' && s.finals[p] ? ' ✅' : ''}</span>`).join('')}</div>`;
    const table = s.table.length ? `<div class="card"><b>Face-up clues</b> <span class="muted">(everyone knows these are innocent)</span><div class="uf-hand">${s.table.map((id) => tile(id)).join('')}</div></div>` : '';

    // ---- the big reveal
    if (s.phase === 'over') {
      const w = s.winners || [];
      const head = s.solved ? `<div class="result good uf-late">🏆 ${w.map(name).join(' and ')} solved it!</div>`
        : s.acc ? `<div class="result bad uf-late">😈 Nobody solved it! ${name(s.acc)} was the accomplice, and wins.</div>`
          : '<div class="result bad uf-late">🤷 Nobody solved it. The killer got away, and took the leftovers.</div>';
      const finals = Object.entries(s.finals).filter(([, a]) => a?.s);
      return `<p class="center uf-big">🕵️ Who killed Lars Nordquist?</p>
        <div class="uf-rev">${tile(s.sol.s, '', '', `<small>${esc(ITEMS[s.sol.s].about)}</small>`)}${tile(s.sol.r)}${tile(s.sol.w)}</div>${head}
        ${s.acc && s.solved ? `<p class="center uf-late">😈 The accomplice was ${name(s.acc)}.</p>` : ''}
        ${s.news.some((n) => n.fake) ? `<p class="center muted uf-late">Planted stories: ${s.news.filter((n) => n.fake).map((n) => esc(clears(n.id))).join(' ')}</p>` : ''}
        ${finals.length ? `<div class="card uf-log uf-late"><b>Final accusations</b>${finals.map(([p, a]) => `<div>${isRight(s, a) ? '✅' : '❌'} ${name(p)}: ${esc(story(a))}</div>`).join('')}</div>` : ''}
        ${control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '<p class="muted center">Waiting for the captain…</p>'}`;
    }

    const a = s.ask;
    const asking = a ? `<p class="center uf-big">🔎 ${name(a.by)} says: ${esc(story(a))}</p>` : '';
    const publicStatus = s.phase === 'guess' ? `<p class="center uf-big">${name(s.turn)} is snooping around…</p>`
      : s.phase === 'show' ? asking + `<p class="center">🤫 ${name(a.from)} can prove that wrong, and is picking a clue to show.</p>`
        : s.phase === 'decide' ? asking + `<p class="center">${a.from ? `🤫 ${name(a.from)} secretly showed ${name(a.by)} a clue.` : '👀 <b>Nobody could prove it wrong!</b>'} Will ${name(a.by)} make an accusation?</p>`
          : '<p class="center uf-big">⏰ Last call! Everybody makes a final accusation on their phone.</p>';
    const info = `<p class="roundinfo">${s.phase === 'final' ? 'Final accusations' : `Round ${s.round + 1} of ${s.max}`}</p>`;
    const waitingOn = s.phase === 'show' ? a.from : s.turn;
    const skip = control && waitingOn !== me ? `<p class="center"><button class="small ghost" ${act('skip')} data-confirm="Tap again to move on">${s.phase === 'final' ? 'Stop waiting and reveal the answer' : `Don't wait for ${esc(player(waitingOn)?.name || 'them')}`}</button></p>` : '';

    // ---- TV, or someone watching
    if (tv || !me || !s.order.includes(me)) {
      const known = new Set([...s.table, ...(s.acc ? [] : s.news.map((n) => n.id))]);
      const papers = new Set(s.news.map((n) => n.id));
      const board = grid((id) => tile(id, known.has(id) ? 'x' : '', '', known.has(id) ? '<span class="mk">✗</span>' : papers.has(id) ? '<small>📰 so they say</small>' : ''));
      return info + `<div class="${tv ? 'uf-tv' : ''}"><div>${paper}${publicStatus}${seats}</div><div>${board}${log(tv ? 3 : 4)}${skip}</div></div>`;
    }

    // ---- my phone
    const easy = mode() === 'easy';
    const notes = load(noteKey(s, me)) || {};
    const auto = {}; // what the app crosses off for you on Easy
    if (easy) {
      for (const n of s.news) auto[n.id] = s.acc ? 'paper?' : 'paper';
      for (const id of s.table) auto[id] = 'face up';
      for (const id of s.seen[me]) auto[id] = 'shown to you';
      for (const id of s.hands[me]) auto[id] = 'you have it';
    }
    const crossed = (id) => (auto[id] && auto[id] !== 'paper?') || notes[id] === 'x';
    const star = (id, k) => easy && !crossed(id) && s.cast[k].filter((x) => !auto[x] || auto[x] === 'paper?').length === 1 && (!auto[id] || auto[id] === 'paper?');
    const deco = (id) => (crossed(id) ? '<span class="mk">✗</span>' : notes[id] === '?' ? '<span class="mk">?</span>' : '') + (auto[id] ? `<small>${auto[id] === 'paper?' ? '📰 so they say' : auto[id]}</small>` : '');
    const key = [s.gid, s.phase, s.turn, s.round, L.accuse].join();
    if (L.key !== key) { L.key = key; L.sel = {}; }
    if (s.phase !== 'decide' || s.turn !== me) L.accuse = false;
    const picker = (type, label, confirm) => {
      const ready = L.sel.s && L.sel.r && L.sel.w;
      return grid((id, k) => tile(id, `${crossed(id) ? 'x' : ''} ${star(id, k) ? 'star' : ''} ${L.sel[k] === id ? 'sel' : ''}`, `data-g="pick" data-k="${k}" data-id="${id}"`, deco(id))) +
        `<p class="center">${ready ? `<b>${esc(story(L.sel))}</b>` : 'Pick one from each group.'}</p>
        <button class="big primary" ${act(type, { s: L.sel.s, r: L.sel.r, w: L.sel.w })} ${confirm ? `data-confirm="${confirm}"` : ''} ${ready ? '' : 'disabled'}>${label}</button>`;
    };

    let main, picking = false;
    if (s.phase === 'guess' && s.turn === me) {
      picking = true;
      main = `<div class="turn mine">👉 Your turn! Who do you think did it?</div><p class="center muted">Make a guess, and someone may have to show you a clue. You can include clues you already hold, to throw people off.</p>` + picker('guess', '🔎 Make this guess');
    } else if (s.phase === 'show' && a.from === me) {
      main = `<div class="turn mine">🤫 You can prove ${esc(player(a.by)?.name || 'them')} wrong!</div>${asking}<p class="center">Tap the clue to show. Only ${name(a.by)} will see it.</p>
        <div class="uf-hand">${canShow(s).map((id) => tile(id, 'star', act('show', { id }))).join('')}</div>`;
    } else if (s.phase === 'decide' && s.turn === me) {
      if (L.accuse) {
        picking = true;
        main = `<div class="turn mine">⚖️ Make your accusation</div><p class="center">Get it right and you win. Get it wrong and you can't accuse again.</p>` +
          picker('accuse', '⚖️ Accuse!', 'Are you sure? Tap again') + '<p class="center"><button class="small ghost" data-g="accuse" data-v="0">Never mind</button></p>';
      } else {
        main = (a.card ? `<div class="turn mine">🤫 ${name(a.from)} showed you:</div><div class="uf-hand">${tile(a.card, 'star')}</div><p class="center">${esc(clears(a.card))}</p>`
          : '<div class="turn mine">👀 Nobody could prove you wrong!</div>') +
          `<button class="big primary" ${act('pass')}>Done, next player</button>` +
          (me === s.acc ? '<p class="center muted">You\'re the accomplice, so you can\'t accuse.</p>' : '<button class="big" data-g="accuse" data-v="1">⚖️ I know who did it!</button>');
      }
    } else if (s.phase === 'final' && !s.out[me] && !s.finals[me]) {
      picking = true;
      main = `<div class="turn mine">⏰ Last call! Who killed Lars?</div>` + picker('final', '⚖️ Lock it in', 'Are you sure? Tap again');
    } else {
      main = (s.phase === 'final' ? `<p class="center uf-big">${s.out[me] ? 'Everyone else is making a final accusation…' : '✅ Locked in! Waiting for the others…'}</p>` : publicStatus) +
        (s.out[me] ? '<p class="center muted">Your accusation was wrong, so no more guesses, but keep answering when you can help.</p>' : '');
    }

    const role = !s.acc ? '' : `<div class="card center"><button class="small" data-g="peek">${L.peek ? '🙈 Hide my secret role' : '🤐 Peek at my secret role'}</button>${!L.peek ? '' : me !== s.acc ? '<p>😇 You\'re <b>innocent</b>. Solve the crime, and trust nobody.</p>'
      : `<p>😈 You're the <b>accomplice</b>!</p><p>The answer: <b>${esc(story(s.sol))}</b></p><p>You win if nobody solves it. You can plant ${s.plants} made-up ${s.plants === 1 ? 'story' : 'stories'} in the Tattler.</p>
        ${s.plant ? `<p>🖨️ Next edition will say: <b>${esc(clears(s.plant))}</b></p>` : ''}
        ${s.plants > 0 && s.phase !== 'final' ? `<button class="small" data-g="plant">${L.plant ? 'Close' : '📰 Plant a story'}</button>${L.plant ? `<p>Who or what should the paper say is innocent?</p>${grid((id) => tile(id, asked(s.sol).includes(id) ? 'star' : '', act('plant', { id }) + (s.table.includes(id) || s.news.some((n) => n.id === id) ? ' disabled' : '')))}` : ''}` : ''}`}</div>`;
    const hand = `<div class="card"><b>Your secret clues</b> <span class="muted">(these are innocent)</span><div class="uf-hand">${s.hands[me].map((id) => tile(id)).join('') || '<p class="muted">None this time. Listen carefully!</p>'}</div></div>`;
    const book = `<div class="card"><div class="uf-nh"><b>📓 Detective notes</b><button class="small ghost" data-g="mode">${easy ? 'Easy: fills in for me' : 'Hard: I do it myself'}</button></div>
      <p class="muted">${easy ? 'Clues you know are crossed off for you. ' : ''}Tap to mark ✗ or ?</p>
      ${grid((id, k) => tile(id, `${crossed(id) ? 'x' : ''} ${star(id, k) ? 'star' : ''}`, `data-g="mark" data-id="${id}"`, deco(id)))}</div>`;
    return info + main + (picking ? '' : book) + hand + role + paper + seats + log(4) + table + skip + rulesHtml(false);
  },
};

function rulesHtml(plain) {
  const li = `<ol><li>One <b>suspect</b>, one <b>place</b> and one <b>weapon</b> are the secret answer. All the other clues are dealt out, so <b>anything you're holding is innocent</b>.</li>
    <li>On your turn, make a guess. The first person around the table who can prove it wrong secretly shows you one clue.</li>
    <li>Then <b>pass</b>, or <b>accuse</b> if you're sure. A right accusation wins the game on the spot. A wrong one means you can't accuse again, but you still help answer guesses.</li>
    <li>After everyone has had a turn, the <b>Lake Uffda Tattler</b> rules one thing out for everybody.</li>
    <li>If nobody has solved it by the last round, everyone makes one final accusation.</li>
    <li>With 2 players, <b>Deputy Dale</b> (the computer) holds a third set of clues.</li>
    <li><b>Accomplice option (4+ players):</b> one player secretly knows the answer, can plant 2 made-up stories in the paper, and wins if nobody solves it.</li></ol>`;
  return plain ? li : `<details class="card"><summary><b>How to play</b> (first time? tap here)</summary>${li}</details>`;
}

// this device only: what I'm picking, and my notebook
const L = { sel: {}, accuse: false, peek: false, plant: false, key: '' };
const mem = {};
function load(k) { try { return JSON.parse(localStorage.getItem(k)) ?? mem[k]; } catch (e) { return mem[k]; } }
function save(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: keep it in memory */ } }
const mode = () => load('uffda-mode') || 'easy';
const noteKey = (s, me) => `uffda-notes-${me}-${s.gid}`;
