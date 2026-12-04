export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const pick = (a) => a[Math.floor(Math.random() * a.length)];

// Attribute value for a button that sends an action, e.g. act('guess', {l:'A'})
export const act = (type, args) => `data-act="${esc(type)}"` + (args ? ` data-args="${esc(JSON.stringify(args))}"` : '');

export function who(p) {
  if (!p) return '<span class="who">Someone</span>';
  return `<span class="who"><span class="av">${esc(p.avatar)}</span> ${esc(p.name)}</span>`;
}

// Ranked list from a {pid: points} map
export function scoreList(players, points, title = 'Scores') {
  const rows = players
    .map((p) => ({ p, pts: (points && points[p.id]) || 0 }))
    .sort((a, b) => b.pts - a.pts);
  let rank = 0, prev = null;
  const medals = ['🥇', '🥈', '🥉'];
  return `<div class="card scores"><h3>${esc(title)}</h3><ol>` +
    rows.map((r, i) => {
      if (r.pts !== prev) { rank = i; prev = r.pts; }
      return `<li><span class="rank">${medals[rank] || rank + 1}</span>${who(r.p)}<b>${r.pts}</b></li>`;
    }).join('') + '</ol></div>';
}

// Next eligible player after `current` in list order (wraps around)
export function nextIn(list, current) {
  if (!list.length) return null;
  const i = list.indexOf(current);
  return list[(i + 1) % list.length];
}
