// The nine Minnesota holes for Flick Nine. The course is 1600 x 900.
//  out:    outline of the green (its edges are the walls)      blocks: solid pieces inside, as outlines
//  round:  round bumpers {x, y, r, e: picture, col}            zones:  {k: sand | ice | water | slope, x, y, w, h, oval, ax, ay}
//  movers: swing = slides back and forth, spin = turning arms, loon = carries your ball to its nest
//  warp:   ice-fishing holes {x, y, tx, ty, vx, vy}: drop in one, pop out of the other
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

export const HOLES = [
  { name: 'Cabin Driveway', tip: 'A nice straight one to warm up.', par: 2, tee: [240, 450], cup: [1350, 450],
    out: rect(110, 270, 1380, 360),
    round: [{ x: 800, y: 340, r: 34, e: '🌲' }, { x: 800, y: 560, r: 34, e: '🌲' }] },

  { name: 'Hotdish Dogleg', tip: 'Bank it off the corner, and stay out of the tater tots (sand).', par: 3, tee: [270, 210], cup: [1360, 640],
    out: [[110, 110], [430, 110], [430, 480], [1490, 480], [1490, 790], [270, 790], [110, 630]],
    zones: [{ k: 'sand', x: 760, y: 480, w: 220, h: 150 }] },

  { name: 'Ice Fishing', tip: 'The ice is slick! Drop into the fishing hole for a shortcut.', par: 3, tee: [230, 640], cup: [1360, 260],
    out: rect(110, 120, 1380, 660),
    blocks: [rect(840, 120, 46, 500)],
    zones: [{ k: 'ice', x: 400, y: 120, w: 440, h: 660 }],
    warp: [{ x: 640, y: 290, tx: 1040, ty: 260, vx: 260, vy: 0 }] },

  { name: "Paul Bunyan's Windmill", tip: 'Time it so you roll through between the blades.', par: 3, tee: [230, 450], cup: [1370, 450],
    out: rect(110, 180, 1380, 540),
    blocks: [rect(770, 180, 60, 120), rect(770, 600, 60, 120)],
    movers: [{ k: 'spin', x: 800, y: 450, len: 128, w: 13, arms: 2, period: 5200 }] },

  { name: 'Loon Lake', tip: 'Go around the lake. Bump the loon and it flies off with your ball!', par: 3, tee: [220, 450], cup: [1380, 450],
    out: rect(110, 110, 1380, 680),
    zones: [{ k: 'water', x: 520, y: 285, w: 560, h: 330, oval: 1 }],
    movers: [{ k: 'loon', x: 800, y: 200, dx: 300, dy: 0, r: 36, period: 6400, nx: 230, ny: 690 }] },

  { name: 'Babe the Blue Ox', tip: "He won't move. Bounce off him or go around.", par: 3, tee: [230, 640], cup: [1360, 260],
    out: rect(110, 120, 1380, 660),
    round: [{ x: 760, y: 470, r: 128, e: '🐂', col: '#3f7fd1' }, { x: 1010, y: 640, r: 40, e: '🌲' }, { x: 520, y: 230, r: 40, e: '🌲' }, { x: 1110, y: 300, r: 34, e: '🌲' }],
    zones: [{ k: 'sand', x: 900, y: 120, w: 160, h: 190 }] },

  { name: 'Snowplow Crossing', tip: 'Wait for the plow, or it will send you right back.', par: 3, tee: [230, 450], cup: [1370, 450],
    out: rect(110, 200, 1380, 500),
    zones: [{ k: 'ice', x: 690, y: 200, w: 260, h: 500 }],
    movers: [{ k: 'swing', x: 820, y: 450, dx: 0, dy: 180, r: 62, period: 5600, e: '🚜', col: '#f2a516' }],
    round: [{ x: 1180, y: 330, r: 30, e: '⛄' }, { x: 1180, y: 570, r: 30, e: '⛄' }] },

  { name: 'Duck, Duck, Gray Duck', tip: 'A pinball flock. Pick your gap.', par: 3, tee: [220, 450], cup: [1390, 450],
    out: rect(110, 130, 1380, 640),
    round: [[560, 250], [560, 450], [560, 650], [760, 350], [760, 550], [960, 250], [960, 650], [1150, 350], [1150, 550]]
      .map(([x, y]) => ({ x, y, r: 36, e: '🦆', col: '#e8c04a' })).concat([{ x: 960, y: 450, r: 52, e: '🦆', col: '#9aa3ad' }]) },

  { name: 'Up on the North Shore', tip: 'Down, over and up again. Hills push the ball the way the arrows point.', par: 4, tee: [220, 230], cup: [1380, 230],
    out: rect(110, 110, 1380, 680),
    blocks: [rect(540, 110, 46, 440), rect(1010, 110, 46, 440)],
    zones: [{ k: 'water', x: 650, y: 110, w: 296, h: 230 }, { k: 'slope', x: 1057, y: 330, w: 433, h: 170, ax: 0, ay: 330 }, { k: 'sand', x: 110, y: 640, w: 150, h: 150 }],
    round: [{ x: 798, y: 560, r: 44, e: '🪨', col: '#7b8794' }] },
];
