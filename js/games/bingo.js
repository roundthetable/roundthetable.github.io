import { esc, act, who, shuffle, scoreList } from '../util.js';

// Bingo: 75 balls, a card on every phone, the called board on the TV.
// The host taps "Next ball", or turns on auto-calling. Players tap their card to mark it and shout BINGO with the big button.
const L = 'BINGO', COLS = ['#2f7fd6', '#d64545', '#8a8f98', '#2f9e5b', '#e08a1e'], WIN_PTS = 10;
const letter = (n) => L[Math.floor((n - 1) / 15)];
const colr = (n) => COLS[Math.floor((n - 1) / 15)];
const PATTERNS = {
  line: { name: 'Any line', how: 'a full line across, down or corner to corner', sets: [...[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c)), ...[0, 1, 2, 3, 4].map((c) => [0, 1, 2, 3, 4].map((r) => r * 5 + c)), [0, 6, 12, 18, 24], [4, 8, 12, 16, 20]] },
  corners: { name: 'Four corners', how: 'all four corners', sets: [[0, 4, 20, 24]] },
  x: { name: 'Big X', how: 'both corner-to-corner lines', sets: [[0, 6, 12, 18, 24, 4, 8, 16, 20]] },
  full: { name: 'Blackout', how: 'every square on the card', sets: [[...Array(25).keys()]] },
};

function newCard() { // column B is 1-15, I 16-30, and so on; the middle square is free
  const card = Array(25);
  for (let c = 0; c < 5; c++) { const nums = shuffle([...Array(15)].map((_, i) => c * 15 + i + 1)).slice(0, 5); for (let r = 0; r < 5; r++) card[r * 5 + c] = nums[r]; }
  card[12] = 0; return card;
}
function norm(s) { s.cards = s.cards || {}; s.marks = s.marks || {}; s.called = s.called || []; s.winners = s.winners || []; s.wrong = s.wrong || {}; s.wins = s.wins || {}; s.bag = s.bag || []; return s; }
function newGame(s, ctx) {
  s.cards = {}; s.marks = {}; for (const p of ctx.players) s.cards[p.id] = newCard();
  s.bag = shuffle([...Array(75)].map((_, i) => i + 1)); s.called = []; s.winners = []; s.wrong = {}; s.phase = 'play'; s.paused = false;
  s.lastAt = ctx.now - Math.max(0, (s.auto - 3)) * 1000; // with auto-calling, the first ball comes about 3 seconds in
}
const isOn = (s, pid, i) => { if (i === 12) return true; const n = s.cards[pid][i], called = s.called.includes(n); return s.daub === 'auto' ? called : called && (s.marks[pid] || []).includes(n); };
const away = (s, pid) => s.cards[pid] ? Math.min(...PATTERNS[s.pattern].sets.map((set) => set.filter((i) => !isOn(s, pid, i)).length)) : 99;
function call(s, ctx) { if (!s.bag.length) return; s.called.push(s.bag.shift()); s.lastAt = ctx.now; }

const ball = (n, size = '') => n ? `<span class="bg-ball ${size}" style="--c:${colr(n)}"><small>${letter(n)}</small>${n}</span>` : '';
let said = '';
function speak(key, n) { // read the ball out loud on the chosen device
  if (key === said) return; said = key;
  try { if (!('speechSynthesis' in window)) return; setTimeout(() => { const u = new SpeechSynthesisUtterance(`${letter(n)}. ${n}`); u.rate = .85; speechSynthesis.cancel(); speechSynthesis.speak(u); }, 150); } catch (e) {}
}

export default {
  id: 'bingo',
  name: 'Bingo',
  emoji: '🔵',
  blurb: 'Classic bingo for a big crowd. Everyone gets a card on their phone, the balls show up on the TV, and the first to shout BINGO wins.',
  minPlayers: 1,
  setup: [
    { key: 'pattern', label: 'To win, cover…', default: 'line', options: [['line', 'Any line'], ['corners', 'Four corners'], ['x', 'Big X'], ['full', 'Blackout (whole card)']] },
    { key: 'auto', label: 'Calling the balls', default: '0', options: [['0', 'Host taps Next ball'], ['10', 'Auto every 10 seconds'], ['6', 'Auto every 6 seconds']] },
    { key: 'daub', label: 'Marking cards', default: 'tap', options: [['tap', 'Players tap to mark'], ['auto', 'Marked for you']] },
    { key: 'voice', label: 'Read the balls aloud', default: 'tv', options: [['tv', 'On the TV'], ['host', "On the host's device"], ['off', 'Off']] },
    { key: 'games', label: 'How many games?', default: '3', options: [['1', '1'], ['3', '3'], ['5', '5']] },
  ],

  init(ctx, st) {
    const s = { pattern: PATTERNS[st.pattern] ? st.pattern : 'line', auto: +st.auto || 0, daub: st.daub === 'auto' ? 'auto' : 'tap', voice: st.voice || 'tv', games: +st.games || 3, gn: 0, wins: {} };
    newGame(s, ctx); return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'next' && s.phase === 'play' && ctx.isControl(from)) { call(s, ctx); return { state: s }; }
    if (a.type === 'pause' && s.phase === 'play' && ctx.isControl(from)) { s.paused = !s.paused; s.lastAt = ctx.now; return { state: s }; }
    if (a.type === 'mark' && s.phase === 'play' && s.daub === 'tap' && ctx.player(from)) {
      if (!s.cards[from]) s.cards[from] = newCard();
      const n = +a.n; if (!s.cards[from].includes(n) || !n) return null;
      const m = s.marks[from] = s.marks[from] || [];
      if (m.includes(n)) m.splice(m.indexOf(n), 1); else if (s.called.includes(n)) m.push(n); else return null;
      return { state: s };
    }
    if (a.type === 'bingo' && ctx.player(from) && s.cards[from] && (s.phase === 'play' || (s.phase === 'won' && s.called.length === s.winAt))) {
      if (s.winners.includes(from)) return null;
      if (away(s, from) > 0) { s.wrong[from] = s.called.length; return { state: s }; }
      s.winners.push(from); s.wins[from] = (s.wins[from] || 0) + 1; s.phase = 'won'; s.winAt = s.called.length;
      return { state: s, scores: { [from]: WIN_PTS } };
    }
    if (a.type === 'nextGame' && s.phase === 'won' && ctx.isControl(from)) {
      s.gn++; if (s.gn >= s.games) { s.phase = 'over'; return { state: s }; }
      newGame(s, ctx); return { state: s };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s); let changed = false;
    if (s.phase === 'play') for (const p of ctx.players) if (!s.cards[p.id]) { s.cards[p.id] = newCard(); changed = true; } // late arrivals get a card
    if (s.phase === 'play' && s.auto && !s.paused && s.bag.length && ctx.now - s.lastAt >= s.auto * 1000) { call(s, ctx); changed = true; }
    return changed ? { state: s } : null;
  },

  view(v) {
    const { s, me, control, tv, player } = v; norm(s);
    const P = PATTERNS[s.pattern], last = s.called[s.called.length - 1], prev = s.called.slice(-6, -1).reverse();
    if (last && s.voice !== 'off' && ((s.voice === 'tv' && tv) || (s.voice === 'host' && v.host && !tv))) speak(s.gn + '-' + s.called.length, last);
    const head = `<div class="roundinfo">Game ${Math.min(s.gn + 1, s.games)} of ${s.games} · ${esc(P.name)}: cover ${esc(P.how)}</div>`;

    if (s.phase === 'over') {
      return `<h2 class="center">That's a wrap! 🔵</h2><p class="center muted">${WIN_PTS} points for every bingo.</p>` + scoreList(v.allPlayers, v.points, 'Bingo scores') +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '');
    }

    const winBox = s.phase === 'won' ? `<div class="result good bg-win">BINGO! ${s.winners.map((id) => who(player(id))).join(' and ')}${s.winners.length > 1 ? ' tie' : ''} 🎉</div>` : '';
    const nowBox = `<div class="bg-now">${last ? ball(last, 'big') : '<span class="bg-wait">First ball coming up…</span>'}<div class="bg-prev">${prev.map((n) => ball(n)).join('')}</div><div class="muted bg-count">${s.called.length} of 75 called</div></div>`;
    const board = `<div class="bg-board">${[0, 1, 2, 3, 4].map((c) => `<div class="bg-row"><b style="--c:${COLS[c]}">${L[c]}</b>${[...Array(15)].map((_, i) => { const n = c * 15 + i + 1; return `<span class="${s.called.includes(n) ? 'on' : ''}${n === last ? ' last' : ''}" style="--c:${COLS[c]}">${n}</span>`; }).join('')}</div>`).join('')}</div>`;
    const close = v.players.map((p) => ({ p, a: away(s, p.id) })).filter((x) => x.a > 0 && x.a <= 2).sort((a, b) => a.a - b.a);
    const chips = close.length && s.phase === 'play' ? `<p class="center bg-close">${close.slice(0, 8).map((x) => `<span class="chip in">${esc(x.p.avatar)} ${esc(x.p.name)} ${x.a === 1 ? '🔥 needs 1' : 'needs 2'}</span>`).join(' ')}</p>` : '';
    const tools = control ? `<div class="row bg-tools">${s.phase === 'play' ? (s.auto ? `<button class="${s.paused ? 'primary' : 'ghost'}" ${act('pause')}>${s.paused ? '▶ Resume calling' : '⏸ Pause calling'}</button><button class="ghost" ${act('next')}>Call one now</button>` : `<button class="big primary" ${act('next')}>${s.called.length ? 'Next ball' : 'Call the first ball'}</button>`) : `<button class="big primary" ${act('nextGame')}>${s.gn + 1 >= s.games ? 'See final scores' : 'Next game (new cards)'}</button>`}</div>${s.auto && s.phase === 'play' ? `<p class="center muted small">${s.paused ? 'Calling is paused.' : `A new ball every ${s.auto} seconds.`}</p>` : ''}` : '';

    if (tv || !me) return head + winBox + `<div class="bg-tv">${nowBox}${board}</div>` + chips + tools;

    // a player's phone: their card
    const card = s.cards[me];
    if (!card) return head + winBox + nowBox + `<p class="center muted">Getting your card ready…</p>` + tools;
    const marks = s.marks[me] || [];
    const cells = card.map((n, i) => { const on = isOn(s, me, i), miss = s.daub === 'tap' && n && s.called.includes(n) && !marks.includes(n);
      return i === 12 ? `<span class="bg-cell on free">FREE</span>` : s.daub === 'tap' && s.phase === 'play' ? `<button class="bg-cell${on ? ' on' : ''}${miss ? ' miss' : ''}" ${act('mark', { n })}>${n}</button>` : `<span class="bg-cell${on ? ' on' : ''}">${n}</span>`; }).join('');
    const wrong = s.wrong[me] === s.called.length && s.phase === 'play' ? `<p class="center bad">Not yet! You still need ${away(s, me)} more for ${esc(P.name.toLowerCase())}. Keep listening.</p>` : '';
    const iWon = s.winners.includes(me);
    const shout = s.phase === 'play' || (s.phase === 'won' && s.called.length === s.winAt && !iWon) ? `<button class="big primary bg-shout" ${act('bingo')}>BINGO!</button>` : iWon ? `<p class="center good">You got it! +${WIN_PTS} points</p>` : '';
    return head + winBox + `<div class="bg-mini">${last ? ball(last, 'mid') : '<span class="bg-wait">Waiting for the first ball…</span>'}<span class="bg-prev">${prev.slice(0, 3).map((n) => ball(n)).join('')}</span></div>` +
      `<div class="bg-card"><div class="bg-hdr">${[...L].map((x, c) => `<b style="--c:${COLS[c]}">${x}</b>`).join('')}</div><div class="bg-grid">${cells}</div></div>` +
      (s.daub === 'tap' && s.phase === 'play' ? `<p class="center muted small">Tap a number after it's called to mark it.</p>` : '') + wrong + shout + tools;
  },
};

if (typeof document !== 'undefined' && !document.getElementById('bingo-css')) {
  const st = document.createElement('style'); st.id = 'bingo-css';
  st.textContent = `
.bg-ball { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; width: 2.4em; height: 2.4em; border-radius: 50%; background: #fff; border: .26em solid var(--c); box-sizing: border-box; color: #111; font-weight: 800; line-height: 1; margin: 2px; box-shadow: 0 2px 6px rgba(0,0,0,.3); font-size: 1em; }
.bg-ball small { font-size: .55em; color: var(--c); }
.bg-ball.mid { font-size: 1.6em; } .bg-ball.big { font-size: 3.6em; }
.bg-now { text-align: center; margin: 6px 0; } .bg-prev { display: inline-flex; flex-wrap: wrap; justify-content: center; vertical-align: middle; }
.bg-now .bg-prev { display: flex; margin-top: 6px; } .bg-count { margin-top: 4px; } .bg-wait { display: inline-block; padding: 1em; font-weight: 700; }
.bg-mini { display: flex; align-items: center; justify-content: center; gap: 10px; margin: 6px 0; flex-wrap: wrap; }
.bg-card { max-width: 440px; margin: 8px auto; }
.bg-hdr, .bg-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; }
.bg-hdr b { text-align: center; font-size: 1.7em; font-weight: 900; color: var(--c); }
.bg-cell { aspect-ratio: 1; display: flex; align-items: center; justify-content: center; font-size: 1.45em; font-weight: 800; border-radius: 10px; background: #fff; color: #1c2430; border: 2px solid #c9d2dc; padding: 0; min-height: 0; }
.bg-cell.on { background: #e5394d; color: #fff; border-color: #b52234; box-shadow: inset 0 0 0 4px rgba(255,255,255,.35); }
.bg-cell.free { font-size: .95em; background: #2f9e5b; border-color: #237a46; color: #fff; }
.bg-cell.miss { border-color: #f1c40f; border-width: 3px; }
.bg-shout { display: block; width: 100%; max-width: 440px; margin: 10px auto; font-size: 1.8em; letter-spacing: .05em; }
.bg-board { display: grid; gap: 4px; margin: 6px auto; max-width: 900px; }
.bg-row { display: grid; grid-template-columns: 1.4em repeat(15, 1fr); gap: 3px; align-items: center; }
.bg-row b { color: var(--c); font-weight: 900; text-align: center; }
.bg-row span { text-align: center; border-radius: 6px; padding: 2px 0; font-weight: 700; font-size: .85em; opacity: .35; background: rgba(127,127,127,.15); }
.bg-row span.on { opacity: 1; background: var(--c); color: #fff; }
.bg-row span.last { outline: 3px solid #f1c40f; }
.bg-win { font-size: 1.4em; } .bg-close { margin: 6px 0; } .bg-tools { justify-content: center; }
body.tv .bg-tv { display: grid; grid-template-columns: minmax(14em, 30%) 1fr; gap: 2vw; align-items: center; }
body.tv .bg-ball.big { font-size: min(10vh, 6em); } body.tv .bg-row span { font-size: min(2.4vh, 1.2em); padding: .6vh 0; } body.tv .bg-row b { font-size: 3vh; }
`;
  document.head.appendChild(st);
}
