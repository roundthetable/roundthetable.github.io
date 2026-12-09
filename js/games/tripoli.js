import { esc, act, who, shuffle } from '../util.js';

// Tripoli: the classic board game (poker + Michigan rummy) with chips.
// Every deal each player antes 1 chip into each of the 9 pockets on the board.
//  1. Cards are dealt to every player plus one extra hand nobody plays (the widow). The dealer may swap for it.
//  2. Poker: the best 5-card poker hand found in each player's cards wins the Poker pocket (the app finds it).
//  3. Rummy: the leader plays the lowest card of a suit; whoever holds the next card up in that suit plays it
//     (they tap it, or the app plays it for them after a few seconds) until the run stops (Ace, or the next card is in the widow).
//     Whoever played the last card leads again. Playing a pay card wins its pocket:
//     A♥ K♥ Q♥ J♥ 10♥, K♥+Q♥ by the same player, and 8-9-10 of one suit by the same player.
//     The first player out of cards wins the Kitty plus 1 chip for every card left in the other hands.
//  Pockets nobody wins stay on the board for the next deal.

const SUITS = [
  { sym: '♠', name: 'spades', col: '#1c2233' },
  { sym: '♥', name: 'hearts', col: '#d32f2f' },
  { sym: '♦', name: 'diamonds', col: '#d32f2f' },
  { sym: '♣', name: 'clubs', col: '#1c2233' },
];
const HEARTS = 1;
const S = (id) => Math.floor(id / 13);
const R = (id) => 2 + (id % 13); // 2..14 (14 = Ace)
const ID = (suit, rank) => suit * 13 + rank - 2;
const RN = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const rn = (r) => RN[r] || String(r);
const cname = (id) => rn(R(id)) + SUITS[S(id)].sym;

const POCKETS = [
  { key: 'A', label: 'A♥' }, { key: 'K', label: 'K♥' }, { key: 'Q', label: 'Q♥' }, { key: 'J', label: 'J♥' }, { key: 'T', label: '10♥' },
  { key: 'KQ', label: 'K♥ + Q♥' }, { key: '89T', label: '8-9-10' }, { key: 'kitty', label: 'Kitty' }, { key: 'poker', label: 'Poker' },
];
const PAY = { 14: 'A', 13: 'K', 12: 'Q', 11: 'J', 10: 'T' };
const STEP_MS = 900; // pause before the app says a run has stopped
const AUTO_MS = 5000; // if the person holding the next card doesn't tap it, the app plays it for them

// Styles for the Tripoli board and cards (kept here so the game is one file)
if (typeof document !== 'undefined' && !document.getElementById('tripoli-css')) {
  const st = document.createElement('style');
  st.id = 'tripoli-css';
  st.textContent = `.tp-board { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 12px 0; }
.tp-pocket { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; border-radius: 12px; background: #1f6b3a; color: #fff; border: 2px solid #c9a227; text-align: center; }
.tp-pocket b { font-size: 1.05em; } .tp-pocket .tp-chips { font-size: 1.1em; font-weight: 700; } .tp-pocket small { font-size: .75em; opacity: .9; }
.tp-pocket.kitty { background: #8a1c1c; }
.tp-pocket.won { opacity: .65; }
.tp-leads { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 8px 0; }
.tp-leads .big { flex: 1 1 40%; min-width: 9em; }
.tp-lead { color: var(--sc) !important; background: #fff !important; border: 2px solid #c9c9c9 !important; font-weight: 800; }
.tp-run { display: flex; align-items: center; justify-content: center; gap: 14px; margin: 10px 0; text-align: left; }
.tp-run .wc.big { font-size: 1.6em; }
.tp-hand .wc { font-size: min(.9em, 4vw); }
.wc.tp-pay { border-color: #c9a227; background: #fffbea; }
.tp-log { font-size: .9em; } .tp-log div { padding: 2px 0; border-bottom: 1px solid var(--line); } .tp-log div:last-child { border-bottom: 0; font-weight: 700; }
.card.tp-win { box-shadow: 0 0 0 3px #4caf50; }
.wc.tp-next { outline: 4px solid #4caf50; transform: translateY(-6px); }
body.tv .tp-board { grid-template-columns: repeat(9, 1fr); }`;
  document.head.append(st);
}

// ---------- poker: best 5 cards out of a hand ----------
const CAT = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
function eval5(c) {
  const r = c.map(R).sort((a, b) => b - a);
  const flush = c.every((id) => S(id) === S(c[0]));
  const uniq = [...new Set(r)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (r[0] - r[4] === 4) straightHigh = r[0];
    else if (r[0] === 14 && r[1] === 5) straightHigh = 5; // A-2-3-4-5
  }
  const cnt = {};
  r.forEach((x) => (cnt[x] = (cnt[x] || 0) + 1));
  const groups = Object.entries(cnt).map(([x, n]) => [n, +x]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const by = groups.map((g) => g[1]);
  if (straightHigh && flush) return [8, straightHigh];
  if (groups[0][0] === 4) return [7, ...by];
  if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...by];
  if (flush) return [5, ...r];
  if (straightHigh) return [4, straightHigh];
  if (groups[0][0] === 3) return [3, ...by];
  if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...by];
  if (groups[0][0] === 2) return [1, ...by];
  return [0, ...r];
}
const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
export function bestPoker(hand) {
  let best = null, cards = null;
  const n = hand.length, h = hand;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
    const five = [h[a], h[b], h[c], h[d], h[e]];
    const v = eval5(five);
    if (!best || cmp(v, best) > 0) { best = v; cards = five; }
  }
  if (!best) return { v: [-1], cards: [], name: '—' };
  return { v: best, cards: cards.sort((x, y) => R(y) - R(x)), name: CAT[best[0]] };
}

// ---------- game rules (run by the host) ----------
function norm(s) { s.hands = s.hands || {}; s.chips = s.chips || {}; s.pot = s.pot || {}; s.log = s.log || []; s.won = s.won || {}; s.played = s.played || {}; return s; }
const say = (s, t) => { s.log.push(t); if (s.log.length > 8) s.log.shift(); };
const sortHand = (h) => h.sort((a, b) => S(a) - S(b) || R(a) - R(b));
const nameOf = (ctx, pid) => (ctx.allPlayers || ctx.players || []).find((p) => p.id === pid)?.name || 'Someone';

function deal(ctx, s) {
  s.deal++;
  s.dealer = s.order[(s.deal - 1) % s.order.length];
  // ante 1 into every pocket
  for (const pid of s.order) for (const p of POCKETS) if ((s.chips[pid] || 0) > 0) { s.chips[pid]--; s.pot[p.key] = (s.pot[p.key] || 0) + 1; }
  const deck = shuffle([...Array(52).keys()]);
  const seats = [...s.order.slice(s.order.indexOf(s.dealer) + 1), ...s.order.slice(0, s.order.indexOf(s.dealer) + 1), '_widow'];
  const hands = Object.fromEntries(seats.map((k) => [k, []]));
  deck.forEach((id, i) => hands[seats[i % seats.length]].push(id));
  for (const k of Object.keys(hands)) sortHand(hands[k]);
  s.widow = hands._widow; delete hands._widow;
  s.hands = hands;
  s.played = {}; s.won = {}; s.seq = null; s.outBy = null; s.leftAtEnd = null; s.poker = null; s.swapped = false;
  s.log = [];
  say(s, `Deal ${s.deal}: everyone put 1 chip in each pocket.`);
  s.phase = 'widow';
}

function doPoker(ctx, s) {
  const res = {};
  for (const pid of s.order) res[pid] = bestPoker(s.hands[pid] || []);
  const top = s.order.slice().sort((a, b) => cmp(res[b].v, res[a].v))[0];
  const ties = s.order.filter((pid) => cmp(res[pid].v, res[top].v) === 0);
  const amt = s.pot.poker || 0;
  const share = Math.floor(amt / ties.length);
  ties.forEach((pid) => (s.chips[pid] += share));
  s.pot.poker = amt - share * ties.length;
  s.won.poker = { pids: ties, amt: share };
  s.poker = Object.fromEntries(s.order.map((pid) => [pid, { cards: res[pid].cards, name: res[pid].name }]));
  say(s, `🃏 Poker: ${ties.map((p) => nameOf(ctx, p)).join(' & ')} won ${share} chip${share === 1 ? '' : 's'} with ${res[top].name.toLowerCase()}.`);
  s.phase = 'poker';
  s.pokerAt = ctx.now;
}

function startPlay(s) {
  s.leader = s.order[(s.order.indexOf(s.dealer) + 1) % s.order.length];
  s.phase = 'lead';
}

const PK = (id) => 'c' + id; // played-card keys are strings so the database never turns them into a list
const playedBy = (s, id) => s.played[PK(id)];

function holderOf(s, id) { return s.order.find((pid) => (s.hands[pid] || []).includes(id)); }

function playCard(ctx, s, pid, id) {
  const h = s.hands[pid];
  h.splice(h.indexOf(id), 1);
  s.seq = { suit: S(id), rank: R(id), by: pid, id };
  s.played[PK(id)] = pid;
  const win = (key, why) => {
    const amt = s.pot[key] || 0;
    s.chips[pid] += amt; s.pot[key] = 0;
    s.won[key] = { pids: [pid], amt };
    say(s, `💰 ${nameOf(ctx, pid)} played ${why} and won the ${POCKETS.find((p) => p.key === key).label} pocket (${amt} chip${amt === 1 ? '' : 's'}).`);
  };
  if (S(id) === HEARTS && PAY[R(id)]) win(PAY[R(id)], cname(id));
  if (S(id) === HEARTS && (R(id) === 13 || R(id) === 12) && !s.won.KQ && playedBy(s, ID(HEARTS, 13)) === pid && playedBy(s, ID(HEARTS, 12)) === pid) win('KQ', 'the K♥ and Q♥');
  if (R(id) >= 8 && R(id) <= 10 && !s.won['89T']) {
    const su = S(id);
    if ([8, 9, 10].every((r) => playedBy(s, ID(su, r)) === pid)) win('89T', `8-9-10${SUITS[su].sym}`);
  }
  if (!h.length) goOut(ctx, s, pid);
}

function goOut(ctx, s, pid) {
  s.outBy = pid;
  let take = 0;
  s.leftAtEnd = {};
  for (const o of s.order) {
    if (o === pid) continue;
    const n = (s.hands[o] || []).length;
    const pay = Math.min(n, s.chips[o] || 0);
    s.leftAtEnd[o] = n;
    s.chips[o] -= pay; take += pay;
  }
  const kitty = s.pot.kitty || 0;
  s.chips[pid] += take + kitty; s.pot.kitty = 0;
  s.won.kitty = { pids: [pid], amt: kitty + take };
  say(s, `🏁 ${nameOf(ctx, pid)} went out! Won the Kitty (${kitty}) plus ${take} chip${take === 1 ? '' : 's'} for cards left in other hands.`);
  s.phase = s.deal >= s.deals ? 'over' : 'dealEnd';
}

function lead(ctx, s, pid, suit) {
  const cards = (s.hands[pid] || []).filter((id) => S(id) === suit);
  if (!cards.length) return false;
  const low = cards.reduce((a, b) => (R(a) < R(b) ? a : b));
  say(s, `▶ ${nameOf(ctx, pid)} led ${cname(low)}.`);
  playCard(ctx, s, pid, low);
  if (s.phase === 'lead') { s.phase = 'run'; s.stepAt = ctx.now; }
  return true;
}

// one step of a run: the next card up in the suit is played by whoever holds it
function step(ctx, s) {
  const { suit, rank, by } = s.seq;
  const next = rank + 1;
  const holder = next <= 14 ? holderOf(s, ID(suit, next)) : null;
  if (!holder) {
    s.stopMsg = next > 14 ? `The run reached the Ace.` : `Nobody has the ${rn(next)}${SUITS[suit].sym}. It's in the widow.`;
    say(s, `⛔ ${s.stopMsg} ${nameOf(ctx, by)} leads next.`);
    s.leader = by;
    s.phase = 'lead';
    return;
  }
  playCard(ctx, s, holder, ID(suit, next));
  s.stepAt = ctx.now;
}

function autoLead(ctx, s) {
  const h = s.hands[s.leader] || [];
  const low = h.reduce((a, b) => (R(a) < R(b) ? a : b));
  lead(ctx, s, s.leader, S(low));
}

function endScores(s) {
  const ranked = [...s.order].sort((a, b) => (s.chips[b] || 0) - (s.chips[a] || 0));
  const award = [50, 30, 20];
  const sc = {};
  ranked.forEach((pid, i) => (sc[pid] = award[i] ?? 10));
  return sc;
}
const finish = (s, before) => (before !== 'over' && s.phase === 'over' ? endScores(s) : null);

export default {
  id: 'tripoli',
  name: 'Tripoli',
  emoji: '💰',
  blurb: 'The classic chip game: win the poker pot, then race through runs to play the pay cards (A K Q J 10 of hearts and more) and go out first for the kitty.',
  minPlayers: 2,
  setup: [
    { key: 'deals', label: 'How long?', default: '6', options: [['3', 'Quick (3 deals)'], ['6', 'Medium (6 deals)'], ['10', 'Long (10 deals)']] },
    { key: 'chips', label: 'Starting chips', default: '50', options: [['30', '30 chips'], ['50', '50 chips'], ['100', '100 chips']] },
  ],

  init(ctx, st) {
    const order = shuffle(ctx.players.map((p) => p.id));
    const s = { deal: 0, deals: +st.deals || 6, order, chips: Object.fromEntries(order.map((p) => [p, +st.chips || 50])), pot: {} };
    norm(s);
    deal(ctx, s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    const before = s.phase;
    if (s.phase === 'widow' && (from === s.dealer || (a.type === 'skip' && ctx.isControl(from)))) {
      if (a.type === 'swap') { const mine = s.hands[s.dealer]; s.hands[s.dealer] = sortHand(s.widow); s.widow = mine; s.swapped = true; say(s, `🔄 ${nameOf(ctx, s.dealer)} (dealer) swapped for the extra hand.`); }
      else if (a.type === 'keep' || a.type === 'skip') say(s, `${nameOf(ctx, s.dealer)} (dealer) kept their hand.`);
      else return null;
      doPoker(ctx, s);
      return { state: s };
    }
    if (s.phase === 'poker' && a.type === 'play' && ctx.isControl(from)) { startPlay(s); return { state: s }; }
    if (s.phase === 'lead') {
      if (a.type === 'lead' && from === s.leader && lead(ctx, s, from, +a.suit)) return { state: s, scores: finish(s, before) };
      if (a.type === 'skip' && ctx.isControl(from) && from !== s.leader) { autoLead(ctx, s); return { state: s, scores: finish(s, before) }; }
    }
    // the person holding the next card in the run plays it (the captain/host can also play it for someone)
    if (s.phase === 'run' && a.type === 'runPlay' && s.seq && s.seq.rank + 1 === +a.rank && s.seq.suit === +a.suit) {
      const h = holderOf(s, ID(s.seq.suit, s.seq.rank + 1));
      if (h && (from === h || ctx.isControl(from))) { step(ctx, s); return { state: s, scores: finish(s, before) }; }
    }
    if (s.phase === 'dealEnd' && a.type === 'next' && ctx.isControl(from)) { deal(ctx, s); return { state: s }; }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    const before = s.phase;
    const now = ctx.now;
    if (s.phase === 'run' && s.seq) {
      const next = s.seq.rank + 1, held = next <= 14 && holderOf(s, ID(s.seq.suit, next));
      const wait = held && ctx.isOnline(held) ? AUTO_MS : STEP_MS;
      if (now - (s.stepAt || 0) >= wait || now < (s.stepAt || 0) - 60000) { step(ctx, s); return { state: s, scores: finish(s, before) }; }
    }
    if (s.phase === 'widow' && !ctx.isOnline(s.dealer)) { say(s, `${nameOf(ctx, s.dealer)} (dealer) kept their hand.`); doPoker(ctx, s); return { state: s }; }
    if (s.phase === 'poker' && Math.abs(now - (s.pokerAt || 0)) > 20000) { startPlay(s); return { state: s }; }
    if (s.phase === 'lead' && !ctx.isOnline(s.leader)) { autoLead(ctx, s); return { state: s, scores: finish(s, before) }; }
    return null;
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const name = (pid) => esc(player(pid)?.name || 'Someone');
    const card = (id, extra = '', attrs = 'tabindex="-1"') => {
      const su = SUITS[S(id)];
      const pay = S(id) === HEARTS && PAY[R(id)];
      return `<button class="wc ${pay ? 'tp-pay' : ''} ${extra}" style="--sc:${su.col}" ${attrs}><span class="wr">${rn(R(id))}</span><span class="ws">${su.sym}</span>${pay ? '<i class="wtag">PAY</i>' : ''}</button>`;
    };
    const head = `<div class="roundinfo">Deal ${s.deal} of ${s.deals} · dealer ${who(player(s.dealer))}</div>`;

    const board = `<div class="tp-board">${POCKETS.map((p) => {
      const w = s.won[p.key];
      return `<div class="tp-pocket ${p.key === 'kitty' ? 'kitty' : ''} ${w ? 'won' : ''}"><b>${p.label}</b><span class="tp-chips">🪙 ${s.pot[p.key] || 0}</span>${w ? `<small>${w.pids.map(name).join(' & ')} +${w.amt}</small>` : ''}</div>`;
    }).join('')}</div>`;

    const chipsTable = `<div class="card wc-scores"><h3>Chips <small class="muted">(most wins)</small></h3>${[...s.order]
      .sort((a, b) => (s.chips[b] || 0) - (s.chips[a] || 0))
      .map((pid) => `<div class="fk-row ${pid === s.leader && s.phase === 'lead' ? 'now' : ''}"><span>${who(player(pid))}${pid === s.dealer ? ' <small class="muted">dealer</small>' : ''}</span>
        <span class="muted">${s.hands[pid] ? s.hands[pid].length + (s.hands[pid].length === 1 ? ' card' : ' cards') : ''}</span><b>🪙 ${s.chips[pid] || 0}</b></div>`).join('')}</div>`;

    const log = s.log.length ? `<div class="card tp-log">${s.log.slice(-5).map((t) => `<div>${esc(t)}</div>`).join('')}</div>` : '';
    const nextUp = s.phase === 'run' && s.seq && s.seq.rank < 14 ? ID(s.seq.suit, s.seq.rank + 1) : -1;
    const myHand = me && s.hands[me] ? `<div class="wc-hand tp-hand">${s.hands[me].map((id) => id === nextUp
      ? card(id, 'tp-next', act('runPlay', { suit: S(id), rank: R(id) }))
      : card(id)).join('')}</div>` : '';

    // the card just played in the current run
    const runCard = s.seq && (s.phase === 'run' || s.phase === 'lead')
      ? `<div class="tp-run"><div class="tp-runcard">${card(s.seq.id, 'big')}</div><div>${s.phase === 'run' ? `${name(s.seq.by)} played ${esc(cname(s.seq.id))}<br><span class="muted">Who has the ${esc(rn(s.seq.rank + 1))}${SUITS[s.seq.suit].sym}?</span>` : `<span class="muted">${esc(s.stopMsg || '')}</span>`}</div></div>` : '';

    if (s.phase === 'widow') {
      const mine = me === s.dealer;
      return head + board +
        (mine ? `<p class="center turnmsg mine">👉 You're the dealer. Keep your hand, or swap it for the extra hand (sight unseen)?</p>${myHand}
          <div class="tp-leads"><button class="big primary" ${act('keep')}>✋ Keep my hand</button><button class="big" ${act('swap')}>🔄 Swap for the extra hand</button></div>`
          : `<p class="center turnmsg">${who(player(s.dealer))} (the dealer) is deciding whether to swap for the extra hand…</p>${myHand}` +
            (control ? `<button class="small ghost" ${act('skip')}>Keep ${name(s.dealer)}'s hand for them</button>` : '')) + chipsTable;
    }

    if (s.phase === 'poker') {
      const rows = [...s.order].map((pid) => {
        const p = s.poker[pid] || { cards: [], name: '—' };
        const win = s.won.poker?.pids.includes(pid);
        return `<div class="card ${win ? 'tp-win' : ''}"><div class="wc-who">${who(player(pid))} · ${esc(p.name)} ${win ? `<b class="good">wins ${s.won.poker.amt} 🪙</b>` : ''}</div><div class="wc-hand">${p.cards.map((id) => card(id)).join('')}</div></div>`;
      }).join('');
      return head + `<h2 class="center">🃏 Poker hands</h2><p class="center muted">The app found everyone's best 5 cards.</p>` + rows + board +
        (control ? `<button class="big primary" ${act('play')}>▶ Start the runs</button>` : '<p class="muted center">The runs start in a moment…</p>') + (me ? `<h3 class="center">Your hand</h3>${myHand}` : '');
    }

    if (s.phase === 'dealEnd' || s.phase === 'over') {
      const left = s.leftAtEnd || {};
      const leftRows = s.order.filter((p) => p !== s.outBy).map((pid) => `<div class="fk-row"><span>${who(player(pid))}</span><span class="muted">${left[pid] ?? 0} card${(left[pid] ?? 0) === 1 ? '' : 's'} left</span><b class="bad">−${Math.min(left[pid] ?? 0, 999)} 🪙</b></div>`).join('');
      const top = [...s.order].sort((a, b) => (s.chips[b] || 0) - (s.chips[a] || 0))[0];
      return head + (s.phase === 'over' ? `<div class="result good">💰 ${who(player(top))} wins with ${s.chips[top] || 0} chips!</div>` : `<div class="result good">🏁 ${who(player(s.outBy))} went out!</div>`) +
        `<div class="card">${leftRows}</div>` + board + log + chipsTable +
        (control ? (s.phase === 'over' ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : `<button class="big primary" ${act('next')}>Deal ${s.deal + 1} of ${s.deals}</button>`) : `<p class="muted center">Waiting for the next deal…</p>`);
    }

    // lead / run
    let status = '';
    if (s.phase === 'lead') {
      if (me === s.leader) {
        const suits = [0, 1, 2, 3].filter((su) => s.hands[me].some((id) => S(id) === su));
        const btns = suits.map((su) => { const low = s.hands[me].filter((id) => S(id) === su).reduce((a, b) => (R(a) < R(b) ? a : b)); return `<button class="big tp-lead" style="--sc:${SUITS[su].col}" ${act('lead', { suit: su })}>Lead ${esc(cname(low))}</button>`; }).join('');
        status = `<p class="center turnmsg mine">👉 Your lead! Start a run with the lowest card of any suit.</p><div class="tp-leads">${btns}</div>`;
      } else status = `<p class="center turnmsg">${who(player(s.leader))} is choosing a suit to lead…</p>` + (control ? `<button class="small ghost" ${act('skip')}>Lead for ${name(s.leader)}</button>` : '');
    } else if (s.phase === 'run' && s.seq) {
      const nextId = s.seq.rank < 14 ? ID(s.seq.suit, s.seq.rank + 1) : null;
      const h = nextId !== null && holderOf(s, nextId);
      const args = { suit: s.seq.suit, rank: s.seq.rank + 1 };
      if (h && h === me) status = `<p class="center turnmsg mine">👉 You have the ${esc(cname(nextId))}!</p><div class="tp-leads"><button class="big primary" ${act('runPlay', args)}>Play ${esc(cname(nextId))}</button></div><p class="center muted">If you don't, the app plays it for you in a few seconds.</p>`;
      else if (h) status = `<p class="center muted">Waiting for ${who(player(h))} to play the ${esc(cname(nextId))}…</p>` + (control ? `<button class="small ghost" ${act('runPlay', args)}>Play it for ${name(h)}</button>` : '');
      else status = `<p class="center muted">Nobody can play the next card, so the run is stopping…</p>`;
    }
    return head + runCard + status + (me && s.hands[me] ? `<h3 class="center">Your hand</h3>${myHand}` : '') + board + log + chipsTable;
  },
};
