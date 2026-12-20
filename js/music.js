// Background music, made right in the browser (no music files to download, nothing copyrighted).
// It plays on the shared TV screen by default; phones stay quiet unless someone turns it on with the 🎵 button.
// Choices are remembered per device, like the 🎨 colors.
const KEY = 'rtt-music';
const STATIONS = [['carols', '🎄', 'Christmas carols'], ['cozy', '☕', 'Cozy'], ['party', '🎉', 'Party'], ['songs', '🎶', 'Real songs'], ['mine', '💾', 'My songs']];
// Real recorded songs that live in the site's music folder. Free to use with credit: music by Tanner Helland,
// Creative Commons Attribution 4.0 (github.com/tannerhelland/free-music). g evens out how loud each one is.
const FREE = [
  { f: 'clowns.mp3', name: 'Clowns', g: 0.44 },
  { f: 'honky-tonk.mp3', name: 'Honky-Tonk Villain', g: 0.87 },
  { f: 'daybreak.mp3', name: 'Daybreak', g: 0.46 },
  { f: 'wild-waters.mp3', name: 'Wild Waters', g: 2.02 },
  { f: 'familiar-roads.mp3', name: 'Familiar Roads', g: 0.8 },
  { f: 'crossroads.mp3', name: 'Crossroads', g: 0.6 },
  { f: 'from-here.mp3', name: 'From Here', g: 0.81 },
  { f: 'syntheticity.mp3', name: 'Syntheticity', g: 0.79 },
  { f: 'lost-islands.mp3', name: 'Lost Islands', g: 2.79 },
  { f: 'carol-of-the-bells.mp3', name: 'Carol of the Bells', g: 1.26 },
];
const isFile = (st) => st === 'songs' || st === 'mine';
let player = null, trackGain = null, active = false, lastUrl = '', fails = 0;
let mine = []; // "My songs": music files picked on this device, kept in this browser only (never uploaded)
const VOLS = [['low', 'Low', 0.18], ['med', 'Medium', 0.32], ['high', 'High', 0.5]];
let pref = load();
if (!STATIONS.some((s) => s[0] === pref.station)) pref.station = 'carols';
let open = false;
let where = { inRoom: false, inGame: false, tv: false };
let ac = null, master = null, bus = null, noiseBuf = null, timer = null;
let song = null, songIdx = -1, plays = 0, step = 0, nextT = 0, bar = 0;
let nowPlaying = '';

function load() {
  const d = { on: null, station: 'carols', vol: 'med', duck: true }; // on: null = automatic (on for TV screens)
  try { return { ...d, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return d; }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch {} }
const wanted = () => where.inRoom && (pref.on === null ? where.tv : pref.on);

// ---------------- notes and chords ----------------
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (n) => { const m = /^([A-G])(#|b)?(\d)$/.exec(n); return 12 * (+m[3] + 1) + NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
function chordNotes(name) { // "G", "Em", "D7", "Am7"
  const m = /^([A-G])(#|b)?(m)?(7)?$/.exec(name);
  const root = NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const iv = [0, m[3] ? 3 : 4, 7]; if (m[4]) iv.push(10);
  return { root, iv };
}
// Melody: "E4 E4 E4:2 R:1" (beats after the colon, 1 if left out; R = rest). Chords: one or more per bar, split evenly.
function parse(mel) { return mel.trim().split(/\s+/).map((t) => { const [n, d] = t.split(':'); return [n === 'R' ? null : midi(n), d ? +d : 1]; }); }

// ---------------- songs ----------------
// Traditional carols (all public domain, 1800s or older).
const CAROLS = [
  { name: 'Jingle Bells', bpm: 168, beats: 4, bells: true,
    mel: `B4 B4 B4:2 B4 B4 B4:2 B4 D5 G4:1.5 A4:.5 B4:4 C5 C5 C5:1.5 C5:.5 C5 B4 B4 B4:.5 B4:.5 B4 A4 A4 B4 A4:2 D5:2
          B4 B4 B4:2 B4 B4 B4:2 B4 D5 G4:1.5 A4:.5 B4:4 C5 C5 C5:1.5 C5:.5 C5 B4 B4 B4:.5 B4:.5 D5 D5 C5 A4 G4:4`,
    ch: 'G G G G C G D D G G G G C G D G' },
  { name: 'Deck the Halls', bpm: 132, beats: 4, bells: true,
    mel: `D5:1.5 C5:.5 B4 A4 G4 A4 B4 G4 A4:.5 B4:.5 C5:.5 A4:.5 B4:1.5 A4:.5 G4 F#4 G4:2
          D5:1.5 C5:.5 B4 A4 G4 A4 B4 G4 A4:.5 B4:.5 C5:.5 A4:.5 B4:1.5 A4:.5 G4 F#4 G4:2
          A4:1.5 B4:.5 C5 A4 B4:1.5 C5:.5 D5 A4 B4:.5 C#5:.5 D5 E5:.5 F#5:.5 G5 F#5 E5 D5:2
          D5:1.5 C5:.5 B4 A4 G4 A4 B4 G4 E5:.5 E5:.5 E5:.5 E5:.5 D5:1.5 C5:.5 B4 A4 G4:2`,
    ch: 'G G D,G D,G G G D,G D,G D G A,D D G G C,D D,G' },
  { name: 'We Wish You a Merry Christmas', bpm: 150, beats: 3, bells: true,
    mel: `G4 G4:.5 A4:.5 G4:.5 F#4:.5 E4 E4 E4 A4 A4:.5 B4:.5 A4:.5 G4:.5 F#4 D4 D4
          B4 B4:.5 C5:.5 B4:.5 A4:.5 G4 E4 D4:.5 D4:.5 E4 A4 F#4 G4:2 D4`,
    ch: 'G C D D Em C Am,D G' },
  { name: 'O Christmas Tree', bpm: 96, beats: 3, bells: false,
    mel: `R:2 D4 G4:.75 G4:.25 G4:1.5 A4:.5 B4:.75 B4:.25 B4:1.5 B4:.5 A4:.5 B4:.5 C5 F#4 A4 G4 D4
          G4:.75 G4:.25 G4:1.5 A4:.5 B4:.75 B4:.25 B4:1.5 B4:.5 A4:.5 B4:.5 C5 F#4 A4 G4:2`,
    ch: 'G G Em D G G Em D G' },
  { name: 'Joy to the World', bpm: 112, beats: 4, bells: false,
    mel: `D5:1 C#5:.75 B4:.25 A4:1.5 G4:.5 F#4 E4 D4:1.5 A4:.5 B4:1.5 B4:.5 C#5:1.5 C#5:.5 D5:3.5 D5:.5
          D5:.5 C#5:.5 B4:.5 A4:.5 A4:.75 G4:.25 F#4:.5 D5:.5 D5:.5 C#5:.5 B4:.5 A4:.5 A4:.75 G4:.25 F#4:.5 F#4:.5
          F#4:.5 F#4:.5 F#4:.5 F#4:.5 F#4:.25 G4:.25 A4:1.5 G4:.5 F#4:.5 E4:.5 E4:.5 E4:.25 F#4:.25 G4:1.5
          F#4:.5 E4:.5 D4:.5 D5 B4:.5 A4:.75 G4:.25 F#4 E4 D4:2`,
    ch: 'D D G,A D D D D A7 D,G D' },
];

// Original background tunes, made up fresh each time from friendly chord patterns.
const PROGS = [['C', 'Am', 'F', 'G'], ['F', 'G', 'Em', 'Am'], ['C', 'G', 'Am', 'F'], ['Dm', 'G', 'C', 'Am'], ['F', 'C', 'Dm', 'G'], ['Am', 'F', 'C', 'G']];
const COZY_NAMES = ['Fireside Shuffle', 'Snowy Window', 'Cocoa Break', 'Blanket Fort', 'Lazy Sunday', 'Porch Light', 'Slow Snowfall', 'Warm Socks'];
const PARTY_NAMES = ['Game Night Groove', 'Dice Roll Disco', 'Bonus Round', 'Lightning Round', 'High Score', 'Wild Card', 'Victory Lap', 'Shuffle Up'];
const SHIFT = { C: 0, D: 2, F: 5, G: 7, A: 9 };
function makeTune(kind) {
  const keys = Object.keys(SHIFT), key = keys[Math.floor(Math.random() * keys.length)];
  const prog = PROGS[Math.floor(Math.random() * PROGS.length)];
  const t = SHIFT[key], NOTE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const move = (c) => { const m = /^([A-G])(m?)$/.exec(c); return NOTE[(NAMES[m[1]] + t) % 12].replace('Eb', 'D#').replace('Ab', 'G#').replace('Bb', 'A#') + m[2]; };
  const chords = prog.map(move);
  const scale = [0, 2, 4, 7, 9].map((x) => x + t); // major pentatonic: always sounds nice
  const rhythms = kind === 'party'
    ? [[.5, .5, 1, .5, .5, 1], [1, .5, .5, 1, 1], [.5, .5, .5, .5, 2], [1.5, .5, 1, 1]]
    : [[2, 1, 1], [1, 1, 2], [3, 1], [1.5, .5, 2], [4]];
  const phrase = () => {
    const out = []; let deg = 2 + Math.floor(Math.random() * 3);
    for (let b = 0; b < 4; b++) {
      const r = rhythms[Math.floor(Math.random() * rhythms.length)];
      r.forEach((d, i) => {
        if (kind === 'cozy' && Math.random() < 0.12 && i) { out.push([null, d]); return; }
        deg = Math.max(0, Math.min(9, deg + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]));
        out.push([60 + scale[deg % 5] + 12 * Math.floor(deg / 5) - (t > 4 ? 12 : 0), d]);
      });
    }
    return out;
  };
  const a = phrase(), b = phrase();
  const names = kind === 'party' ? PARTY_NAMES : COZY_NAMES;
  return {
    name: names[Math.floor(Math.random() * names.length)], bpm: kind === 'party' ? 124 : 76, beats: 4,
    bells: false, drums: kind === 'party', notes: [...a, ...b, ...a, ...b], bars: [...chords, ...chords, ...chords, ...chords].map((c) => [c]),
  };
}
function prepCarol(c) {
  return { ...c, notes: parse(c.mel), bars: c.ch.trim().split(/\s+/).map((b) => b.split(',')) };
}

// ---------------- the little synthesizer ----------------
function setup() {
  if (ac) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ac = new AC();
  master = ac.createGain(); master.gain.value = 0;
  const comp = ac.createDynamicsCompressor();
  master.connect(comp); comp.connect(ac.destination);
  bus = master;
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
function tone(freq, t, dur, { type = 'triangle', vol = 0.2, attack = 0.01, release = 0.3, sustain = false } = {}) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  if (sustain) { g.gain.setValueAtTime(vol, t + Math.max(attack, dur - release)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release); }
  else g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, 0.15) + release);
  o.connect(g); g.connect(bus);
  o.start(t); o.stop(t + dur + release + 0.05);
}
function noise(t, { vol = 0.05, freq = 8000, q = 1, len = 0.06 } = {}) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + len + 0.02);
}

// ---------------- playing ----------------
function nextSong() {
  const st = pref.station;
  if (isFile(st)) {
    const list = st === 'songs' ? FREE : mine;
    if (!list.length) { song = { station: st, file: true, idx: -1 }; nowPlaying = ''; if (player) player.pause(); window.dispatchEvent(new Event('rtt-music')); return; }
    let i; do { i = Math.floor(Math.random() * list.length); } while (list.length > 1 && i === song?.idx && song?.station === st);
    const tr = list[i];
    if (!filePlayer()) return;
    if (lastUrl) { URL.revokeObjectURL(lastUrl); lastUrl = ''; }
    player.src = st === 'songs' ? 'music/' + tr.f : (lastUrl = URL.createObjectURL(tr.blob));
    trackGain.gain.value = tr.g || 1;
    song = { station: st, file: true, idx: i };
    nowPlaying = tr.name;
    if (active) player.play().catch(() => {});
    window.dispatchEvent(new Event('rtt-music'));
    return;
  }
  if (st === 'carols') {
    let i; do { i = Math.floor(Math.random() * CAROLS.length); } while (CAROLS.length > 1 && i === songIdx);
    songIdx = i; song = prepCarol(CAROLS[i]);
  } else song = makeTune(st);
  song.station = st; song.idx = 0; song.left = 0; plays = 0; bar = 0; step = 0;
  nowPlaying = song.name;
  window.dispatchEvent(new Event('rtt-music'));
}

// Walk through the song beat by beat, scheduling sounds a little ahead of time so it never stutters.
function schedule() {
  if (!ac || !song || song.file) return;
  // If this device fell behind (busy or slow screen), skip the missed notes instead of trying to catch up.
  if (nextT < ac.currentTime - 0.3) nextT = ac.currentTime + 0.05;
  let guard = 0;
  while (nextT < ac.currentTime + 0.25 && guard++ < 64) {
    const beat = 60 / song.bpm;
    // melody
    if (song.left <= 0.0001) {
      if (song.idx >= song.notes.length) { // song finished: play it twice, then move on
        plays++; song.idx = 0; bar = 0; step = 0;
        if (plays >= 2 || song.station !== pref.station) { nextSong(); nextT += beat; continue; }
      }
      const [m, d] = song.notes[song.idx++];
      if (m !== null) {
        const len = d * beat;
        const cozy = song.station === 'cozy';
        tone(hz(m), nextT, len * 0.9, { type: 'triangle', vol: cozy ? 0.14 : 0.17, release: cozy ? 0.5 : 0.25 });
        tone(hz(m + 12), nextT, len * 0.5, { type: 'sine', vol: cozy ? 0.03 : 0.05, release: 0.6 }); // a bit of music-box shimmer
      }
      song.left = d;
    }
    // chords and bass, on each beat
    const B = song.beats, barChords = song.bars[bar % song.bars.length] || ['C'];
    const slot = Math.min(barChords.length - 1, Math.floor(step / (B / barChords.length)));
    const c = chordNotes(barChords[slot]);
    const onChordStart = step === Math.round(slot * B / barChords.length) && Math.abs(step % 1) < 0.001;
    if (Math.abs(step % 1) < 0.001) {
      const s = Math.round(step);
      if (onChordStart) {
        const span = (B / barChords.length) * beat;
        c.iv.slice(0, 3).forEach((iv) => tone(hz(48 + ((c.root + iv) % 12) + 12), nextT, span, { type: 'sine', vol: 0.035, attack: 0.08, release: 0.3, sustain: true }));
      }
      if (s === 0 || (B === 4 && s === 2))
        tone(hz(36 + c.root + (s === 2 ? 7 : 0)), nextT, beat * 0.9, { type: 'sine', vol: 0.16, release: 0.15 });
      if (song.station === 'cozy' && s % 2 === 1) tone(hz(60 + ((c.root + c.iv[1 + (s % 2)]) % 12)), nextT, beat * 0.5, { type: 'sine', vol: 0.025, release: 0.4 });
      if (song.drums) {
        if (s % 2 === 0) tone(55, nextT, 0.12, { type: 'sine', vol: 0.25, release: 0.08 }); // kick
        else noise(nextT, { vol: 0.08, freq: 1800, q: 0.7, len: 0.12 }); // snare-ish
      }
    }
    const eighth = Math.abs(step % 0.5) < 0.001;
    if (song.bells && eighth) noise(nextT, { vol: Math.abs(step % 1) < 0.001 ? 0.035 : 0.02, freq: 9000, q: 3, len: 0.07 }); // sleigh bells
    if (song.drums && eighth) noise(nextT, { vol: 0.02, freq: 10000, q: 1, len: 0.03 }); // hi-hat
    // advance a quarter of a beat at a time
    nextT += beat / 4; song.left -= 0.25; step += 0.25;
    if (step >= B) { step = 0; bar++; }
  }
}

function level() {
  const v = (VOLS.find((x) => x[0] === pref.vol) || VOLS[1])[2];
  return where.inGame && pref.duck ? v * 0.55 : v;
}
// Real songs play through an <audio> player hooked into the same volume control as the tunes.
function filePlayer() {
  if (player) return true;
  if (!setup()) return false;
  player = new Audio();
  player.preload = 'auto';
  trackGain = ac.createGain();
  try { ac.createMediaElementSource(player).connect(trackGain); trackGain.connect(master); } catch (e) { console.warn('music player', e); }
  player.addEventListener('ended', () => nextSong());
  player.addEventListener('playing', () => { fails = 0; });
  player.addEventListener('error', () => { if (active && isFile(pref.station) && ++fails < 4) setTimeout(nextSong, 600); });
  return true;
}
function start() {
  if (!setup()) return;
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  active = true;
  if (isFile(pref.station)) {
    if (timer) { clearInterval(timer); timer = null; }
    if (!song || song.station !== pref.station) nextSong();
    else if (player && player.src && player.paused) player.play().catch(() => {});
  } else {
    if (player && !player.paused) player.pause();
    if (!song || song.station !== pref.station) nextSong();
    if (!timer) { nextT = ac.currentTime + 0.1; timer = setInterval(schedule, 60); }
  }
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.setTargetAtTime(level() * (isFile(pref.station) ? 1.8 : 1), ac.currentTime, 0.4);
}
function stop() {
  if (!ac || !active) return;
  active = false;
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.setTargetAtTime(0, ac.currentTime, 0.25);
  const t = timer; timer = null;
  setTimeout(() => { if (active) return; clearInterval(t); if (player) player.pause(); if (ac.state === 'running') ac.suspend().catch(() => {}); }, 900);
}
function sync() { if (wanted() && document.visibilityState === 'visible') start(); else stop(); }

// Called by the app on every redraw: where are we, and is this the TV?
export function musicWhere(w) {
  const changed = w.inRoom !== where.inRoom || w.inGame !== where.inGame || w.tv !== where.tv;
  where = w;
  if (changed) sync();
}
// Browsers only allow sound after someone taps or clicks, so the app calls this on every tap.
export function musicTap() { if (wanted() && (!ac || ac.state !== 'running' || !active)) start(); }
document.addEventListener('visibilitychange', sync);

export const musicButton = () => where.inRoom ? `<button class="lookbtn" data-music="open" aria-label="Music">${wanted() ? '🎵' : '🔇'}</button>` : '';

export function musicPanel() {
  if (!open) return '';
  const on = wanted();
  return `<div class="lookwrap"><div class="card lookpanel">
    <button class="small ghost lookx" data-music="close" aria-label="Close">✕ Close</button>
    <h3>Music</h3>
    <div class="lookopts">
      <button class="lookopt ${on ? 'sel' : ''}" data-music="on" data-v="1"><span>🎵</span>On</button>
      <button class="lookopt ${!on ? 'sel' : ''}" data-music="on" data-v="0"><span>🔇</span>Off</button>
    </div>
    ${on && nowPlaying ? `<p class="center">Now playing: <b>${nowPlaying}</b> <button class="small ghost" data-music="skip">⏭ Next song</button></p>` : ''}
    <h3>Station</h3>
    <div class="lookopts">${STATIONS.map(([id, icon, label]) => `<button class="lookopt ${pref.station === id ? 'sel' : ''}" data-music="station" data-v="${id}"><span>${icon}</span>${label}</button>`).join('')}</div>
    ${pref.station === 'songs' ? '<p class="muted">🎶 Real songs: music by Tanner Helland, free under a Creative Commons Attribution license (github.com/tannerhelland/free-music).</p>' : ''}
    ${pref.station === 'mine' ? `<div class="card" style="margin-top:8px"><p>💾 <b>My songs</b> plays music files from <b>this device</b> (your laptop or tablet). They stay on this device and are never uploaded.</p>
      <p>${mine.length ? `<b>${mine.length}</b> song${mine.length === 1 ? '' : 's'} picked.` : 'No songs picked yet.'}</p>
      <label class="btn primary musicpick">➕ Pick songs…<input id="music-files" type="file" accept="audio/*" multiple hidden></label>
      ${mine.length ? '<button class="small ghost" data-music="clearmine" data-confirm="Tap again to remove your songs from this device">Remove my songs</button>' : ''}</div>` : ''}
    <h3>Volume</h3>
    <div class="lookopts">${VOLS.map(([id, label]) => `<button class="lookopt ${pref.vol === id ? 'sel' : ''}" data-music="vol" data-v="${id}">${label}</button>`).join('')}</div>
    <div class="lookopts" style="margin-top:8px"><button class="lookopt ${pref.duck ? 'sel' : ''}" data-music="duck">${pref.duck ? '✅' : '⬜'} Quieter during games</button></div>
    <p class="muted">This only changes this device. Music plays on the TV screen unless you turn it on here.</p>
    <button class="big primary" data-music="close">Done</button>
  </div></div>`;
}

// Returns true if the click was a music button (and handled it).
export function handleMusic(btn) {
  const k = btn.dataset.music;
  if (!k) return false;
  if (k === 'open') open = true;
  else if (k === 'close') open = false;
  else if (k === 'on') { pref.on = btn.dataset.v === '1'; save(); sync(); }
  else if (k === 'station') { pref.station = btn.dataset.v; save(); if (wanted()) { nextSong(); start(); } }
  else if (k === 'vol') { pref.vol = btn.dataset.v; save(); if (active) start(); }
  else if (k === 'duck') { pref.duck = !pref.duck; save(); if (active) start(); }
  else if (k === 'clearmine') { mine = []; idb('clear'); if (pref.station === 'mine') nextSong(); }
  else if (k === 'skip') { nextSong(); }
  return true;
}

// ---------------- "My songs": files picked on this device, saved in this browser (IndexedDB) ----------------
function idb(op, items) {
  return new Promise((res) => {
    try {
      const rq = indexedDB.open('rtt-music', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('songs', { autoIncrement: true });
      rq.onerror = () => res([]);
      rq.onsuccess = () => {
        const db = rq.result, tx = db.transaction('songs', op === 'all' ? 'readonly' : 'readwrite'), os = tx.objectStore('songs');
        if (op === 'all') { const g = os.getAll(); g.onsuccess = () => res(g.result || []); g.onerror = () => res([]); return; }
        if (op === 'clear') os.clear();
        if (op === 'add') items.forEach((x) => os.add(x));
        tx.oncomplete = () => res(true); tx.onerror = () => res(false);
      };
    } catch { res([]); }
  });
}
idb('all').then((list) => { if (Array.isArray(list) && list.length) { mine = list; window.dispatchEvent(new Event('rtt-music')); } });
document.addEventListener('change', (e) => {
  if (e.target?.id !== 'music-files') return;
  const files = [...e.target.files].filter((f) => f.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(f.name));
  if (!files.length) return;
  const items = files.map((f) => ({ name: f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '), blob: f }));
  mine = [...mine, ...items];
  idb('add', items);
  pref.station = 'mine'; pref.on = true; save();
  start(); nextSong();
  window.dispatchEvent(new Event('rtt-music'));
});
