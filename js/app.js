import { createStore } from './store.js';
import { APP_NAME, FIREBASE_CONFIG } from './config.js';
import { esc, act, who, scoreList } from './util.js';
import { GAMES, getGame, gameSections } from './games/index.js';
import { applyLook, lookButton, lookPanel, handleLook } from './look.js';
import { musicWhere, musicTap, musicButton, musicPanel, handleMusic } from './music.js';

const AVATARS = ['🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🐧', '🦉', '🦄', '🐙', '🐢', '🦖', '🐳', '🐝', '🐞', '🌵', '🍕', '🍩', '🚀', '⚽', '🎸', '🎨', '👑', '🤠', '🧙', '🦸', '👽', '🤖', '👵', '👴'];
const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels = no accidental words
const $app = document.getElementById('app');

let store;
let screen = 'home';           // home | host | join | room
let draft = { avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)], name: '', code: '', tv: true };
let code = null, room = null, unsub = null;
let ui = { picking: null };    // local-only UI state inside a room
let flash = '';
const processed = new Set();
let hostBusy = false, hostAgain = false;
let reloading = false; // set while this page reloads itself to update
let rejoin = null; // last room this device was in, offered on the home screen
let watching = false; // this screen is a "watch screen": a TV in another house showing the game, not a player
const REACTS = ['😂', '👏', '😮', '❤️', '🍅', '💩', '😴', '⏰'];
const NUDGES = { '😴': 'Zzz… your turn?', '⏰': 'Hurry up!' }; // reactions that poke a slow player
let seenReacts = null, lastReact = 0;

// ---------------- boot ----------------
async function boot() {
  document.title = APP_NAME;
  applyLook();
  render();
  store = await createStore(FIREBASE_CONFIG);
  const saved = readSession();
  const params = new URLSearchParams(location.search);
  if (saved?.name) { draft.name = saved.name; draft.avatar = saved.avatar || draft.avatar; }
  if (saved?.code) {
    const r = await store.get(`rooms/${saved.code}`);
    if (r && r.meta && (r.meta.hostId === store.uid || (r.players && r.players[store.uid]) || saved.watch)) {
      watching = !!saved.watch && r.meta.hostId !== store.uid && !(r.players && r.players[store.uid]);
      // Reloading inside a room goes straight back in; opening the app fresh offers a "Back to game" button instead.
      if (params.get('room') === saved.code) return enterRoom(saved.code);
      rejoin = saved.code;
    }
  }
  if (params.get('room')) { draft.code = params.get('room').toUpperCase(); screen = 'join'; }
  render();
  setInterval(tickTimers, 250);
  setInterval(() => hostProcess(true), 500);
  setInterval(watchHost, 1000);
}

function readSession() { try { return JSON.parse(store.storage().getItem('fgn-session')); } catch { return null; } }
function saveSession(extra) { store.storage().setItem('fgn-session', JSON.stringify({ ...readSession(), ...extra })); }

// ---------------- room lifecycle ----------------
function newCode() { let c = ''; for (let i = 0; i < 4; i++) c += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]; return c; }

async function createRoom() {
  if (!draft.tv && !draft.name.trim()) return setFlash('Type your name first');
  let c, tries = 0;
  do { c = newCode(); tries++; } while ((await store.get(`rooms/${c}/meta`)) && tries < 20);
  const now = store.now();
  const data = { meta: { hostId: store.uid, tv: !!draft.tv, created: now, hostOnline: true } };
  if (!draft.tv) data.players = { [store.uid]: { name: draft.name.trim().slice(0, 16), avatar: draft.avatar, joined: now, online: true, score: 0 } };
  await store.set(`rooms/${c}`, data);
  watching = false;
  saveSession({ code: c, name: draft.name, avatar: draft.avatar, watch: false });
  enterRoom(c);
}

async function joinRoom() {
  const c = draft.code.trim().toUpperCase();
  if (!c) return setFlash('Type the room code');
  if (!draft.name.trim()) return setFlash('Type your name');
  const meta = await store.get(`rooms/${c}/meta`);
  if (!meta) return setFlash(`No game found with code ${c}`);
  const existing = await store.get(`rooms/${c}/players/${store.uid}`);
  await store.update(`rooms/${c}/players/${store.uid}`, {
    name: draft.name.trim().slice(0, 16), avatar: draft.avatar, online: true,
    joined: existing?.joined || store.now(), score: existing?.score || 0,
  });
  watching = false;
  saveSession({ code: c, name: draft.name, avatar: draft.avatar, watch: false });
  enterRoom(c);
}

// A second TV (for example at Grandma's house) that shows the game but doesn't play.
async function watchRoom() {
  const c = draft.code.trim().toUpperCase();
  if (!c) return setFlash('Type the room code');
  const meta = await store.get(`rooms/${c}/meta`);
  if (!meta) return setFlash(`No game found with code ${c}`);
  watching = true;
  saveSession({ code: c, watch: true });
  enterRoom(c);
}

function enterRoom(c) {
  code = c; screen = 'room'; ui = { picking: null }; processed.clear(); seenReacts = null;
  history.replaceState(null, '', location.pathname + '?room=' + c);
  if (unsub) unsub();
  lastKey = null;
  unsub = store.on(`rooms/${c}`, (r) => {
    room = r;
    if (!r || !r.meta) { leaveLocal('This game was closed by the host.'); return; }
    notePresence();
    noteGame(r);
    // Real-time games (Drone Derby) send lots of tiny updates in "extra". When nothing else changed,
    // hand them straight to the game instead of redrawing the whole screen, so the action stays smooth.
    const g = r.game && getGame(r.game.id);
    if (g && g.onExtra && screen === 'room') {
      const { extra: _x, ...rest } = r;
      const key = JSON.stringify(rest);
      if (key === lastKey) { try { g.onExtra($app, gctx()); } catch (e) { console.error(e); } return; }
      lastKey = key;
    } else lastKey = null;
    render();
    showReacts();
    hostProcess();
  });
  store.onConnected(() => {
    if (!room || code !== c) return;
    if (room.meta?.hostId === store.uid) {
      store.onDisconnectUpdate(`rooms/${c}/meta`, { hostOnline: false });
      store.update(`rooms/${c}/meta`, { hostOnline: true });
    }
    if (room.players?.[store.uid]) {
      store.onDisconnectUpdate(`rooms/${c}/players/${store.uid}`, { online: false });
      store.update(`rooms/${c}/players/${store.uid}`, { online: true });
    }
  });
  keepAwake();
  render();
}

// ---------------- staying connected ----------------
// Phones go to sleep or drop their connection for a moment between turns. A player only counts as "gone"
// (so games skip or auto-play their turn) after being offline for a full minute.
const AWAY_GRACE = 60000;
const offSeen = {};
let lastKey = null;
function notePresence() {
  const t = Date.now();
  for (const [id, p] of Object.entries(room?.players || {})) {
    if (p.online === false) { if (!offSeen[id]) offSeen[id] = t; } else delete offSeen[id];
  }
}
// Keep the screen from locking while in a game (supported on most phones and browsers).
let wakeLock = null;
async function keepAwake() {
  try {
    if (screen === 'room' && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    }
  } catch (e) { wakeLock = null; }
}
// When a phone wakes up or comes back to this tab, say "I'm here" again right away.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !code || !store) return;
  keepAwake();
  if (room?.players?.[store.uid]) {
    store.onDisconnectUpdate(`rooms/${code}/players/${store.uid}`, { online: false });
    store.update(`rooms/${code}/players/${store.uid}`, { online: true });
  }
  if (room?.meta?.hostId === store.uid) {
    store.onDisconnectUpdate(`rooms/${code}/meta`, { hostOnline: false });
    store.update(`rooms/${code}/meta`, { hostOnline: true });
  }
});

function leaveLocal(msg) {
  if (unsub) unsub();
  unsub = null; room = null; code = null; screen = 'home'; watching = false;
  saveSession({ code: null });
  history.replaceState(null, '', location.pathname);
  setFlash(msg || '');
}

// ---------------- helpers about the room ----------------
const players = (all) => Object.entries(room?.players || {})
  .map(([id, p]) => ({ id, ...p }))
  .filter((p) => all || p.online !== false || (offSeen[p.id] && Date.now() - offSeen[p.id] < AWAY_GRACE))
  .sort((a, b) => (a.joined || 0) - (b.joined || 0));
const amHost = () => room?.meta?.hostId === store.uid;
// A watch screen is in the room without being the host or a player (if it later joins as a player, it stops being one).
const isWatcher = () => watching && !amHost() && !room?.players?.[store.uid];
// The captain picks the games. It can be set by tapping 👑 by a name, and can pass along after every game.
function captainId() {
  const on = players();
  if (!on.length) return null;
  const want = room?.meta?.captain;
  if (want && on.some((p) => p.id === want)) return want;
  if (!room?.meta?.tv && on.some((p) => p.id === room.meta.hostId)) return room.meta.hostId;
  return on[0].id;
}
function nextCaptainId() {
  const on = players();
  if (!on.length) return null;
  const i = on.findIndex((p) => p.id === captainId());
  return on[(i + 1) % on.length].id;
}
const isControl = (pid) => pid === room?.meta?.hostId || pid === captainId();
const joinUrl = () => location.origin + location.pathname + '?room=' + code;

function ctx() {
  const all = players(true), on = players();
  return {
    players: on, allPlayers: all, now: store.now(),
    player: (id) => all.find((p) => p.id === id),
    isOnline: (id) => on.some((p) => p.id === id),
    isControl,
  };
}

// ---------------- sending actions ----------------
function send(a) {
  if (!code) return;
  store.push(`rooms/${code}/inputs`, { from: store.uid, a, t: store.now() });
}
// Games can save bigger things (like drawings) straight into the room, outside the game state.
const put = (k, v) => code && store.set(`rooms/${code}/extra/${k}`, v);
const gctx = () => ({ send, put, me: store.uid, s: room?.game?.s || {}, extra: room?.extra || {}, now: store.now() });

// ---------------- host: the single source of truth ----------------
// Every device (players and TV) only *requests* changes by pushing inputs.
// The host device applies them in order, runs the game rules, and writes the result.
async function hostProcess(isTick) {
  if (!room || !code || !amHost() || reloading) return;
  if (hostBusy) { hostAgain = true; return; }
  hostBusy = true;
  try {
    const c = ctx();
    let game = room.game ? structuredClone(room.game) : null;
    let gameChanged = false;
    const scores = {};
    const upd = {};
    const addScores = (deltas) => {
      for (const [pid, d] of Object.entries(deltas || {})) {
        if (!d) continue;
        scores[pid] = (scores[pid] ?? (room.players?.[pid]?.score || 0)) + d;
        if (game) { game.points = game.points || {}; game.points[pid] = (game.points[pid] || 0) + d; }
      }
    };
    const runGame = (fn) => {
      const mod = game && getGame(game.id);
      if (!mod) return;
      const res = fn(mod, { ...c, settings: game.settings || {} }, game.s || {});
      if (res) { game.s = res.state; addScores(res.scores); gameChanged = true; }
    };

    const inputs = room.inputs || {};
    let nudged = false;
    for (const k of Object.keys(inputs).sort()) {
      if (processed.has(k)) continue;
      // This device was opened before a new game was added: reload it fresh and let it pick up this request afterwards.
      if (inputs[k]?.a?.type === 'core:start' && !getGame(inputs[k].a.game) && isControl(inputs[k].from) && refreshForUpdate(inputs[k].a.game)) return;
      processed.add(k);
      upd['inputs/' + k] = null;
      const { from, a } = inputs[k] || {};
      if (!a || !a.type) continue;
      if (a.type === 'core:nudge') { nudged = true; continue; } // another device says a timed step is overdue
      if (a.type.startsWith('core:')) {
        if (!isControl(from)) continue;
        if (a.type === 'core:start') {
          const mod = getGame(a.game);
          if (!mod) continue;
          const settings = a.settings || {};
          game = { id: mod.id, settings, points: {}, s: mod.init({ ...c, settings }, settings) };
          gameChanged = true; upd.extra = null;
        } else if (a.type === 'core:end') {
          if (game && room.meta?.rotate) upd['meta/captain'] = nextCaptainId(); // taking turns: next person is captain
          game = null; gameChanged = true; upd.extra = null;
        }
        else if (a.type === 'core:captain' && a.pid && room.players?.[a.pid]) upd['meta/captain'] = a.pid;
        else if (a.type === 'core:rotate') upd['meta/rotate'] = !!a.on;
        else if (a.type === 'core:kick' && a.pid) upd['players/' + a.pid] = null;
        else if (a.type === 'core:resetScores') for (const p of players(true)) upd[`players/${p.id}/score`] = 0;
      } else {
        runGame((mod, gc, s) => mod.reduce(gc, s, from, a));
      }
    }
    if (isTick || nudged) runGame((mod, gc, s) => mod.tick && mod.tick(gc, s));
    if (isTick) for (const [k, r] of Object.entries(room.react || {})) if (c.now - (r?.t || 0) > 8000) upd['react/' + k] = null;

    for (const [pid, v] of Object.entries(scores)) if (room.players?.[pid]) upd[`players/${pid}/score`] = v;
    if (gameChanged) upd.game = game;
    if (Object.keys(upd).length) await store.update(`rooms/${code}`, upd);
  } catch (e) {
    console.error('host error', e);
  } finally {
    hostBusy = false;
    if (hostAgain) { hostAgain = false; setTimeout(() => hostProcess(), 0); }
  }
}

// ---------------- nudging a sleepy host ----------------
// Timed steps (the dealer's cards, computer players, "next round starts in 20 seconds") only run on the
// host's timer. Browsers pause that timer when the host's screen sleeps or the page goes to the background,
// but the host still answers incoming requests. So every other device runs the game's timer on a copy of
// the game, and when a timed step is overdue it sends a tiny "nudge" request that makes the host catch up.
const NUDGE_AFTER = 2500;
let gameKey = '', overdueSince = 0, lastNudge = 0, nudgesNoChange = 0;
function noteGame(r) {
  const k = r?.game ? JSON.stringify(r.game) : '';
  if (k !== gameKey) { gameKey = k; overdueSince = 0; nudgesNoChange = 0; }
}
function watchHost() {
  if (!room?.game || !code || !store || reloading || screen !== 'room' || amHost()) { overdueSince = 0; return; }
  if (!room.players?.[store.uid] && !isWatcher()) return;
  const mod = getGame(room.game.id);
  if (!mod || !mod.tick) return;
  let due = false;
  try {
    const gc = { ...ctx(), settings: room.game.settings || {}, send() {}, put() {} };
    due = !!mod.tick(gc, structuredClone(room.game.s || {}));
  } catch (e) { due = false; }
  const t = Date.now();
  if (!due) { overdueSince = 0; return; }
  if (!overdueSince) { overdueSince = t; return; }
  if (nudgesNoChange >= 5) return; // the host isn't catching up; wait until something changes
  if (t - overdueSince >= NUDGE_AFTER && t - lastNudge >= NUDGE_AFTER + Math.random() * 1500) {
    lastNudge = t; nudgesNoChange++;
    store.push(`rooms/${code}/inputs`, { from: store.uid, a: { type: 'core:nudge' }, t: store.now() });
  }
}

// ---------------- rendering ----------------
function setFlash(m) { flash = m; render(); if (m) setTimeout(() => { if (flash === m) { flash = ''; render(); } }, 3500); }

// Reload this page (once per missing game) to get the newest version of the app, staying in the same room.
function refreshForUpdate(gameId) {
  try {
    const k = 'rtt-update-' + gameId;
    if (sessionStorage.getItem(k)) return false;
    sessionStorage.setItem(k, '1');
  } catch { return false; }
  reloading = true;
  flash = 'Updating to the newest version…';
  const u = new URL(location.href);
  if (code) u.searchParams.set('room', code);
  u.searchParams.set('u', Date.now());
  location.replace(u.toString());
  return true;
}

function render() {
  if (reloading || (screen === 'room' && room?.game && !getGame(room.game.id) && refreshForUpdate(room.game.id))) return;
  if (store) musicWhere({ inRoom: screen === 'room' && !!room, inGame: !!room?.game, tv: screen === 'room' && !!room && ((amHost() && room.meta.tv) || isWatcher()) });
  let html;
  if (!store) html = `<div class="center"><div class="spinner"></div><p>Loading…</p></div>`;
  else if (screen === 'room' && room) html = roomView();
  else if (screen === 'host') html = hostSetupView();
  else if (screen === 'join') html = joinView();
  else html = homeView();
  const banner = store && store.mode === 'local'
    ? `<div class="demo">Demo mode: open this page in more tabs to act as extra players. ${store.error ? '(Firebase error: ' + esc(store.error) + ')' : 'Add your Firebase settings to play across devices.'}</div>` : '';
  const toast = flash ? `<div class="toast">${esc(flash)}</div>` : '';
  const tmp = document.createElement('div');
  tmp.innerHTML = banner + html + toast + lookPanel() + musicPanel();
  morphChildren($app, tmp);
  const tvOn = screen === 'room' && !!room && ((amHost() && room.meta.tv) || isWatcher());
  document.body.classList.toggle('tv', tvOn);
  document.documentElement.classList.toggle('tv', tvOn);
  document.body.classList.toggle('has-react', !!document.querySelector('.reactbar'));
  if (screen === 'room') maybeQR();
  if (screen === 'room' && room?.game) { const g = getGame(room.game.id); if (g && g.after) { try { g.after($app, gctx()); } catch (e) { console.error(e); } } }
  fitTv();
  // a pop-up (music or colors) just opened: put the remote's highlight on its first button (✕ Close)
  const pop = document.querySelector('.lookwrap');
  if (pop && !pop.contains(document.activeElement)) pop.querySelector('button')?.focus();
}

// On the TV, nobody can scroll with a remote: if the lobby is taller than the screen, shrink it just enough to fit.
function fitTv() {
  // a game screen that's taller than the TV shrinks just enough to fit (screens that already fit are left alone)
  const g = document.querySelector('body.tv main.game');
  if (g) {
    g.style.zoom = '';
    const over = () => document.documentElement.scrollHeight > window.innerHeight + 1;
    if (over()) {
      // find the largest size that still fits (a few quick tries, smallest 55%)
      let lo = 0.55, hi = 1;
      for (let k = 0; k < 7; k++) { const mid = (lo + hi) / 2; g.style.zoom = mid; if (over()) hi = mid; else lo = mid; }
      g.style.zoom = Math.floor(lo * 100) / 100;
    }
  }
  document.querySelectorAll('body.tv .tvlobby > .tvcol').forEach((col) => {
    col.style.zoom = '';
    const over = () => col.getBoundingClientRect().bottom > window.innerHeight - 22;
    if (!over()) return;
    let lo = 0.55, hi = 1;
    for (let k = 0; k < 7; k++) { const mid = (lo + hi) / 2; col.style.zoom = mid; if (over()) hi = mid; else lo = mid; }
    col.style.zoom = Math.floor(lo * 100) / 100;
  });
}
window.addEventListener('resize', () => fitTv());

function homeView() {
  return `<div class="hometop">${lookButton()}</div><div class="home">
    <div class="logo">🎲</div>
    <h1>${esc(APP_NAME)}</h1>
    <p class="sub">Party games for family and friends. Everyone plays on their own device.</p>
    ${rejoin ? `<button class="big primary" data-local="rejoin">↩ Back to game ${esc(rejoin)}</button>` : ''}
    <button class="big ${rejoin ? '' : 'primary'}" data-nav="join">📱 Join a game</button>
    <button class="big" data-nav="host">📺 Host a game</button>
    <details class="how"><summary>How does it work?</summary>
      <ol>
        <li>One person taps <b>Host a game</b>. Use a laptop hooked to the TV for the best view, or just a phone.</li>
        <li>Everyone else taps <b>Join a game</b> and types the 4-letter code (or scans the QR code).</li>
        <li>Pick a game, play, then pick another. Scores add up all night.</li>
      </ol>
    </details>
  </div>`;
}

function avatarPicker() {
  return `<div class="avatars">${AVATARS.map((a) => `<button class="avatar ${a === draft.avatar ? 'sel' : ''}" data-local="avatar" data-v="${a}">${a}</button>`).join('')}</div>`;
}
const nameField = () => `<label>Your name<input id="f-name" data-draft="name" maxlength="16" autocomplete="off" placeholder="e.g. Grandma Jo" value="${esc(draft.name)}"></label>`;

function hostSetupView() {
  return `<div class="panel">
    <button class="back" data-nav="home">‹ Back</button>
    <h2>Host a game</h2>
    <p>Where will the game be shown?</p>
    <div class="choice">
      <button class="opt ${draft.tv ? 'sel' : ''}" data-local="tv" data-v="1"><span>📺</span><b>On a TV or laptop</b><small>This screen shows the game. Everyone plays on their phones.</small></button>
      <button class="opt ${!draft.tv ? 'sel' : ''}" data-local="tv" data-v="0"><span>📱</span><b>Phones only</b><small>I'm playing on this device too.</small></button>
    </div>
    ${draft.tv ? '' : nameField() + `<p class="lbl">Pick your picture</p>` + avatarPicker()}
    <button class="big primary" data-local="createRoom">Create game</button>
  </div>`;
}

function joinView() {
  return `<div class="panel">
    <button class="back" data-nav="home">‹ Back</button>
    <h2>Join a game</h2>
    <label>Room code<input id="f-code" data-draft="code" class="code-in" maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="ABCD" value="${esc(draft.code)}"></label>
    ${nameField()}
    <p class="lbl">Pick your picture</p>
    ${avatarPicker()}
    <button class="big primary" data-local="joinRoom">Join</button>
    <div class="watchbox">
      <p><b>📺 Playing from another house?</b> Open this page on your TV or laptop there, type the room code, and tap below.
      Your TV shows the game while everyone plays on their phones. (No name needed.)</p>
      <button class="big" data-local="watchRoom">📺 Use this screen as a TV</button>
    </div>
  </div>`;
}

function roomView() {
  const meta = room.meta, me = room.players?.[store.uid] ? store.uid : null;
  const host = amHost(), tv = (host && meta.tv) || isWatcher();
  const control = isControl(store.uid);
  const game = room.game && getGame(room.game.id);
  const c = ctx();
  const myP = me && c.player(me);
  let top = `<header class="top">
    <div class="roomcode">Code <b>${esc(code)}</b></div>
    ${game ? `<div class="gname">${game.emoji} ${esc(game.name)}</div>` : `<div class="gname">${esc(APP_NAME)}</div>`}
    <div class="me">${myP ? who(myP) + ` <span class="pts">${myP.score || 0}</span>` : isWatcher() ? '📺 Watch screen' : tv ? '📺 TV' : ''}${musicButton()}${lookButton()}</div>
  </header>`;
  if (!host && meta.hostOnline === false) {
    top += `<div class="warn">The host's device lost its connection. ${me ? `<button class="small" data-local="takeover">Take over as host</button>` : ''}</div>`;
  }
  let body;
  if (game) {
    const view = game.view({
      ...c, s: room.game.s || {}, settings: room.game.settings || {}, points: room.game.points || {},
      me, tv, control, host, send, extra: room.extra || {},
    });
    const menu = control ? `<button class="small ghost" data-act="core:end" data-confirm="Tap again to end this game">⏹ End game</button>` : '';
    body = `<main class="game g-${game.id}">${view}</main><footer class="foot">${menu}</footer>`;
    if (me && !(game.noReactions && game.noReactions(room.game.s || {}))) body += reactBar();
  } else {
    body = lobbyView(c, me, control, host, tv) + (me ? reactBar() : '');
  }
  return top + body;
}

function lobbyView(c, me, control, host, tv) {
  const all = c.allPlayers;
  const anyScore = all.some((p) => p.score);
  const cap = captainId();
  const capP = cap && c.player(cap);
  const joinBox = (host || !me) ? `<div class="card joinbox">
      <div class="qr" id="qr"></div>
      <div><p>Join on your phone at</p><p class="url">${esc(joinUrl().replace(/^https?:\/\//, ''))}</p>
      <p>Room code</p><p class="bigcode">${esc(code)}</p></div></div>` : '';
  const rotate = !!room.meta.rotate, nextP = rotate && c.players.length > 1 ? c.player(nextCaptainId()) : null;
  const capLine = capP ? `<p class="capline">👑 <b>${esc(capP.name)}</b> is the captain${nextP && nextP.id !== cap ? ` · next game: <b>${esc(nextP.name)}</b>` : ''}</p>` : '';
  const capCtl = control && c.players.length > 1 ? `<div class="capctl"><button class="small ${rotate ? 'primary' : 'ghost'}" ${act('core:rotate', { on: !rotate })}>${rotate ? '🔄 Taking turns: ON' : '🔄 Take turns being captain'}</button>
      <small class="muted">Tap 👑 by a name to make them captain.</small></div>` : '';
  const plist = `<div class="card players"><h3>Players (${c.players.length})</h3>${capLine}${all.length ? `<ul class="plist">${all.map((p) => `
      <li class="${p.online === false ? 'off' : ''}">${who(p)}${p.id === cap ? ' <small class="tag cap">👑 captain</small>' : ''}${p.id === room.meta.hostId ? ' <small class="tag">host</small>' : ''}
      ${control && p.online !== false && p.id !== cap ? `<button class="crown" ${act('core:captain', { pid: p.id })} title="Make ${esc(p.name)} the captain" aria-label="Make ${esc(p.name)} the captain">👑</button>` : ''}
      <span class="pts">${p.score || 0}</span>
      ${control && p.online === false ? `<button class="x" ${act('core:kick', { pid: p.id })} title="Remove">✕</button>` : ''}</li>`).join('')}</ul>`
      : `<p class="muted">Waiting for people to join…</p>`}${capCtl}</div>`;

  let menu;
  if (control && ui.picking) {
    const g = getGame(ui.picking);
    const enough = c.players.length >= (g.minPlayers || 1);
    menu = `<div class="card setup"><h3>${g.emoji} ${esc(g.name)}</h3><p>${esc(g.blurb)}</p>
      ${g.howTo ? `<details class="rules"><summary>📖 How to play</summary>${g.howTo(Object.fromEntries((g.setup || []).map((o) => [o.key, o.default])))}</details>` : ''}
      ${(g.setup || []).map((o) => `<label>${esc(o.label)}<select name="${o.key}" class="setup-opt">${o.options.map(([v, l]) => `<option value="${esc(v)}" ${v === o.default ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`).join('')}
      ${enough ? '' : `<p class="warn">This game needs at least ${g.minPlayers} players.</p>`}
      <div class="row"><button class="ghost" data-local="cancelPick">Back</button>
      <button class="primary" data-local="start" ${enough ? '' : 'disabled'}>Start ${esc(g.name)}</button></div></div>`;
  } else if (control && tv) {
    // The TV shows every game as a compact one-line tile, grouped into sections, so the whole lobby fits on
    // one screen (no scrolling with a remote). fitTv() shrinks the lobby a little if it still doesn't fit.
    menu = `<div class="card menu tvmenu"><h3>Pick a game <small class="muted">· ${GAMES.length} games${captainId() ? ' · or the captain picks by phone' : ''}</small></h3>${gameSections().map((sec) => `
      <div class="tvsec"><h4>${sec.emoji} ${esc(sec.name)}</h4><div class="games tvgrid">${sec.games.map((g) => `
      <button class="gamecard tile" data-local="pick" data-v="${g.id}"><span class="ge">${g.emoji}</span><b>${esc(g.name)}</b></button>`).join('')}</div></div>`).join('')}</div>`;
  } else if (control) {
    const per = 4, pages = Math.ceil(GAMES.length / per), pg = Math.min(ui.page || 0, pages - 1);
    menu = `<div class="card">${me && me === cap ? `<p class="yourpick">👑 You're the captain! Pick the next game.</p>` : ''}<h3>Pick a game${pages > 1 ? ` <small class="muted">· page ${pg + 1} of ${pages}</small>` : ''}</h3><div class="games">${GAMES.slice(pg * per, pg * per + per).map((g) => `
      <button class="gamecard" data-local="pick" data-v="${g.id}"><span class="ge">${g.emoji}</span><b>${esc(g.name)}</b><small>${esc(g.blurb)}</small></button>`).join('')}</div>
      ${pages > 1 ? `<div class="row">${pg > 0 ? `<button class="ghost" data-local="page" data-v="${pg - 1}">‹ Back</button>` : ''}${pg < pages - 1 ? `<button class="primary" data-local="page" data-v="${pg + 1}">More games (${GAMES.length - (pg + 1) * per}) ›</button>` : ''}</div>` : ''}</div>`;
  } else {
    menu = `<div class="card center"><p class="wait">⏳ Waiting for ${capP ? `👑 ${who(capP)}` : 'the host'} to pick a game…</p>
      ${gameSections().map((sec) => `<p class="muted gsec"><b>${sec.emoji} ${esc(sec.name)}:</b> ${sec.games.map((g) => g.emoji + ' ' + esc(g.name)).join(' · ')}</p>`).join('')}</div>`;
  }
  const scores = anyScore ? scoreList(all, Object.fromEntries(all.map((p) => [p.id, p.score || 0])), "Tonight's scores") +
    (control ? `<button class="small ghost" data-act="core:resetScores" data-confirm="Tap again to reset all scores">Reset scores</button>` : '') : '';
  const foot = `<footer class="foot">${host ? `<button class="small ghost" data-local="closeRoom" data-confirm="Tap again to close the room for everyone">Close room</button>` : isWatcher() ? `<button class="small ghost" data-local="leave">Stop watching</button>` : `<button class="small ghost" data-local="leave" data-confirm="Tap again to leave">Leave</button>`}</footer>`;
  const tvNote = room.meta.tv && control && !host ? `<p class="muted center">You're the captain: you pick games from your phone.</p>` : '';
  // TV: three columns (join info + scores | games | players); fitTv() shrinks any column that's taller than the screen.
  if (tv) return `<main class="lobby tvlobby"><div class="tvcol" id="tvc1">${joinBox}${scores}${foot}</div><div class="tvcol" id="tvc2">${menu}${tvNote}</div><div class="tvcol" id="tvc3">${plist}</div></main>`;
  return `<main class="lobby">${joinBox}${menu}${tvNote}${plist}${scores}</main>${foot}`;
}

// ---------------- reactions: tap an emoji, it floats up on every screen ----------------
const reactBar = () => `<div class="reactbar">${REACTS.map((e) => `<button class="react" data-react="${e}">${e}</button>`).join('')}</div>`;
function showReacts() {
  const r = room?.react || {};
  if (seenReacts === null) { seenReacts = new Set(Object.keys(r)); return; }
  for (const [k, x] of Object.entries(r)) {
    if (seenReacts.has(k)) continue;
    seenReacts.add(k);
    if (!x || !REACTS.includes(x.e) || store.now() - (x.t || 0) > 6000) continue;
    const d = document.createElement('div');
    d.className = 'floaty';
    d.style.left = (6 + Math.random() * 80) + '%';
    const name = room.players?.[x.from]?.name;
    const nudge = NUDGES[x.e];
    if (nudge) d.classList.add('nudge');
    d.innerHTML = `<span>${x.e}</span>${nudge ? `<b>${nudge}</b>` : ''}${name ? `<small>${esc(name)}</small>` : ''}`;
    if (nudge && x.from !== store.uid) { try { navigator.vibrate?.([120, 80, 120]); } catch {} }
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 3200);
  }
}

// QR code: loaded on demand from a CDN; if unavailable, the URL and code are still shown.
let qrCache = {};
function maybeQR() {
  const el = document.getElementById('qr');
  if (!el) return;
  const url = joinUrl();
  if (qrCache[url]) { if (!el.firstChild) el.innerHTML = `<img alt="QR code to join" src="${qrCache[url]}">`; return; }
  if (window.qrcode) {
    const q = window.qrcode(0, 'M'); q.addData(url); q.make();
    qrCache[url] = q.createDataURL(6, 2);
    el.innerHTML = `<img alt="QR code to join" src="${qrCache[url]}">`;
    return;
  }
  if (!maybeQR.loading) {
    maybeQR.loading = true;
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
    s.onload = () => maybeQR();
    document.head.appendChild(s);
  }
}

// ---------------- timers ----------------
function tickTimers() {
  const now = store ? store.now() : Date.now();
  document.querySelectorAll('[data-deadline]').forEach((el) => {
    const left = Math.max(0, +el.dataset.deadline - now);
    const total = +el.dataset.total || 1;
    const sec = Math.ceil(left / 1000);
    const t = el.querySelector('.t'); if (t) t.textContent = el.dataset.fmt === 'mmss' ? Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') : sec;
    const bar = el.querySelector('.bar i'); if (bar) bar.style.width = (100 * left / total) + '%';
    el.classList.toggle('low', left < 5000);
  });
}

// ---------------- events ----------------
$app.addEventListener('input', (e) => {
  const k = e.target.dataset.draft;
  if (k) draft[k] = k === 'code' ? e.target.value.toUpperCase() : e.target.value;
  if (k === 'code') e.target.value = draft.code;
});

$app.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.shiftKey) return;
  const form = e.target.closest('[data-enter]');
  if (form) { e.preventDefault(); const b = form.querySelector(form.dataset.enter); if (b) b.click(); }
});

function confirmed(btn) {
  if (!btn.dataset.confirm) return true;
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1';
  const old = btn.textContent;
  btn.textContent = btn.dataset.confirm;
  btn.classList.add('armed');
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; btn.classList.remove('armed'); }, 3000);
  return false;
}

$app.addEventListener('click', async (e) => {
  keepAwake();
  musicTap();
  const btn = e.target.closest('button');
  if (!btn || btn.disabled) return;
  if (btn.dataset.nav) { screen = btn.dataset.nav; flash = ''; render(); return; }
  if (handleLook(btn) || handleMusic(btn)) { render(); musicTap(); return; }
  if (btn.dataset.react) {
    if (Date.now() - lastReact < 700 || !code) return;
    lastReact = Date.now();
    store.push(`rooms/${code}/react`, { e: btn.dataset.react, from: store.uid, t: store.now() });
    return;
  }
  if (btn.dataset.g && room?.game) {
    const g = getGame(room.game.id);
    if (g && g.local) g.local(btn.dataset, gctx());
    render();
    return;
  }
  if (!confirmed(btn)) return;
  const L = btn.dataset.local;
  if (L) {
    if (L === 'avatar') draft.avatar = btn.dataset.v;
    else if (L === 'tv') draft.tv = btn.dataset.v === '1';
    else if (L === 'createRoom') { rejoin = null; return createRoom(); }
    else if (L === 'rejoin') { const c = rejoin; rejoin = null; return enterRoom(c); }
    else if (L === 'joinRoom') return joinRoom();
    else if (L === 'watchRoom') return watchRoom();
    else if (L === 'pick') ui.picking = btn.dataset.v;
    else if (L === 'cancelPick') ui.picking = null;
    else if (L === 'page') { ui.page = +btn.dataset.v; render(); document.querySelector('.games')?.closest('.card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    else if (L === 'start') {
      const settings = {};
      document.querySelectorAll('.setup-opt').forEach((s) => (settings[s.name] = s.value));
      send({ type: 'core:start', game: ui.picking, settings });
      ui.picking = null;
    } else if (L === 'leave') {
      if (isWatcher()) { watching = false; saveSession({ watch: false }); leaveLocal('Stopped watching.'); } else {
        await store.update(`rooms/${code}/players/${store.uid}`, { online: false });
        leaveLocal('You left the game.');
      }
    } else if (L === 'closeRoom') { const c = code; leaveLocal('Room closed.'); await store.remove(`rooms/${c}`); }
    else if (L === 'takeover') {
      await store.update(`rooms/${code}/meta`, { hostId: store.uid, hostOnline: true, tv: false });
      store.onDisconnectUpdate(`rooms/${code}/meta`, { hostOnline: false });
    } else if (L === 'fill') {
      const el = document.getElementById(btn.dataset.target);
      const opts = JSON.parse(btn.dataset.options || '[]');
      if (el && opts.length) { el.value = opts[Math.floor(Math.random() * opts.length)]; el.focus(); }
      return;
    }
    render();
    return;
  }
  const type = btn.dataset.act;
  if (!type) return;
  const a = { type, ...(btn.dataset.args ? JSON.parse(btn.dataset.args) : {}) };
  if (btn.dataset.input) {
    const el = document.getElementById(btn.dataset.input);
    const v = (el?.value || '').trim();
    if (!v) { el?.classList.add('shake'); setTimeout(() => el?.classList.remove('shake'), 500); el?.focus(); return; }
    a.value = v;
    if (btn.dataset.clear !== undefined) el.value = '';
  }
  if (btn.dataset.fields) {
    for (const [k, id] of Object.entries(JSON.parse(btn.dataset.fields))) a[k] = (document.getElementById(id)?.value || '').trim();
  }
  if (btn.dataset.collect) {
    a.value = {};
    const els = [...document.querySelectorAll(btn.dataset.collect)];
    els.forEach((el) => (a.value[el.name] = el.value));
    if (btn.dataset.required !== undefined && els.some((el) => !el.value)) {
      els.filter((el) => !el.value).forEach((el) => { el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 500); });
      setFlash('Pick an answer for every one first');
      return;
    }
  }
  send(a);
  btn.classList.add('sent');
});

// ---------------- tiny DOM morph: update the page without wiping what people are typing ----------------
function morphChildren(a, b) {
  const ac = [...a.childNodes], bc = [...b.childNodes];
  for (let i = 0; i < bc.length; i++) {
    const x = ac[i], y = bc[i];
    if (!x) { a.appendChild(y); continue; }
    if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName || (x.id || '') !== (y.id || '')) { a.replaceChild(y, x); continue; }
    if (x.nodeType === 3 || x.nodeType === 8) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; continue; }
    morphEl(x, y);
  }
  for (let i = bc.length; i < ac.length; i++) ac[i].remove();
}
function morphEl(a, b) {
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && name !== 'data-armed') a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (b.hasAttribute('data-keep')) return; // a game draws inside this itself (e.g. the puzzle board)
  if (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') return; // keep what the person typed
  if (a.tagName === 'SELECT') { const v = a.value; morphChildren(a, b); if ([...a.options].some((o) => o.value === v)) a.value = v; return; }
  if (a.dataset.armed) return; // keep "tap again" text
  morphChildren(a, b);
}

window.addEventListener('rtt-music', () => render()); // update "Now playing"
boot();
