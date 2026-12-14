// Missed-words test with made-up (placeholder) lines: the recognizer misses random words, with the tracker's default threshold.
// usage: node tests/missed_words_test.js ./voice-scroll/content.js     (exits 1 if tracking falls below the expected level)
const m = require(require('path').resolve(process.argv[2]));
Object.assign(m.CFG, JSON.parse(process.env.CFG || '{}'));
const lines = [
  "the harbor lights are dancing on the water tonight",
  "we never knew that anyone could carry all the weight we hold",
  "so tell me where the silver road is leading to",
  "i will follow every shadow past the quiet bridge",
  "and nobody remembers what the morning used to bring",
  "every lantern in the window learns to wait for you",
  "the winter engine hums beneath a velvet sky",
  "can you hear the thunder rolling over the hill",
  "we were walking through the garden in the rain",
  "hold the ribbon tight and never let it fall",
];
const song = m.buildSong(lines);
let seed = 4242; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
function trial(keepContent, keepFill) {
  const t = new m.Tracker(song, 0.4); let now = 0, words = [], good = 0, behind = 0, ahead = 0;
  const STOPS = new Set('the a and to of in on i you we it is my me that this for with all so but not could can were will'.split(' '));
  song.order.forEach((li, p) => {
    const ws = song.lyrics[li].words;
    for (const w of ws) {
      now += 450;
      if (rnd() > (STOPS.has(w) ? keepFill : keepContent)) continue;
      words.push(rnd() < 0.06 ? 'harbor' : w); t.onWords(words.slice(), now);
    }
    now += 700;
    if (t.cur === p) good++; else if (t.cur < p) behind++; else ahead++;
  });
  return [good, behind, ahead];
}
let failed = 0; const expect = { '1': 99, '0.8': 99, '0.65': 96, '0.5': 90, '0.4': 75 };
for (const [kc, kf] of [[1, 1], [0.8, 0.3], [0.65, 0.2], [0.5, 0.15], [0.4, 0.1]]) {
  let g = 0, b = 0, a = 0, n = 0; for (let r = 0; r < 300; r++) { const [x, y, z] = trial(kc, kf); g += x; b += y; a += z; n += song.order.length; }
  if (100 * g / n < expect[String(kc)]) failed++;
  console.log(`keep content ${kc} filler ${kf}: on the right line ${(100 * g / n).toFixed(1)}%  behind ${(100 * b / n).toFixed(1)}%  ahead ${(100 * a / n).toFixed(1)}%`);
}
// A concrete case: only the tail of line 1 was heard, then some words of line 2 with gaps. It must step to line 2.
{
  const t = new m.Tracker(song, 0.4); let now = 0; const heard = [];
  for (const w of m.normalize(lines[0])) { now += 450; heard.push(w); t.onWords(heard.slice(), now); }
  for (const w of ['never', 'anyone', 'carry', 'weight', 'hold']) { now += 450; heard.push(w); t.onWords(heard.slice(), now); }
  const okStep = t.cur === 1; if (!okStep) failed++;
  console.log(`gappy line: moved to line 2 -> ${okStep ? 'PASS' : 'FAIL (cur=' + t.cur + ')'}`);
}
console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
