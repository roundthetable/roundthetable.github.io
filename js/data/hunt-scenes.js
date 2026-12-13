// Scavenger Hunt scenes for Round the Table.
// Each scene is a drawn background (SVG, 1200 x 900) plus a list of things that get scattered on it.
// Every game picks some of the items to find and uses the rest as clutter, so no two games look alike.
// To add a scene: copy one below, give it a new background and at least 40 items (emoji + name).
// Stick to emoji from 2018 or earlier so older TVs and phones can show them.

const W = 1200;

// ---- little drawing helpers
const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
function planks(y0, y1, h, c1, c2, line) {
  let s = '';
  for (let y = y0, i = 0; y < y1; y += h, i++) s += rect(0, y, W, Math.min(h, y1 - y), i % 2 ? c1 : c2) + `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="${line}" stroke-width="2"/>`;
  return s;
}
const pine = (x, base, h, c) => `<path d="M${x} ${base - h} L${x - h * 0.33} ${base} L${x + h * 0.33} ${base}Z" fill="${c}"/>`;
const pines = (xs, base, h, c) => xs.map((x, i) => pine(x, base, h * (0.75 + ((i * 37) % 10) / 20), c)).join('');
// fixed "random" numbers so a background always looks the same
const fr = (i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
const window4 = (x, y, w, h, frame, inside) => `<g>${rect(x, y, w, h, frame)}<g>${inside}</g>${rect(x + w / 2 - 5, y, 10, h, frame)}${rect(x, y + h / 2 - 5, w, 10, frame)}<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${frame}" stroke-width="16"/></g>`;
const cloud = (x, y, k) => `<g fill="#fff" opacity=".9"><ellipse cx="${x}" cy="${y}" rx="${60 * k}" ry="${26 * k}"/><ellipse cx="${x + 40 * k}" cy="${y - 16 * k}" rx="${40 * k}" ry="${26 * k}"/><ellipse cx="${x - 36 * k}" cy="${y - 8 * k}" rx="${32 * k}" ry="${20 * k}"/></g>`;

function cabin(p) {
  const knots = Array.from({ length: 22 }, (_, i) => `<ellipse cx="${fr(i) * W}" cy="${fr(i + 50) * 600}" rx="9" ry="5" fill="#6e3f1e" opacity=".6"/>`).join('');
  const lake = `<defs><linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fcaff"/><stop offset="1" stop-color="#e8f6ff"/></linearGradient></defs>`
    + rect(80, 90, 300, 220, `url(#${p}sky)`) + rect(80, 235, 300, 75, '#3d7fc1') + pines([100, 130, 165, 200, 240, 280, 320, 355], 240, 60, '#2f5d34');
  const stones = Array.from({ length: 60 }, (_, i) => `<ellipse cx="${770 + fr(i + 9) * 320}" cy="${190 + fr(i + 99) * 420}" rx="${18 + fr(i + 3) * 16}" ry="${12 + fr(i + 7) * 10}" fill="${['#9a9a9a', '#7f7f7f', '#b0aca4'][i % 3]}"/>`).join('');
  const fire = `<path d="M870 620 Q890 520 930 560 Q940 470 980 540 Q1010 500 1000 620Z" fill="#ff8a1f"/><path d="M900 620 Q920 560 945 585 Q960 540 975 620Z" fill="#ffd54a"/>`;
  return planks(0, 620, 40, '#a0663a', '#94592f', '#6e3f1e') + knots + lake
    + `<rect x="80" y="90" width="300" height="220" fill="none" stroke="#5b3415" stroke-width="16"/>` + rect(225, 90, 10, 220, '#5b3415')
    + rect(760, 180, 340, 440, '#8d8d8d') + stones + rect(830, 420, 200, 200, '#2a1a10') + fire + rect(740, 400, 380, 26, '#5b3415')
    + rect(430, 210, 260, 14, '#5b3415') + rect(430, 330, 260, 14, '#5b3415')
    + planks(620, 900, 46, '#7a4a26', '#6e4120', '#4e2c12')
    + `<ellipse cx="560" cy="770" rx="400" ry="105" fill="#b03a2e"/><ellipse cx="560" cy="770" rx="340" ry="80" fill="none" stroke="#e8c170" stroke-width="10"/><ellipse cx="560" cy="770" rx="250" ry="55" fill="none" stroke="#2f5d34" stroke-width="10"/>`;
}

function christmas(p) {
  const defs = `<defs><pattern id="${p}wp" width="60" height="60" patternUnits="userSpaceOnUse">${rect(0, 0, 60, 60, '#8e1b1b')}<path d="M30 8 L40 30 L30 52 L20 30Z" fill="#c9a227" opacity=".45"/></pattern></defs>`;
  const snow = Array.from({ length: 40 }, (_, i) => `<circle cx="${95 + fr(i) * 230}" cy="${115 + fr(i + 40) * 250}" r="${2 + fr(i + 80) * 3}" fill="#fff"/>`).join('');
  const bricks = Array.from({ length: 9 }, (_, r) => `<line x1="760" x2="1100" y1="${300 + r * 38}" y2="${300 + r * 38}" stroke="#7a3a1d" stroke-width="3"/>`).join('');
  const tree = [[140, 260, 120], [230, 380, 170], [340, 500, 220], [450, 600, 260]].map(([t, b, w]) => `<path d="M470 ${t} L${470 - w} ${b} L${470 + w} ${b}Z" fill="#1f7a3a"/>`).join('');
  const balls = Array.from({ length: 24 }, (_, i) => { const y = 200 + fr(i + 5) * 380, half = (y - 140) * 0.55; return `<circle cx="${470 + (fr(i + 11) * 2 - 1) * half}" cy="${y}" r="9" fill="${['#e53935', '#fdd835', '#1e88e5', '#ffffff'][i % 4]}"/>`; }).join('');
  const garland = Array.from({ length: 20 }, (_, i) => `<circle cx="${750 + i * 19}" cy="${300 + Math.sin(i / 1.6) * 10}" r="12" fill="${i % 4 ? '#2e7d32' : '#e53935'}"/>`).join('');
  return defs + rect(0, 0, W, 640, `url(#${p}wp)`) + rect(0, 560, W, 80, '#5b1010')
    + rect(90, 110, 240, 260, '#1d2b53') + snow + `<rect x="90" y="110" width="240" height="260" fill="none" stroke="#f5f5f5" stroke-width="14"/>` + rect(205, 110, 10, 260, '#f5f5f5') + rect(90, 235, 240, 10, '#f5f5f5')
    + rect(760, 300, 340, 340, '#a0522d') + bricks + rect(830, 460, 200, 180, '#2a1a10') + `<path d="M880 640 Q900 560 930 590 Q945 520 980 580 Q1000 560 990 640Z" fill="#ff8a1f"/>` + rect(740, 280, 380, 24, '#5b3415') + garland
    + planks(640, 900, 44, '#8a5a33', '#7d5030', '#5b3415')
    + rect(455, 600, 30, 40, '#5b3415') + tree + balls + `<polygon points="470,100 482,132 516,132 489,152 499,186 470,166 441,186 451,152 424,132 458,132" fill="#ffd54a"/>`
    + `<ellipse cx="640" cy="790" rx="420" ry="95" fill="#2e5d3a"/><ellipse cx="640" cy="790" rx="360" ry="70" fill="none" stroke="#e8c170" stroke-width="8"/>`;
}

function lake(p) {
  const defs = `<defs><linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6dbbff"/><stop offset="1" stop-color="#d9f0ff"/></linearGradient>`
    + `<linearGradient id="${p}wat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a86c8"/><stop offset="1" stop-color="#1d5a8f"/></linearGradient></defs>`;
  const waves = Array.from({ length: 45 }, (_, i) => { const x = fr(i) * W, y = 450 + fr(i + 60) * 440; return `<path d="M${x} ${y} q15 -10 30 0 t30 0" stroke="#fff" stroke-width="3" fill="none" opacity=".35"/>`; }).join('');
  const dock = Array.from({ length: 12 }, (_, i) => { const t0 = i / 12, t1 = (i + 1) / 12, y0 = 560 + t0 * 340, y1 = 560 + t1 * 340; const l0 = 520 - t0 * 200, r0 = 680 + t0 * 200, l1 = 520 - t1 * 200, r1 = 680 + t1 * 200; return `<polygon points="${l0},${y0} ${r0},${y0} ${r1},${y1} ${l1},${y1}" fill="${i % 2 ? '#9a6a3a' : '#8b5a2b'}" stroke="#5e3a17" stroke-width="2"/>`; }).join('');
  const cattails = Array.from({ length: 10 }, (_, i) => { const x = 40 + i * 22; return `<line x1="${x}" y1="900" x2="${x + 6}" y2="${720 + fr(i) * 40}" stroke="#4f7a2e" stroke-width="4"/><rect x="${x + 1}" y="${720 + fr(i) * 40}" width="9" height="34" rx="4" fill="#6b4226"/>`; }).join('');
  return defs + rect(0, 0, W, 430, `url(#${p}sky)`) + `<circle cx="1020" cy="110" r="62" fill="#ffd84a"/>` + cloud(250, 110, 1.2) + cloud(640, 70, 0.9) + cloud(860, 170, 0.7)
    + `<path d="M0 430 Q150 360 300 410 Q460 350 640 405 Q820 345 980 400 Q1100 370 1200 395 L1200 430 L0 430Z" fill="#4f8a4b"/>`
    + pines(Array.from({ length: 30 }, (_, i) => 15 + i * 40), 430, 55, '#2f5d34')
    + rect(0, 430, W, 470, `url(#${p}wat)`) + waves
    + `<path d="M0 900 L0 700 Q120 690 260 760 Q330 820 360 900Z" fill="#e9d29a"/>` + cattails
    + dock + rect(505, 545, 14, 40, '#5e3a17') + rect(681, 545, 14, 40, '#5e3a17');
}

function toys(p) {
  const defs = `<defs><pattern id="${p}st" width="80" height="80" patternUnits="userSpaceOnUse">${rect(0, 0, 80, 80, '#bfe3ff')}<polygon points="40,18 45,33 61,33 48,42 53,57 40,48 27,57 32,42 19,33 35,33" fill="#fff59d" opacity=".8"/></pattern>`
    + `<pattern id="${p}cp" width="40" height="40" patternUnits="userSpaceOnUse">${rect(0, 0, 40, 40, '#c9a0dc')}<circle cx="20" cy="20" r="4" fill="#b388c9"/></pattern></defs>`;
  const rug = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'].map((c, i) => `<ellipse cx="330" cy="770" rx="${300 - i * 45}" ry="${100 - i * 15}" fill="${c}"/>`).join('');
  return defs + rect(0, 0, W, 600, `url(#${p}st)`) + rect(0, 600, W, 300, `url(#${p}cp)`) + rect(0, 590, W, 14, '#8d6e63')
    + rect(70, 190, 360, 16, '#795548') + rect(70, 340, 360, 16, '#795548')
    + `<rect x="760" y="80" width="280" height="220" fill="#87ceeb" stroke="#fff" stroke-width="14"/>` + cloud(860, 170, 0.6)
    + `<path d="M740 70 Q790 190 760 320 L720 320 L720 70Z" fill="#ef5350"/><path d="M1060 70 Q1010 190 1040 320 L1080 320 L1080 70Z" fill="#ef5350"/>`
    + `<polygon points="650,430 1070,430 1110,300 690,300" fill="#a0521a"/>` + rect(650, 430, 420, 260, '#b5651d') + rect(650, 490, 420, 18, '#7a3e10') + rect(650, 620, 420, 18, '#7a3e10') + rect(840, 440, 40, 50, '#ffd54a')
    + rug;
}

function kitchen(p) {
  const defs = `<defs><pattern id="${p}tl" width="50" height="50" patternUnits="userSpaceOnUse">${rect(0, 0, 50, 50, '#f5f5f5')}<rect x="0" y="0" width="50" height="50" fill="none" stroke="#b0bec5" stroke-width="3"/></pattern>`
    + `<pattern id="${p}ck" width="100" height="100" patternUnits="userSpaceOnUse">${rect(0, 0, 100, 100, '#fafafa')}${rect(0, 0, 50, 50, '#37474f')}${rect(50, 50, 50, 50, '#37474f')}</pattern>`
    + `<pattern id="${p}gh" width="24" height="24" patternUnits="userSpaceOnUse">${rect(0, 0, 24, 24, '#fff')}${rect(0, 0, 12, 24, '#e57373', 'opacity=".7"')}${rect(0, 0, 24, 12, '#e57373', 'opacity=".7"')}</pattern></defs>`;
  const cabs = [0, 160, 320, 760, 920, 1060].map((x) => rect(x + 8, 40, 136, 200, '#c97b4a', 'stroke="#8d4f2a" stroke-width="6"') + `<circle cx="${x + 120}" cy="215" r="7" fill="#ffd54a"/>`).join('');
  const lower = Array.from({ length: 8 }, (_, i) => rect(i * 150 + 8, 540, 134, 150, '#b8693b', 'stroke="#7a4220" stroke-width="6"') + `<circle cx="${i * 150 + 120}" cy="565" r="7" fill="#ffd54a"/>`).join('');
  return defs + rect(0, 0, W, 520, '#fde9a8') + rect(0, 300, W, 200, `url(#${p}tl)`) + cabs
    + `<rect x="490" y="60" width="240" height="200" fill="#9fd3ff" stroke="#fff" stroke-width="12"/>` + cloud(600, 140, 0.6)
    + `<path d="M480 50 L560 50 Q520 160 540 270 L480 270Z" fill="url(#${p}gh)"/><path d="M740 50 L660 50 Q700 160 680 270 L740 270Z" fill="url(#${p}gh)"/>`
    + rect(0, 496, W, 44, '#6b6b6b') + lower + rect(0, 700, W, 200, `url(#${p}ck)`);
}

function garden(p) {
  const defs = `<defs><linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc4ff"/><stop offset="1" stop-color="#e3f4ff"/></linearGradient></defs>`;
  const pickets = Array.from({ length: 30 }, (_, i) => `<path d="M${i * 40 + 6} 420 L${i * 40 + 6} 270 L${i * 40 + 20} 250 L${i * 40 + 34} 270 L${i * 40 + 34} 420Z" fill="#fafafa" stroke="#cfd8dc" stroke-width="2"/>`).join('');
  const stripes = Array.from({ length: 10 }, (_, i) => rect(i * 120, 410, 60, 490, '#63ad43')).join('');
  const stones = Array.from({ length: 9 }, (_, i) => `<ellipse cx="${640 + i * 40 + Math.sin(i) * 30}" cy="${880 - i * 52}" rx="${46 - i * 2}" ry="${20 - i}" fill="#a1a1a1" stroke="#7c7c7c" stroke-width="3"/>`).join('');
  return defs + rect(0, 0, W, 420, `url(#${p}sky)`) + `<circle cx="140" cy="100" r="58" fill="#ffd84a"/>` + cloud(420, 90, 1) + cloud(760, 130, 0.8)
    + rect(0, 300, W, 14, '#e0e0e0') + rect(0, 380, W, 14, '#e0e0e0') + pickets
    + rect(0, 410, W, 490, '#6dbb4a') + stripes
    + rect(900, 180, 250, 260, '#b03030') + `<polygon points="880,190 1025,90 1170,190" fill="#5d4037"/>` + rect(990, 300, 70, 140, '#7b1f1f') + rect(925, 230, 50, 40, '#bbdefb', 'stroke="#fff" stroke-width="5"')
    + `<ellipse cx="300" cy="590" rx="270" ry="85" fill="#6b4226"/>` + stones;
}

// [emoji, name] lists. The names are what players are asked to find, so keep each one clear and different.
export const THEMES = [
  { id: 'cabin', name: 'Up at the Cabin', emoji: '🌲', bg: cabin, items: [
    ['🔑', 'key'], ['🧦', 'socks'], ['🎣', 'fishing pole'], ['🕯️', 'candle'], ['📚', 'stack of books'], ['🧤', 'gloves'], ['🧢', 'ball cap'], ['🥾', 'hiking boot'],
    ['🔦', 'flashlight'], ['☕', 'coffee mug'], ['🧸', 'teddy bear'], ['🎲', 'dice'], ['🃏', 'joker card'], ['🗺️', 'map'], ['🧭', 'compass'], ['🍄', 'mushroom'],
    ['🦉', 'owl'], ['🐟', 'fish'], ['🦆', 'duck'], ['🐞', 'ladybug'], ['🧣', 'scarf'], ['🎸', 'guitar'], ['🔨', 'hammer'], ['🧺', 'basket'],
    ['🍎', 'apple'], ['⏰', 'alarm clock'], ['📻', 'radio'], ['🖼️', 'framed picture'], ['🛶', 'canoe'], ['⛺', 'tent'], ['🔥', 'flame'], ['🌰', 'acorn'],
    ['🍁', 'maple leaf'], ['🦌', 'deer'], ['🐿️', 'chipmunk'], ['🦝', 'raccoon'], ['🥫', 'soup can'], ['🧩', 'puzzle piece'], ['🎯', 'dartboard'], ['🔭', 'telescope'],
    ['🌙', 'moon'], ['⚓', 'anchor'], ['🎻', 'violin'], ['📷', 'camera'], ['🐻', 'brown bear'], ['🥧', 'pie'] ] },
  { id: 'xmas', name: 'Christmas Living Room', emoji: '🎄', bg: christmas, items: [
    ['🎁', 'present'], ['🎄', 'little tree'], ['🔔', 'bell'], ['🕯️', 'candle'], ['⛄', 'snowman'], ['🦌', 'reindeer'], ['🍪', 'cookie'], ['🥛', 'glass of milk'],
    ['🧦', 'stocking'], ['🎅', 'Santa'], ['🎠', 'carousel horse'], ['❄️', 'snowflake'], ['🎀', 'bow'], ['🧤', 'mittens'], ['🧣', 'scarf'], ['🍬', 'candy'],
    ['🍭', 'lollipop'], ['🎺', 'trumpet'], ['🥁', 'drum'], ['🎻', 'violin'], ['🎹', 'keyboard'], ['🚂', 'toy train'], ['🧸', 'teddy bear'], ['🎈', 'balloon'],
    ['🕰️', 'mantel clock'], ['📺', 'TV'], ['🐈', 'cat'], ['🐕', 'dog'], ['👑', 'crown'], ['🎩', 'top hat'], ['📯', 'horn'], ['🍩', 'donut'],
    ['☕', 'cocoa mug'], ['🍰', 'slice of cake'], ['🎶', 'music notes'], ['💡', 'light bulb'], ['🔑', 'key'], ['👓', 'glasses'], ['🧁', 'cupcake'], ['🎮', 'game controller'],
    ['📖', 'open book'], ['✉️', 'letter to Santa'], ['🦉', 'owl'], ['🍊', 'orange'], ['🥜', 'peanuts'], ['🎳', 'bowling pin'] ] },
  { id: 'lake', name: 'Lake Dock Day', emoji: '⛵', bg: lake, items: [
    ['🚤', 'speedboat'], ['⛵', 'sailboat'], ['🛶', 'canoe'], ['🎣', 'fishing pole'], ['🐟', 'blue fish'], ['🐠', 'striped fish'], ['🦆', 'duck'], ['🐢', 'turtle'],
    ['🐸', 'frog'], ['🦀', 'crab'], ['🐚', 'seashell'], ['⚓', 'anchor'], ['🦑', 'squid'], ['🕶️', 'sunglasses'], ['🍉', 'watermelon'], ['🌭', 'hot dog'],
    ['🥤', 'drink cup'], ['🏐', 'volleyball'], ['🎈', 'balloon'], ['🦟', 'mosquito'], ['🐝', 'bee'], ['🦋', 'butterfly'], ['🌻', 'sunflower'], ['🍦', 'ice cream cone'],
    ['👒', 'sun hat'], ['🎒', 'backpack'], ['📷', 'camera'], ['🔭', 'telescope'], ['🏊', 'swimmer'], ['🌊', 'wave'], ['🦅', 'eagle'], ['🐦', 'bird'],
    ['🎏', 'fish windsock'], ['🍔', 'burger'], ['🥪', 'sandwich'], ['⛱️', 'beach umbrella'], ['🐕', 'dog'], ['🧢', 'ball cap'], ['🌽', 'corn on the cob'], ['🍋', 'lemon'],
    ['🦢', 'swan'], ['🐛', 'caterpillar'], ['🥽', 'goggles'], ['🏓', 'ping-pong paddle'], ['🚣', 'rowboat'], ['🧜', 'mermaid'] ] },
  { id: 'toys', name: 'Toy Room', emoji: '🧸', bg: toys, items: [
    ['🧸', 'teddy bear'], ['🚂', 'train'], ['🚗', 'red car'], ['🚓', 'police car'], ['🚒', 'fire truck'], ['✈️', 'airplane'], ['🚀', 'rocket'], ['🎲', 'dice'],
    ['🧩', 'puzzle piece'], ['🎯', 'target'], ['🎨', 'paint palette'], ['🖍️', 'crayon'], ['✏️', 'pencil'], ['🏀', 'basketball'], ['⚽', 'soccer ball'], ['🏈', 'football'],
    ['⚾', 'baseball'], ['🎾', 'tennis ball'], ['🤖', 'robot'], ['👾', 'space alien'], ['🎮', 'game controller'], ['🕹️', 'joystick'], ['🎈', 'balloon'], ['🦖', 'T. rex'],
    ['🦕', 'long-neck dinosaur'], ['🐉', 'dragon'], ['🦄', 'unicorn'], ['🐼', 'panda'], ['🐵', 'monkey'], ['🎺', 'trumpet'], ['🥁', 'drum'], ['🎸', 'guitar'],
    ['👑', 'crown'], ['🔮', 'crystal ball'], ['🧲', 'magnet'], ['🎩', 'magic hat'], ['🚁', 'helicopter'], ['🛹', 'skateboard'], ['🏆', 'trophy'], ['🃏', 'joker card'],
    ['🎪', 'circus tent'], ['🐙', 'octopus'], ['🛸', 'flying saucer'], ['🏰', 'castle'], ['⛵', 'sailboat'], ['🎳', 'bowling pin'] ] },
  { id: 'kitchen', name: "Grandma's Kitchen", emoji: '🍳', bg: kitchen, items: [
    ['🍳', 'frying pan'], ['🥞', 'pancakes'], ['🍞', 'loaf of bread'], ['🥐', 'croissant'], ['🥨', 'pretzel'], ['🧀', 'cheese'], ['🥚', 'egg'], ['🥓', 'bacon'],
    ['🍕', 'pizza slice'], ['🥕', 'carrot'], ['🌽', 'corn'], ['🍅', 'tomato'], ['🍆', 'eggplant'], ['🥦', 'broccoli'], ['🍋', 'lemon'], ['🍌', 'banana'],
    ['🍇', 'grapes'], ['🍓', 'strawberry'], ['🍒', 'cherries'], ['🥝', 'kiwi'], ['🍍', 'pineapple'], ['🥥', 'coconut'], ['🍯', 'honey pot'], ['🥛', 'glass of milk'],
    ['☕', 'coffee cup'], ['🍵', 'teacup'], ['🥄', 'spoon'], ['🔪', 'kitchen knife'], ['🥣', 'cereal bowl'], ['🧂', 'salt shaker'], ['🍪', 'cookie'], ['🎂', 'birthday cake'],
    ['🧁', 'cupcake'], ['🍩', 'donut'], ['🥧', 'pie'], ['🍿', 'popcorn'], ['🥫', 'tin can'], ['⏲️', 'kitchen timer'], ['🐈', 'cat'], ['🍎', 'apple'],
    ['🍐', 'pear'], ['🥔', 'potato'], ['🥒', 'pickle'], ['🌶️', 'hot pepper'], ['🍗', 'drumstick'], ['🥖', 'baguette'], ['🍉', 'watermelon'], ['🥜', 'peanuts'] ] },
  { id: 'garden', name: 'Garden Party', emoji: '🌻', bg: garden, items: [
    ['🌻', 'sunflower'], ['🌷', 'tulip'], ['🌹', 'rose'], ['🌼', 'daisy'], ['🌸', 'pink blossom'], ['🌺', 'hibiscus'], ['🍀', 'four-leaf clover'], ['🌵', 'cactus'],
    ['🐞', 'ladybug'], ['🐝', 'bee'], ['🦋', 'butterfly'], ['🐛', 'caterpillar'], ['🐌', 'snail'], ['🐜', 'ant'], ['🦗', 'cricket'], ['🕷️', 'spider'],
    ['🐦', 'bird'], ['🐿️', 'squirrel'], ['🦔', 'hedgehog'], ['🐇', 'rabbit'], ['🐓', 'rooster'], ['🐸', 'frog'], ['🍓', 'strawberry'], ['🍅', 'tomato'],
    ['🥕', 'carrot'], ['🥒', 'cucumber'], ['🌽', 'corn'], ['🍎', 'apple'], ['🍐', 'pear'], ['🥔', 'potato'], ['🍄', 'mushroom'], ['🧤', 'garden gloves'],
    ['💧', 'water drop'], ['☂️', 'umbrella'], ['🌈', 'rainbow'], ['🐁', 'mouse'], ['🧺', 'basket'], ['🐢', 'turtle'], ['🐈', 'cat'], ['🐕', 'dog'],
    ['👒', 'straw hat'], ['🎈', 'balloon'], ['🦉', 'owl'], ['🍋', 'lemon'], ['🐥', 'baby chick'], ['🦜', 'parrot'], ['🌿', 'herb sprig'], ['🍁', 'red leaf'] ] },
];
