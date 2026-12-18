// Dice faces drawn as ONE picture (white die + black dots together).
// TV browsers that force dark mode (e.g. TV Bro on Google TV) darken CSS colors but treat a
// picture as one piece: they either leave it alone or flip the whole thing (black die, white
// dots). Either way the dots stay readable. Works for every game that uses .die buttons:
// it watches the page and paints each die from its dots, including while dice tumble.
const GRID = { 1: [25, 25], 2: [50, 25], 3: [75, 25], 4: [25, 50], 5: [50, 50], 6: [75, 50], 7: [25, 75], 8: [50, 75], 9: [75, 75] };
const cache = {};
function faceUrl(key) {
  if (cache[key] !== undefined) return cache[key];
  const red = key.startsWith('r:'); // Spicy Farkle: this face has red dots
  const dot = red ? '#e01b1b' : '#111';
  const dots = key.replace('r:', '').split(',').filter(Boolean).map((k) => `<circle cx="${GRID[k][0]}" cy="${GRID[k][1]}" r="9.5" fill="${dot}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#ece6d6"/></linearGradient></defs><rect x="0" y="0" width="100" height="100" rx="16" fill="url(#g)"/>${dots}</svg>`;
  return (cache[key] = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
}
function paint(die) {
  const pips = die.querySelectorAll(':scope > i');
  if (pips.length !== 9) return;
  const key = (die.classList.contains('spicy') ? 'r:' : '') + [...pips].map((p, k) => (p.classList.contains('on') ? k + 1 : '')).filter(Boolean).join(',');
  if (die.dataset.face === key) return;
  die.dataset.face = key;
  die.style.backgroundImage = faceUrl(key);
}
const style = document.createElement('style');
style.textContent = '.die{background-color:transparent!important;background-position:center!important;background-size:100% 100%!important;background-repeat:no-repeat!important}.die>i{display:none!important}';
document.head.appendChild(style);
let queued = false;
function scan() { queued = false; document.querySelectorAll('.die').forEach(paint); }
new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan); } })
  .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
scan();
