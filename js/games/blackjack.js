import { esc, act, who, shuffle } from '../util.js';

// Blackjack: everyone plays against the dealer (the app), all at the same time.
//  1. Bet: everyone picks a bet with their chips. The cards come out once everyone has bet (or the captain deals).
//  2. Play: get as close to 21 as you can without going over. Hit (take a card), Stand (stop),
//     Double (double your bet, take exactly one more card) or Split a pair into two hands.
//  3. The dealer shows the hidden card and takes cards until reaching 17 or more (stands on soft 17).
//  Beat the dealer: win your bet. Blackjack (an Ace + a 10-card as your first two): win 3 to 2. Tie: get your bet back.
//  Shoe: 6 decks, shuffled when it runs low. The dealer checks for blackjack when showing an Ace or a 10.
//  Buy-back (a setup option): once each, with the starting chips, paid back in the final standings.

const SUITS = [
  { sym: '♠', col: '#1c2233' },
  { sym: '♥', col: '#d32f2f' },
  { sym: '♦', col: '#d32f2f' },
  { sym: '♣', col: '#1c2233' },
];
const DECKS = 6;
const S = (id) => Math.floor((id % 52) / 13);
const R = (id) => 2 + ((id % 52) % 13); // 2..14 (14 = Ace)
const RN = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const rn = (r) => RN[r] || String(r);
const pts = (id) => (R(id) === 14 ? 11 : Math.min(10, R(id)));
const DEALER_MS = 900; // pause between dealer cards
const RESULT_MS = 20000; // the next round starts on its own after this long

export function total(cards) {
  let t = 0, aces = 0;
  for (const id of cards || []) { t += pts(id); if (R(id) === 14) aces++; }
  while (t > 21 && aces) { t -= 10; aces--; }
  return { t, soft: aces > 0 && t <= 21 };
}
const isBJ = (cards) => cards && cards.length === 2 && total(cards).t === 21;

// ---------- "what would the book say?" (basic strategy, dealer stands on soft 17) ----------
export function bookMove(h, up, can) {
  const c = h.c, { t, soft } = total(c), d = pts(up);
  const dbl = (fallback) => (can.double ? 'Double' : fallback);
  if (can.split) {
    const p = pts(c[0]);
    if (p === 11 || p === 8) return 'Split';
    if (p === 9 && d !== 7 && d <= 9) return 'Split';
    if ((p === 7 || p === 2 || p === 3) && d <= 7) return 'Split';
    if (p === 6 && d <= 6) return 'Split';
    if (p === 4 && (d === 5 || d === 6)) return 'Split';
  }
  if (soft) {
    if (t >= 19) return 'Stand';
    if (t === 18) return d >= 3 && d <= 6 ? dbl('Stand') : d <= 8 ? 'Stand' : 'Hit';
    if (t === 17) return d >= 3 && d <= 6 ? dbl('Hit') : 'Hit';
    if (t >= 15) return d >= 4 && d <= 6 ? dbl('Hit') : 'Hit';
    return d >= 5 && d <= 6 ? dbl('Hit') : 'Hit';
  }
  if (t >= 17) return 'Stand';
  if (t >= 13) return d <= 6 ? 'Stand' : 'Hit';
  if (t === 12) return d >= 4 && d <= 6 ? 'Stand' : 'Hit';
  if (t === 11) return d <= 10 ? dbl('Hit') : 'Hit';
  if (t === 10) return d <= 9 ? dbl('Hit') : 'Hit';
  if (t === 9) return d >= 3 && d <= 6 ? dbl('Hit') : 'Hit';
  return 'Hit';
}

if (typeof document !== 'undefined' && !document.getElementById('blackjack-css')) {
  const st = document.createElement('style');
  st.id = 'blackjack-css';
  st.textContent = `.bj-felt { background: radial-gradient(ellipse at top, #2a8a4c 0%, #1f6b3a 70%, #17542d 100%); border: 6px solid #6b4423; border-radius: 18px 18px 90px 90px; padding: 12px 10px 16px; margin: 10px 0; text-align: center; color: #fff; }
.bj-felt .wc-hand { margin: 6px 0; gap: 6px; }
.bj-felt .wc { font-size: min(1.1em, 4.6vw); }
.bj-label { font-size: .85em; opacity: .9; letter-spacing: .5px; text-transform: uppercase; }
.bj-tot { font-weight: 800; font-size: 1.1em; }
.bj-rule { font-size: .75em; opacity: .8; margin-top: 6px; }
.bj-mine { border: 2px solid var(--line); border-radius: 14px; padding: 8px; margin: 8px 0; text-align: center; }
.bj-mine.cur { border-color: #4caf50; box-shadow: 0 0 0 2px #4caf50; }
.bj-mine .wc-hand { gap: 6px; margin: 6px 0; } .bj-mine .wc { font-size: 1.3em; }
.bj-res { display: inline-block; font-weight: 800; padding: 2px 10px; border-radius: 10px; margin-top: 4px; }
.bj-res.win { background: var(--good-bg); color: var(--good-ink); } .bj-res.lose { background: var(--bad-bg); color: var(--bad-ink); } .bj-res.push { background: #eee; color: #333; }
.bj-acts { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 8px 0; }
.bj-acts .big { flex: 1 1 40%; min-width: 7em; margin: 0; }
.bj-chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 8px 0; }
.bj-chip { width: 3.6em; height: 3.6em; border-radius: 50%; border: 4px dashed #fff; font-weight: 800; color: #fff; padding: 0; margin: 0; box-shadow: 0 2px 4px rgba(0,0,0,.35); }
.bj-chip.c0 { background: #d32f2f; } .bj-chip.c1 { background: #1e88e5; } .bj-chip.c2 { background: #2e7d32; } .bj-chip.c3 { background: #222; }
.bj-bet { font-size: 1.6em; font-weight: 800; text-align: center; margin: 4px 0; }
.bj-tip { text-align: center; margin: 4px 0 8px; }
.bj-table { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; margin: 8px 0; }
.bj-seat { border: 1px solid var(--line); border-radius: 12px; padding: 6px; text-align: center; }
.bj-seat.wait { opacity: .55; }
.bj-seat .wc-hand { gap: 3px; margin: 4px 0; } .bj-seat .wc { font-size: .75em; }
.bj-seat .bj-small { font-size: .85em; }
.th-tag.b { background: #e3ecff; color: #22408a; }
body.tv .bj-felt .wc { font-size: 2.2em; } body.tv .bj-seat .wc { font-size: 1.2em; }
body.tv .bj-table { grid-template-columns: repeat(auto-fill, minmax(22vw, 1fr)); }
.bj-later { display: none !important; } .bj-gone { display: none !important; }
.bj-pop { animation: bjpop .35s ease-out; } @keyframes bjpop { from { transform: translateY(-14px) scale(.85); opacity: 0; } }`;
  document.head.append(st);
}

// ---------------- game rules (run by the host) ----------------
function norm(s) {
  s.order = s.order || []; s.chips = s.chips || {}; s.bought = s.bought || {}; s.bets = s.bets || {}; s.last = s.last || {};
  s.shoe = s.shoe || []; s.dealer = s.dealer || []; s.hands = s.hands || {}; s.log = s.log || [];
  for (const pid of Object.keys(s.hands)) {
    s.hands[pid] = (s.hands[pid] || []).filter(Boolean);
    for (const h of s.hands[pid]) { h.c = h.c || []; h.bet = h.bet || 0; h.done = !!h.done; h.pay = h.pay || 0; }
  }
  return s;
}
const say = (s, t) => { s.log.push(t); if (s.log.length > 8) s.log.shift(); };
const nameOf = (ctx, pid) => (ctx.allPlayers || ctx.players || []).find((p) => p.id === pid)?.name || 'Someone';
const canBuy = (s, pid) => s.buyback && !s.bought[pid] && !(s.chips[pid] > 0);
const net = (s, pid) => (s.chips[pid] || 0) - (s.bought[pid] ? s.start : 0);
const byNet = (s) => [...s.order].sort((a, b) => net(s, b) - net(s, a));
const draw = (s) => { if (!s.shoe.length) s.shoe = shuffle([...Array(52 * DECKS).keys()]); return s.shoe.pop(); };
const playing = (s) => s.order.filter((pid) => s.hands[pid] && s.hands[pid].length);
const curHand = (s, pid) => (s.hands[pid] || []).find((h) => !h.done);
// players who should get a say in this round's betting
const bettors = (ctx, s) => s.order.filter((pid) => ctx.isOnline(pid) && (s.chips[pid] || 0) >= 1);

function newRound(ctx, s) {
  // anyone new who joined the room gets a seat
  for (const p of ctx.players || []) if (!s.order.includes(p.id)) { s.order.push(p.id); s.chips[p.id] = s.start; say(s, `🪑 ${p.name} sat down with ${s.start} chips.`); }
  const anyLeft = s.order.some((pid) => (s.chips[pid] || 0) > 0 || canBuy(s, pid));
  if ((s.rounds && s.round >= s.rounds) || !anyLeft) { s.phase = 'over'; return; }
  for (const pid of s.order) if (canBuy(s, pid) && ctx.isOnline(pid)) {
    s.chips[pid] = s.start; s.bought[pid] = 1;
    say(s, `💸 ${nameOf(ctx, pid)} bought back in with ${s.start} chips.`);
  }
  s.round++;
  s.phase = 'bet'; s.bets = {}; s.hands = {}; s.dealer = []; s.hole = true; s.stepAt = ctx.now; s.peek = false; s.revealAt = 0;
}

function deal(ctx, s) {
  const who = s.order.filter((pid) => s.bets[pid] > 0);
  if (!who.length) return false;
  if (s.shoe.length < 52 * DECKS * 0.25) { s.shoe = shuffle([...Array(52 * DECKS).keys()]); say(s, '🔀 The dealer shuffled a fresh shoe.'); }
  s.hands = {};
  for (const pid of who) {
    const b = Math.min(s.bets[pid], s.chips[pid]);
    s.chips[pid] -= b; s.last[pid] = b;
    s.hands[pid] = [{ c: [], bet: b, done: false, pay: 0 }];
  }
  for (let k = 0; k < 2; k++) { for (const pid of who) s.hands[pid][0].c.push(draw(s)); s.dealer.push(draw(s)); }
  s.bets = {};
  s.log = s.log.filter((x) => x.startsWith('💸') || x.startsWith('🔀') || x.startsWith('🪑'));
  for (const pid of who) if (isBJ(s.hands[pid][0].c)) { s.hands[pid][0].done = true; say(s, `🎉 ${nameOf(ctx, pid)} has Blackjack!`); }
  // the dealer peeks when showing an Ace or a 10-card
  if (pts(s.dealer[0]) >= 10 && isBJ(s.dealer)) {
    for (const pid of who) for (const h of s.hands[pid]) h.done = true;
    s.peek = true;
    say(s, '😬 The dealer has Blackjack.');
    runDealer(ctx, s);
    return true;
  }
  s.phase = 'play'; s.stepAt = ctx.now;
  checkAllDone(ctx, s);
  return true;
}

function checkAllDone(ctx, s) {
  if (s.phase !== 'play') return;
  if (playing(s).some((pid) => curHand(s, pid))) return;
  runDealer(ctx, s);
}

// The dealer plays out the whole hand as soon as the last player stands, so the table never waits on the
// host's timer (a sleeping TV used to leave everyone stuck on "The dealer is playing…"). Every screen then
// shows the dealer's cards one at a time on its own clock, starting from revealAt.
const revealMs = (s) => Math.max(0, s.dealer.length - 2) * DEALER_MS + 700;
function runDealer(ctx, s) {
  s.hole = false;
  const live = playing(s).some((pid) => s.hands[pid].some((h) => total(h.c).t <= 21 && !(isBJ(h.c) && !h.split)));
  while (!s.peek && live && total(s.dealer).t < 17) s.dealer.push(draw(s));
  settle(ctx, s);
  s.revealAt = ctx.now;
  s.stepAt = ctx.now + revealMs(s); // the next round's countdown starts after the dealer's cards are shown
}

function finishHand(h) { const t = total(h.c).t; if (t >= 21 || h.aces) h.done = true; }

function doMove(ctx, s, pid, type) {
  const h = curHand(s, pid);
  if (!h) return false;
  const hs = s.hands[pid];
  if (type === 'hit') { h.c.push(draw(s)); finishHand(h); if (total(h.c).t > 21) say(s, `💥 ${nameOf(ctx, pid)} busted with ${total(h.c).t}.`); }
  else if (type === 'stand') h.done = true;
  else if (type === 'double') {
    if (h.c.length !== 2 || h.aces || s.chips[pid] < h.bet) return false;
    s.chips[pid] -= h.bet; h.bet *= 2; h.dbl = true;
    h.c.push(draw(s)); h.done = true;
    say(s, `✌ ${nameOf(ctx, pid)} doubled down${total(h.c).t > 21 ? ' and busted' : ''}.`);
  } else if (type === 'split') {
    if (h.c.length !== 2 || pts(h.c[0]) !== pts(h.c[1]) || hs.length >= 4 || h.aces || s.chips[pid] < h.bet) return false;
    s.chips[pid] -= h.bet;
    const aces = R(h.c[0]) === 14;
    const h2 = { c: [h.c.pop()], bet: h.bet, done: false, pay: 0, split: true, aces };
    h.split = true; h.aces = aces;
    h.c.push(draw(s)); h2.c.push(draw(s));
    hs.splice(hs.indexOf(h) + 1, 0, h2);
    finishHand(h); finishHand(h2);
    say(s, `✂ ${nameOf(ctx, pid)} split ${aces ? 'Aces' : 'a pair'}.`);
  } else return false;
  checkAllDone(ctx, s);
  return true;
}


function settle(ctx, s) {
  const d = total(s.dealer).t, dBJ = isBJ(s.dealer);
  const lines = [];
  for (const pid of playing(s)) {
    let delta = 0;
    for (const h of s.hands[pid]) {
      const t = total(h.c).t, bj = isBJ(h.c) && !h.split;
      if (t > 21) { h.res = 'Bust'; h.pay = 0; }
      else if (bj && !dBJ) { h.res = 'Blackjack!'; h.pay = h.bet + Math.floor(h.bet * 1.5); }
      else if (dBJ && bj) { h.res = 'Push'; h.pay = h.bet; }
      else if (dBJ) { h.res = 'Dealer blackjack'; h.pay = 0; }
      else if (d > 21 || t > d) { h.res = d > 21 ? 'Dealer busts!' : 'Win'; h.pay = h.bet * 2; }
      else if (t === d) { h.res = 'Push'; h.pay = h.bet; }
      else { h.res = 'Lose'; h.pay = 0; }
      s.chips[pid] += h.pay;
      delta += h.pay - h.bet;
    }
    lines.push(`${nameOf(ctx, pid)} ${delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : 'broke even'}`);
  }
  say(s, `🂠 Dealer ${d > 21 ? `busted with ${d}` : dBJ ? 'had Blackjack' : `stood on ${d}`}. ${lines.join(', ')}.`);
  s.phase = 'result'; s.stepAt = ctx.now;
  s.lastRound = (s.rounds && s.round >= s.rounds) || !s.order.some((pid) => (s.chips[pid] || 0) > 0 || canBuy(s, pid));
}

function endScores(s) {
  const award = [50, 30, 20];
  return Object.fromEntries(byNet(s).map((pid, i) => [pid, award[i] ?? 10]));
}

export default {
  id: 'blackjack',
  name: 'Blackjack',
  emoji: '🂡',
  blurb: "Everyone against the dealer. Get closer to 21 than the dealer without going over. Hit, stand, double down or split, and Blackjack pays 3 to 2.",
  minPlayers: 1,
  setup: [
    { key: 'rounds', label: 'How long?', default: '15', options: [['10', 'Quick (10 rounds)'], ['15', 'Medium (15 rounds)'], ['25', 'Long (25 rounds)'], ['0', 'Until everyone is out of chips (or the captain ends it)']] },
    { key: 'chips', label: 'Starting chips', default: '500', options: [['200', '200 chips'], ['500', '500 chips'], ['1000', '1,000 chips']] },
    { key: 'min', label: 'Smallest bet', default: '10', options: [['5', '5'], ['10', '10'], ['25', '25']] },
    { key: 'buyback', label: 'Allow buy-back?', default: 'yes', options: [['yes', 'Yes (once each, with the starting chips)'], ['no', 'No, out of chips means out']] },
    { key: 'tips', label: 'Strategy tips?', default: 'yes', options: [['yes', 'Yes, show a "what would the book do?" button'], ['no', 'No tips']] },
  ],

  init(ctx, st) {
    const order = shuffle(ctx.players.map((p) => p.id));
    const start = +st.chips || 500;
    const s = { round: 0, rounds: +(st.rounds ?? 15), start, min: +st.min || 10, buyback: st.buyback !== 'no', tips: st.tips !== 'no', order, chips: Object.fromEntries(order.map((p) => [p, start])) };
    norm(s);
    s.shoe = shuffle([...Array(52 * DECKS).keys()]);
    newRound(ctx, s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (s.phase === 'bet') {
      if (a.type === 'bet' && s.order.includes(from)) {
        const amt = Math.floor(+a.amt || 0), have = s.chips[from] || 0;
        if (amt < Math.min(s.min, have) || amt > have) return null;
        s.bets[from] = amt;
        if (bettors(ctx, s).every((pid) => s.bets[pid] > 0)) deal(ctx, s);
        return { state: s };
      }
      if (a.type === 'unbet' && s.bets[from]) { delete s.bets[from]; return { state: s }; }
      if (a.type === 'deal' && ctx.isControl(from) && deal(ctx, s)) return { state: s };
      return null;
    }
    if (s.phase === 'play') {
      if (['hit', 'stand', 'double', 'split'].includes(a.type) && doMove(ctx, s, from, a.type)) return { state: s };
      if (a.type === 'force' && ctx.isControl(from) && curHand(s, a.pid)) {
        for (const h of s.hands[a.pid]) h.done = true;
        say(s, `${nameOf(ctx, a.pid)} stood.`);
        checkAllDone(ctx, s);
        return { state: s };
      }
      return null;
    }
    if (s.phase === 'result' && a.type === 'next' && ctx.isControl(from)) {
      newRound(ctx, s);
      return { state: s, scores: s.phase === 'over' ? endScores(s) : null };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    const now = ctx.now, since = now - (s.stepAt || 0), skew = now < (s.stepAt || 0) - 60000;
    if (s.phase === 'bet') {
      // someone dropped off while everyone else had bet
      const b = bettors(ctx, s);
      if (b.length && b.every((pid) => s.bets[pid] > 0) && deal(ctx, s)) return { state: s };
    }
    if (s.phase === 'play') {
      let changed = false;
      for (const pid of playing(s)) if (!ctx.isOnline(pid) && curHand(s, pid)) { for (const h of s.hands[pid]) h.done = true; changed = true; }
      if (changed) { checkAllDone(ctx, s); return { state: s }; }
    }
    if (s.phase === 'dealer') { runDealer(ctx, s); return { state: s }; } // a game saved by the older version
    if (s.phase === 'result' && !s.lastRound && (since >= RESULT_MS || skew)) {
      newRound(ctx, s);
      return { state: s, scores: s.phase === 'over' ? endScores(s) : null };
    }
    return null;
  },

  // bet picker and tip button on this device only
  local(d) {
    if (d.g === 'chip') L.bet = Math.min(+d.max, (L.bet || 0) + +d.v);
    else if (d.g === 'clear') L.bet = 0;
    else if (d.g === 'setbet') L.bet = Math.min(+d.max, +d.v);
    else if (d.g === 'tip') L.tip = d.k;
  },

  // show the dealer's cards and the results on this screen's own clock (no waiting on the host)
  after(root, g) {
    clearTimeout(revealTimer);
    const off = (g.now || Date.now()) - Date.now();
    const step = () => {
      const now = Date.now() + off; let next = Infinity;
      root.querySelectorAll('[data-at]').forEach((el) => { const at = +el.dataset.at; if (now >= at) el.classList.remove('bj-later'); else next = Math.min(next, at); });
      root.querySelectorAll('[data-until]').forEach((el) => { const at = +el.dataset.until; if (now >= at) el.classList.add('bj-gone'); else next = Math.min(next, at); });
      if (next < Infinity) revealTimer = setTimeout(step, Math.max(30, next - now));
    };
    step();
  },

  view(v) {
    const { s, me, control, player, tv } = v;
    norm(s);
    const name = (pid) => esc(player(pid)?.name || 'Someone');
    const card = (id, extra = '') => { const su = SUITS[S(id)]; return `<button class="wc ${extra}" style="--sc:${su.col}" tabindex="-1"><span class="wr">${rn(R(id))}</span><span class="ws">${su.sym}</span></button>`; };
    const back = '<button class="wc back" tabindex="-1"></button>';
    const tot = (c) => { const { t, soft } = total(c); return t > 21 ? `${t} · bust` : isBJ(c) ? 'Blackjack' : soft && t < 21 ? `${t - 10} or ${t}` : String(t); };
    const head = `<div class="roundinfo">Round ${s.round}${s.rounds ? ` of ${s.rounds}` : ''} · bets from ${s.min}</div>`;
    const resCls = (h) => (h.pay > h.bet ? 'win' : h.pay === h.bet ? 'push' : 'lose');
    const resTxt = (h) => `${esc(h.res)} ${h.pay > h.bet ? `+${h.pay - h.bet}` : h.pay === h.bet ? '' : `−${h.bet}`}`;
    // the dealer's cards appear one by one; results show once the last one is down
    const nowT = v.now || Date.now();
    const revAt = s.phase === 'result' && s.revealAt ? s.revealAt : 0;
    const revEnd = revAt ? revAt + revealMs(s) : 0;
    const later = (at, html) => (!at || nowT >= at ? html : `<span class="bj-later" data-at="${at}">${html}</span>`);
    const until = (at, html) => (!at || nowT >= at ? '' : `<span class="bj-pend" data-until="${at}">${html}</span>`);

    // the dealer's cards
    const hidden = s.hole && s.dealer.length === 2;
    const dealerTot = s.dealer.length ? (hidden ? `showing ${pts(s.dealer[0]) === 11 ? 'an Ace' : pts(s.dealer[0])}` : tot(s.dealer)) : '';
    const felt = `<div class="bj-felt"><div class="bj-label">Dealer</div>
      <div class="wc-hand">${s.dealer.length ? s.dealer.map((id, i) => (i === 1 && hidden ? back : i >= 2 && revAt ? later(revAt + (i - 1) * DEALER_MS, card(id, 'bj-pop')) : card(id))).join('') : back + back}</div>
      <div class="bj-tot">${until(revEnd, '…')}${later(revEnd, esc(dealerTot))}</div><div class="bj-rule">Blackjack pays 3 to 2 · dealer stands on all 17s</div></div>`;

    // everyone at the table
    const seat = (pid) => {
      const hs = s.hands[pid] || [];
      const tags = s.bought[pid] ? '<span class="th-tag b">bought back</span>' : '';
      let body;
      if (s.phase === 'bet') body = `<div class="bj-small">${s.bets[pid] ? `✅ bet ${s.bets[pid]}` : (s.chips[pid] || 0) > 0 ? '<span class="muted">choosing a bet…</span>' : canBuy(s, pid) ? 'buys back next round' : '<span class="muted">out of chips</span>'}</div>`;
      else if (!hs.length) body = '<div class="bj-small muted">sitting out</div>';
      else body = hs.map((h) => `<div class="wc-hand">${h.c.map((id) => card(id)).join('')}</div><div class="bj-small"><b>${esc(tot(h.c))}</b> · bet ${h.bet}${h.dbl ? ' (doubled)' : ''}${h.res ? ` ${later(revEnd, `<span class="bj-res ${resCls(h)}">${resTxt(h)}</span>`)}` : !h.done && s.phase === 'play' ? ' · <i>playing</i>' : ''}</div>`).join('');
      const paid = revEnd ? hs.reduce((a, h) => a + (h.pay || 0), 0) : 0;
      const chipsTxt = revEnd && nowT < revEnd ? `${until(revEnd, `🪙 ${(s.chips[pid] || 0) - paid}`)}${later(revEnd, `🪙 ${s.chips[pid] || 0}`)}` : `🪙 ${s.chips[pid] || 0}`;
      return `<div class="bj-seat ${s.phase === 'bet' && !s.bets[pid] ? 'wait' : ''}"><div>${who(player(pid))}${tags}</div><div class="bj-small">${chipsTxt}</div>${body}</div>`;
    };
    const table = (skip) => { const list = s.order.filter((pid) => pid !== skip); return list.length ? `<div class="bj-table">${list.map(seat).join('')}</div>` : ''; };
    const logLines = s.log.slice(-4);
    const log = logLines.length ? `<div class="card tp-log">${logLines.map((t, i) => (i === logLines.length - 1 && revEnd ? later(revEnd, `<div>${esc(t)}</div>`) : `<div>${esc(t)}</div>`)).join('')}</div>` : '';
    const rules = tv ? '' : `<details class="card th-rules"><summary><b>How to play</b> (first time? tap here)</summary>
      <ol><li>Pick your bet. When everyone has bet, you get 2 cards and the dealer gets 2 (one face down).</li>
      <li>Cards 2–10 count as their number, J Q K count 10, and an Ace counts 1 or 11, whichever helps.</li>
      <li>Get closer to 21 than the dealer without going over. <b>Hit</b> takes another card. <b>Stand</b> stops.
        <b>Double</b> doubles your bet for exactly one more card. With a pair you can <b>Split</b> into two hands (another bet).</li>
      <li>Then the dealer flips the hidden card and must take cards until reaching 17 or more.</li>
      <li>Beat the dealer and you win your bet. An Ace + a 10-card to start is <b>Blackjack</b> and pays 3 to 2. A tie gives your bet back.</li></ol></details>`;

    if (s.phase === 'over') {
      const ranked = byNet(s), top = ranked[0], anyBuy = s.order.some((pid) => s.bought[pid]);
      const rows = ranked.map((pid) => `<div class="fk-row"><span>${who(player(pid))}</span><span class="muted">${anyBuy && s.bought[pid] ? `${s.chips[pid] || 0} − ${s.start}` : `started with ${s.start}`}</span><b>🪙 ${net(s, pid)}</b></div>`).join('');
      return head + `<div class="result good">🂡 ${who(player(top))} wins with ${net(s, top)} chips!</div>` +
        `<div class="card wc-scores"><h3>Final standings${anyBuy ? ' <small class="muted">(buy-backs paid back)</small>' : ''}</h3>${rows}</div>` + log +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '<p class="muted center">Thanks for playing!</p>');
    }

    // ---- betting ----
    if (s.phase === 'bet') {
      const n = s.order.filter((pid) => s.bets[pid] > 0).length;
      const dealBtn = control && n ? `<button class="small ghost" ${act('deal')} data-confirm="Tap again to deal now (anyone who hasn't bet sits this round out)">Deal now (${n} bet${n === 1 ? '' : 's'} in)</button>` : '';
      let mine = '';
      if (me && s.order.includes(me) && !tv) {
        const have = s.chips[me] || 0;
        if (have <= 0) mine = `<p class="center muted">You're out of chips${canBuy(s, me) ? '. You buy back in next round.' : '.'}</p>`;
        else if (s.bets[me]) mine = `<div class="bj-bet">✅ Your bet: 🪙 ${s.bets[me]}</div><p class="center muted">Waiting for everyone else to bet…</p><div class="bj-acts"><button class="small ghost" ${act('unbet')}>Change my bet</button></div>`;
        else {
          const key = `${s.round}`, min = Math.min(s.min, have);
          if (L.key !== key) { L.key = key; L.bet = Math.min(have, s.last[me] || s.min); L.tip = ''; }
          L.bet = Math.min(have, L.bet || 0);
          const chips = [1, 5, 10, 25].map((m, i) => `<button class="bj-chip c${i}" data-g="chip" data-v="${m * s.min}" data-max="${have}">${m * s.min}</button>`).join('');
          mine = `<p class="center turnmsg mine">👉 Place your bet</p><div class="bj-bet">🪙 ${L.bet}</div><div class="bj-chips">${chips}</div>
            <div class="bj-acts"><button class="small" data-g="clear">Clear</button>${s.last[me] && s.last[me] <= have ? `<button class="small" data-g="setbet" data-v="${s.last[me]}" data-max="${have}">Same as last (${s.last[me]})</button>` : ''}<button class="small" data-g="setbet" data-v="${have}" data-max="${have}">All in</button></div>
            ${L.bet >= min ? `<button class="big primary" ${act('bet', { amt: L.bet })}>Bet ${L.bet}</button>` : `<p class="center muted">Tap the chips to bet at least ${min}.</p>`}
            <p class="center muted">You have 🪙 ${have}</p>`;
        }
      }
      return head + felt + mine + (tv ? `<p class="center turnmsg">Place your bets on your phones!</p>` : '') + dealBtn + table(tv ? null : me) + log + rules;
    }

    // ---- playing / dealer / results ----
    let mine = '';
    const myHands = me && s.hands[me];
    if (myHands && myHands.length && !tv) {
      const cur = curHand(s, me), up = s.dealer[0];
      mine = myHands.map((h, i) => `<div class="bj-mine ${h === cur && s.phase === 'play' ? 'cur' : ''}">${myHands.length > 1 ? `<div class="muted">Hand ${i + 1}</div>` : ''}
        <div class="wc-hand">${h.c.map((id) => card(id)).join('')}</div>
        <div class="bj-tot">${esc(tot(h.c))}</div><div class="muted">bet ${h.bet}${h.dbl ? ' (doubled)' : ''}</div>
        ${h.res ? later(revEnd, `<span class="bj-res ${resCls(h)}">${resTxt(h)}</span>`) : ''}</div>`).join('');
      if (s.phase === 'play' && cur) {
        const have = s.chips[me] || 0;
        const can = { double: cur.c.length === 2 && !cur.aces && have >= cur.bet, split: cur.c.length === 2 && pts(cur.c[0]) === pts(cur.c[1]) && myHands.length < 4 && !cur.aces && have >= cur.bet };
        const btns = [`<button class="big primary" ${act('hit')}>👆 Hit</button>`, `<button class="big" ${act('stand')}>✋ Stand</button>`];
        if (can.double) btns.push(`<button class="big" ${act('double')}>✌ Double (+${cur.bet})</button>`);
        if (can.split) btns.push(`<button class="big" ${act('split')}>✂ Split (+${cur.bet})</button>`);
        const tipKey = `${s.round}-${myHands.indexOf(cur)}-${cur.c.length}`;
        const tip = s.tips ? (L.tip === tipKey ? `<p class="bj-tip">💡 The book says: <b>${bookMove(cur, up, can)}</b></p>` : `<div class="bj-tip"><button class="small ghost" data-g="tip" data-k="${tipKey}">💡 What would the book do?</button></div>`) : '';
        mine += `<p class="center turnmsg mine">👉 ${myHands.length > 1 ? `Hand ${myHands.indexOf(cur) + 1}: ` : ''}Hit or stand?</p><div class="bj-acts">${btns.join('')}</div>${tip}`;
      } else if (s.phase === 'play') mine += `<p class="center muted">Waiting for everyone else to finish…</p>`;
    } else if (me && !tv && s.phase === 'play') mine = `<p class="center muted">You're sitting this round out.</p>`;

    let status = '';
    if (s.phase === 'play') {
      const slow = playing(s).filter((pid) => curHand(s, pid));
      if (tv || !curHand(s, me)) status = `<p class="center turnmsg">Still playing: ${slow.map((pid) => who(player(pid))).join(', ')}</p>`;
      if (control) status += slow.filter((pid) => pid !== me).map((pid) => `<button class="small ghost" ${act('force', { pid })} data-confirm="Tap again to stand for ${name(pid)}">Stand for ${name(pid)}</button>`).join(' ');
    } else if (s.phase === 'dealer') status = `<p class="center turnmsg">The dealer is playing…</p>`;
    else if (s.phase === 'result') {
      status = until(revEnd, `<p class="center turnmsg">The dealer is playing…</p>`) + later(revEnd, s.lastRound ? (control ? `<button class="big primary" ${act('next')}>See who won</button>` : '<p class="muted center">That was the last round…</p>')
        : (control ? `<button class="big primary" ${act('next')}>Next round</button>` : '<p class="muted center">Next round coming up in a moment…</p>'));
    }
    return head + felt + mine + status + table(tv ? null : me) + log + rules;
  },
};

const L = { key: '', bet: 0, tip: '' };
let revealTimer = 0;
