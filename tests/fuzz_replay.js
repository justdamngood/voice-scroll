// Replays a log many times with its recognised words damaged in a repeatable way (dropped, cut off, repeated words) and counts
// forward jumps of more than 2 lines. Prints positions and counts only, no lyrics.
// Usage: node tests/fuzz_replay.js ./voice-scroll/content.js log.json --lyrics hdr.json [--seeds 200] [--drop .2 --cut .15 --rep .1]
const path = require('path'), fs = require('fs');
const M = require(path.resolve(process.argv[2]));
const { Tracker, CFG } = M;
const args = process.argv.slice(3);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const log = args[0], lyr = opt('--lyrics'), seeds = +opt('--seeds', 200);
const P = { drop: +opt('--drop', 0.2), cut: +opt('--cut', 0.15), rep: +opt('--rep', 0.1) };
const ev = JSON.parse(fs.readFileSync(log, 'utf8')).events, hdr = ev.find(e => e.k === 'header');
const src = JSON.parse(fs.readFileSync(lyr, 'utf8')).events.find(e => e.k === 'header');
const song = { lyrics: src.lyrics.map(w => ({ words: w })), order: src.order };
const trk = ev.filter(x => x.k === 'track' && x.coast != null);
function rnd(seed, a, b) { let h = (seed * 2654435761 + a * 40503 + b * 9973) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15; return (h >>> 0) / 4294967296; }
function run(seed) {
  CFG.loose = true;
  const t = new Tracker(song, hdr.thr || 0.4);
  let words = [], phrases = [], lastTick = 0, sess = 0; const moves = []; let prev = -1;
  for (const e of ev) {
    if (e.k === 'sr-end' && !e.stale) { words = []; phrases = []; sess++; }
    if (e.k === 'result' && e.r) for (const r of e.r) phrases[r[0]] = { fin: !!r[1], nw: M.normalize(r[3]).length };
    if (e.k === 'words') {
      if (e.from === 0 && e.n < words.length) phrases = phrases.slice(-1);
      let w = e.w;
      if (seed > 0) {
        const out = [];
        w.forEach((x, i) => {
          const idx = e.from + i, r = rnd(seed, sess, idx);
          if (r < P.drop) return;
          if (r < P.drop + P.cut && x.length >= 5) { out.push(x.slice(0, Math.max(4, Math.ceil(x.length * 0.6)))); return; }
          out.push(x); if (r > 1 - P.rep) out.push(x);
        });
        w = out;
      }
      words = words.slice(0, e.from).concat(w);
      let fl = 0; for (const p of phrases) { if (!p || !p.fin) break; fl += p.nw; }
      while (lastTick + 400 < e.t) { lastTick += 400; const r = t.tick(lastTick); if (r && r.move != null) { moves.push([lastTick / 1000, r.move, prev]); prev = r.move; } }
      t.finalLen = fl;
      const k = trk.find(x => x.t >= e.t); t.coastAhead = k ? k.coast : 0;
      const r = t.onWords(words, e.t);
      if (r && r.move != null) { moves.push([e.t / 1000, r.move, prev, r.loose ? "loose" : "strict", 0, words.length, t.why || ""]); prev = r.move; }
    }
  }
  return moves;
}
const base = run(0);
const truthAt = (t) => { let c = -1; for (const m of base) { if (m[0] <= t + 0.5) c = m[1]; else break; } return c; };
const baseJumps = base.filter(m => m[2] >= 0 && m[1] - m[2] > 2).length;
let worst = 0, bad = 0, backs = 0; const examples = [];
for (let s = 1; s <= seeds; s++) {
  const mv = run(s);
  const far = mv.filter(m => m[2] >= 0 && m[1] - m[2] > 2 && m[1] > truthAt(m[0]) + 1);   // beyond where the undamaged run was: a wrong leap, not a catch-up
  const back = mv.filter(m => m[1] < m[2]);
  if (far.length > baseJumps) { bad++; if (examples.length < 6) examples.push(`seed ${s}: ` + far.map(m => `${m[0].toFixed(0)}s ${m[2]}>${m[1]} (real ${truthAt(m[0])}) ${m[3]} coastAhead ${(m[4]||0).toFixed(1)} heard ${m[5]} ${m[6]||""}`).join(', ')); }
  worst = Math.max(worst, far.reduce((a, m) => Math.max(a, m[1] - m[2]), 0)); backs += back.length;
}
console.log(`${path.basename(log).slice(0, 40)} base moves ${base.length} jumps>2 ${baseJumps} | damaged runs with a wrong leap (3+ lines, ahead of the undamaged run): ${bad}/${seeds}, longest jump ${worst}, backward moves ${backs}`);
examples.forEach(x => console.log('  ' + x));
