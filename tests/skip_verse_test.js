// A verse skipped by the singer must still be found, and by what proof: placeholder words only.
// Usage: node tests/skip_verse_test.js ./voice-scroll/content.js
const path = require('path');
const { Tracker, CFG } = require(path.resolve(process.argv[2]));
const W = (s) => s.split(' ');
let seed = 7; const rw = () => { let w = ''; for (let k = 0; k < 8; k++) { seed = (seed * 1103515245 + 12345) >>> 0; w += 'bcdfghjklmnpqrstvwxz'[(seed >>> 16) % 20] + 'aeiou'[(seed >>> 8) % 5]; } return w; };   // unrelated made-up words
const verse = (v) => [0, 1, 2, 3].map(i => ({ words: [1, 2, 3, 4, 5, 6].map(() => rw()) }));
const lines = [...verse(1), ...verse(2), ...verse(3), ...verse(4)];          // 16 unique lines
const song = { lyrics: lines, order: lines.map((_, i) => i) };
let bad = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log((ok ? 'ok    ' : 'WRONG ') + name + (ok ? '' : ' got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want))); };
function sing(cur, coast, lineNo, nWords) {
  CFG.loose = true;
  const t = new Tracker(song, 0.4); t.setPos(cur, 0); t.coastAhead = coast;
  const w = lines[lineNo].words.slice(0, nWords); let now = 1000;
  for (let k = 1; k <= w.length; k++) t.onWords(w.slice(0, k), now += 400);
  for (let k = 0; k < 6; k++) t.tick(now += 400);
  return t.cur;
}
check('skipped verse found after a long coast (full line sung)', sing(3, 9, 12, 6), 12);
check('skipped verse found after a long coast (4 words)', sing(3, 9, 12, 4), 12);
check('two words alone from a far line do not move it without a coast', sing(3, 0, 12, 2) <= 5, true);
check('next line still moves at once', sing(3, 0, 4, 6), 4);
check('one line skipped is found', sing(3, 1, 5, 6), 5);
console.log(bad ? bad + ' wrong' : 'all ok');
// A far loose leap can be taken back when the next words belong where you really are (undo window).
{
  CFG.loose = true;
  const t = new Tracker(song, 0.4); t.setPos(5, 0); let now = 1000;
  t.looseMove(10, now, 'x');                       // a wrong far leap of 5 lines
  const w = lines[6].words; let r;
  for (let k = 1; k <= w.length; k++) { r = t.onWords(w.slice(0, k), now += 400); }
  for (let k = 0; k < 4; k++) t.tick(now += 400);
  console.log((t.cur <= 7 ? 'ok    ' : 'WRONG ') + 'wrong far loose leap taken back when your real line is sung (cur ' + t.cur + ')');
}
