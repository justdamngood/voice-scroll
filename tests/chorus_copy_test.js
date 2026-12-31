// Same chorus three times: after a long coast the match must land on the copy nearest the dashed line (cur + coastAhead),
// not on the copy nearest the highlight. Placeholder words only. Usage: node tests/chorus_copy_test.js ./voice-scroll/content.js
const path = require('path');
const { Tracker, CFG } = require(path.resolve(process.argv[2]));
const W = (s) => s.split(' ');
const uniq = (i) => W(`verse${'abcdefgh'[i%8]}${i} lumen${i} tolo${i} marta${i} quisp${i}`);
const chorus = [W('golden river carries every shadow home'), W('silver morning breaks the quiet window'), W('wander softly through the crimson meadow'), W('lantern burning bright above the harbor')];
const lines = []; let u = 0;
for (let v = 0; v < 3; v++) { for (let i = 0; i < 4; i++) lines.push({ words: uniq(u++) }); chorus.forEach(c => lines.push({ words: c })); }
const song = { lyrics: lines, order: lines.map((_, i) => i) };   // chorus copies at 4-7, 12-15, 20-23
let bad = 0;
for (const loose of [false, true]) for (const [cur, coast] of [[5, 8], [5, 16], [6, 8], [13, 8], [6, 0]]) {
  CFG.loose = loose;
  const t = new Tracker(song, 0.4);
  t.setPos(cur, 0); t.coastAhead = coast;
  const heardWords = chorus[(cur - 4) % 4 + 0 === 0 ? 1 : 2].slice();   // the line after the one it stands on, sung again
  const idx = ((cur - 4) % 8 + 1) % 4;   // chorus line index of cur+1
  const w = chorus[(cur % 4 + 1) % 4 === cur % 4 ? 0 : (cur % 4 + 1) % 4];
  const target = cur + coast;                         // where the dashed line is
  let r = null, now = 1000;
  for (let k = 1; k <= w.length; k++) { r = t.onWords(w.slice(0, k), now += 400) || r; }
  for (let k = 0; k < 4; k++) { const rr = t.tick(now += 400); }
  const copies = lines.map((l, i) => l.words === w ? i : -1).filter(i => i >= 0);
  const best = copies.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
  const ok = t.cur === best;
  if (!ok && coast > 0) bad++;
  console.log(`${loose ? 'loose' : 'strict'} cur ${cur} dashed ${target} copies ${copies} -> ${t.cur} ${ok ? 'ok' : coast > 0 ? 'WRONG (wanted ' + best + ')' : '(no coast)'}`);
}
console.log(bad ? bad + ' wrong' : 'all ok');
