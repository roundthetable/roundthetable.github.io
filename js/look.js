// Color profile + text size, chosen per device with the 🎨 button and remembered on that device.
const KEY = 'rtt-look';
const THEMES = [['dark', '🌙', 'Dark'], ['sunny', '☀️', 'Sunny'], ['fireside', '🔥', 'Fireside']];
const SIZES = [['normal', 'Normal'], ['large', 'Large']];
let look = load();
let open = false;

function load() {
  try { return { theme: 'dark', size: 'normal', ...JSON.parse(localStorage.getItem(KEY)) }; }
  catch { return { theme: 'dark', size: 'normal' }; }
}

export function applyLook() {
  const h = document.documentElement;
  h.dataset.theme = look.theme;
  h.style.setProperty('--scale', look.size === 'large' ? '1.2' : '1');
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = getComputedStyle(h).getPropertyValue('--bg').trim() || '#1b2340';
}

export const lookButton = () => `<button class="lookbtn" data-look="open" aria-label="Colors and text size">🎨</button>`;

export function lookPanel() {
  if (!open) return '';
  return `<div class="lookwrap"><div class="card lookpanel">
    <button class="small ghost lookx" data-look="close" aria-label="Close">✕ Close</button>
    <h3>Color profile</h3>
    <div class="lookopts">${THEMES.map(([id, icon, label]) => `<button class="lookopt t-${id} ${look.theme === id ? 'sel' : ''}" data-look="theme" data-v="${id}"><span>${icon}</span>${label}</button>`).join('')}</div>
    <h3>Text size</h3>
    <div class="lookopts">${SIZES.map(([id, label]) => `<button class="lookopt ${look.size === id ? 'sel' : ''}" data-look="size" data-v="${id}"><span class="${id === 'large' ? 'bigA' : ''}">A</span>${label}</button>`).join('')}</div>
    <p class="muted">This only changes this device.</p>
    <button class="big primary" data-look="close">Done</button>
  </div></div>`;
}

// Returns true if the click was a look button (and handled it).
export function handleLook(btn) {
  const k = btn.dataset.look;
  if (!k) return false;
  if (k === 'open') open = true;
  else if (k === 'close') open = false;
  else {
    look[k] = btn.dataset.v;
    try { localStorage.setItem(KEY, JSON.stringify(look)); } catch {}
    applyLook();
  }
  return true;
}

applyLook();
