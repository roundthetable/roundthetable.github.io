// One picture per die face (white die + black dots together).
// TV browsers that force dark mode treat a picture as one piece: they either leave it alone
// or flip the whole thing (black die, white dots). Either way the dots stay readable,
// unlike a CSS background + separate dots, which got darkened by different amounts.
const GRID = { 1: [25, 25], 2: [50, 25], 3: [75, 25], 4: [25, 50], 5: [50, 50], 6: [75, 50], 7: [25, 75], 8: [50, 75], 9: [75, 75] };
const PIPS = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const cache = {};
export function faceUrl(v) {
  if (cache[v]) return cache[v];
  const dots = (PIPS[v] || []).map((k) => `<circle cx="${GRID[k][0]}" cy="${GRID[k][1]}" r="9.5" fill="#111"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#ece6d6"/></linearGradient></defs><rect x="0" y="0" width="100" height="100" rx="16" fill="url(#g)"/>${dots}</svg>`;
  return (cache[v] = `url('data:image/svg+xml,${encodeURIComponent(svg)}')`);
}
