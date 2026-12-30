// Lake Uffda: everyone, everything and everywhere in "Uffda, He's Dead".
// n = short name, p = how it reads in a sentence, about = a line for the reveal,
// h = Lake Uffda Tattler headline when this one is ruled out.
export const SUSPECTS = {
  paul: { e: '🌲', n: 'Paul Bunyan', about: 'Claims he was "out for a walk," which explains three new lakes.', h: 'GIANT FOOTPRINTS EXPLAINED: PAUL WAS JUST GETTING THE MAIL' },
  babe: { e: '🐂', n: 'Babe the Blue Ox', about: "Can't talk. Won't make eye contact.", h: 'BLUE HAIR AT SCENE BELONGED TO GRANDMA, NOT THE OX' },
  lucette: { e: '👒', n: 'Lucette', about: "Paul's sweetheart from Hackensack, tired of being introduced that way.", h: 'LUCETTE HAS ALIBI, WOULD ALSO LIKE HER OWN STATUE FUND' },
  gordy: { e: '🧢', n: 'Gordy Lindquist', about: 'Bait shop owner who "wasn\'t even up at the lake that weekend."', h: "GORDY REALLY WASN'T UP AT THE LAKE; TOWN STUNNED" },
  bev: { e: '👵', n: 'Bev Torkelson', about: 'Church basement boss. Somebody insulted the hotdish.', h: 'BEV WAS WASHING COFFEE CUPS ALL NIGHT, SAY 40 WITNESSES' },
  brenda: { e: '👸', n: 'Butter Princess Brenda', about: 'Carved in butter at the State Fair. Avoids warm rooms.', h: 'BUTTER SMEAR AT SCENE WAS FROM TOAST; PRINCESS CLEARED' },
  svenole: { e: '👬', n: 'Sven and Ole', about: 'One suspect, two alibis, neither matches.', h: 'SVEN AND OLE CLEARED: "COULDN\'T PLAN A SANDWICH," SAYS SHERIFF' },
  marlys: { e: '🥩', n: 'Big Marlys', about: "Runs the meat raffle. It's rigged.", h: 'MARLYS WAS CALLING RAFFLE NUMBERS ALL EVENING; SHE ALSO WON' },
  darlene: { e: '🥧', n: 'Darlene Halvorson', about: 'Champion pie baker with flour on everything, including the evidence.', h: 'WHITE POWDER AT SCENE WAS SNOW; PIE LADY IN THE CLEAR' },
  cobb: { e: '🌽', n: 'Cornelius Cobb', about: 'Sweet corn farmer who hears everything, being all ears.', h: 'CORN FARMER CLEARED; ALIBI HAD A KERNEL OF TRUTH' },
  loon: { e: '🦆', n: 'The Loon', about: 'Was heard laughing at the scene.', h: 'LOON CLEARED; LAUGHS AT EVERYTHING, EXPERTS SAY' },
};
export const WEAPONS = {
  walleye: { e: '🐟', n: 'Frozen walleye', p: 'with the frozen walleye', h: 'FISHY SMELL TRACED TO GORDY; WALLEYE RULED OUT' },
  auger: { e: '🌀', n: 'Ice auger', p: 'with the ice auger', h: "ICE AUGER HASN'T STARTED SINCE 1994, OWNER ADMITS" },
  hotdish: { e: '🥘', n: 'Hotdish pan', p: 'with the cast-iron hotdish pan', h: 'TATER TOT CRUMBS WERE JUST LUNCH; HOTDISH PAN CLEARED' },
  lefse: { e: '🌯', n: 'Week-old lefse', p: 'with the week-old lefse', h: 'WEEK-OLD LEFSE FOUND EATEN, "STILL PRETTY GOOD"' },
  lutefisk: { e: '🤢', n: 'Lutefisk', p: 'with the lutefisk', h: 'LUTEFISK RULED OUT: NOBODY WOULD GO NEAR IT' },
  paddle: { e: '🛶', n: 'Canoe paddle', p: 'with the canoe paddle', h: '"WORLD\'S BEST GRANDPA" PADDLE SAFE AT HOME WITH GRANDPA' },
  hockey: { e: '🏒', n: 'Hockey stick', p: 'with the hockey stick', h: 'HOCKEY STICK WAS IN THE PENALTY BOX THE WHOLE TIME' },
  rod: { e: '🎣', n: 'Ice fishing rod', p: 'with the ice fishing rod', h: 'FISHING ROD CLEARED; HAS NEVER CAUGHT ANYTHING' },
  shovel: { e: '❄️', n: 'Snow shovel', p: 'with the snow shovel', h: 'SHOVEL STILL BURIED IN DRIVEWAY, WHICH IS IRONIC' },
  cables: { e: '🔋', n: 'Jumper cables', p: 'with the jumper cables', h: 'JUMPER CABLES WERE LOANED OUT IN 2011, NEVER RETURNED' },
  johns: { e: '👖', n: 'Frozen long johns', p: 'with the frozen long johns', h: 'LONG JOHNS HAVE ALIBI: SOMEBODY WAS WEARING THEM' },
  icicle: { e: '💧', n: 'Giant icicle', p: 'with the giant icicle', h: 'PUDDLE BY BODY WAS SPILLED COFFEE; ICICLE STILL HANGING' },
  belt: { e: '⚙️', n: 'Snowmobile belt', p: 'with the snowmobile drive belt', h: 'SNOWMOBILE BELT STILL ON SNOWMOBILE, FOR ONCE' },
  jello: { e: '🍮', n: 'Jell-O salad', p: 'with the Jell-O salad', h: 'JELL-O SALAD UNTOUCHED AT POTLUCK, AS USUAL' },
  goodbye: { e: '👋', n: 'Minnesota Goodbye', p: 'with a three-hour Minnesota Goodbye', h: 'MINNESOTA GOODBYE RULED OUT; IT IS STILL GOING ON' },
};
export const ROOMS = {
  icehouse: { e: '🏠', n: 'Ice house', p: 'in the ice house', h: 'ICE HOUSE CLEARED: EVERYONE INSIDE WAS WATCHING THE VIKINGS' },
  sauna: { e: '♨️', n: 'Sauna', p: 'in the sauna', h: 'SAUNA CLEARED; WITNESSES SAW MORE THAN THEY WANTED TO' },
  outhouse: { e: '🚽', n: 'Outhouse', p: 'in the outhouse', h: 'OUTHOUSE WAS OCCUPIED ALL NIGHT, UNRELATED TO CRIME' },
  bait: { e: '🍣', n: "Gordy's bait shop", p: "in Gordy's bait shop", h: 'BAIT SHOP CLEARED OF MURDER; SUSHI STILL UNDER INVESTIGATION' },
  church: { e: '⛪', n: 'Church basement', p: 'in the church basement', h: 'CHURCH BASEMENT CLEARED; ALL 40 CHAIRS ACCOUNTED FOR' },
  supper: { e: '🍽️', n: 'Supper club', p: 'at the supper club', h: 'SUPPER CLUB CLEARED; RELISH TRAY REFUSES TO COMMENT' },
  landing: { e: '⛵', n: 'Boat landing', p: 'at the boat landing', h: 'YELLING AT BOAT LANDING WAS JUST A COUPLE BACKING UP' },
  barn: { e: '🚜', n: 'Pole barn', p: 'in the pole barn', h: 'POLE BARN TOO FULL TO FIT A BODY, DEPUTIES CONFIRM' },
};
export const LEGENDS = ['paul', 'babe', 'lucette']; // always in the cast; three locals rotate in
