import { esc, act, who, pick, scoreList } from '../util.js';
import { WORDS } from '../data/words.js';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const PARTS = 10; // gallows (4) + person (6)

function cleanWord(v) { return String(v || '').toUpperCase().replace(/[^A-Z ]/g, '').replace(/\s+/g, ' ').trim(); }
const lettersOf = (w) => [...new Set(w.replace(/ /g, ''))];

function eligible(ctx, s) { return ctx.players.map((p) => p.id).filter((id) => id !== s.setter); }
function advance(ctx, s) {
  const list = eligible(ctx, s);
  if (!list.length) return;
  const i = list.indexOf(s.turn);
  s.turn = list[(i + 1) % list.length];
}

function newRound(ctx, s) {
  const ids = ctx.players.map((p) => p.id);
  s.guessed = []; s.wrong = 0; s.msg = null; s.result = null; s.solver = null;
  if (s.source === 'players' && ids.length >= 2) {
    s.setter = ids[s.round % ids.length];
    s.phase = 'setting'; s.word = null; s.hint = null;
  } else {
    autoWord(s);
  }
  const g = eligible(ctx, s);
  s.turn = g.length ? g[s.round % g.length] : null;
  return s;
}
function autoWord(s) {
  const cats = s.cat && WORDS[s.cat] ? [s.cat] : Object.keys(WORDS);
  const cat = pick(cats);
  s.used = s.used || [];
  let w, tries = 0;
  do { w = pick(WORDS[cat]); tries++; } while (s.used.includes(w) && tries < 30);
  s.used.push(w);
  s.setter = null; s.word = w; s.hint = cat; s.phase = 'guessing';
}

// Firebase drops empty arrays, so restore them after every read.
function norm(s) { s.guessed = s.guessed || []; s.used = s.used || []; s.wrong = s.wrong || 0; return s; }

function finish(s, result, solver) {
  s.phase = 'reveal'; s.result = result; s.solver = solver || null;
}

export default {
  id: 'hangman',
  name: 'Hangman',
  emoji: '🔤',
  blurb: 'Take turns guessing letters before the drawing is finished.',
  minPlayers: 1,
  setup: [
    { key: 'source', label: 'Who picks the words?', default: 'auto', options: [['auto', 'The app picks'], ['players', 'Players take turns picking']] },
    { key: 'cat', label: 'Category (when the app picks)', default: 'mix', options: [['mix', 'Mix of everything'], ...Object.keys(WORDS).map((k) => [k, k])] },
    { key: 'lives', label: 'Wrong guesses allowed', default: '8', options: [['6', '6 (harder)'], ['8', '8'], ['10', '10 (easier)']] },
    { key: 'rounds', label: 'Rounds', default: '5', options: [['3', '3'], ['5', '5'], ['8', '8']] },
  ],

  init(ctx, st) {
    const s = { round: 0, rounds: +st.rounds || 5, lives: +st.lives || 8, source: st.source || 'auto', cat: st.cat === 'mix' ? null : st.cat };
    return newRound(ctx, s);
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'setWord' && s.phase === 'setting' && from === s.setter) {
      const w = cleanWord(a.value);
      if (w.replace(/ /g, '').length < 3) return null;
      s.word = w.slice(0, 30); s.hint = String(a.hint || '').slice(0, 30) || 'Mystery word'; s.phase = 'guessing';
      return { state: s };
    }
    if (a.type === 'guess' && s.phase === 'guessing' && from === s.turn) {
      const l = String(a.l || '').toUpperCase();
      if (!LETTERS.includes(l) || s.guessed.includes(l)) return null;
      s.guessed.push(l);
      const scores = {};
      const count = [...s.word].filter((c) => c === l).length;
      if (count) {
        scores[from] = 10 * count;
        s.msg = { pid: from, text: `found ${count} ${l}${count > 1 ? "'s" : ''}! +${10 * count}`, good: true };
        if (lettersOf(s.word).every((c) => s.guessed.includes(c))) {
          scores[from] += 30; finish(s, 'solved', from);
          return { state: s, scores };
        }
      } else {
        s.wrong++;
        s.msg = { pid: from, text: `guessed ${l}. No ${l}!`, good: false };
        if (s.wrong >= s.lives) { finish(s, 'lost'); if (s.setter) scores[s.setter] = 30; return { state: s, scores }; }
      }
      advance(ctx, s);
      return { state: s, scores };
    }
    if (a.type === 'solve' && s.phase === 'guessing' && from === s.turn) {
      const g = cleanWord(a.value);
      if (!g) return null;
      if (g.replace(/ /g, '') === s.word.replace(/ /g, '')) {
        const hidden = [...s.word].filter((c) => c !== ' ' && !s.guessed.includes(c)).length;
        const pts = 30 + 10 * hidden;
        finish(s, 'solved', from);
        return { state: s, scores: { [from]: pts } };
      }
      s.wrong++;
      s.msg = { pid: from, text: `tried to solve with "${g}". Nope!`, good: false };
      if (s.wrong >= s.lives) { finish(s, 'lost'); return { state: s, scores: s.setter ? { [s.setter]: 30 } : {} }; }
      advance(ctx, s);
      return { state: s };
    }
    if (a.type === 'skip' && s.phase === 'guessing' && ctx.isControl(from)) { advance(ctx, s); return { state: s }; }
    if (a.type === 'next' && s.phase === 'reveal' && ctx.isControl(from)) {
      s.round++;
      if (s.round >= s.rounds) { s.phase = 'over'; return { state: s }; }
      return { state: newRound(ctx, s) };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'guessing' && s.turn && !ctx.isOnline(s.turn)) { advance(ctx, s); return { state: s }; }
    if (s.phase === 'guessing' && !s.turn) { const g = eligible(ctx, s); if (g.length) { s.turn = g[0]; return { state: s }; } }
    if (s.phase === 'setting' && !ctx.isOnline(s.setter)) { autoWord(s); const g = eligible(ctx, s); s.turn = g[0] || null; return { state: s }; }
    return null;
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const head = `<div class="roundinfo">Round ${Math.min(s.round + 1, s.rounds)} of ${s.rounds}</div>`;
    if (s.phase === 'over') {
      return head + `<h2 class="center">That's the game! 🎉</h2>` + scoreList(v.allPlayers, v.points, 'Hangman scores') +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '');
    }
    if (s.phase === 'setting') {
      if (me === s.setter) {
        return head + `<div class="card" data-enter=".go">
          <h2>Your turn to pick a word</h2><p class="muted">Keep your screen hidden! Letters and spaces only.</p>
          <label>Secret word or phrase<input id="hm-word-${s.round}" type="password" autocomplete="off" maxlength="30" placeholder="e.g. WALLEYE"></label>
          <label>Hint (category)<input id="hm-hint-${s.round}" autocomplete="off" maxlength="30" placeholder="e.g. Fish"></label>
          <button class="big primary go" data-act="setWord" data-input="hm-word-${s.round}" data-fields='{"hint":"hm-hint-${s.round}"}'>Lock it in</button></div>`;
      }
      return head + `<div class="card center"><p class="wait">🤫 ${who(player(s.setter))} is choosing a secret word…</p></div>`;
    }
    const longest = Math.max(...s.word.split(' ').map((w) => w.length));
    const size = longest > 10 ? 'xs' : longest > 7 ? 'sm' : '';
    const shown = s.word.split(' ').map((w) => `<span class="wgrp">${[...w].map((c) => `<span class="slot">${s.phase === 'reveal' || s.guessed.includes(c) ? c : ''}</span>`).join('')}</span>`).join('');
    const wrongLetters = s.guessed.filter((l) => !s.word.includes(l));
    const start = PARTS - s.lives;
    const drawn = start + s.wrong;
    const board = `<div class="hm-board">
      <div class="hint">${esc(s.hint)}${s.setter ? ` <small>(word by ${who(player(s.setter))})</small>` : ''}</div>
      <div class="hm-row">${drawing(drawn)}<div class="hm-side">
        <div class="lives">${'❤️'.repeat(Math.max(0, s.lives - s.wrong))}${'🤍'.repeat(Math.min(s.lives, s.wrong))}</div>
        <div class="hm-wrong">${wrongLetters.length ? 'Missed: ' + wrongLetters.join(' ') : ''}</div></div></div>
      <div class="word ${size}">${shown}</div>
      ${s.msg && s.phase === 'guessing' ? `<div class="msg ${s.msg.good ? 'good' : 'bad'}">${who(player(s.msg.pid))} ${esc(s.msg.text)}</div>` : ''}
    </div>`;
    if (s.phase === 'reveal') {
      const res = s.result === 'solved'
        ? `<div class="result good">🎉 ${who(player(s.solver))} solved it!</div>`
        : `<div class="result bad">The word was <b>${esc(s.word)}</b>${s.setter ? `. ${who(player(s.setter))} stumped everyone! +30` : ''}</div>`;
      return head + board + res + (control ? `<button class="big primary" ${act('next')}>${s.round + 1 >= s.rounds ? 'See final scores' : 'Next round'}</button>` : `<p class="muted center">Waiting for the next round…</p>`);
    }
    const myTurn = me && me === s.turn;
    let controls = '';
    if (me === s.setter) controls = `<p class="center muted">You picked this word. Sit back and enjoy! 😈</p>`;
    else if (me) {
      controls = `<div class="turn ${myTurn ? 'mine' : ''}">${myTurn ? "👉 It's your turn!" : `Waiting for ${who(player(s.turn))}`}</div>
        <div class="keys">${LETTERS.map((l) => `<button class="key ${s.guessed.includes(l) ? (s.word.includes(l) ? 'hit' : 'miss') : ''}" ${act('guess', { l })} ${!myTurn || s.guessed.includes(l) ? 'disabled' : ''}>${l}</button>`).join('')}</div>
        ${myTurn ? `<div class="solve" data-enter=".go"><input id="hm-solve-${s.round}-${s.guessed.length}" autocomplete="off" placeholder="Know it? Type the whole answer"><button class="go" data-act="solve" data-input="hm-solve-${s.round}-${s.guessed.length}">Solve</button></div>` : ''}`;
    } else {
      controls = `<div class="turn big">${s.turn ? `${who(player(s.turn))}'s turn` : ''}</div>`;
    }
    const skip = control && s.turn && s.turn !== me ? `<button class="small ghost" ${act('skip')}>Skip ${esc(player(s.turn)?.name || '')}'s turn</button>` : '';
    return head + board + controls + skip;
  },
};

function drawing(n) {
  const p = [
    '<line x1="10" y1="140" x2="90" y2="140"/>',
    '<line x1="30" y1="140" x2="30" y2="10"/>',
    '<line x1="30" y1="10" x2="90" y2="10"/>',
    '<line x1="90" y1="10" x2="90" y2="28"/>',
    '<circle cx="90" cy="40" r="12"/>',
    '<line x1="90" y1="52" x2="90" y2="95"/>',
    '<line x1="90" y1="62" x2="72" y2="80"/>',
    '<line x1="90" y1="62" x2="108" y2="80"/>',
    '<line x1="90" y1="95" x2="76" y2="122"/>',
    '<line x1="90" y1="95" x2="104" y2="122"/>',
  ];
  return `<svg class="hm-svg" viewBox="0 0 120 150">${p.slice(0, Math.min(PARTS, n)).join('')}</svg>`;
}
