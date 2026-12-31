// For every move in a replay: which rule moved it, how much of the line it left had been heard, and whether the words that
// triggered it fit only the new line. Counts only, no lyrics. Usage: node tests/step_audit.js content.js log.json --lyrics hdr.json
const path = require('path'), fs = require('fs');
const M = require(path.resolve(process.argv[2])); const { Tracker, CFG } = M;
const args = process.argv.slice(3), log = args[0]; const lyr = args[args.indexOf('--lyrics') + 1];
const ev = JSON.parse(fs.readFileSync(log, 'utf8')).events, hdr = ev.find(e => e.k === 'header');
const src = JSON.parse(fs.readFileSync(lyr, 'utf8')).events.find(e => e.k === 'header');
const song = { lyrics: src.lyrics.map(w => ({ words: w })), order: src.order };
const trk = ev.filter(x => x.k === 'track' && x.coast != null);
CFG.loose = true;
const t = new Tracker(song, hdr.thr || 0.4);
let words = [], phrases = [], lastTick = 0, lastMoveWords = 0, lastMoveT = 0; const rows = [], post = [];
const fit = (h, lw) => lw.some(x => M.wordSim(h, x) >= 0.8);
for (const e of ev) {
  if (e.k === 'sr-end' && !e.stale) { words = []; phrases = []; }
  if (e.k === 'result' && e.r) for (const r of e.r) phrases[r[0]] = { fin: !!r[1], nw: M.normalize(r[3]).length };
  if (e.k === 'words') {
    if (e.from === 0 && e.n < words.length) phrases = phrases.slice(-1);
    words = words.slice(0, e.from).concat(e.w);
    let fl = 0; for (const p of phrases) { if (!p || !p.fin) break; fl += p.nw; }
    while (lastTick + 400 < e.t) { lastTick += 400; const r = t.tick(lastTick); if (r && r.move != null) rows.push({ t: lastTick / 1000, from: t.cur, why: 'tick', r }); }
    t.finalLen = fl;
    const k = trk.find(x => x.t >= e.t); t.coastAhead = k ? k.coast : 0;
    for (const w of post) { if (w.done) continue; const fresh = words.slice(w.from); for (const h of fresh) { if (w.got.length >= 6) break; } w.got = fresh.slice(0, 6); if (fresh.length >= 6) w.done = true; }
    const before = t.cur, sung = t.sung, ws = t.wordsSince, coast = t.coastAhead;
    const r = t.onWords(words, e.t);
    if (r && r.move != null) {
      const heard = words.slice(-7);
      const oldW = before >= 0 ? t.lineAt(before).words : [], newW = t.lineAt(r.move).words;
      const hOld = heard.filter(h => fit(h, oldW)).length, hNew = heard.filter(h => fit(h, newW)).length;
      const onlyNew = heard.filter(h => fit(h, newW) && !fit(h, oldW)).length;
      const sinceMove = words.length - lastMoveWords;
      const sinceWords = words.slice(lastMoveWords);
      const coverOld = oldW.length ? oldW.filter(w => sinceWords.some(h => M.wordSim(h, w) >= 0.8)).length / oldW.length : 0;
      post.push({ i: rows.length, old: before, nw: r.move, from: words.length, got: [] });
      rows.push({ spl: +(t.secPerLine||0).toFixed(2), dtReal: +((e.t - lastMoveT) / 1000).toFixed(1), coverOld: +coverOld.toFixed(2), elapsed: +((e.t - lastMoveT) / 1000 / (t.secPerLine || 4)).toFixed(2), t: e.t / 1000, from: before, to: r.move, why: (t.why || '').split(' ')[0], oldLen: oldW.length, newLen: newW.length, hOld, hNew, onlyNew, newWordsSinceMove: ws, coast: +coast.toFixed(2), sung: +sung.toFixed(1), fin: fl >= words.length });
      lastMoveWords = words.length; lastMoveT = e.t;
    }
  }
}
for (const w of post) { const o = song.lyrics[song.order[w.old]]?.words || [], n = song.lyrics[song.order[w.nw]]?.words || []; const f = x => (h => o.length >= 0 && x.some(y => M.wordSim(h, y) >= 0.8)); const oo = w.got.filter(h => f(o)(h) && !f(n)(h)).length, nn = w.got.filter(h => f(n)(h) && !f(o)(h)).length; rows[w.i].post = `next ${w.got.length} words: old-only ${oo} new-only ${nn}`; rows[w.i].early = oo >= 2 && nn === 0; }
for (const r of rows) console.log(`${r.t.toFixed(1)}s ${r.from}>${r.to} step ${r.to-r.from} realDt ${r.dtReal}s spl-after ${r.spl} coast ${r.coast} err ${(r.coast-(r.to-r.from)).toFixed(2)} ${r.why} | old line ${r.oldLen}w, new ${r.newLen}w | heard fitting old ${r.hOld} new ${r.hNew} newOnly ${r.onlyNew} | words since last move ${r.newWordsSinceMove} | coast ${r.coast} sung ${r.sung}s | old line heard ${Math.round((r.coverOld||0)*100)}% elapsed ${r.elapsed} lines | ${r.post||''} ${r.early ? 'EARLY' : ''}`);
console.log('early steps (next words fit only the line it left):', rows.filter(r => r.early).length, 'of', rows.length);
