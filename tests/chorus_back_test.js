// chorus, bridge, chorus, chorus (placeholder lines). After a stall the dashed line runs ahead and a match lands near it;
// the next lines of the (identical) chorus must not pull the position back to the earlier copy.
// Usage: node tests/chorus_back_test.js ./voice-scroll/content.js
const path = require('path');
const { Tracker, CFG } = require(path.resolve(process.argv[2]));
const W = s => s.split(' ');
const verse = i => W(`verse${i}a lumen${i} tolo${i} marta${i} quisp${i} verse${i}b`);
const chorus = [W('golden river carries every shadow home'), W('silver morning breaks the quiet window'), W('wander softly through the crimson meadow'), W('lantern burning bright above the harbor'), W('ember whisper calling over thunder')];
const bridge = i => W(`bridge${i}x ozone${i} pelt${i} wicker${i} fennel${i}`);
const lines = [];
for (let i = 0; i < 4; i++) lines.push({ words: verse(i) });
chorus.forEach(c => lines.push({ words: c }));            // 4..8
for (let i = 0; i < 4; i++) lines.push({ words: bridge(i) }); // 9..12
const variant = c => c.map((w, k) => (k === 2 ? w + 'x' : w));   // the later copies are written a little differently in the tab
chorus.forEach(c => lines.push({ words: variant(c) }));   // 13..17
chorus.forEach(c => lines.push({ words: variant(c) }));   // 18..22
const song = { lyrics: lines, order: lines.map((_, i) => i) };
let bad = 0;
for (const loose of [false, true]) {
  CFG.loose = loose;
  const t = new Tracker(song, 0.4);
  t.setPos(5, 0);                   // on chorus 1, line 2
  let now = 1000;
  t.coastAhead = 14;                // long stall: the dashed line ran through the bridge into the last chorus (line 19)
  const feed = (ws) => { let r = null; for (let k = 1; k <= ws.length; k++) { const x = t.onWords(ws.slice(0, k), now += 350); if (process.env.DBG) console.log('  ', ws.slice(0,k).join(' '), '->', t.cur, JSON.stringify(x||{})); if (x && x.move != null) r = x; } for (let k = 0; k < 3; k++) t.tick(now += 350); return r; };
  feed(chorus[1]); feed(chorus[2]);  // two sung chorus lines: the match lands near the dashed line
  const first = t.cur;
  t.coastAhead = 0.3;
  const trail = [];
  for (const i of [3, 4, 0, 1]) { feed(chorus[i]); trail.push(t.cur); }
  const okFirst = first >= 17, okTrail = trail.every(c => c >= first);
  if (!okFirst || !okTrail) bad++;
  console.log(`${loose ? 'loose' : 'strict'}: first landing ${first} (dashed 19), next lines -> ${trail.join(', ')} ${okFirst && okTrail ? 'ok' : 'WRONG'}`);
}
// a real jump back to a line that exists only earlier must still work
CFG.loose = true;
{
  const t = new Tracker(song, 0.4);
  t.setPos(10, 0); let now = 1000; t.coastAhead = 0;
  const w = verse(1);
  let moved = null; for (let rep = 0; rep < 2 && moved == null; rep++) for (let k = 1; k <= w.length; k++) { const x = t.onWords(w.slice(0, k), now += 350); if (x && x.move != null) moved = x.move; }
  console.log(`jump back to a verse line that only exists earlier: ${moved == null ? 'no move (cur ' + t.cur + ')' : 'moved to ' + moved}`);
}
console.log(bad ? bad + ' wrong' : 'all ok');
