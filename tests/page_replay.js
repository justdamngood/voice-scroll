// Page replay: loads content.js into a local page that has the same lines and layout as a real song page, replaces the
// browser's speech recognition with a fake one that plays back the events of a log at their original times, runs a
// virtual clock (so a 2-minute log takes seconds), and records page scroll, highlight and dashed line over time.
// No lyrics are stored here: the page lines come from a fixture file that stays out of the repo.
// Usage: NODE_PATH=<puppeteer-core dir> node tests/page_replay.js <content.js> <lines.json> <log.json> [--guard after:limit,...] [--json out.json]
// Needs Google Chrome (CHROME env var or /usr/bin/google-chrome) and puppeteer-core.
const fs = require('fs'), path = require('path');
const puppeteer = require('puppeteer-core');

const PRE = `(() => {
  let now = 1000, id = 1, frameT = 1008;
  const timers = new Map(), raf = [];
  performance.now = () => now;
  Date.now = () => 1.7e12 + now;
  window.setTimeout = (f, ms = 0, ...a) => { const i = id++; timers.set(i, { t: now + Math.max(0, +ms || 0), f, a, iv: 0 }); return i; };
  window.setInterval = (f, ms = 0, ...a) => { const i = id++; const m = Math.max(1, +ms || 1); timers.set(i, { t: now + m, f, a, iv: m }); return i; };
  window.clearTimeout = window.clearInterval = i => { timers.delete(i); };
  window.requestAnimationFrame = f => { const i = id++; raf.push([i, f]); return i; };
  window.cancelAnimationFrame = i => { const k = raf.findIndex(x => x[0] === i); if (k >= 0) raf.splice(k, 1); };
  window.__adv = to => {
    while (now < to) {
      let nt = Math.min(to, frameT);
      for (const t of timers.values()) if (t.t < nt) nt = t.t;
      now = Math.max(now, nt);
      const due = [...timers.entries()].filter(([, t]) => t.t <= now).sort((a, b) => a[1].t - b[1].t);
      for (const [i, t] of due) { if (!timers.has(i)) continue; if (t.iv) t.t = now + t.iv; else timers.delete(i); try { t.f(...t.a); } catch (e) { console.error('timer', e && e.message); } }
      if (now >= frameT) { frameT += 16; const cbs = raf.splice(0); for (const [, f] of cbs) try { f(now); } catch (e) { console.error('raf', e && e.message); } }
    }
  };
  window.chrome = { runtime: { getManifest: () => ({ version: 'test' }), onMessage: { addListener() {} } } };
  navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [] }) };
  const all = []; let RES = [];
  class FakeSR { constructor() { all.push(this); this.running = false; } start() { this.running = true; } stop() { this.running = false; window.setTimeout(() => this.onend && this.onend(), 0); } abort() { this.stop(); } }
  window.SpeechRecognition = window.webkitSpeechRecognition = FakeSR;
  const live = () => { for (let i = all.length - 1; i >= 0; i--) if (all[i].running) return all[i]; return null; };
  window.__deliver = ev => {
    if (ev.k === 'sr-end') { RES = []; return; }
    const r = live(); if (!r) return;
    if (ev.k === 'speechstart') r.onspeechstart && r.onspeechstart();
    else if (ev.k === 'speechend') r.onspeechend && r.onspeechend();
    else if (ev.k === 'result') {
      let lo = 1e9;
      for (const [idx, fin, conf, text] of ev.r) { RES[idx] = { isFinal: !!fin, 0: { transcript: text, confidence: conf }, length: 1 }; lo = Math.min(lo, idx); }
      for (let i = 0; i < RES.length; i++) if (!RES[i]) RES[i] = { isFinal: true, 0: { transcript: '', confidence: 0 }, length: 1 };
      r.onresult && r.onresult({ resultIndex: lo, results: RES.slice() });
    }
  };
  window.__samples = [];
  window.__markers = () => [...document.body.children].filter(e => e.style && e.style.zIndex === '2147483646' && e.style.position === 'absolute')
    .map(e => ({ dashed: /dashed/.test(e.style.border || e.style.borderTop || ''), top: parseFloat(e.style.top), h: parseFloat(e.style.height), shown: e.style.display !== 'none' }));
  window.__sample = () => { const m = window.__markers(), hl = m.find(x => !x.dashed), gh = m.find(x => x.dashed);
    window.__samples.push({ t: now, y: scrollY, hl: hl && hl.shown ? hl.top : null, gh: gh && gh.shown ? gh.top : null }); };
})();`;

function lineOf(x) { return String(x).replace(/\r/g, ''); }

async function run(contentPath, linesPath, logPath, opt = {}) {
  const inp = JSON.parse(fs.readFileSync(linesPath, 'utf8'));
  const lines = (Array.isArray(inp) ? inp : inp.lines).map(lineOf);
  const events = JSON.parse(fs.readFileSync(logPath, 'utf8')).events;
  const lh = 20.78125, preTop = 371, vh = 827;
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>t</title></head><body style="margin:0;background:#fff;color:#000"><div style="height:${preTop}px"></div><pre style="margin:0;font:13px/${lh}px monospace;white-space:pre">${esc(lines.join('\n'))}</pre><div style="height:1200px"></div></body></html>`;
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--window-size=1400,' + vh] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1400, height: vh });
  await page.setRequestInterception(true);
  page.on('request', r => r.url().startsWith('http://test.local/') ? r.respond({ status: 200, contentType: 'text/html', body: html }) : r.abort());
  page.on('pageerror', e => { if (opt.verbose) console.error('pageerror', e.message); });
  await page.evaluateOnNewDocument(PRE);
  await page.goto('http://test.local/tab', { waitUntil: 'load' });
  await page.addScriptTag({ content: fs.readFileSync(contentPath, 'utf8') });
  await page.evaluate(() => window.__adv(window.__now ? 0 : 6000));
  await page.evaluate(() => window.__adv(performance.now() + 6000));
  const started = await page.evaluate(() => {
    const h = document.querySelector('[data-ugvf=controls]'); if (!h) return 'no-widget';
    const b = h.shadowRoot.querySelector('.listen'); if (!b) return 'no-button';
    window.__T0c = performance.now(); b.click(); return 'ok';
  });
  if (started !== 'ok') { await browser.close(); throw new Error('could not start: ' + started); }
  await page.evaluate(() => window.__adv(performance.now() + 500));
  // Events that belonged to a session the page had already replaced (the log marks them stale) never reach the live one:
  // a speechend logged together with a stale session end is the old session's, so it is dropped here as the page dropped it.
  const staleT = events.filter(e => (e.k === 'sr-end' || e.k === 'sr-error') && e.stale).map(e => e.t);
  const evs = events.filter(e => ['result', 'speechstart', 'speechend', 'sr-end'].includes(e.k))
    .filter(e => !(e.k === 'speechstart' && e.stale) && !(e.k === 'speechend' && staleT.some(t => Math.abs(t - e.t) <= 3)));
  const end = events.reduce((m, e) => Math.max(m, e.t), 0) + 3000;
  await page.evaluate((evs, end) => {
    const T0 = window.__T0c;
    for (const e of evs) window.setTimeout(() => window.__deliver(e), e.t);
    window.setInterval(() => window.__sample(), 100);
    window.__adv(T0 + end + 600);
    window.__T0 = T0;
  }, evs, end);
  const samples = await page.evaluate(() => ({ s: window.__samples, T0: window.__T0 }));
  await browser.close();
  return { samples: samples.s.map(x => ({ t: Math.round((x.t - samples.T0) / 10) / 100, y: Math.round(x.y * 10) / 10, hl: x.hl, gh: x.gh })), lh, preTop, vh, lines };
}

// ---- metrics -------------------------------------------------------------------------------------------------
function metrics(res, M, guards = []) {
  const song = M.buildSong(res.lines);
  const idx = song.order.map(li => song.lyrics[li].idx);
  const { lh, preTop, vh } = res;
  const top = p => preTop + idx[Math.max(0, Math.min(idx.length - 1, p))] * lh;
  const posOfY = y => { // fractional lyric position whose line top sits at document y
    if (y <= top(0)) return 0; for (let p = 0; p < idx.length - 1; p++) if (y < top(p + 1)) return p + (y - top(p)) / (top(p + 1) - top(p)); return idx.length - 1; };
  const lyr = new Map(idx.map((v, p) => [v, p]));
  const posOfMarker = t => { if (t == null) return null; const li = Math.round((t - preTop) / lh); if (lyr.has(li)) return lyr.get(li); let best = null; for (const [v, p] of lyr) if (best == null || Math.abs(v - li) < Math.abs(best[0] - li)) best = [v, p]; return best ? best[1] : null; };
  const S = res.samples.map(s => ({ t: s.t, y: s.y, cur: posOfMarker(s.hl), gh: posOfMarker(s.gh), pagePos: posOfY(s.y + vh * 0.25) }));
  let back = 0, backPx = 0, big = 0, curBack = 0, lastCur = null, lastChange = 0, lead = [], ghMax = 0;
  const moves = [];
  for (let i = 1; i < S.length; i++) {
    const d = S[i].y - S[i - 1].y;
    if (d < -2) { back++; backPx += -d; }
    if (S[i].cur != null) {
      if (lastCur != null && S[i].cur !== lastCur) { const m = S[i].cur - lastCur; moves.push({ t: S[i].t, d: m }); if (m >= 3) big++; if (m < 0) curBack++; lastChange = S[i].t; }
      lastCur = S[i].cur;
      if (S[i].t - lastChange <= 6) lead.push(S[i].pagePos - S[i].cur);
    }
  }
  lead.sort((a, b) => a - b);
  const out = { jumpsAhead3: big, highlightBack: curBack, pageBackSlides: back, pageBackPx: Math.round(backPx), leadMaxLines: lead.length ? +lead[lead.length - 1].toFixed(2) : 0, leadP90: lead.length ? +lead[Math.floor(lead.length * 0.9)].toFixed(2) : 0, finalCur: lastCur, maxPagePos: +Math.max(...S.map(s => s.pagePos)).toFixed(1), maxGhostAhead: +Math.max(0, ...S.filter(s => s.gh != null && s.cur != null).map(s => s.gh - s.cur)).toFixed(1), meanGhostAhead: (g => g.length ? +(g.reduce((a, b) => a + b, 0) / g.length).toFixed(2) : 0)(S.filter(s => s.gh != null && s.cur != null).map(s => s.gh - s.cur)), moves: moves.length };
  // runs past the next section: while the highlight stays at `after`, the page must not go past `limit`
  out.guards = guards.map(g => {
    let past = 0, maxPos = 0, firstPast = null, t0 = null;
    for (const s of S) if (s.cur != null && s.cur <= g.after && s.cur >= g.after - 6) { if (t0 == null) t0 = s.t; maxPos = Math.max(maxPos, s.pagePos); if (s.pagePos > g.limit + 0.6) { past++; if (firstPast == null) firstPast = s.t - t0; } }
    return { after: g.after, limit: g.limit, pagePastLimit: past > 0, maxPagePos: +maxPos.toFixed(1), secondsUntilPast: firstPast == null ? null : +firstPast.toFixed(1) };
  });
  return out;
}

module.exports = { run, metrics };

if (require.main === module) {
  const a = process.argv.slice(2);
  const get = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  const guards = (get('--guard') || '').split(',').filter(Boolean).map(s => { const [x, y] = s.split(':').map(Number); return { after: x, limit: y }; });
  (async () => {
    const res = await run(a[0], a[1], a[2], { verbose: a.includes('-v') });
    const M = require(path.resolve(a[0]));
    const m = metrics(res, M, guards);
    if (get('--json')) fs.writeFileSync(get('--json'), JSON.stringify(res));
    console.log(JSON.stringify(m));
  })().catch(e => { console.error(e.message); process.exit(1); });
}
