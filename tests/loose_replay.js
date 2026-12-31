// Replays recorded logs (voice-scroll-log-*.json with lyrics in the header) through the Tracker twice:
// strict only (CFG.loose = false, the 0.7.3 matcher) and with the loose matcher. Prints no lyrics, only positions and times.
// Usage: node tests/loose_replay.js ./voice-scroll/content.js log1.json log2.json ...
const path = require('path'), fs = require('fs');
const M = require(path.resolve(process.argv[2]));
const { Tracker, CFG } = M;

const COAST = process.argv.includes('--coast');
const LOGCOAST = process.argv.includes('--logcoast');   // use the dashed-line distance the log itself recorded (0.7.x logs)
function run(logFile, loose, lyricsFrom) {
  const ev = JSON.parse(fs.readFileSync(logFile, 'utf8')).events;
  const hdr = ev.find(e => e.k === 'header');
  const src = lyricsFrom ? JSON.parse(fs.readFileSync(lyricsFrom, 'utf8')).events.find(e => e.k === 'header') : hdr;
  const song = { lyrics: src.lyrics.map(w => ({ words: w })), order: src.order };
  CFG.loose = loose;
  const t = new Tracker(song, hdr.thr || 0.4);
  let words = [], phrases = [], moves = [], lastTick = 0, t0 = null, cSec = 0, lastEv = null;
  const wordEv = [];
  const trk = ev.filter(x => x.k === 'track' && x.coast != null);
  const coastAt = new Map(); for (const e of ev) if (e.k === 'track' && e.coast != null) { if (!coastAt.has(e.t)) coastAt.set(e.t, e.coast); }
  for (const e of ev) {
    if (e.k === 'sr-end' && !e.stale) { words = []; phrases = []; }
    if (e.k === 'result' && e.r) {
      for (const r of e.r) phrases[r[0]] = { fin: !!r[1], nw: M.normalize ? M.normalize(r[3]).length : String(r[3]).split(/\s+/).filter(Boolean).length };
    }
    if (e.k === 'words') {
      if (e.from === 0 && e.n < words.length) { phrases = phrases.slice(-1); }
      words = words.slice(0, e.from).concat(e.w);
      let fl = 0; for (const p of phrases) { if (!p || !p.fin) break; fl += p.nw; }
      const now = e.t;
      while (lastTick + 400 < now) { lastTick += 400; const r = t.tick(lastTick); if (r && r.move != null) moves.push([lastTick / 1000, r.move, 'tick']); }
      t.finalLen = fl;
      const before = t.cur;
      if (LOGCOAST) { const k = trk.find(x => x.t >= e.t); t.coastAhead = k ? k.coast : 0; }
      if (COAST) { if (lastEv != null && e.t - lastEv < 15000 && t.cur >= 0) cSec += (e.t - lastEv) / 1000; lastEv = e.t; t.coastAhead = cSec > 0 ? cSec / t.secPerLine + 0.5 : 0; }   // simulated dashed line (page side formula)
      const r = t.onWords(words, now);
      if (r && r.move != null) { moves.push([now / 1000, r.move, r.loose ? 'loose' : 'strict', before]); cSec = 0; t.coastAhead = 0; }
    }
  }
  return { moves, cur: t.cur, n: t.order.length };
}
function summarize(name, r) {
  const m = r.moves.filter(x => x[2] !== 'tick' || true);
  let jumps = 0, backs = 0, prev = -1;
  for (const x of m) { if (x[1] - prev > 2 && prev >= 0) jumps++; if (x[1] < prev) backs++; prev = x[1]; }
  const first = m.length ? m[0][0].toFixed(1) : '-';
  console.log(`  ${name.padEnd(7)} first lock ${String(first).padStart(5)} s | moves ${String(m.length).padStart(3)} | jumps>2 ${jumps} | back ${backs} | loose ${m.filter(x => x[2] === 'loose').length} | final ${r.cur}/${r.n - 1}`);
}
const args = process.argv.slice(3);
let lyricsFrom = null;
const ai = args.indexOf('--lyrics'); if (ai >= 0) { lyricsFrom = args[ai + 1]; args.splice(ai, 2); }
const verbose = args.includes('-v'); if (verbose) args.splice(args.indexOf('-v'), 1);
for (const f of ['--coast', '--logcoast']) if (args.includes(f)) args.splice(args.indexOf(f), 1);
for (const f of args) {
  console.log(path.basename(f));
  const a = run(f, false, lyricsFrom), b = run(f, true, lyricsFrom);
  summarize('strict', a); summarize('loose', b);
  if (verbose) { console.log('   strict:', a.moves.map(x => `${x[0].toFixed(0)}s>${x[1]}`).join(' ')); console.log('   loose :', b.moves.map(x => `${x[0].toFixed(0)}s>${x[1]}${x[2] === 'loose' ? '*' : ''}`).join(' ')); }
}
