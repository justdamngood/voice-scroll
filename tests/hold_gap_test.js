// Interludes / solos between verses (placeholder structures, no lyrics): which gaps the page treats as "chords only" parts to hold at,
// and when a hold lets go. Usage: node tests/hold_gap_test.js ./voice-scroll/content.js
const path = require('path');
const { analyzeGap, holdVerdict } = require(path.resolve(process.argv[2]));
let bad = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log((ok ? 'ok    ' : 'WRONG ') + name + (ok ? '' : ' got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want))); };
const g = (s, sr) => { const r = analyzeGap([...s], sr); return r ? r.extra : null; };
check('normal gap: one chord line above the lyric', g('C'), null);
check('blank + chord line', g('.C'), null);
check('label + chord line', g('.TC'), null);
check('interlude: label, chords, label, chords', g('..TC..TC'), 1);
check('interlude with three chord rows', g('.TCC.TC'), 2);
check('bridge with several rows', g('.TCC.TCCCC.TC'), 6);
check('tab block belonging to the next sung line (pattern above it)', g('.Cbbbbbb'), null);
check('tab block, chord line, then the sung line', g('.bbbbbbC'), null);
check('solo written as tab, blank line, next verse label', g('.Tbbbbbb.TC'), 2);
check('solo tab plus chords', g('.TCbbbbbb.TC'), 3);
check('two tab blocks (riff twice)', g('.Tbbbbbb.bbbbbb.TC'), 4);
check('a label that names an instrumental part holds even with no rows under it', g('.=.I.=.T.C'.replace(/=/g, '.')), 2);
check('an ordinary label alone does not hold', g('.T.C'), null);
check('Songsterr: no chord-only paragraphs', g('', true), null);
check('Songsterr: two chord-only paragraphs', g('ee', true), 2);
// holds: a long instrumental with no recognised words stays held; only words after it began, or the long fallback, let go
check('30 s of guitar at 4 s a line (limit 32 s): still held', holdVerdict(0, 30000, 4), 'hold');
check('speech heard but 3 words only: still held', holdVerdict(3, 20000, 4), 'hold');
check('singing verse 3 unrecognised (6 words): lets go', holdVerdict(6, 10000, 4), 'words');
check('8 lines at the learned pace, nothing heard: lets go', holdVerdict(0, 32000, 4), 'limit');
console.log(bad ? bad + ' wrong' : 'all ok');

