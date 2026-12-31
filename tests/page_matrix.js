// Runs page_replay.js for several content.js versions and logs and prints one line each. Fixtures (page lines, logs, v<N>.js copies) stay outside the repo.
// Usage: NODE_PATH=<puppeteer-core dir> node tests/page_matrix.js <versions, e.g. 14,22,23> <logs, e.g. cold,lewis,lh,uk,hl>   (run from the fixtures folder)
const { run, metrics } = require('./page_replay.js'); const fs = require('fs');
const logs = { cold: ['cold-in.json', 'cold-log.json', [{ after: 11, limit: 12 }]], lewis: ['lewis-in.json', 'lewis-log.json', []], lh: ['lh-in.json', 'lh-log.json', []], uk: ['uk-in.json', 'uk-log.json', []], hl: ['hl-in.json', 'hl-log.json', null] };
const vers = (process.argv[2] || '4,6,8,13,14,16,18,20,22').split(','); const only = (process.argv[3] || Object.keys(logs).join(',')).split(',');
(async () => { const out = {};
  for (const ln of only) for (const v of vers) {
    const [inp, log, g] = logs[ln]; let guards = g;
    if (!guards) { const ev = JSON.parse(fs.readFileSync(log, 'utf8')).events; const qs = [...new Set(ev.filter(e => e.k === 'hold' && e.start).map(e => e.q))]; guards = qs.map(q => ({ after: q, limit: q + 1 })); }
    try { const f = './v' + v + '.js'; const res = await run(f, inp, log); const m = metrics(res, require(f), guards); out[ln + ' v' + v] = m;
      console.log(ln, 'v0.7.' + v, JSON.stringify(m)); } catch (e) { console.log(ln, v, 'ERR', e.message); }
  } fs.writeFileSync('matrix-' + (process.argv[3] || 'all') + '.json', JSON.stringify(out)); })();
