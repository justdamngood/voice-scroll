// Cut-off words ("hallel" for "hallelujah") and a chorus made of one repeated word. Placeholder words only.
// Usage: node tests/partial_word_test.js ./voice-scroll/content.js
const path = require('path');
const { Tracker, CFG, isPartial } = require(path.resolve(process.argv[2]));
let bad = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log((ok ? 'ok    ' : 'WRONG ') + name + (ok ? '' : ' got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want))); };
const W = (s) => s.split(' ');
check('cut-off word counts', isPartial('zinga', 'zingaling'), true);
check('too short (3 letters)', isPartial('zin', 'zingaling'), false);
check('under half of the word', isPartial('zing', 'zingalingaling'), false);
check('different start', isPartial('inga', 'zingaling'), false);
const u = (i) => W(`verse${i} lumen${i} tolo${i} marta${i} quisp${i}`);
const lines = []; let k = 0;
for (let v = 0; v < 2; v++) { for (let i = 0; i < 3; i++) lines.push({ words: u(k++) }); for (let c = 0; c < 3; c++) lines.push({ words: W('zingaling zingaling zingaling') }); }
const song = { lyrics: lines, order: lines.map((_, i) => i) };   // one-word chorus at 3-5 and 9-11
function run(cur, coast, heardSeq) {
  CFG.loose = true;
  const t = new Tracker(song, 0.4); t.setPos(cur, 0); t.coastAhead = coast;
  let now = 1000; const moves = [];
  for (const h of heardSeq) { const r = t.onWords(h, now += 500); if (r && r.move != null) moves.push(r.move); }
  for (let i = 0; i < 6; i++) { const r = t.tick(now += 400); if (r && r.move != null) moves.push(r.move); }
  return { cur: t.cur, moves };
}
const cut = [['zinga'], ['zinga', 'zingal']];
let r = run(2, 0, cut);
console.log('  chorus starts next line, cut-off word only ->', JSON.stringify(r));
check('never past the chorus start by more than 2', r.cur <= 4, true);
r = run(2, 0, [['zinga']]);
check('one cut-off word alone does not leap into the 2nd chorus', r.cur < 9, true);
r = run(2, 7, cut);   // dashed line far ahead near the 2nd chorus: a cut-off word alone must not be enough for a long jump
console.log('  far dashed line, cut-off word only ->', JSON.stringify(r));
check('long jump not made on cut-off words alone', r.cur <= 4, true);
r = run(10, 0, cut);
check('no move back on cut-off words', r.moves.every(m => m > 10), true);
for (const on of [false, true]) { CFG.partial = on; const t = run(0, 0, [['verse1', 'lumen1', 'tolo1']]); check('normal match unchanged (partial ' + on + ')', t.cur, 1); }
// a distinct line holding the long word: cut-off word at the dashed line is only provisional, a second word that fits confirms it
const l2 = [{ words: u(0) }, { words: W('alpha bravo hallelujah delta') }, { words: u(2) }, { words: u(3) }];
const song2 = { lyrics: l2, order: l2.map((_, i) => i) };
function run2(seq, cur) { CFG.loose = true; CFG.partial = true; const t = new Tracker(song2, 0.4); t.setPos(cur, 0); let now = 1000; for (const h of seq) t.onWords(h, now += 500); return t.cur; }
check('cut-off word alone only provisional (no move)', run2([['hallel']], 0), 0);
check('cut-off word, then another word of that line: moves', run2([['hallel'], ['hallel', 'delta']], 0), 1);
console.log(bad ? bad + ' wrong' : 'all ok');
