// Background music, made right in the browser (no music files to download, nothing copyrighted).
// It plays on the shared TV screen by default; phones stay quiet unless someone turns it on with the 🎵 button.
// Choices are remembered per device, like the 🎨 colors.
const KEY = 'rtt-music';
const STATIONS = [['carols', '🎄', 'Christmas carols'], ['cozy', '☕', 'Cozy'], ['party', '🎉', 'Party']];
const VOLS = [['low', 'Low', 0.18], ['med', 'Medium', 0.32], ['high', 'High', 0.5]];
let pref = load();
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
  if (!ac || !song) return;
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
function start() {
  if (!setup()) return;
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  if (!song || song.station !== pref.station) nextSong();
  if (!timer) { nextT = ac.currentTime + 0.1; timer = setInterval(schedule, 60); }
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.setTargetAtTime(level(), ac.currentTime, 0.4);
}
function stop() {
  if (!ac || !timer) return;
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.setTargetAtTime(0, ac.currentTime, 0.25);
  const t = timer; timer = null;
  setTimeout(() => { clearInterval(t); if (!timer && ac.state === 'running') ac.suspend().catch(() => {}); }, 900);
}
function sync() { if (wanted() && document.visibilityState === 'visible') start(); else stop(); }

// Called by the app on every redraw: where are we, and is this the TV?
export function musicWhere(w) {
  const changed = w.inRoom !== where.inRoom || w.inGame !== where.inGame || w.tv !== where.tv;
  where = w;
  if (changed) sync();
}
// Browsers only allow sound after someone taps or clicks, so the app calls this on every tap.
export function musicTap() { if (wanted() && (!ac || ac.state !== 'running' || !timer)) start(); }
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
  else if (k === 'vol') { pref.vol = btn.dataset.v; save(); if (timer) start(); }
  else if (k === 'duck') { pref.duck = !pref.duck; save(); if (timer) start(); }
  else if (k === 'skip') { nextSong(); }
  return true;
}
