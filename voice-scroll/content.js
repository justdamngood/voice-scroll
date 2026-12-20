// Voice Scroll for Guitar Tabs v0.5.1 — listens to you sing and scrolls the chords page to your line.
// v2: forward-only in small steps, pace-based catch-up, undo of a wrong jump,
//     and "Chorus" / "Chorus x2" labels that refer back to an earlier section.

(() => {
  'use strict';

  // ===========================================================================
  // Pure text logic (no DOM) — testable in Node
  // ===========================================================================

  const CHORD_RE = /^\(?[A-H][#b]?(maj|min|m|dim|aug|sus|add|M|°|ø|\+)?[0-9]*((sus|add|maj|b|#)?[0-9]+)*(\/[A-H][#b]?)?\)?$/;
  const SYMBOL_RE = /^(\||-+|x\d+|\(x\d+\)|n\.?c\.?|\.\.\.|\/|%|\*+)$/i;
  const SECTION_WORDS = 'intro|verse|chorus|pre-chorus|prechorus|pre chorus|bridge|refrain|outro|hook|interlude|solo|instrumental|coda|приспів|куплет|програш|бридж|вступ|кода|припев|куплет|проигрыш';
  const BARE_LABEL_RE = new RegExp(`^(${SECTION_WORDS})\\s*\\d*\\s*(x\\s*\\d+|\\d+\\s*x)?\\s*:?$`, 'i');
  const STOP = new Set(('the a an and or but to of in on at for is it i you me my your we he she they ' +
    'oh ooh yeah la na hey so be do im its dont are was і й я ти ми ви він вона та в у на не що як з до а но и').split(' '));

  // Sung sounds that Chrome spells in many ways (oh, o, ooh, whoa, ah, uh, mm ...): all count as one word, "oh".
  const OH_RE = /^(o+h*|oh+|aa?h+|uh+|woa+h*|whoa+|woo+|mm+|hmm+)$/;
  // A line made only of such sounds (or la, na, yeah, hey) can't be matched word by word.
  const VOCAL_RE = /^(o+h*|oh+|aa?h+|uh+|woa+h*|whoa+|woo+|mm+|hmm+|la+|na+|yeah|yea|hey)$/;
  const isVocalWord = w => VOCAL_RE.test(w);

  function normalize(s) {
    return s.toLowerCase()
      .replace(/[’'`]/g, '')
      .replace(/[^\p{L}\p{N} ]+/gu, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map(w => OH_RE.test(w) ? 'oh' : w);
  }

  // "[Chorus]", "[Verse 2]", "Chorus x2", "(Chorus)", "Chorus:" -> { key, base, times }
  function parseLabel(text) {
    const t = text.trim();
    let inner = null;
    let m;
    if ((m = t.match(/^\[(.+)\]\s*(x\s*\d+)?$/i))) inner = m[1] + ' ' + (m[2] || '');
    else if ((m = t.match(/^\((.+)\)$/)) && new RegExp(`^(${SECTION_WORDS})`, 'i').test(m[1].trim())) inner = m[1];
    else if (BARE_LABEL_RE.test(t)) inner = t;
    if (inner == null) return null;
    const rep = inner.match(/x\s*(\d+)|(\d+)\s*x\b/i);
    const times = rep ? Math.min(4, Math.max(1, +(rep[1] || rep[2]))) : 1;
    const key = inner.toLowerCase().replace(/x\s*\d+|\d+\s*x\b/gi, '').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
    return { key, base: key.replace(/\s*\d+$/, ''), times };
  }

  function isChordLine(text) {
    const toks = text.trim().split(/\s+/).filter(Boolean);
    return toks.length > 0 && toks.every(t => CHORD_RE.test(t) || SYMBOL_RE.test(t));
  }

  function isLyricLine(text) {
    const t = text.trim();
    if (!t || parseLabel(t) || isChordLine(t)) return false;
    const tabChars = (t.match(/[-|0-9]/g) || []).length;
    if (tabChars / t.length > 0.4) return false;
    return normalize(t).filter(w => /\p{L}/u.test(w)).length >= 2;
  }

  // Turn page lines into lyric lines + the order they are actually sung in.
  // A label with no lyrics under it ("Chorus x2") repeats the last section of that name.
  function buildSong(lineTexts) {
    const lyrics = [];
    const sections = [];
    let sec = { key: '', base: '', times: 1, lines: [] };
    lineTexts.forEach((text, idx) => {
      const lab = parseLabel(text);
      if (lab) { sections.push(sec); sec = { ...lab, lines: [] }; return; }
      if (isLyricLine(text)) {
        sec.lines.push(lyrics.length);
        lyrics.push({ idx, text, words: normalize(text) });
      }
    });
    sections.push(sec);

    const order = [];
    const byKey = {}, byBase = {};
    for (const s of sections) {
      let lines = s.lines;
      if (!lines.length && s.key) lines = byKey[s.key] || byBase[s.base] || [];
      else if (lines.length && s.key) { byKey[s.key] = lines; byBase[s.base] = lines; }
      for (let r = 0; r < s.times; r++) order.push(...lines);
    }
    return { lyrics, order };
  }

  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++)
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return dp[a.length][b.length];
  }

  function wordSim(a, b) {
    if (a === b) return 1;
    if (a.length < 3 || b.length < 3) return 0;
    const d = lev(a, b);
    if (d === 1) return 0.8;
    if (d === 2 && Math.min(a.length, b.length) >= 6) return 0.6;
    if (a.length >= 5 && b.length >= 5 && a.slice(0, 4) === b.slice(0, 4)) return 0.5;
    return 0;
  }

  function scoreLine(heard, lineWords) {
    let num = 0, den = 0;
    for (let k = 0; k < heard.length; k++) {
      const h = heard[heard.length - 1 - k];
      const w = Math.pow(0.85, k) * (STOP.has(h) ? 0.3 : 1);
      let best = 0;
      for (const lw of lineWords) { const s = wordSim(h, lw); if (s > best) best = s; if (best === 1) break; }
      num += w * best; den += w;
    }
    return den ? num / den : 0;
  }

  // Word-stream matching: the song is one long stream of words (repeats expanded).
  // Find where the last heard words fit best in that stream, across line breaks,
  // allowing misheard, extra or missed words. Returns best score per position (line),
  // judged by the line where the matched words end. Scores are 0..1.
  function buildStream(lyrics, order) {
    const stream = [], starts = [];
    order.forEach((li, p) => {
      starts.push(stream.length);
      for (const w of lyrics[li].words) stream.push({ w, p });
    });
    starts.push(stream.length);
    return { stream, starts };
  }

  function alignScores(heard, stream, j0, j1) {
    const m = heard.length;
    const wt = heard.map((h, i) => Math.pow(0.85, m - 1 - i) * (STOP.has(h) ? 0.3 : 1));
    const W = wt.reduce((a, b) => a + b, 0) || 1;
    const tail = new Array(m + 1).fill(0);           // weight of heard words after i
    for (let i = m - 1; i >= 0; i--) tail[i] = tail[i + 1] + wt[i];
    const L = j1 - j0;
    let prev = new Float64Array(L + 1), cur = new Float64Array(L + 1);
    const out = new Map();
    for (let i = 1; i <= m; i++) {
      cur[0] = 0;
      for (let j = 1; j <= L; j++) {
        const sim = wordSim(heard[i - 1], stream[j0 + j - 1].w);
        const diag = prev[j - 1] + (sim > 0 ? wt[i - 1] * sim : -0.4 * wt[i - 1]);
        const extraHeard = prev[j] - 0.4 * wt[i - 1];   // a word heard that isn't in the lyrics
        const missedWord = cur[j - 1] - CFG.missPenalty;  // a lyric word it didn't hear
        cur[j] = Math.max(0, diag, extraHeard, missedWord);
        if (sim > 0 && diag > 0 && diag >= cur[j] - 1e-9) {
          // alignment ends with a real match here; unmatched newer words count against it
          const v = (diag - 0.2 * tail[i]) / W;
          const p = stream[j0 + j - 1].p;
          if (!out.has(p) || v > out.get(p)) out.set(p, v);
        }
      }
      [prev, cur] = [cur, prev];
    }
    return out;
  }

  // Did any of the last 3 heard words (not filler) really occur in this line?
  function lineHit(heard, lineWords) {
    for (const h of heard.slice(-3)) {
      if (STOP.has(h)) continue;
      for (const lw of lineWords) if (wordSim(h, lw) >= 0.6) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Tracker: position = index into the sung order (repeats expanded), so
  // "forward only" also handles repeated choruses.
  // ---------------------------------------------------------------------------
  const CFG = {
    heardWindow: 7,
    baseAhead: 3,        // always look at least this many lines ahead
    maxAhead: 12,        // normal search never goes further than this
    lostSung: 15,        // seconds of singing with no match -> search the rest of the song
    undoMs: 8000,        // after a big jump, allow going back to where we were for this long
    guessCap: 2,         // the soft guess never runs more than this many lines ahead
    speechGap: 1.2,      // words closer together than this (s) count as singing; sparse words don't
    missPenalty: 0.05,   // alignment cost of a lyric word that wasn't heard
    instantRaw: 0.7,     // a 1-2 line step with at least this match moves at once
    gapMinHits: 3,       // gap-tolerant step: at least this many distinctive words of the next line heard, in order
    gapPrecision: 0.7,   // ...and at least this share of the distinctive words heard since the last move belong to it
    silentWeight: 0.25,  // time with no singing (solos, intros) widens the search only a little
    vocalWait: 1.3,      // finished line followed by a vocal line ("oh oh oh"): step into it after this much quiet (s)...
    vocalWaitPace: 0.35, // ...or this share of a line's usual duration, whichever is longer
    vocalTwin: 1.6,      // identical line coming back after a vocal line: step once this many line-lengths of new words are heard
    backRaw: 0.75,       // step back only if the recent words fit a line behind this well...
    backCurMax: 0.35,    // ...and the current line hardly at all...
    backFwdMax: 0.5,     // ...and nothing ahead fits well...
    backMs: 3000,        // ...for at least this long...
    backWords: 3,        // ...with at least this many different distinctive words
    gapBehindMax: 0.6,   // no 2-line gap step while the recent words still fit a line at or just behind the current one this well
    backLines: 3,        // look-behind / nearest-copy check reaches at most this many lines behind the current line
    stepMargin: 0.2,     // a 2-line step must beat both the current line and the skipped line by this much
  };

  class Tracker {
    constructor(song, threshold = 0.4) {
      this.lyrics = song.lyrics;
      this.order = song.order;
      const st = buildStream(song.lyrics, song.order);
      this.stream = st.stream;
      this.starts = st.starts;
      this.threshold = threshold;
      this.vocal = song.lyrics.map(l => l.words.length > 0 && l.words.every(isVocalWord));
      this.cur = -1;
      this.secPerLine = 4;
      this.reset(0);
    }

    // Pace: seconds per line, from the last few matched lines. Steadier than a plain running average: the newest lines weigh
    // more, but one odd line (a long pause, a double step) is clipped to within 40 % of the middle value of the recent ones.
    notePace(per) {
      const h = this.paceHist || (this.paceHist = []);
      const med = h.length ? h.slice().sort((a, b) => a - b)[h.length >> 1] : per;
      h.push(Math.min(med * 1.4, Math.max(med * 0.6, per)));
      if (h.length > 6) h.shift();
      let sw = 0, sv = 0;
      h.forEach((v, i) => { const w = i + 1; sw += w; sv += w * v; });
      this.secPerLine = Math.min(12, Math.max(1.5, sv / sw));
    }

    reset(now) {
      this.sung = 0;            // seconds of actual singing since the last move
      this.lastMoveT = now;
      this.lastWordT = null;
      this.prevLen = 0;
      this.wordsSince = 0;      // new words heard since the last move (for identical repeated lines)
      this.endHeardT = null;    // when the last distinctive word of the current line was heard (for vocal lines after it)
      this.pending = null;
      this.lastKey = '';
    }

    setPos(p, now) { this.cur = p; this.undo = null; this.reset(now); }

    lineAt(p) { return this.lyrics[this.order[p]]; }

    estimate() {
      if (this.cur < 0) return -1;
      const ahead = Math.min(CFG.guessCap, Math.floor(this.sung / this.secPerLine));
      return Math.min(this.order.length - 1, this.cur + ahead);
    }

    isLost(now) {
      return this.sung > CFG.lostSung;
    }

    // Distinctive (non-filler) words in order: how many of `ws` can be matched, in order, inside `lineWords`.
    static orderedHits(ws, lineWords) {
      let at = -1, hits = 0;
      for (const w of ws) {
        if (STOP.has(w)) continue;
        for (let k = at + 1; k < lineWords.length; k++) if (wordSim(w, lineWords[k]) >= 0.8) { at = k; hits++; break; }
      }
      return hits;
    }

    // Returns the line (cur+1 or cur+2) that the words heard since the last move fit clearly best, or -1.
    // Words that belong to the current line (its tail, still being sung) are set aside first.
    gapStep(words) {
      const fresh = words.slice(-Math.min(this.wordsSince, 12));
      const curW = this.lineAt(this.cur).words;
      const left = fresh.filter(w => !STOP.has(w) && !curW.some(cw => wordSim(w, cw) >= 0.8));
      if (left.length < CFG.gapMinHits) return -1;
      let best = -1, bestHits = 0;
      for (let p = this.cur + 1; p <= this.cur + 2 && p < this.order.length; p++) {
        const lw = this.lineAt(p).words;
        const hits = Tracker.orderedHits(left, lw);
        const need = Math.min(CFG.gapMinHits, Math.max(2, lw.filter(w => !STOP.has(w)).length - 1));
        if (hits >= need && hits / left.length >= CFG.gapPrecision && hits > bestHits) { best = p; bestHits = hits; }
      }
      return best;
    }

    // Best fit for the recent words among the few lines just behind the current one (optionally including it).
    behindBest(heard, includeCur) {
      if (this.cur < 1) return null;
      const lo = Math.max(0, this.cur - CFG.backLines), hi = includeCur ? this.cur : this.cur - 1;
      const sc = alignScores(heard, this.stream, this.starts[lo], this.starts[hi + 1]);
      let best = null;
      sc.forEach((raw, p) => { if (p >= lo && p <= hi && (!best || raw > best.raw || (raw === best.raw && p > best.p))) best = { p, raw }; });
      return best;
    }

    // Safety net for landing ahead of you: if for a few seconds your words clearly fit a line a few lines BEHIND
    // the current one, and not the current line or anything ahead, step back to it. Never more than backLines back.
    lookBehind(words, now, r) {
      if (this.cur < 1 || r === null) { if (this.cur < 1) this.backEv = null; return null; }
      if (r.move != null) { this.backEv = null; return null; }
      const heard = words.slice(-CFG.heardWindow);
      const bh = this.behindBest(heard, false);
      const ok = bh && bh.raw >= CFG.backRaw && (this.curRaw || 0) <= CFG.backCurMax && (this.fwdRaw || 0) < CFG.backFwdMax &&
        lineHit(heard, this.lineAt(bh.p).words);
      const e = this.backEv;
      if (!ok) { if (e && ++e.miss > 2) this.backEv = null; return null; }
      const w = heard[heard.length - 1];
      if (e && Math.abs(e.p - bh.p) <= 1) { e.p = bh.p; e.miss = 0; if (!STOP.has(w)) e.words.add(w); }
      else this.backEv = { p: bh.p, t0: now, miss: 0, words: new Set(STOP.has(w) ? [] : [w]) };
      const ev = this.backEv;
      if (now - ev.t0 < CFG.backMs || ev.words.size < CFG.backWords) return null;
      this.backEv = null;
      this.undo = null;
      this.cur = ev.p;
      const keepLen = this.prevLen, keepWordT = this.lastWordT;
      this.reset(now);
      this.prevLen = keepLen; this.lastWordT = keepWordT;
      this.lastKey = heard.join(' ');
      return { move: ev.p, back: true, lost: false };
    }

    isVocalPos(p) { return p >= 0 && p < this.order.length && this.vocal[this.order[p]]; }

    // Step to p without a word match (vocal lines): same bookkeeping as any move.
    moveTo(p, now, key) {
      this.undo = null;
      this.cur = p;
      const keepLen = this.prevLen, keepWordT = this.lastWordT;
      this.reset(now);
      this.prevLen = keepLen; this.lastWordT = keepWordT;
      this.lastKey = key || '';
      return { move: p, back: false, lost: false };
    }

    // Called a couple of times a second, also when no words arrive: a vocal line ("oh oh oh") is often not recognised
    // at all, so after a finished line the tracker steps into it by time. Vocal lines chain the same way.
    tick(now) {
      if (this.cur < 0 || this.cur + 1 >= this.order.length || !this.isVocalPos(this.cur + 1)) return null;
      const wait = Math.max(CFG.vocalWait, CFG.vocalWaitPace * this.secPerLine) * 1000;
      if (!this.isVocalPos(this.cur)) {
        if (this.endHeardT == null || now - this.endHeardT < wait) return null;   // current line not finished yet
      } else if (now - this.lastMoveT < Math.max(wait, 0.9 * this.secPerLine * 1000)) return null;
      return this.moveTo(this.cur + 1, now, '');
    }

    // words: everything recognised in the current recognition session (normalized)
    onWords(words, now) {
      const r = this.onWordsFwd(words, now);
      return this.lookBehind(words, now, r) || r;
    }

    onWordsFwd(words, now) {
      // Count singing time: only time during which new words keep arriving.
      if (words.length < this.prevLen) { this.prevLen = words.length; this.lastWordT = now; }
      let newWord = false;
      if (words.length > this.prevLen) {
        // Only steady words count as singing; stray words picked up from the guitar don't.
        if (this.lastWordT != null) {
          const gap = (now - this.lastWordT) / 1000;
          if (gap <= CFG.speechGap) this.sung += gap;
        }
        this.lastWordT = now;
        this.wordsSince += words.length - this.prevLen;
        this.prevLen = words.length;
        newWord = true;
      }

      const heard = words.slice(-CFG.heardWindow);
      const key = heard.join(' ');
      if (newWord && this.cur >= 0 && !this.isVocalPos(this.cur)) {
        // remember when the line was finished: its last distinctive word heard again among the latest words
        const lw = this.lineAt(this.cur).words;
        let lastD = null; for (let k = lw.length - 1; k >= 0; k--) if (!STOP.has(lw[k])) { lastD = lw[k]; break; }
        if (lastD && heard.slice(-3).some(h => wordSim(h, lastD) >= 0.8)) this.endHeardT = now;
        // a vocal sound heard after a finished line, with a vocal line next: that is the vocal line
        else if (this.endHeardT != null && this.isVocalPos(this.cur + 1) && isVocalWord(heard[heard.length - 1])) {
          return this.moveTo(this.cur + 1, now, key);
        }
      }
      if (heard.length < 2 || key === this.lastKey) return null;
      this.lastKey = key;

      const n = this.order.length;
      const lost = this.isLost(now);

      // Identical repeated lines: the alignment scores the current and the next line exactly the same, so
      // the normal search can never prefer the next one. Once about a full line of new words has been
      // sung since the last move, and the next line has the same words, step to it.
      // The same applies when only vocal lines sit between the two copies, but then the copy has to be sung in full.
      let twin = this.cur + 1;
      while (twin < n - 1 && twin <= this.cur + 3 && this.isVocalPos(twin) && !this.isVocalPos(this.cur)) twin++;
      const viaVocal = twin > this.cur + 1;
      if (this.cur >= 0 && twin < n && newWord) {
        const a = this.lineAt(this.cur).words, b = this.lineAt(twin).words;
        if (a.length >= 3 && a.length === b.length && a.every((w, i) => w === b[i]) &&
            this.wordsSince >= Math.ceil((viaVocal ? CFG.vocalTwin : 0.85) * a.length) && this.sung >= 0.4 * this.secPerLine &&
            lineHit(heard, b)) {
          const p = twin;
          const el = (now - this.lastMoveT) / 1000;
          if (el > 0.8 && el < 12) this.notePace(el);
          this.undo = null;
          this.cur = p;
          const keepLen = this.prevLen, keepWordT = this.lastWordT;
          this.reset(now);
          this.prevLen = keepLen; this.lastWordT = keepWordT;
          this.lastKey = key;
          return { move: p, back: false, lost: false };
        }
      }
      // Gaps: a recognizer often misses words in the middle of a line. If the distinctive words heard since the last
      // move fit the next line (or the one after) in order, clearly better than the current line, step there even
      // though the strict alignment below would call it too weak.
      if (this.cur >= 0 && newWord && this.wordsSince >= CFG.gapMinHits) {
        let g = this.gapStep(words);
        if (g - this.cur === 2) {   // skipping a line: not while your words still fit the current line or just behind it
          const bh = this.behindBest(heard, true);
          if (bh && bh.raw >= CFG.gapBehindMax) g = -1;
        }
        if (g > this.cur) {
          const el = (now - this.lastMoveT) / 1000;
          const dist = g - this.cur;
          if (el > 0.8 && el < 12) this.notePace(el / dist);
          this.undo = null;
          this.cur = g;
          const keepLen = this.prevLen, keepWordT = this.lastWordT;
          this.reset(now);
          this.prevLen = keepLen; this.lastWordT = keepWordT;
          this.lastKey = key;
          return { move: g, back: false, lost: false };
        }
      }
      const cands = [];
      {
        // Before it has found you (cur = -1) it assumes you start at the top of the song,
        // so the same forward-only window applies from line 1.
        // Search window grows with wall-clock time (you may have sung lines it missed),
        // but the preferred spot moves only with singing time.
        const elapsed = (now - this.lastMoveT) / 1000;
        const effective = this.sung + CFG.silentWeight * Math.max(0, elapsed - this.sung);
        const reach = Math.max(CFG.baseAhead, Math.ceil(effective / this.secPerLine) + 2);
        // Near window grows with time; beyond it (up to maxAhead) lines are still
        // considered, but only a very strong, repeated match can jump there.
        const nearHi = Math.min(n - 1, this.cur + Math.min(reach, CFG.maxAhead));
        const hi = lost ? n - 1 : Math.min(n - 1, this.cur + CFG.maxAhead);
        const est = this.cur + this.sung / this.secPerLine;
        for (let p = Math.max(0, this.cur); p <= hi; p++) {
          const d = p - est;
          cands.push({ p, prior: d <= 2 ? 1 : Math.pow(0.95, d - 2), far: p > nearHi });
        }
        if (this.undo && now - this.undo.t < CFG.undoMs) {
          for (let p = Math.max(0, this.undo.from - 1); p <= this.undo.from + 2 && p < this.cur; p++)
            cands.push({ p, prior: 1, back: true });
        }
      }

      // Align heard words against the stream covering all candidates
      // (plus one line before, so words from the line you just finished give context).
      let pLo = n, pHi = 0;
      for (const c of cands) { if (c.p < pLo) pLo = c.p; if (c.p > pHi) pHi = c.p; }
      const scores = alignScores(heard, this.stream, this.starts[Math.max(0, pLo - 1)], this.starts[pHi + 1]);
      let best = null;
      for (const c of cands) {
        const raw = scores.get(c.p) || 0;
        const s = raw * c.prior;
        if (!best || s > best.s) best = { ...c, s, raw };
      }
      this.curRaw = scores.get(this.cur) || 0;
      this.fwdRaw = best && best.p !== this.cur ? best.raw : 0;
      // Never move to a line none of your latest words belong to.
      if (best && best.p !== this.cur && !lineHit(heard, this.lineAt(best.p).words)) {
        this.pending = null; return { lost };
      }
      if (!best || best.p === this.cur || best.s < this.threshold) { this.pending = null; return { lost }; }

      // A far jump (or a whole-song search result) loses to a line you are still on or just passed: that is the nearest
      // copy of what you are singing, and it is probably an identical line in a later verse or chorus.
      if (!best.back && best.p - this.cur > CFG.backLines && (best.far || lost)) {
        const bh = this.behindBest(heard, true);
        if (bh && bh.raw >= best.raw - 0.05) {
          this.pending = null; return { lost };
        }
      }

      const dist = best.p - this.cur;
      const small = dist >= 1 && dist <= 2 && !best.back;
      // Small steps: strong match moves at once, weaker needs a second confirmation.
      // Big jumps / undo / recovery: need a good match confirmed by a later word.
      const minRaw = (lost || best.far) ? 0.7 : small ? this.threshold : 0.6;
      const instant = small && best.raw >= CFG.instantRaw;
      if (best.raw < minRaw) { this.pending = null; return { lost }; }

      if (!instant) {
        if (!this.pending || this.pending.p !== best.p) {
          this.pending = { p: best.p, count: 1, word: heard[heard.length - 1] };
          return { lost };
        }
        const lastW = heard[heard.length - 1];
        if (!small && (this.pending.word === lastW || !newWord)) return { lost };
        this.pending.count++;
        this.pending.word = lastW;
        if (this.pending.count < 2) return { lost };
      }

      // Skipping a line needs a clear win over the line you are on and the one being skipped.
      if (dist === 2 && !best.back && this.cur >= 0) {
        const skipped = this.isVocalPos(this.cur + 1) ? 0 : (scores.get(this.cur + 1) || 0);
        if (best.raw - Math.max(this.curRaw, skipped) < CFG.stepMargin) {
          this.pending = null; return { lost };
        }
      }

      // Move.
      const elapsed = (now - this.lastMoveT) / 1000;
      if (this.cur >= 0 && dist >= 1 && dist <= 2 && elapsed > 0.8 && elapsed < 12) {
        const per = elapsed / dist;
        this.notePace(per);
      }
      this.undo = (this.cur >= 0 && dist > 2 && !best.back) ? { from: this.cur, t: now } : null;
      this.cur = best.p;
      const keepLen = this.prevLen, keepWordT = this.lastWordT;
      this.reset(now);
      this.prevLen = keepLen; this.lastWordT = keepWordT;
      this.lastKey = key;
      return { move: best.p, back: !!best.back, lost: false };
    }
  }

  if (typeof window === 'undefined') {
    module.exports = { normalize, isVocalWord, parseLabel, isLyricLine, buildSong, scoreLine, alignScores, buildStream, Tracker, CFG };
    return;
  }

  // ===========================================================================
  // Page side
  // ===========================================================================

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  };

  // --- version / what's new ---------------------------------------------------------
  // NEW state: the version changed since the last visit. It lasts until "Got it" or 3 separate Voice scroll sessions.
  const VERSION = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) ? chrome.runtime.getManifest().version : '';
  const CHANGELOG_URL = 'https://github.com/justdamngood/voice-scroll/blob/main/CHANGELOG.md';
  const WHATS_NEW = [   // at most 2 bullets; the full list lives in CHANGELOG.md
    'Keeps scrolling through parts it can\u2019t recognise, like \u201Coh oh oh\u201D lines.',
    'Songsterr is now supported (Chords view).',
  ];
  (function detectUpdate() {
    const seen = store.get('ugvf-ver', '');
    let had = !!seen;
    if (!had) { try { for (let i = 0; i < localStorage.length; i++) if ((localStorage.key(i) || '').startsWith('ugvf-')) had = true; } catch (_) {} }   // settings from an older version count as "updated"
    if (had && seen !== VERSION) { store.set('ugvf-new', VERSION); store.set('ugvf-newsess', '0'); }
    if (seen !== VERSION) store.set('ugvf-ver', VERSION);
  })();
  function isNewVersion() { return !!VERSION && store.get('ugvf-new', '') === VERSION; }
  function countSession() {
    if (!isNewVersion()) return;
    const n = (+store.get('ugvf-newsess', '0') || 0) + 1;
    store.set('ugvf-newsess', String(n));
    if (n >= 3) clearNew();
  }

  const state = {
    running: false, rec: null, pre: null, lines: [], song: null, tracker: null,
    lang: store.get('ugvf-lang', 'en-US'),
    threshold: +store.get('ugvf-thr', 0.4),
    topPct: +store.get('ugvf-top', 25),
    lastGuess: -1,
    prevPos: null,
  };

  // Songsterr (Chords view): lyric lines are <p> elements inside <main>, with chord names mixed in as inline elements.
  // The class names are hashed and change, so only their readable endings ("chords", "line", "wrap") are used.
  const IS_SR = /(^|\.)songsterr\.com$/.test(location.hostname);
  function srMain() {
    const m = document.querySelector('main[class*="chords"]');
    return m && m.textContent.length > 100 ? m : null;
  }
  function srStack() {
    const stack = document.querySelector('[class*="rightStack"]');
    const aside = document.querySelector('aside[class*="pane"]');
    return stack && aside ? { stack, aside } : null;
  }
  // Both of Songsterr's blocks are position:fixed at the bottom right (the top block grows upward from a fixed offset above
  // the controls block). Our block is fixed too, directly above the controls block, and the top block is nudged up by our height.
  // Mode selector (like UG's scroll type menu): Voice scroll or Songsterr's own autoscroll, one at a time.
  const SR_AUTO_RE = /autoscroll/i;
  const srAutoBtns = () => [...document.querySelectorAll('[class*="controlsCard"] button')].filter(b => SR_AUTO_RE.test((b.getAttribute('aria-label') || '') + ' ' + (b.title || '')));
  function srStopNative() {
    const run = srAutoBtns().find(b => /(stop|pause)/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.title || '')));
    if (run) run.click();
  }
  function srApplyMode() {
    if (!IS_SR) return;
    if (voiceOn) ctlHost.removeAttribute('data-sr-native'); else ctlHost.setAttribute('data-sr-native', '');
    // Auto mode leaves the widget folded, and it stays folded when you come back to Voice (the arrow opens it).
    if (!voiceOn && mount.mode === 'float' && !ui.float.classList.contains('collapsed')) ui.fmin.click();
    root.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', (b.dataset.m === 'voice') === voiceOn));
    const ttl = root.querySelector('.fhead > span'); if (ttl && ttl.textContent !== 'Scroll type') ttl.textContent = 'Scroll type';
    srAutoBtns().forEach(b => { b.style.display = voiceOn ? 'none' : ''; });   // Voice scroll replaces Songsterr's autoscroll, as on UG
  }
  function srSetMode(voice) {
    if (voiceOn === voice) return;
    store.set('ugvf-sr-mode', voice ? 'voice' : 'native');
    if (voice) { srStopNative(); voiceOn = true; }
    else { voiceOn = false; if (state.running) stop(); }
    srApplyMode(); syncVoiceClass(); placeMarkers(); render();
  }
  let srAutoFolded = false, srModeT = 0;
  const SR_GAP = 15;   // Songsterr's own gap between its two blocks: the same above and below ours
  function srPlace() {
    if (mount.floatEl && IS_SR) { const z = (wnOpen || tipFor) ? '2147483000' : '72'; if (mount.floatEl.style.zIndex !== z) mount.floatEl.style.zIndex = z; }
    const st = srStack();
    if (!st || mount.mode !== 'float' || !mount.floatEl || !mount.floatEl.isConnected) return;
    // Another Songsterr block is open in the stack (chord diagrams and the like; they are big): fold ours, and open it again
    // when that block closes (only if we folded it ourselves).
    if (performance.now() - srModeT > 300) { srModeT = performance.now(); srApplyMode(); }
    const other = st.stack.children.length > 1, folded = ui.float.classList.contains('collapsed');
    if (other && !folded && !srAutoFolded) { srAutoFolded = true; ui.fmin.click(); }
    else if (!other && srAutoFolded) { srAutoFolded = false; if (folded) ui.fmin.click(); }
    const a = st.aside.getBoundingClientRect(), fl = mount.floatEl;
    fl.style.right = Math.max(0, window.innerWidth - a.right) + 'px';
    fl.style.width = a.width + 'px';
    fl.style.bottom = Math.max(0, window.innerHeight - a.top + SR_GAP) + 'px';
    const shift = fl.getBoundingClientRect().height + SR_GAP;
    const t = 'translateY(' + (-shift) + 'px)';
    if (st.stack.style.transform !== t) st.stack.style.transform = t;
  }
  function srUnplace() { const st = srStack(); if (st) st.stack.style.transform = ''; }
  // Every frame, so our block moves together with Songsterr's own panel while that one opens, closes or resizes.
  if (IS_SR) { const srLoop = () => { srPlace(); requestAnimationFrame(srLoop); }; requestAnimationFrame(srLoop); }

  // Songsterr opens a song in the view you used last (often Tab). With Voice scroll installed, open the Chords view instead,
  // once per page, unless you just picked a view yourself.
  let srViewClickT = -1e9;
  const srTried = new Set();
  document.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('[class*="controlsTopPanel"]')) srViewClickT = performance.now(); }, true);
  function srPreferChords() {
    if (!IS_SR || srTried.has(location.href) || performance.now() - srViewClickT < 3000) return;
    const btn = document.querySelector('[class*="selectWrapper"] [class*="chosenValue"]');
    if (!btn) return;
    srTried.add(location.href);
    if (btn.textContent.trim() === 'Chords') return;
    btn.click();
    setTimeout(() => {
      const opt = [...document.querySelectorAll('body *')].find(el => !btn.contains(el) && el.children.length === 0 && el.textContent.trim() === 'Chords' && el.getBoundingClientRect().height > 0);
      if (opt) { ['mousedown', 'mouseup', 'click'].forEach(t => opt.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }))); }
      else btn.click();    // this song has no Chords view: close the menu again
    }, 200);
  }

  function srLines(main) {
    const out = [];
    main.querySelectorAll('h2, p').forEach(el => {
      if (el.tagName === 'H2') { out.push({ text: el.textContent.trim(), el }); return; }
      const c = el.cloneNode(true);
      c.querySelectorAll('[class*="_wrap"]').forEach(w => w.remove());   // chord names sitting above the words
      out.push({ text: c.textContent.replace(/\s+/g, ' ').trim(), el });
    });
    return out;
  }

  function findTabEl() {
    if (IS_SR) return srMain();
    let best = null, bestLen = 0;
    for (const p of document.querySelectorAll('pre')) {
      const l = p.textContent.length;
      if (l > bestLen) { best = p; bestLen = l; }
    }
    return bestLen > 100 ? best : null;
  }

  // Index lines without changing UG's DOM: remember text-node offsets per line.
  function buildIndex(pre) {
    if (IS_SR) { finishIndex(srLines(pre)); return; }
    const lines = [];
    let cur = { text: '' };
    const push = () => { lines.push(cur); cur = { text: '' }; };
    const walker = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeType === 1) { if (node.tagName === 'BR') push(); continue; }
      const t = node.nodeValue;
      let i = 0;
      for (;;) {
        const nl = t.indexOf('\n', i);
        const end = nl === -1 ? t.length : nl;
        if (end > i) {
          if (!cur.start) cur.start = { node, offset: i };
          cur.end = { node, offset: end };
          cur.text += t.slice(i, end);
        }
        if (nl === -1) break;
        push(); i = nl + 1;
      }
    }
    push();
    finishIndex(lines);
  }

  function finishIndex(lines) {
    state.lines = lines;
    const song = buildSong(lines.map(l => l.text));
    const old = state.tracker;
    state.song = song;
    // The page is re-indexed whenever it changes (every few seconds while it scrolls). If the song text is the same,
    // keep the tracker and all its state (singing time, words heard since the last move, pending move, undo) and only
    // refresh where the lines sit on the page. A new tracker would see every word already heard as new and could jump.
    const sameSong = old && old.order.length === song.order.length && old.lyrics.length === song.lyrics.length &&
      old.order.every((x, i) => x === song.order[i]) &&
      old.lyrics.every((l, i) => l.words.length === song.lyrics[i].words.length && l.words.every((w, k) => w === song.lyrics[i].words[k]));
    if (sameSong) {
      old.lyrics.forEach((l, i) => { l.idx = song.lyrics[i].idx; l.text = song.lyrics[i].text; });
      return;
    }
    state.tracker = new Tracker(song, state.threshold);
    if (old && old.cur >= 0 && old.order.length === song.order.length) {
      state.tracker.cur = old.cur;
      state.tracker.secPerLine = old.secPerLine;
    }
  }

  function lineRect(lineIdx) {
    const l = state.lines[lineIdx];
    if (l && l.el) { if (!l.el.isConnected) return null; const r0 = l.el.getBoundingClientRect(); return r0.height ? r0 : null; }
    if (!l || !l.start || !l.start.node.isConnected) return null;
    const r = document.createRange();
    r.setStart(l.start.node, l.start.offset);
    r.setEnd(l.end.node, l.end.offset);
    const rect = r.getBoundingClientRect();
    return rect.height ? rect : null;
  }

  function rectAtPos(p) {
    const ly = state.tracker && p >= 0 && state.tracker.lineAt(p);
    return ly ? lineRect(ly.idx) : null;
  }

  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  // Runs fn at most once per ms, but always runs it: a page that keeps changing can't postpone it forever.
  function throttle(fn, ms) {
    let t = null, last = 0;
    return () => {
      if (t) return;
      t = setTimeout(() => { t = null; last = performance.now(); fn(); }, Math.max(0, ms - (performance.now() - last)));
    };
  }

  function ensureIndex() {
    const pre = findTabEl();
    if (!pre) return false;
    if (pre !== state.pre) {
      state.pre = pre;
      state.tracker = null;
      new MutationObserver(debounce(() => buildIndex(pre), 300))
        .observe(pre, { childList: true, subtree: true, characterData: true });
    }
    buildIndex(pre);
    return state.song.lyrics.length > 0;
  }

  // --- highlight + scroll ----------------------------------------------------

  function mkMarker(css) {
    const el = document.createElement('div');
    Object.assign(el.style, {
      position: 'absolute', pointerEvents: 'none', zIndex: 2147483646, display: 'none',
      borderRadius: '3px', transition: 'top .25s ease, height .25s ease',
    }, css);
    document.body.appendChild(el);
    return el;
  }
  // Yellow is our colour on Ultimate Guitar; on Songsterr the accents use Songsterr's own green (rgb 30,177,54).
  const hl = IS_SR ? mkMarker({ background: 'rgba(30, 177, 54, 0.18)', borderLeft: '4px solid #1eb136' })
                   : mkMarker({ background: 'rgba(255, 200, 0, 0.22)', borderLeft: '4px solid #ffb300' });
  const ghost = mkMarker({ border: IS_SR ? '1px dashed rgba(30, 177, 54, 0.8)' : '1px dashed rgba(255, 179, 0, 0.8)' });

  // Our line highlight belongs to Voice scroll only: hidden in UG's own modes (My tempo, Original song), where UG
  // shows its own highlight, even if we were listening a moment ago.
  function markersOn() {
    if (typeof mount === 'undefined') return state.running;
    return voiceSelected() && (state.running || trayVisibleOpen());
  }

  function placeMarker(el, p) {
    const rect = markersOn() && rectAtPos(p);
    if (!rect) { el.style.display = 'none'; return; }
    const preRect = state.pre.getBoundingClientRect();
    if (IS_SR) {
      // Songsterr's text block spans the whole page behind its right-hand panels: cover only the width of the lyrics themselves,
      // never reaching the panels (and sit below them).
      const ly = state.tracker && state.tracker.lineAt(p), ln = ly && state.lines[ly.idx];
      let left = rect.left, right = rect.right;
      if (ln && ln.el && ln.el.isConnected) {
        const rg = document.createRange(); rg.selectNodeContents(ln.el);
        const tr = rg.getBoundingClientRect();
        if (tr.width) { left = tr.left; right = tr.right; }
      }
      left -= 10; right += 10;
      const sr = srStack();
      if (sr) {
        const edges = [sr.aside.getBoundingClientRect().left];
        if (sr.stack.getBoundingClientRect().height) edges.push(sr.stack.getBoundingClientRect().left);
        right = Math.min(right, Math.min(...edges) - 12);
      }
      Object.assign(el.style, {
        display: 'block', zIndex: 70,
        top: (rect.top + window.scrollY - 2) + 'px',
        left: (left + window.scrollX) + 'px',
        width: Math.max(0, right - left) + 'px',
        height: (rect.height + 4) + 'px',
      });
      return;
    }
    Object.assign(el.style, {
      display: 'block',
      top: (rect.top + window.scrollY - 2) + 'px',
      left: (preRect.left + window.scrollX - 8) + 'px',
      width: (preRect.width + 16) + 'px',
      height: (rect.height + 4) + 'px',
    });
  }

  function placeMarkers() {
    const t = state.tracker;
    placeMarker(hl, t ? t.cur : -1);
    placeMarker(ghost, t && state.lastGuess > t.cur ? state.lastGuess : -1);
  }
  window.addEventListener('scroll', () => requestAnimationFrame(placeMarkers), { passive: true });
  window.addEventListener('resize', () => requestAnimationFrame(placeMarkers));

  // Follow scrolling: every move glides the current line to its spot near the top.
  // The more lines it jumped, the faster the glide — one line is a slow drift,
  // four lines about 2.8x faster, but never a snap, so your eyes can follow.
  const ONE_LINE_MS = 1800;   // a single-line move takes this long (slow drift)
  const TOP_SPEEDUP = 7.5;    // speed limit: same top speed as before (~0.24 s per line)
  const MIN_MS = 450;         // and none is quicker than this
  let anim = null;

  function glideMs(lines) {
    const n = Math.max(1, lines);
    const speedUp = Math.min(TOP_SPEEDUP, 1 + (n - 1) * 0.9);   // 1 line: 1x, 2: 1.9x, 4: 3.7x, 8+: 7.5x max
    return Math.max(MIN_MS, ONE_LINE_MS * n / speedUp);
  }

  function cancelAnim() { if (anim) { cancelAnimationFrame(anim.raf); anim = null; } }
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(ev =>
    window.addEventListener(ev, e => { if (!host.contains(e.target)) cancelAnim(); }, { passive: true, capture: true }));

  function smoothScrollTo(target, ms, done) {
    cancelAnim();
    const from = window.scrollY;
    const dist = Math.max(0, target) - from;
    if (Math.abs(dist) < 3) return;
    const t0 = performance.now();
    const ease = x => -(Math.cos(Math.PI * x) - 1) / 2;   // gentle sine in-out
    const step = now => {
      const k = Math.min(1, (now - t0) / ms);
      window.scrollTo(0, from + dist * ease(k));
      if (k < 1) anim.raf = requestAnimationFrame(step); else { anim = null; if (done) done(); }
    };
    anim = { raf: requestAnimationFrame(step) };
  }

  // lines: how many lyric lines it moved on the page (used for the glide speed)
  // Height covered at the top by UG's pinned toolbar (and our tray if it's open there).
  // The pinned toolbar sits below UG's own sticky strip (e.g. a sale banner), so what counts is where it ends.
  // Before it has appeared (the first scroll down from the top) it is predicted from UG's layout.
  let lastPinBottom = 0;
  function stickyOffset() {
    let h = 0;
    const v = document.querySelector('[style*="--ug-tab-sticky-controls-height"]');
    if (v) {
      const barH = parseFloat(getComputedStyle(v).getPropertyValue('--ug-tab-sticky-controls-height')) || 0;
      const holder = [...v.children].find(c => getComputedStyle(c).position === 'sticky');
      const topPx = holder ? parseFloat(getComputedStyle(holder).top) || 0 : 0;
      h = topPx + barH;
    }
    const pinBar = mount.bars.find(b => b.pinned);
    if (pinBar && barVisible(pinBar)) lastPinBottom = h = Math.max(0, pinBar.bar.getBoundingClientRect().bottom);
    else if (!h) h = lastPinBottom;
    if (mount.pinOpen && mount.active && mount.active.pinned && mount.active.trayEl)
      h += mount.active.trayEl.getBoundingClientRect().height;
    return h;
  }

  function lineTarget(rect) {
    const top = stickyOffset();
    return window.scrollY + rect.top - top - (window.innerHeight - top) * state.topPct / 100;
  }
  function scrollToPos(p, lines, gentle) {
    const rect = rectAtPos(p);
    if (!rect) return;
    // Coming back from a coast: a slow, speed-limited glide (never faster than about one line every 0.6 s), not a rush.
    let ms = glideMs(lines);
    if (gentle) ms = Math.min(3500, Math.max(1500, 1200 + 600 * Math.abs(lineTarget(rect) - window.scrollY) / Math.max(14, rect.height)));
    smoothScrollTo(lineTarget(rect), ms, () => {
      const r = rectAtPos(p);
      if (!r) return;
      const fix = lineTarget(r);
      if (Math.abs(fix - window.scrollY) > 8) smoothScrollTo(fix, 350);
    });
  }

  // The dashed "probably here" guess only scrolls if that line would be off screen.
  function guessScroll(p) {
    const rect = rectAtPos(p);
    if (!rect) return;
    const vh = window.innerHeight, top = stickyOffset();
    if (rect.top < top + vh * 0.05 || rect.bottom > vh * 0.85) scrollToPos(p, 1);
  }

  // --- coasting: lines the recognizer can't make sense of ("oh oh oh", made-up sounds) ---------------------------------
  // While you keep singing but nothing matches, the page keeps scrolling at your learned pace (state.tracker.secPerLine,
  // refreshed by every matched line, recent ones weigh more). The tracker's line does not change and keeps searching as
  // usual; a match glides the page back to it. Silence pauses (no coasting). At most 6 lines past the last match, easing out.
  const COAST_MAX = 6, COAST_LINEAR = 4;
  const coast = { sec: 0, ahead: 0, shown: 0, lastVoiceT: 0, speaking: false, off: false, last: performance.now(), key: '' };
  function coastReset() { coast.sec = 0; coast.ahead = 0; coast.shown = 0; coast.off = false; coast.key = ''; }
  function voiceActive(now) { return now - coast.lastVoiceT < 1500 || (coast.speaking && now - coast.lastVoiceT < 5000); }
  function noteVoice(words) {
    const key = words.length + '|' + words.slice(-3).join(' ');
    if (key !== coast.key) { coast.key = key; coast.lastVoiceT = performance.now(); }
  }
  function coastAhead(sec, secPerLine) {
    const raw = sec / secPerLine - 1;     // the current line gets one line-time before the page moves on
    if (raw <= 0) return 0;
    if (raw <= COAST_LINEAR) return raw;
    return COAST_LINEAR + (COAST_MAX - COAST_LINEAR) * (1 - Math.exp(-(raw - COAST_LINEAR) / 1.5));
  }
  ['wheel', 'touchstart', 'mousedown'].forEach(ev =>
    window.addEventListener(ev, e => { if (!ctlHost.contains(e.target)) coast.off = true; }, { passive: true, capture: true }));
  setInterval(() => {
    const now = performance.now(), dt = Math.min(0.25, (now - coast.last) / 1000);
    coast.last = now;
    const t = state.tracker;
    if (!state.running || state.away || !t || t.cur < 0 || coast.off) return;
    if (voiceActive(now)) coast.sec += dt;
    coast.ahead = Math.max(coast.ahead, coastAhead(coast.sec, t.secPerLine));   // where the pace says you are
    // The page follows that target with a little lag, so pauses and restarts of the pace never look like jerks.
    const prevShown = coast.shown;
    coast.shown += (coast.ahead - coast.shown) * (1 - Math.exp(-dt / 0.5));
    const ahead = coast.shown;
    if (ahead <= prevShown + 0.0005 || ahead < 0.01 || anim) return;
    const n = t.order.length, a = Math.floor(ahead), pa = Math.min(n - 1, t.cur + a), pb = Math.min(n - 1, pa + 1);
    const ra = rectAtPos(pa), rb = rectAtPos(pb);
    if (!ra) return;
    const ya = lineTarget(ra), y = rb ? ya + (lineTarget(rb) - ya) * (ahead - a) : ya;
    if (y > window.scrollY) window.scrollTo(0, y);
    const g = t.cur + a;
    if (g > t.cur + 1 && g !== state.lastGuess) { state.lastGuess = g; placeMarkers(); }
  }, 33);

  function showPos() { render(); }

  function goTo(p) {
    state.lastGuess = -1;
    const coasted = coast.shown > 0.05;
    coastReset();
    const t = state.tracker;
    const prev = state.prevPos;
    state.prevPos = p;
    const lines = prev == null ? 1 : Math.abs(t.order[p] - t.order[prev]);
    scrollToPos(p, lines, coasted);
    placeMarkers();
    render();
  }

  // True while Voice scroll is the selected scroll mode (or UG has no mode menu: signed-out). Then UG must not get
  // space presses or clicks on lyric lines, because it would use them to play its song video.
  function voiceSelected() {
    if (mount.mode === 'float') return IS_SR ? voiceOn : true;     // no UG scroll modes in the floating panel; on Songsterr the selector decides
    if (!mount.bars.length) return false;
    const hasModeMenu = mount.bars.some(b => b.modeBtn && b.modeBtn.isConnected);
    return voiceOn || !hasModeMenu;
  }

  // Click a lyric line to re-sync (the only way to go back, apart from undoing a wrong jump).
  // While Voice scroll is selected this click is always ours (running or not) and never reaches UG's video.
  document.addEventListener('click', e => {
    if (!(state.running || trayVisibleOpen() || voiceSelected())) return;
    if (!state.pre || !state.pre.contains(e.target)) { if (!(findTabEl() && findTabEl().contains(e.target))) return; }
    // Any click inside the tab text belongs to us while Voice scroll is selected, whatever kind of line it hit (lyric,
    // vocal, chord-only, section label, tab line): UG would start its song video for every one of them. Chord badges stay UG's.
    const swallow = () => {
      if (IS_SR) return;     // Songsterr has no video to start; its own clicks stay its own
      if (e.target && e.target.closest && e.target.closest('[data-name]')) return;
      e.stopPropagation(); e.preventDefault();
      const ae = document.activeElement, tab = findTabEl();
      if (ae && ae !== document.body && tab && tab.contains(ae)) ae.blur();
    };
    if (!state.tracker && !ensureIndex()) { swallow(); return; }
    const t = state.tracker;
    let bestLi = -1, bestD = Infinity;
    t.lyrics.forEach((ly, li) => {
      const r = lineRect(ly.idx);
      if (!r) return;
      const d = Math.abs((r.top + r.bottom) / 2 - e.clientY);
      if (d < bestD) { bestD = d; bestLi = li; }
    });
    if (bestLi < 0 || bestD > 40) { swallow(); return; }
    // The same line can appear several times in the sung order (repeats): pick the nearest one.
    let bestP = -1, bestCost = Infinity;
    t.order.forEach((li, p) => {
      if (li !== bestLi) return;
      const cost = p >= t.cur ? p - t.cur : (t.cur - p) + 0.5;
      if (cost < bestCost) { bestCost = cost; bestP = p; }
    });
    if (bestP >= 0) {
      // UG treats a click on a lyric line as "play the video from here" on songs that have one.
      // We've taken this click for re-sync, so keep it from reaching UG's own handler.
      e.stopPropagation(); e.preventDefault();
      t.setPos(bestP, performance.now()); sp.restartFromPos = bestP; goTo(bestP);
      // UG's lyric lines are buttons and take focus when clicked; give it back so the next space press isn't theirs.
      const ae = document.activeElement, tab = findTabEl();
      if (ae && ae !== document.body && tab && tab.contains(ae)) ae.blur();
    }
  }, true);

  // --- speech ----------------------------------------------------------------
  //
  // Chrome's recognition ends sessions by itself and can also go quiet without ending.
  // So: restart right after it ends; restart in the breath after every 4th line;
  // a watchdog restarts it if nothing arrives for a while; failed restarts retry with
  // a growing pause. The last few words are carried across restarts so matching
  // keeps its context. When you leave the tab it stops (mic off) and resumes when
  // you come back — only if you had started it.

  const RESTART_EVERY_LINES = 16;   // restart in a breath after this many lines, or after RESTART_MAX_MS, whichever comes first
  const RESTART_MAX_MS = 59000;
  const RESTART_HARD_MS = 75000;    // no breath found by then: restart anyway
  const WATCHDOG_MS = 6000;
  const CARRY_WORDS = 8;

  const sp = {
    gen: 0,              // session generation; handlers from older sessions are ignored
    rec: null,
    carry: [],           // last words from earlier sessions
    words: [],           // words of the current session (with carry in front)
    sessionStart: 0,
    lastResultT: 0,
    gotResult: false,
    fails: 0,            // consecutive sessions that ended quickly with nothing heard
    retryTimer: null,
    restartFromPos: -1,  // line position at the last restart (for the every-4th-line restart)
    lastLineRestartT: 0,
    resumedAt: 0,
  };

  function killSession() {
    sp.gen++;
    clearTimeout(sp.retryTimer);
    sp.retryTimer = null;
    if (sp.rec) { try { sp.rec.abort(); } catch (_) {} }   // abort releases the microphone
    sp.rec = null;
  }

  function saveCarry() {
    if (sp.words.length) sp.carry = sp.words.slice(-CARRY_WORDS);
  }

  function beginSession() {
    if (!state.running || state.away) return;
    const gen = ++sp.gen;
    let rec;
    try { rec = new SR(); } catch (_) { scheduleRetry(); return; }
    rec.lang = state.lang;
    rec.continuous = true;
    rec.interimResults = true;
    sp.words = sp.carry.slice();
    sp.gotResult = false;
    sp.sessionStart = performance.now();
    sp.lastResultT = sp.sessionStart;
    rec.onresult = e => {
      if (gen !== sp.gen) return;
      const text = Array.from(e.results).map(r => r[0].transcript).join(' ');
      sp.gotResult = true;
      sp.fails = 0;
      sp.lastResultT = performance.now();
      if (state.reconnecting) { state.reconnecting = false; }
      sp.words = sp.carry.concat(normalize(text));
      onTranscript(sp.words);
    };
    rec.onspeechstart = () => { if (gen === sp.gen) { coast.speaking = true; coast.lastVoiceT = performance.now(); } };
    rec.onspeechend = () => { if (gen === sp.gen) coast.speaking = false; };
    rec.onerror = e => {
      if (gen !== sp.gen) return;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        const afterResume = performance.now() - sp.resumedAt < 3000;
        stop();
        state.msg = afterResume ? 'Press Start to continue listening' : 'Microphone blocked — allow it for this site';
        render();
      }
      // other errors (no-speech, network, aborted, audio-capture) end the session; onend handles it
    };
    rec.onend = () => {
      if (gen !== sp.gen) return;
      saveCarry();
      sp.rec = null;
      if (!state.running || state.away) return;
      const quick = !sp.gotResult && performance.now() - sp.sessionStart < 1500;
      if (quick) scheduleRetry(); else { sp.fails = 0; setTimeout(() => gen === sp.gen && beginSession(), 120); }
    };
    sp.rec = rec;
    try { rec.start(); } catch (_) { sp.rec = null; scheduleRetry(); }
  }

  function scheduleRetry() {
    sp.fails++;
    if (sp.fails >= 2) { state.reconnecting = true; render(); }
    const delay = Math.min(5000, 250 * Math.pow(2, sp.fails - 1));
    const gen = ++sp.gen;
    clearTimeout(sp.retryTimer);
    sp.retryTimer = setTimeout(() => { if (gen === sp.gen) beginSession(); }, delay);
  }

  function restartSession() {
    saveCarry();
    killSession();
    setTimeout(beginSession, 60);
  }

  // Watchdog: a session that has gone quiet for a while gets restarted (harmless during solos).
  setInterval(() => {
    if (!state.running || state.away || !sp.rec) return;
    const now = performance.now();
    if (state.reconnecting && now - sp.sessionStart > 2000) { state.reconnecting = false; sp.fails = 0; render(); }
    if (now - sp.lastResultT > WATCHDOG_MS && now - sp.sessionStart > WATCHDOG_MS) restartSession();
  }, 1000);

  // In the breath after the last word of a line, once 16 lines or 59 s have passed, restart the session.
  function maybeLineRestart(t, words) {
    if (t.cur < 0) return;
    const age = performance.now() - sp.sessionStart;
    const due = t.cur - sp.restartFromPos >= RESTART_EVERY_LINES || age >= RESTART_MAX_MS;
    if (!due) return;
    const lw = t.lineAt(t.cur).words;
    const last = lw[lw.length - 1], heardLast = words[words.length - 1];
    if (!last || !heardLast) return;
    const hit = STOP.has(last) ? heardLast === last : wordSim(heardLast, last) >= 0.6;
    if (!hit && age < RESTART_HARD_MS) return;
    const now = performance.now();
    if (now - sp.lastLineRestartT < 8000) return;
    sp.lastLineRestartT = now;
    sp.restartFromPos = t.cur;
    restartSession();
  }

  function onTranscript(words) {
    const t = state.tracker;
    if (!t) return;
    const now = performance.now();
    noteVoice(words);
    const r = t.onWords(words, now);
    state.heard = words.slice(-7).join(' ');
    state.lost = t.isLost(now);
    if (r && r.move != null) goTo(r.move);
    else {
      render();   // no match: the coasting timer (above) keeps the page moving at your pace
    }
    maybeLineRestart(t, words);
  }

  const LAST_LINE_STOP_MS = 10000;
  let lastLineT = 0;
  // Vocal lines ("oh oh oh") are often not recognised at all: step into them by time after a finished line.
  setInterval(() => {
    const t = state.tracker;
    if (!state.running || state.away || !t) { lastLineT = 0; return; }
    // The last line of the song: 10 seconds after reaching it, stop listening by itself.
    if (t.order.length > 1 && t.cur === t.order.length - 1) {
      const nowT = performance.now();
      if (!lastLineT) lastLineT = nowT;
      else if (nowT - lastLineT >= LAST_LINE_STOP_MS) { lastLineT = 0; stop(); return; }
    } else lastLineT = 0;
    const r = t.tick(performance.now());
    if (!r || r.move == null) return;
    goTo(r.move);
    render();
  }, 400);

  function resetToStart() {
    if (!state.tracker && !ensureIndex()) return;
    const t = state.tracker;
    t.setPos(-1, performance.now());
    t.undo = null;
    sp.restartFromPos = -1;
    sp.carry = []; sp.words = [];
    state.prevPos = null; state.lastGuess = -1; state.heard = ''; state.lost = false;
    if (state.running && sp.rec) restartSession();      // forget words heard so far
    const rect = rectAtPos(0);
    if (rect) smoothScrollTo(lineTarget(rect), 900, () => { const r = rectAtPos(0); if (r && Math.abs(lineTarget(r) - window.scrollY) > 8) smoothScrollTo(lineTarget(r), 350); });
    placeMarkers();
    render();
  }

  // On start, scroll the page up past the song title, band, views and so on, so the first line of the tab sits right
  // under UG's compact (pinned) toolbar. Only when we're still above that point (never scrolls back up mid-song).
  function scrollToTabStart() {
    const pre = findTabEl();
    if (!pre) return;
    const target = () => Math.max(0, window.scrollY + pre.getBoundingClientRect().top - stickyOffset() - 6);
    if (window.scrollY >= target() - 8) return;
    smoothScrollTo(target(), 650, () => {
      const fix = target();   // the pinned toolbar has appeared by now, so its real height is known
      if (Math.abs(fix - window.scrollY) > 8) smoothScrollTo(fix, 300);
    });
  }

  function start(silent) {
    state.msg = null;
    if (!silent) countSession();
    coastReset();
    if (!SR) { state.msg = 'Needs Chrome or Edge (speech recognition)'; render(); return; }
    if (!ensureIndex()) { state.msg = 'No lyrics found on this page'; render(); return; }
    state.running = true;
    state.away = false;
    state.reconnecting = false;
    state.heard = '';
    state.lost = false;
    state.tracker.threshold = state.threshold;
    const keep = state.tracker.cur;
    state.tracker.reset(performance.now());
    state.tracker.cur = keep;          // continue from the chosen / last line (↺ goes back to the start)
    state.prevPos = keep >= 0 ? keep : null;
    sp.carry = []; sp.words = []; sp.fails = 0;
    sp.restartFromPos = state.tracker.cur;
    if (keep < 0) scrollToTabStart();   // fresh start: lyrics right under the compact toolbar
    beginSession();
    placeMarkers();
    render();
  }

  function stop() {
    coastReset(); coast.speaking = false;
    state.running = false;
    state.away = false;
    state.reconnecting = false;
    killSession();
    sp.carry = []; sp.words = [];
    state.lost = false;
    placeMarkers();
    render();
  }

  // Leaving the tab (switching tabs, minimising) stops listening; coming back resumes it,
  // but only if it was listening when you left.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (state.running && !state.away) {
        state.away = true;
        saveCarry();
        killSession();
        render();
      }
    } else if (state.running && state.away) {
      state.away = false;
      sp.resumedAt = performance.now();
      sp.fails = 0;
      if (state.tracker) state.tracker.reset(performance.now());   // time away doesn't count as singing time
      beginSession();
      render();
    }
  });

  // ===========================================================================
  // Controls: one set, shown in a tray under UG's toolbar ("Voice scroll" replaces
  // Autoscroll + Speed in every copy of the toolbar, including the pinned one that
  // appears when you scroll down), or, if no toolbar can be found, in a floating panel.
  // ===========================================================================

  const LANGS = [['en-US', 'English'], ['uk-UA', 'Ukrainian'], ['ru-RU', 'Russian'], ['es-ES', 'Spanish'],
    ['de-DE', 'German'], ['fr-FR', 'French'], ['it-IT', 'Italian'], ['pl-PL', 'Polish'], ['pt-BR', 'Portuguese']];

  const ICON_STOP = '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="2" fill="currentColor"/></svg>';
  const ICON_PLAY = '<svg viewBox="0 0 16 16"><path d="M4 2.5 L13.5 8 L4 13.5 Z" fill="currentColor"/></svg>';
  // Same nut-shaped cog as UG's own Settings button.
  const COG_PATH = 'M14.5 2h-9L1 10l4.5 8h9l4.5-8zM10 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6';
  const TRI = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M1.5 3.5 L10.5 3.5 L6 9.5 Z" fill="currentColor"/></svg>';
  const INFO = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="4.9" r=".95" fill="currentColor"/><rect x="7.3" y="6.8" width="1.4" height="4.6" rx=".7" fill="currentColor"/></svg>';

  const RESET = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M2.6 2.4v3.4H6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const TIPS = {
    help: `<b>Using Voice scroll</b><p>Press <b>Start</b> (or <b>Voice scroll</b> in the toolbar) and start singing — the page follows the line you\u2019re on.</p>
      <p>The yellow <b>cogwheel</b> next to Voice scroll opens and closes this panel.</p>
      <p>Lost you? <b>Click the line</b> you\u2019re on to re-sync. With the panel open you can also click a line before you start, to begin there.</p>
      <p><b>↺</b> takes you back to the start of the song.</p>
      <p><kbd>Space</kbd> starts and stops listening while Voice scroll is selected.</p>`,
    conf: `<b>Match confidence</b><p>How sure the extension needs to be that you've moved on before it moves the highlight to the next line.</p>
      <p><b>Strict:</b> waits until more of your recent words fit the line. Steadier, but may lag a little behind you.</p>
      <p><b>Loose:</b> moves on a weaker match. Keeps up better, but jumps to the wrong line more often when it mishears you.</p>
      <p class="sub">Big jumps always need a strong match, whatever the setting.</p>`,
    space: `<b>Space above current line</b><p>How far down the screen your current line sits after each scroll, as a share of the screen height.</p>
      <p><b>Lower:</b> your line sits near the top, so you see more of what's coming next.</p>
      <p><b>Higher:</b> more of the lines you've just sung stay visible above it.</p>`,
  };

  const CSS = `
    :host { all: initial; display: block; font-family: inherit; color: var(--fg); --acc: rgb(255,215,6); --acc-ink: #141417; }
    :host([data-sr]) { --acc: rgb(30,177,54); --acc-ink: #fff; }
    * { box-sizing: border-box; }
    .shell { display: grid; grid-template-rows: 0fr; opacity: 0; transition: grid-template-rows .35s ease, opacity .35s ease; }
    .shell.open { grid-template-rows: 1fr; opacity: 1; }
    .clip { overflow: hidden; min-height: 0; }
    .tray { background: var(--tray); border-radius: 16px; padding: 14px 20px; display: flex; align-items: center;
            gap: 14px 20px; flex-wrap: wrap; font-size: 14px; line-height: 1.35; font-family: inherit; color: var(--fg); }
    .head { display: flex; align-items: center; gap: 16px; }
    .listen { border: 0; border-radius: 12px; width: 58px; height: 58px; padding: 0; display: flex; flex-direction: column;
              align-items: center; justify-content: center; gap: 5px; background: var(--btn); color: #fff;
              font-weight: 600; font-size: 12px; line-height: 1; font-family: inherit; letter-spacing: .2px; cursor: pointer; flex: none;
              transition: background .15s ease; }
    .listen:hover { background: var(--btnh); }
    .listen svg { width: 16px; height: 16px; }
    .st { min-width: 176px; max-width: 250px; display: flex; flex-direction: column; gap: 6px; }
    .st .r1, .st .r2 { display: flex; align-items: center; gap: 8px; }
    .st .r1 { font-weight: 600; }
    .st .ln { color: var(--muted); font-variant-numeric: tabular-nums; }
    .rst { border: 1px solid var(--line); background: var(--bg); color: var(--fg); width: 26px; height: 26px; border-radius: 8px;
           display: grid; place-items: center; padding: 0; cursor: pointer; flex: none; }
    .rst:hover { background: var(--hover); }
    .rst:disabled { opacity: .4; cursor: default; }
    .rst:disabled:hover { background: var(--bg); }
    .tip kbd { font-family: inherit; border: 1px solid var(--line); border-radius: 4px; padding: 0 4px; background: var(--bg); }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: #b5b5bb; flex: none; }
    .on .dot { background: #e5383b; box-shadow: 0 0 0 4px rgba(229,56,59,.18); animation: pulse 1.6s ease-in-out infinite; }
    .on.recon .dot { background: #f0a020; box-shadow: 0 0 0 4px rgba(240,160,32,.2); }
    @keyframes pulse { 50% { box-shadow: 0 0 0 6px rgba(229,56,59,.08); } }
    .heard { color: var(--muted); font-style: italic; font-size: 13px; margin-top: 3px; max-width: 300px;
             white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .hint { color: var(--faint); font-size: 12px; margin-top: 2px; }
    .pill { border: 1px solid var(--line); border-radius: 9999px; height: 36px; padding: 0 12px 0 14px; display: flex;
            align-items: center; gap: 6px; background: var(--bg); cursor: pointer; position: relative; }
    .pill small { color: var(--muted); font-size: 13px; }
    .pill select { appearance: none; -webkit-appearance: none; border: 0; background: transparent; color: var(--fg);
                   font: inherit; font-size: 14px; padding: 0 18px 0 0; cursor: pointer; outline: none; }
    .pill svg { position: absolute; right: 12px; pointer-events: none; }
    .ctl { width: 212px; }
    .lab { display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
    .lab .name { display: inline-flex; align-items: center; white-space: nowrap; }
    .lab .val { color: var(--muted); }
    .info { border: 0; background: transparent; color: var(--faint); padding: 0; margin-left: 6px; width: 18px; height: 18px;
            display: inline-grid; place-items: center; cursor: help; border-radius: 50%; }
    .info:hover, .info:focus-visible, .info.on { color: var(--muted); outline: none; }
    .ends { display: flex; justify-content: space-between; font-size: 11px; color: var(--faint); margin-top: -2px; min-height: 13px; }
    input[type=range] { -webkit-appearance: none; appearance: none; width: 100%; height: 26px; background: transparent;
                        margin: 2px 0 0; cursor: pointer; --p: 50%; }
    input[type=range]::-webkit-slider-runnable-track { height: 6px; border-radius: 3px;
        background: linear-gradient(to right, var(--acc) var(--p), var(--trk) var(--p)); }
    input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 22px; height: 22px; margin-top: -8px;
        border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.4); transition: transform .15s ease; }
    input[type=range]:active::-webkit-slider-thumb { transform: scale(1.12); }
    input[type=range]:focus { outline: none; }
    .tip { position: fixed; z-index: 2147483647; width: 290px; background: var(--tray); color: var(--fg); border-radius: 14px;
           padding: 12px 14px; font-size: 13px; line-height: 1.4; box-shadow: 0 8px 28px rgba(0,0,0,.2);
           border: 1px solid var(--line); opacity: 0; transform: translateY(-4px); pointer-events: none;
           transition: opacity .15s ease, transform .15s ease; font-family: inherit; }
    .tip.show { opacity: 1; transform: none; pointer-events: auto; }
    .tip p { margin: 6px 0 0; }
    .tip .sub { color: var(--muted); }
    .tray { position: relative; padding-bottom: 26px; }
    .vwrap { position: absolute; right: 16px; bottom: 7px; display: flex; align-items: center; gap: 6px; }
    .ver { border: 0; background: transparent; color: var(--faint); font: inherit; font-size: 11px; padding: 0 2px; cursor: pointer;
           border-radius: 4px; font-variant-numeric: tabular-nums; }
    .ver:hover, .ver:focus-visible, .ver.on { color: var(--muted); outline: none; }
    .newb { display: none; background: var(--acc); color: var(--acc-ink); font-size: 9px; font-weight: 700; letter-spacing: .4px;
            border-radius: 9999px; padding: 1px 6px; line-height: 1.4; }
    .isnew .newb { display: inline-block; }
    .wn { position: fixed; z-index: 2147483647; width: 290px; background: var(--tray); color: var(--fg); border-radius: 14px;
          padding: 12px 14px; font-size: 13px; line-height: 1.4; box-shadow: 0 8px 28px rgba(0,0,0,.2); border: 1px solid var(--line);
          opacity: 0; transform: translateY(-4px); pointer-events: none; transition: opacity .15s ease, transform .15s ease; font-family: inherit; }
    .wn.show { opacity: 1; transform: none; pointer-events: auto; }
    .wn.isnew { border-color: var(--acc); box-shadow: 0 0 0 2px var(--acc), 0 8px 28px rgba(0,0,0,.2); }
    .wn ul { margin: 6px 0 0; padding-left: 18px; }
    .wn li { margin: 3px 0; }
    .wn a { color: var(--muted); display: inline-block; margin-top: 8px; font-size: 12px; }
    .wn a:hover { color: var(--fg); }
    .wx { position: absolute; top: 6px; right: 6px; width: 24px; height: 24px; border: 0; border-radius: 50%; background: transparent;
          color: var(--muted); cursor: pointer; font-size: 18px; line-height: 1; padding: 0; }
    .wx:hover { background: var(--hover); color: var(--fg); }
    .wn.isnew .wx { display: none; }
    .gotit { display: none; margin: 10px 0 0 auto; border: 0; border-radius: 8px; padding: 6px 14px; background: var(--acc);
             color: var(--acc-ink); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
    .isnew .gotit { display: block; }
    /* floating fallback */
    /* Songsterr: look like its own narrow top block (white pill, 44 px high, soft shadow) when folded */
    :host([data-sr]) .float { width: 100%; border-radius: 22px; box-shadow: 0 4px 35px rgba(0,0,0,.2); padding: 0 10px 10px; }
    :host([data-sr]) .float.collapsed, :host([data-sr-native]) .float { padding: 0; }   /* the folded bar is a plain 44 px pill, no extra margin below */
    .seg { display: none; border: 1px solid var(--line); border-radius: 9999px; padding: 2px; gap: 2px; background: var(--bg); }
    :host([data-sr]) .seg { display: inline-flex; }
    .fhead .seg button { border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 12px; padding: 3px 10px; border-radius: 9999px; cursor: pointer; width: auto; height: auto; }
    .fhead .seg button.on { background: var(--btn); color: #fff; }
    :host([data-sr-native]) .shell, :host([data-sr-native]) [data-k=fmin] { display: none; }
    /* Songsterr: the hide/show handle in the middle, copied from Songsterr's own: a wide flat chevron of two 18x4 px bars tilted
       15 degrees, no background, grey, filled with our yellow on hover/focus (theirs turns green). Folded, it points up. */
    :host([data-sr]) .fhead { position: relative; }
    :host([data-sr]) .fhead button[data-k=fmin] { position: absolute; left: 50%; top: 8px; margin-left: -22px; width: 44px; height: 28px; border-radius: 0; background: transparent; color: inherit; }
    :host([data-sr]) .fhead button[data-k=fmin] svg { display: none; }
    :host([data-sr]) .fhead button[data-k=fmin]::before, :host([data-sr]) .fhead button[data-k=fmin]::after {
      content: ""; position: absolute; top: 50%; left: 50%; width: 18px; height: 4px; margin-top: -2px; border-radius: 2px; background: #d9d9d9; }
    :host([data-sr]) .fhead button[data-k=fmin]::before { margin-left: -17px; transform: rotate(15deg); }
    :host([data-sr]) .fhead button[data-k=fmin]::after { margin-left: -1px; transform: rotate(-15deg); }
    :host([data-sr]) .float.collapsed .fhead button[data-k=fmin] { transform: scaleY(-1); }
    :host([data-sr]) .fhead button[data-k=fmin]:hover::before, :host([data-sr]) .fhead button[data-k=fmin]:hover::after,
    :host([data-sr]) .fhead button[data-k=fmin]:focus-visible::before, :host([data-sr]) .fhead button[data-k=fmin]:focus-visible::after { background: var(--acc); }
    :host([data-sr]) .fhead button[data-k=fmin]:focus-visible { outline: none; }
    :host([data-sr]) .fhead { height: 44px; padding: 0 4px 0 8px; font-weight: 400; font-size: 15px; }
    :host([data-sr]) .float.collapsed .fhead { padding: 0 6px 0 18px; }
    .float { width: 300px; background: var(--bg); border-radius: 16px; box-shadow: 0 8px 28px rgba(0,0,0,.25); padding: 10px; }
    .fhead { display: flex; align-items: center; justify-content: space-between; padding: 2px 6px 8px; font-weight: 600; }
    .fhead button { border: 0; background: transparent; color: var(--fg); cursor: pointer; width: 28px; height: 28px; }
    .fhead svg { transition: transform .35s ease; }
    .float.collapsed .fhead svg { transform: rotate(180deg); }
    .float .tray { flex-direction: column; align-items: stretch; gap: 14px; padding: 14px 14px 34px; }   /* room for the version label */
    .float .ctl { width: auto; }
    .float .st { min-width: 0; flex: 1; max-width: none; }
    .float .heard { max-width: 190px; }
    .float .pill { align-self: flex-start; }
  `;

  const THEME_LIGHT = { '--fg': '#141417', '--bg': '#fff', '--tray': '#f5f5f7', '--line': '#d9d9de', '--muted': '#7a7a80',
    '--faint': '#9a9aa0', '--trk': '#e4e4e8', '--btn': '#4b4b52', '--btnh': '#5b5b63', '--hover': '#ebebee' };
  const THEME_DARK = { '--fg': '#ececf0', '--bg': '#1d1d21', '--tray': '#26262b', '--line': '#3d3d44', '--muted': '#a0a0a8',
    '--faint': '#7c7c84', '--trk': '#3a3a40', '--btn': '#5a5a62', '--btnh': '#6a6a72', '--hover': '#34343a' };

  function pageIsDark(el) {
    for (let e = el; e; e = e.parentElement) {
      const m = getComputedStyle(e).backgroundColor.match(/[\d.]+/g);
      if (m && (m.length < 4 || +m[3] > 0.5)) return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) < 110;
    }
    return false;
  }

  // The controls (shared by all placements)
  const ctlHost = document.createElement('div');
  ctlHost.setAttribute('data-ugvf', 'controls');
  const root = ctlHost.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${CSS}</style>
    <div class="float" data-k="float" style="display:none">
      <div class="fhead"><span>Voice scroll</span><button data-k="fmin" title="Hide / show">${TRI}</button><span class="seg" data-k="seg" role="group" aria-label="Scroll with"><button data-m="voice">Voice</button><button data-m="native">Auto</button></span></div>
    </div>
    <div class="shell" data-k="shell"><div class="clip"><div class="tray" data-k="tray">
      <div class="head">
        <button class="listen" data-k="btn"></button>
        <div class="st" data-k="st">
          <div class="r1"><span class="dot"></span><span data-k="status"></span><button class="info" data-tip="help" aria-label="How to use Voice scroll">${INFO}</button></div>
          <div class="r2"><span class="ln" data-k="ln"></span><button class="rst" data-k="rst" title="Back to the start" aria-label="Back to the start of the song">${RESET}</button></div>
        </div>
      </div>
      <label class="pill"><small>Sing in</small><select data-k="lang">${LANGS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>
        <svg viewBox="0 0 20 20" width="14" height="14"><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg></label>
      <div class="ctl"><div class="lab"><span class="name">Match confidence<button class="info" data-tip="conf" aria-label="What is Match confidence?">${INFO}</button></span></div>
        <input data-k="thr" type="range" min="0.25" max="0.75" step="0.05" aria-label="Match confidence">
        <div class="ends"><span>Strict</span><span>Loose</span></div></div>
      <div class="ctl"><div class="lab"><span class="name">Space above current line<button class="info" data-tip="space" aria-label="What is Space above current line?">${INFO}</button></span><span class="val" data-k="topv"></span></div>
        <input data-k="top" type="range" min="5" max="60" step="5" aria-label="Space above current line">
        <div class="ends"><span>Lower</span><span>Higher</span></div></div>
      <div class="vwrap"><span class="newb">NEW</span><button class="ver" data-k="ver" aria-label="What\u2019s new in this version"></button></div>
    </div></div></div>
    <div class="tip" data-k="tip" role="tooltip"></div>
    <div class="wn" data-k="wn" role="dialog" aria-label="What\u2019s new"></div>`;
  const ui = {};
  root.querySelectorAll('[data-k]').forEach(el => { ui[el.dataset.k] = el; });
  const host = ctlHost;   // used by scroll-cancel listener

  // Info cards: hover or focus shows; click toggles (for touch screens).
  let tipFor = null, tipPinned = false, tipHideTimer = null;
  function showTip(btn) {
    clearTimeout(tipHideTimer);
    tipFor = btn;
    ui.tip.innerHTML = TIPS[btn.dataset.tip];
    root.querySelectorAll('.info').forEach(b => b.classList.toggle('on', b === btn));
    const r = btn.getBoundingClientRect();
    const w = ui.tip.offsetWidth || 290, vw = window.innerWidth, vh = window.innerHeight;
    let left = Math.min(vw - w - 12, Math.max(12, r.left + r.width / 2 - w / 2));
    ui.tip.style.left = left + 'px';
    ui.tip.style.top = '0px';
    ui.tip.classList.add('show');
    const th = ui.tip.offsetHeight;
    const below = r.bottom + 10;
    ui.tip.style.top = (below + th < vh - 8 ? below : Math.max(8, r.top - th - 10)) + 'px';
  }
  function hideTip(now) {
    clearTimeout(tipHideTimer);
    const go = () => { ui.tip.classList.remove('show'); root.querySelectorAll('.info').forEach(b => b.classList.remove('on')); tipFor = null; tipPinned = false; };
    now ? go() : (tipHideTimer = setTimeout(go, 120));
  }
  root.querySelectorAll('.info').forEach(btn => {
    btn.addEventListener('mouseenter', () => { if (!tipPinned) showTip(btn); });
    btn.addEventListener('mouseleave', () => { if (!tipPinned) hideTip(); });
    btn.addEventListener('focus', () => showTip(btn));
    btn.addEventListener('blur', () => { if (!tipPinned) hideTip(); });
    btn.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      if (tipPinned && tipFor === btn) hideTip(true); else { showTip(btn); tipPinned = true; }
    });
  });
  ui.tip.addEventListener('mouseenter', () => clearTimeout(tipHideTimer));
  ui.tip.addEventListener('mouseleave', () => { if (!tipPinned) hideTip(); });
  document.addEventListener('click', e => { if (tipPinned && !ctlHost.contains(e.target)) hideTip(true); }, true);
  window.addEventListener('scroll', () => { if (tipFor) hideTip(true); }, { passive: true });

  function paintSlider(el) {
    el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%');
  }
  ui.lang.value = LANGS.some(l => l[0] === state.lang) ? state.lang : 'en-US';
  ui.thr.value = String(1 - state.threshold);
  ui.top.value = String(state.topPct);
  ui.topv.textContent = state.topPct + '%';
  paintSlider(ui.thr); paintSlider(ui.top);

  // What's new window: opens on click (and on hover while NEW); once open it stays until closed.
  let wnOpen = false;
  function escHtml(x) { return x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  ui.ver.textContent = VERSION ? 'v' + VERSION : '';
  ui.wn.innerHTML = `<b style="padding-right:22px;display:block">What\u2019s new in ${escHtml(VERSION)}</b><ul>${WHATS_NEW.slice(0, 2).map(b => `<li>${escHtml(b)}</li>`).join('')}</ul>
    <a href="${CHANGELOG_URL}" target="_blank" rel="noopener noreferrer">Full changelog on GitHub \u2197</a>
    <button class="gotit" data-k="gotit">Got it</button>
    <button class="wx" aria-label="Close" title="Close">\u00D7</button>`;
  ui.wn.querySelector('.wx').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); closeWn(); });
  ui.gotit = ui.wn.querySelector('.gotit');
  function syncNewLook() { root.querySelector('.shell').classList.toggle('isnew', isNewVersion()); ui.wn.classList.toggle('isnew', isNewVersion()); }
  function placeWn() {
    if (!wnOpen) return;
    const vr = ui.ver.getBoundingClientRect(), tr = ui.tray.getBoundingClientRect();
    const w = ui.wn.offsetWidth || 290, vw = window.innerWidth, vh = window.innerHeight;
    ui.wn.style.left = Math.max(8, Math.min(vw - w - 8, tr.right - w)) + 'px';
    const h = ui.wn.offsetHeight, below = vr.bottom + 8;
    ui.wn.style.top = (below + h < vh - 8 ? below : Math.max(8, vr.top - h - 8)) + 'px';
  }
  function openWn() { if (wnOpen) return; wnOpen = true; ui.wn.classList.add('show'); ui.ver.classList.add('on'); placeWn(); }
  function closeWn() { wnOpen = false; ui.wn.classList.remove('show'); ui.ver.classList.remove('on'); }
  function clearNew() { store.set('ugvf-new', ''); syncNewLook(); }
  ui.ver.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); wnOpen ? closeWn() : openWn(); });
  const vwrap = ui.ver.parentElement;   // the NEW badge and the version number act as one control
  // Hover opens the window only after the pointer really moves over it. A pointer that just rests there while the panel opens
  // under it (browsers report that as "entering") must not pop it up.
  let hoverMove = 0;
  vwrap.addEventListener('mouseenter', () => { hoverMove = 0; });
  vwrap.addEventListener('mousemove', e => {
    if (!isNewVersion() || wnOpen) return;
    hoverMove += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
    if (hoverMove >= 4) openWn();
  });
  vwrap.querySelector('.newb').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); wnOpen ? closeWn() : openWn(); });
  vwrap.querySelector('.newb').style.cursor = 'pointer';
  ui.gotit.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); clearNew(); closeWn(); });
  document.addEventListener('click', e => { if (wnOpen && !ctlHost.contains(e.target)) closeWn(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && wnOpen) closeWn(); }, true);
  window.addEventListener('scroll', () => placeWn(), { passive: true });
  window.addEventListener('resize', () => placeWn());
  syncNewLook();

  ui.btn.onclick = () => (state.running ? stop() : start());
  ui.rst.onclick = e => { e.preventDefault(); resetToStart(); };
  ui.lang.onchange = () => {
    state.lang = ui.lang.value;
    store.set('ugvf-lang', state.lang);
    if (state.running) { stop(); start(true); }
  };
  ui.thr.oninput = () => {
    paintSlider(ui.thr);
    state.threshold = +(1 - ui.thr.value).toFixed(2);
    store.set('ugvf-thr', state.threshold);
    if (state.tracker) state.tracker.threshold = state.threshold;
  };
  ui.top.oninput = () => {
    paintSlider(ui.top);
    state.topPct = +ui.top.value;
    ui.topv.textContent = state.topPct + '%';
    store.set('ugvf-top', state.topPct);
  };

  function render() {
    const t = state.tracker;
    const n = t ? t.order.length : (state.song ? state.song.order.length : 0);
    const live = state.running && !state.away && !state.msg;
    ui.st.classList.toggle('on', live);
    ui.st.classList.toggle('recon', live && !!state.reconnecting);
    if (state.msg) ui.status.textContent = state.msg;
    else if (state.running && state.away) ui.status.textContent = 'Paused while away · mic off';
    else if (state.running) ui.status.textContent = state.reconnecting ? 'Reconnecting…' : (state.lost ? 'Listening · searching ahead' : 'Listening');
    else ui.status.textContent = 'Stopped · mic off';
    ui.ln.textContent = n ? `Line ${t && t.cur >= 0 ? t.cur + 1 : '–'} of ${n}` : 'Line –';
    ui.rst.disabled = !(t && t.cur >= 0);
    ui.btn.innerHTML = state.running ? `${ICON_STOP}Stop` : `${ICON_PLAY}Start`;
    ui.btn.title = state.running ? 'Stop listening (space bar)' : 'Start listening and scrolling (space bar)';
    const iconInner = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(state.running ? ICON_STOP : ICON_PLAY)[1];
    for (const b of mount.bars) {
      b.dot.style.display = live ? 'inline-block' : 'none';
      if (b.icon.innerHTML !== iconInner) b.icon.innerHTML = iconInner;
      b.smart.title = state.running ? 'Stop listening (space bar)' : 'Start listening and scrolling (space bar)';
    }
  }

  // --- placement ---------------------------------------------------------------

  // open: tray state in the normal toolbar (remembered). pinOpen: tray in the pinned toolbar —
  // closed by default, opens only when you click the cogwheel there; resets when the pinned bar hides.
  const mount = { mode: null, open: isNewVersion(), pinOpen: false, bars: [], active: null };

  function openFor(b) { return b ? (b.pinned ? mount.pinOpen : mount.open) : false; }
  function trayVisibleOpen() {
    if (mount.mode === 'float') return !ui.float.classList.contains('collapsed');
    return mount.mode === 'toolbar' && openFor(mount.active);
  }

  function setTheme(refEl) {
    const th = pageIsDark(refEl) ? THEME_DARK : THEME_LIGHT;
    for (const k in th) ctlHost.style.setProperty(k, th[k]);
  }

  // Read the colours the page actually shows right now, and match them.
  function effectiveBg(el) {
    for (let e = el; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      const m = c.match(/[\d.]+/g);
      if (m && (m.length < 4 || +m[3] > 0.5)) return c;
    }
    return 'rgb(255, 255, 255)';
  }
  let colorSig = '';
  function syncColors() {
    if (mount.mode === 'float') {
      setTheme(document.body);
      ctlHost.style.setProperty('--bg', pageIsDark(document.body) ? '#1d1d21' : '#fff');
      colorSig = 'f' + effectiveBg(document.body);
      return;
    }
    let sig = '';
    for (const b of mount.bars) {
      if (!b.bar.isConnected) continue;
      const saved = b.bar.style.borderBottom;
      b.bar.style.borderBottom = b.barBorderInline;            // read the toolbar's own divider line
      const cs = getComputedStyle(b.bar);
      b.border = `${cs.borderBottomWidth} ${cs.borderBottomStyle} ${cs.borderBottomColor}`;
      b.bar.style.borderBottom = saved;
      const bg = effectiveBg(b.bar);
      b.trayEl.style.background = bg;
      if (openFor(b) && mount.active === b) b.trayEl.style.borderBottom = b.border;
      sig += bg + b.border;
    }
    if (mount.active) setTheme(mount.active.bar);
    colorSig = sig;
  }
  function colorsChanged() {
    if (mount.mode === 'float') return colorSig !== 'f' + effectiveBg(document.body);
    return mount.bars.some(b => b.bar.isConnected && !colorSig.includes(effectiveBg(b.bar)));
  }
  new MutationObserver(debounce(() => syncColors(), 60))
    .observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-theme', 'class'] });
  setInterval(() => { if (mount.mode && colorsChanged()) syncColors(); }, 1500);

  // Every copy of UG's toolbar: the normal one and the pinned one shown when scrolled down.
  // UG's Autoscroll button: found by its label, or — when the label differs (it reads "Pause" while
  // UG's own autoscroll runs, or UG is shown in another language) — as the icon button right before Speed.
  function isSpeedBox(el) {
    return !!el && el.getAttribute('role') === 'spinbutton' && (/speed/i.test(el.textContent) || el.getAttribute('aria-valuemin') === '0.1');
  }
  // UG's newer toolbar: no Autoscroll/Speed. A yellow Play button ("Pause" while it runs) sits next to a mode
  // button ("Original" / "My tempo") that opens a menu. Play is where our Voice scroll goes.
  // UG's mode button: text "Original"/"My tempo" (Play layout) or an icon button labelled "Change auto-scroll mode"
  // (Autoscroll + Speed layout, shown when "My tempo" is the mode).
  const MODE_RE = /^\s*(original|my tempo|scroll type|voice scroll)\s*$/i;
  function ownText(el) {
    if (!el.querySelector('[data-ugvf]')) return el.textContent;
    const c = el.cloneNode(true);
    c.querySelectorAll('[data-ugvf]').forEach(x => x.remove());
    return c.textContent;
  }
  function isModeBtn(x) {
    return x.tagName === 'BUTTON' && !x.closest('[data-ugvf]') && !x.hasAttribute('data-ugvf') &&
      (/auto[\s-]?scroll mode/i.test(x.getAttribute('aria-label') || '') || MODE_RE.test(ownText(x)));
  }
  function modeButtonOf(play) {
    const g = play.parentElement;
    return g ? [...g.querySelectorAll('button')].find(x => x !== play && isModeBtn(x)) || null : null;
  }
  function isPlayBtn(b) {
    return /^\s*(play|pause)\s*$/i.test(b.textContent) && !!b.querySelector('svg') && !!modeButtonOf(b);
  }
  function isNativeAuto(b) {
    if (b.closest('[data-ugvf]') || mount.bars.some(x => x.auto === b)) return false;
    const t = b.textContent.trim();
    if (/^auto[\s-]?scroll/i.test(t) && t.length <= 24) return true;   // "Autoscroll", "Auto-scroll", "Autoscroll PRO"
    if (/auto[\s-]?scroll/i.test(b.getAttribute('aria-label') || '') && !/mode/i.test(b.getAttribute('aria-label') || '')) return true;
    if (isPlayBtn(b)) return true;
    return !!b.querySelector('svg') && isSpeedBox(b.nextElementSibling);
  }
  function findToolbars() {
    const autos = [...document.querySelectorAll('button')].filter(isNativeAuto);
    const out = [];
    for (const auto of autos) {
      let speed = isSpeedBox(auto.nextElementSibling) ? auto.nextElementSibling : null;
      for (let e = auto.parentElement, i = 0; e && i < 3 && !speed; e = e.parentElement, i++)
        speed = [...e.querySelectorAll('[role=spinbutton]')].find(isSpeedBox) || null;
      let bar = null;
      for (let e = auto.parentElement, i = 0; e && i < 6; e = e.parentElement, i++)
        if (parseFloat(getComputedStyle(e).borderBottomWidth) > 0) { bar = e; break; }
      if (!bar) bar = auto.parentElement && auto.parentElement.parentElement && auto.parentElement.parentElement.parentElement;
      // never use <body>/<html> (or something above them) as the "toolbar": the tray goes after it
      if (bar && (bar === document.body || bar === document.documentElement || !bar.parentElement)) bar = auto.parentElement;
      const modeBtn = [...bar.querySelectorAll('button')].find(x => x !== auto && isModeBtn(x)) || null;
      if (bar && bar !== document.body && bar.parentElement) out.push({ auto, speed, bar, modeBtn });
    }
    return out;
  }

  function isPinned(el) {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const pos = getComputedStyle(e).position;
      if (pos === 'fixed' || pos === 'sticky') return true;
    }
    return false;
  }

  function makeSmart(auto) {
    const smart = auto.cloneNode(true);
    smart.removeAttribute('id');
    smart.removeAttribute('aria-pressed');
    smart.style.display = '';
    smart.setAttribute('data-ugvf', 'smart');
    // Icon: the widget's own play / stop icon, kept in UG's svg so it gets UG's icon size and spacing.
    let icon = smart.querySelector('svg');
    if (!icon) {
      icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      Object.assign(icon.style, { width: '16px', height: '16px', marginRight: '6px' });
      smart.prepend(icon);
    }
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(ICON_PLAY)[1];
    let label = [...smart.querySelectorAll('span')].find(s => /autoscroll|pause/i.test(s.textContent))
      || [...smart.querySelectorAll('span')].find(s => s.textContent.trim());
    if (label) label.textContent = 'Voice scroll';
    else { [...smart.childNodes].forEach(n => n !== icon && n.remove()); label = document.createElement('span'); label.textContent = 'Voice scroll'; smart.append(label); }
    const dot = document.createElement('span');
    Object.assign(dot.style, { display: 'none', width: '7px', height: '7px', borderRadius: '50%', background: '#e5383b',
      marginLeft: '8px', verticalAlign: 'middle' });
    dot.title = 'Listening';
    label.after(dot);

    // Round yellow cogwheel button, as tall as Voice scroll: opens and closes the panel.
    const cog = auto.cloneNode(true);
    cog.removeAttribute('id');
    cog.removeAttribute('aria-pressed');
    cog.style.display = '';
    cog.setAttribute('data-ugvf', 'cog');
    cog.setAttribute('aria-label', 'Voice scroll settings');
    cog.title = 'Voice scroll settings';
    cog.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true" style="width:18px;height:18px;transition:transform .35s ease"><path fill-rule="evenodd" clip-rule="evenodd" d="${COG_PATH}" fill="currentColor"/></svg>`;
    const h = auto.getBoundingClientRect().height || 36;
    Object.assign(cog.style, { width: h + 'px', height: h + 'px', minWidth: h + 'px', padding: '0', borderRadius: '50%',
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0' });
    return { smart, icon, dot, cog, cogIcon: cog.firstElementChild };
  }

  function setBarOpenLook(b, open) {
    b.cogIcon.style.transform = open ? 'rotate(90deg)' : '';
    b.cog.setAttribute('aria-expanded', String(open));
  }

  // ---- Voice scroll mode -------------------------------------------------------------------------------
  // UG's mode button ("Original" / "My tempo") opens a menu. We add a third row, "Voice scroll", and select it
  // by default on every page load. While it is selected: UG's Play and Speed are hidden, our Voice scroll + cog
  // show, and UG's mode button reads "Scroll type". In UG's own modes our controls are hidden and UG's toolbar is
  // back to normal. Without a mode button (signed-out UG) our controls always replace UG's Autoscroll and Speed.
  let voiceOn = IS_SR ? store.get('ugvf-sr-mode', 'voice') !== 'native' : true;   // Songsterr: the selected mode survives reloads

  function initModeLabel(b) {
    if (!b.modeBtn) return;
    const spans = [...b.modeBtn.querySelectorAll('span')].filter(sp => sp.textContent.trim() && !sp.closest('[data-ugvf]'));
    b.nativeLabel = spans[spans.length - 1] || null;
    if (b.nativeLabel) {
      b.modeLabel = b.nativeLabel.cloneNode(false);
      b.modeLabel.removeAttribute('id');
      b.modeLabel.setAttribute('data-ugvf', 'modelabel');
      b.modeLabel.textContent = 'Scroll type';
      b.nativeLabel.after(b.modeLabel);
    } else {
      // Icon-only button (My tempo layout: just an arrow in a grey circle). The text goes next to the button, on the
      // toolbar's own background, so the circle stays a circle and the button doesn't resize on hover.
      const cs = getComputedStyle(b.modeBtn);
      b.modeLabel = document.createElement('span');
      b.modeLabel.setAttribute('data-ugvf', 'modelabel');
      b.modeLabel.textContent = 'Scroll type';
      Object.assign(b.modeLabel.style, { whiteSpace: 'nowrap', marginLeft: '2px', marginRight: '4px', alignSelf: 'center',
        fontSize: '15px', lineHeight: '20px', fontWeight: '500', color: cs.color, fontFamily: 'inherit' });   // same as UG's "Original" label
      b.modeBtn.after(b.modeLabel);
    }
  }

  function applyBarMode(b) {
    const v = voiceOn || !b.modeBtn;
    // Without a mode menu (signed-out UG) Voice scroll replaces UG's Autoscroll and Speed for good (decided with Andrii).
    const hideNative = v;
    const set = (el, val) => { if (el && el.style.display !== val) el.style.display = val; };
    set(b.auto, hideNative ? 'none' : '');
    if (b.speed && b.speed.isConnected) set(b.speed, hideNative ? 'none' : '');
    set(b.smart, v ? '' : 'none');
    set(b.cog, v ? 'inline-flex' : 'none');
    set(b.trayEl, v ? '' : 'none');
    if (b.modeLabel) { set(b.modeLabel, v ? '' : 'none'); set(b.nativeLabel, v ? 'none' : ''); }
    // My tempo layout: UG's pill shrinks its right padding on hover (room for the speed stepper). With the stepper hidden
    // that made the pill jump in size under the mouse, so keep the resting padding while Voice scroll is on.
    if (b.modeLabel && !b.nativeLabel && b.modeBtn && b.modeBtn.parentElement) {
      const pill = b.modeBtn.parentElement;
      if (v) pill.style.setProperty('padding-right', '16px', 'important'); else pill.style.removeProperty('padding-right');
    }
    // My tempo layout: the speed label / slider / stepper sit next to the mode button. Hide them while Voice scroll is on.
    if (b.modeBtn && b.modeBtn.parentElement) {
      b.hid = b.hid || [];
      if (v) {
        for (const x of b.modeBtn.parentElement.children)
          if (x !== b.modeBtn && x !== b.auto && !x.hasAttribute('data-ugvf') && x.style.display !== 'none') { x.style.display = 'none'; b.hid.push(x); }
      } else { for (const x of b.hid) x.style.display = ''; b.hid = []; }
    }
  }

  function setVoice(on) {
    if (voiceOn === on) return;
    voiceOn = on;
    if (!on && state.running) stop();
    if (!on) restoreMenuSelection();
    for (const b of mount.bars) applyBarMode(b);
    syncVoiceClass();
    placeMarkers();
    render();
  }

  // While Voice scroll is on we show UG's rows as unselected. Remember what UG had, and put it back afterwards.
  function restoreMenuSelection() {
    for (const o of document.querySelectorAll('[data-ugvf-was]')) {
      o.setAttribute('aria-selected', o.getAttribute('data-ugvf-was'));
      o.removeAttribute('data-ugvf-was');
    }
  }

  let pickTimer = 0;
  function pickedUgRow() {
    if (!voiceOn) return;
    clearTimeout(pickTimer);
    // After UG has handled the press itself. If UG leaves its menu open (e.g. the mode didn't change), close it.
    pickTimer = setTimeout(() => {
      setVoice(false);
      setTimeout(() => { if (document.querySelector('[role=listbox][data-ugvf-menu]')) closeModeMenu(); }, 250);
    }, 0);
  }

  function closeModeMenu() {
    const mb = [...document.querySelectorAll('button[aria-expanded=true]')].find(isModeBtn);
    if (mb) mb.click();
    setTimeout(() => {
      const lb = document.querySelector('[role=listbox][data-ugvf-menu]');
      if (lb && lb.isConnected) lb.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    }, 200);
  }

  // Add the "Voice scroll" row to UG's mode menu whenever it is open.
  function ensureMenu() {
    for (const lb of document.querySelectorAll('[role=listbox]')) {
      if (lb.closest('[data-ugvf]')) continue;
      const rows = [...lb.querySelectorAll('[role=option]')].filter(o => !o.closest('[data-ugvf=menurow]'));
      if (!rows.length || !rows.some(o => /my tempo|original song/i.test(o.textContent))) continue;
      lb.setAttribute('data-ugvf-menu', '1');
      let ours = lb.querySelector('[data-ugvf=menurow]');
      if (!ours) {
        // Clone UG's first row ("My tempo"), which is always available, so ours looks the same (never greyed out).
        // It goes second, above "Original song" and the "Request this song" button that belongs to it.
        const firstRow = rows.find(o => !o.hasAttribute('aria-disabled')) || rows[0];
        let wrap = firstRow; while (wrap.parentElement && wrap.parentElement !== lb) wrap = wrap.parentElement;
        const sep = lb.querySelector('[role=separator]');
        const wrapC = wrap.cloneNode(true);
        wrapC.setAttribute('data-ugvf', 'menurow');
        const opt = wrapC.matches('[role=option]') ? wrapC : wrapC.querySelector('[role=option]');
        for (const at of ['id', 'data-key', 'data-collection', 'data-disabled', 'aria-disabled']) opt.removeAttribute(at);
        const spans = [...opt.querySelectorAll('span')];
        if (spans[0]) spans[0].textContent = 'Voice scroll';
        if (spans[1]) spans[1].textContent = 'Page scrolls automatically as you sing';
        opt.setAttribute('data-ugvf-opt', '1');
        const sepAfterFirst = wrap.nextElementSibling && wrap.nextElementSibling.matches('[role=separator]') ? wrap.nextElementSibling : null;
        if (sepAfterFirst) { sepAfterFirst.after(wrapC); if (sep) wrapC.after(sep.cloneNode(true)); }
        else { wrap.after(wrapC); if (sep) wrap.after(sep.cloneNode(true)); }
        ours = wrapC;
        const choose = e => { e.preventDefault(); e.stopPropagation(); setVoice(true); closeModeMenu(); };
        wrapC.addEventListener('click', choose, true);
        wrapC.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') choose(e); }, true);
        // Picking one of UG's own modes turns Voice scroll off.
        // UG's menu is React-managed and may close on the press itself, before a click arrives, so also listen early.
        // UG selects on the press itself and then removes the menu, so the release may never reach it: react to the press.
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) lb.addEventListener(type, e => {
          const o = e.target.closest && e.target.closest('[role=option]');
          if (o && !o.closest('[data-ugvf=menurow]') && !o.hasAttribute('aria-disabled')) pickedUgRow();   // a greyed-out row can't be chosen
        }, true);
        lb.addEventListener('keydown', e => {
          if ((e.key === 'Enter' || e.key === ' ') && document.activeElement && document.activeElement.matches('[role=option]') &&
              !document.activeElement.closest('[data-ugvf=menurow]') && !document.activeElement.hasAttribute('aria-disabled')) pickedUgRow();
        }, true);
      }
      const mine = ours.matches('[role=option]') ? ours : ours.querySelector('[role=option]');
      mine.setAttribute('aria-selected', String(voiceOn));
      for (const o of rows) {
        if (!voiceOn) continue;
        if (o.getAttribute('aria-selected') === 'true') { o.setAttribute('data-ugvf-was', 'true'); o.setAttribute('aria-selected', 'false'); }
      }
    }
  }

  function addBar(tb) {
    try { return addBarUnsafe(tb); }
    catch (err) {
      console.warn('[Voice Scroll] could not mount toolbar', err);
      if (tb.auto) tb.auto.style.display = '';
      if (tb.speed) tb.speed.style.display = '';
      if (tb.auto && tb.auto.parentElement) tb.auto.parentElement.querySelectorAll('[data-ugvf]').forEach(el => el.remove());
      return null;
    }
  }
  function addBarUnsafe(tb) {
    const { auto, speed, bar, modeBtn } = tb;
    const { smart, icon, dot, cog, cogIcon } = makeSmart(auto);
    auto.after(smart);
    smart.after(cog);
    const gap = getComputedStyle(auto.parentElement).columnGap;
    if (!gap || gap === 'normal' || parseFloat(gap) === 0) cog.style.marginLeft = '8px';
    const cs = getComputedStyle(bar);
    const trayEl = document.createElement('div');
    trayEl.setAttribute('data-ugvf', 'tray');
    Object.assign(trayEl.style, { paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight, paddingTop: '0', paddingBottom: '0',
      borderBottom: 'none', background: effectiveBg(bar) });
    bar.after(trayEl);
    const b = { auto, speed, bar, modeBtn, kind: isPlayBtn(auto) ? 'play' : 'auto', smart, icon, dot, cog, cogIcon, trayEl, pinned: isPinned(bar),
      border: `${cs.borderBottomWidth} ${cs.borderBottomStyle} ${cs.borderBottomColor}`,
      padB: cs.paddingBottom || '16px', barBorderInline: bar.style.borderBottom || '' };
    // Voice scroll: start right away with the current settings (or stop, while listening).
    smart.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      if (state.running) { stop(); return; }
      start();
      // Couldn't start (no lyrics, no speech recognition): open the panel so the reason is visible.
      if (state.msg && !openFor(b)) { if (mount.active !== b) placeTray(b); setTrayOpen(true); }
    }, true);
    // Cogwheel: open / close the panel.
    cog.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      if (mount.active !== b) placeTray(b);
      setTrayOpen(!openFor(b));
    }, true);
    mount.bars.push(b);
    initModeLabel(b);
    applyBarMode(b);
    return b;
  }

  function removeBar(b) {
    if (b.auto) b.auto.style.display = '';
    if (b.speed) b.speed.style.display = '';
    if (b.hid) for (const x of b.hid) x.style.display = '';
    if (b.modeLabel && !b.nativeLabel && b.modeBtn && b.modeBtn.parentElement) b.modeBtn.parentElement.style.removeProperty('padding-right');
    if (b.modeLabel) b.modeLabel.remove();
    if (b.nativeLabel) b.nativeLabel.style.display = '';
    if (b.bar) b.bar.style.borderBottom = b.barBorderInline;
    b.smart.remove();
    b.cog.remove();
    b.trayEl.remove();
    mount.bars = mount.bars.filter(x => x !== b);
    if (mount.active === b) mount.active = null;
  }

  function barVisible(b) {
    if (!b.bar.isConnected) return false;
    const r = b.bar.getBoundingClientRect();
    if (r.height === 0 || r.bottom <= 2 || r.top >= window.innerHeight) return false;
    const cs = getComputedStyle(b.bar);
    return cs.visibility !== 'hidden' && +cs.opacity > 0.05;
  }

  // Which toolbar should hold the tray: the pinned one while it's showing, otherwise the normal one.
  function pickActive() {
    const vis = mount.bars.filter(barVisible);
    return vis.find(b => b.pinned) || vis[0] || mount.bars.find(b => !b.pinned) || mount.bars[0] || null;
  }

  const TRAY_GAP = '8px';   // space between the open panel and the lines above and below it

  function applyBarState(b, open, animate) {
    setBarOpenLook(b, open);
    if (open) {
      b.bar.style.borderBottom = 'none';
      b.trayEl.style.borderBottom = b.border;
      b.trayEl.style.paddingTop = TRAY_GAP;       // same gap above the panel as below it
      b.trayEl.style.paddingBottom = TRAY_GAP;
    } else {
      const done = () => {
        if (openFor(b) && mount.active === b) return;
        b.bar.style.borderBottom = b.barBorderInline; b.trayEl.style.borderBottom = 'none'; b.trayEl.style.paddingBottom = '0'; b.trayEl.style.paddingTop = '0';
      };
      animate ? setTimeout(done, 360) : done();
    }
  }

  // Move the controls under toolbar b (instant, e.g. when the pinned toolbar appears while scrolling).
  function placeTray(b) {
    if (!b) return;
    const prev = mount.active;
    mount.active = b;
    // Leaving the normal toolbar's spot empty would make the whole page jump up by the panel's height
    // (in the middle of a scroll, too). Keep that spot's height until the panel comes back.
    if (prev && prev !== b && !prev.pinned && prev.trayEl.isConnected && ctlHost.parentElement === prev.trayEl)
      prev.trayEl.style.height = prev.trayEl.getBoundingClientRect().height + 'px';
    if (!b.pinned) b.trayEl.style.height = '';
    if (ctlHost.parentElement !== b.trayEl) b.trayEl.appendChild(ctlHost);
    syncColors();
    if (prev && prev !== b) applyBarState(prev, false, false);
    for (const x of mount.bars) setBarOpenLook(x, openFor(x) && x === b);
    const open = openFor(b);
    ui.shell.style.transition = 'none';
    ui.shell.classList.toggle('open', open);
    void ui.shell.offsetHeight;
    ui.shell.style.transition = '';
    applyBarState(b, open, false);
    placeMarkers();
  }

  function setTrayOpen(open, animate = true) {
    if (mount.mode !== 'toolbar') return;
    const b = mount.active || pickActive();
    if (!b) return;
    if (mount.active !== b) placeTray(b);
    if (b.pinned) mount.pinOpen = open;
    else { mount.open = open; }
    if (!open) { hideTip(true); closeWn(); }
    setBarOpenLook(b, open);
    if (open) { applyBarState(b, true, animate); ui.shell.classList.add('open'); }
    else { ui.shell.classList.remove('open'); applyBarState(b, false, animate); }
    if (open && !state.tracker && findTabEl()) ensureIndex();
    placeMarkers();
    render();
  }

  function mountToolbars(tbs) {
    unmountFloat();
    for (const tb of tbs) addBar(tb);
    if (!mount.bars.length) return false;   // every attempt failed: stay as we are (floating fallback)
    ui.float.style.display = 'none';
    ui.float.after(ui.shell);
    mount.mode = 'toolbar';
    placeTray(pickActive());
    render();
    return true;
  }

  function unmountToolbars() {
    for (const b of mount.bars.slice()) removeBar(b);
    if (mount.mode === 'toolbar') mount.mode = null;
  }

  // While scrolling, keep the tray under whichever toolbar is showing.
  let swapRaf = 0;
  window.addEventListener('scroll', () => {
    if (mount.mode !== 'toolbar' || swapRaf) return;
    swapRaf = requestAnimationFrame(() => {
      swapRaf = 0;
      const b = pickActive();
      if (b && b !== mount.active) {
        if (!b.pinned) mount.pinOpen = false;
        placeTray(b);
      }
    });
  }, { passive: true });

  function mountFloat() {
    unmountToolbars();
    if (mount.mode === 'float') return;
    const fl = document.createElement('div');
    fl.setAttribute('data-ugvf', 'float');
    const stack = IS_SR ? srStack() : null;
    if (stack) {
      // Songsterr: sit in its own right-hand panel, between the top block (view menu, droplet, star) and the controls block.
      ctlHost.setAttribute('data-sr', '');
      Object.assign(fl.style, { position: 'fixed', zIndex: 72 });   // just under Songsterr's own blocks (73), so their shadows fall over us, not cut by us; raised while our popups are open
      fl.appendChild(ctlHost);
      document.body.appendChild(fl);
    } else {
      Object.assign(fl.style, { position: 'fixed', right: '16px', zIndex: 2147483647 }, IS_SR ? { top: '16px' } : { bottom: '16px' });
      fl.appendChild(ctlHost);
      document.body.appendChild(fl);
    }
    ui.float.style.display = '';
    ui.float.appendChild(ui.shell);
    const collapsed = !isNewVersion();   // starts folded, like the toolbar panel (open only while NEW shows)
    ui.float.classList.toggle('collapsed', collapsed);
    ui.shell.classList.toggle('open', !collapsed);
    ui.fmin.onclick = () => {
      const c = ui.float.classList.toggle('collapsed');
      ui.shell.classList.toggle('open', !c);
      placeMarkers();
    };
    root.querySelectorAll('.seg button').forEach(b => { b.onclick = e => { e.preventDefault(); e.stopPropagation(); srSetMode(b.dataset.m === 'voice'); }; });
    srApplyMode();
    Object.assign(mount, { mode: 'float', floatEl: fl });
    syncColors();
    render();
  }

  function unmountFloat() {
    if (mount.mode !== 'float') return;
    mount.floatEl.remove();
    if (IS_SR) srUnplace();
    mount.mode = null;
  }

  // Keep the placement right as UG's page (a React app) renders and re-renders.
  let firstSeen = performance.now();
  let lastHref = location.href;
  function ensureMount() {
    // UG often opens the next song without reloading the page: start fresh for it.
    if (location.href !== lastHref) {
      lastHref = location.href;
      if (state.running) stop();
      state.tracker = null; state.song = null; state.pre = null; state.prevPos = null;
      state.lastGuess = -1; state.heard = ''; state.msg = null;
      firstSeen = performance.now();
      placeMarkers(); render();
    }
    if (mount.mode === 'toolbar') {
      // Drop toolbars React removed or replaced; keep the originals hidden.
      for (const b of mount.bars.slice()) {
        // UG swaps its toolbar between layouts when the mode changes (Play + "Original" <-> Autoscroll + mode icon + Speed),
        // and may reuse our elements' neighbours. If this bar no longer matches what we mounted, start it over.
        if (b.bar.isConnected && b.auto.isConnected) {
          const kind = isPlayBtn(b.auto) ? 'play' : 'auto';
          const curMode = [...b.bar.querySelectorAll('button')].find(x => x !== b.auto && isModeBtn(x)) || null;
          if (kind !== b.kind || curMode !== b.modeBtn) { const hadTray = mount.active === b; removeBar(b); if (hadTray) mount.active = null; continue; }
          if (b.smart.previousElementSibling !== b.auto) b.auto.after(b.smart);
          if (b.smart.nextElementSibling !== b.cog) b.smart.after(b.cog);
        }
        if (!b.bar.isConnected || !b.auto.isConnected || !b.smart.isConnected || !b.cog.isConnected || !b.trayEl.isConnected) {
          const hadTray = mount.active === b;
          removeBar(b);
          if (hadTray) mount.active = null;
          continue;
        }
        applyBarMode(b);
      }
      // Any new copy of the toolbar (e.g. the pinned one appearing) gets a Voice scroll too.
      const fresh = findToolbars();
      for (const tb of fresh) addBar(tb);
      if (!mount.bars.length) { mount.mode = null; }
      else {
        const b = pickActive();
        if (b && (b !== mount.active || ctlHost.parentElement !== b.trayEl)) { if (!b.pinned) mount.pinOpen = false; placeTray(b); }
        if (fresh.length) render();
        return;
      }
    }
    const tbs = findToolbars();
    if (tbs.length && mountToolbars(tbs)) {
      if (!state.tracker && findTabEl()) { ensureIndex(); render(); }   // so the panel can show "Line – of N"
      return;
    }
    if (IS_SR && mount.mode === 'float' && !findTabEl()) {   // switched to a view with no chords text
      if (state.running) stop();
      unmountFloat();
      state.tracker = null; state.song = null; state.pre = null; state.prevPos = null; state.lastGuess = -1; placeMarkers();
    }
    if (IS_SR) {
      srPreferChords();
      if (mount.mode === 'float' && mount.floatEl) {   // keep the panel in Songsterr's stack if React re-rendered it
        const st = srStack();
        if (!mount.floatEl.isConnected || !st) unmountFloat();
      }
    }
    // No toolbar: fall back to the floating panel once the page has had time to load.
    if (!mount.mode && performance.now() - firstSeen > 4000 && findTabEl()) {
      mountFloat();
      if (!state.tracker) { ensureIndex(); render(); }
    }
  }
  // A toolbar copy that just appeared (the pinned one, when you scroll down) or just went away is
  // handled right in the observer, which runs before the browser paints — so UG's Autoscroll
  // never shows, not even for a frame. Everything else goes through a throttled check.
  const ensureMountSoon = throttle(() => { ensureMount(); ensureMenu(); }, 150);
  function touchesToolbar(muts) {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1 || n.closest('[data-ugvf]')) continue;
        if (n.tagName === 'BUTTON' ? isNativeAuto(n) : [...n.querySelectorAll('button')].some(isNativeAuto)) return true;
      }
      for (const n of m.removedNodes)
        if (n.nodeType === 1 && mount.bars.some(b => n === b.bar || n.contains(b.bar))) return true;
    }
    return false;
  }
  function touchesMenu(muts) {
    for (const m of muts)
      for (const n of m.addedNodes)
        if (n.nodeType === 1 && !n.closest('[data-ugvf]') && (n.matches('[role=listbox]') || n.querySelector('[role=listbox]'))) return true;
    return false;
  }
  new MutationObserver(muts => {
    if (touchesMenu(muts)) ensureMenu();
    if (touchesToolbar(muts)) ensureMount(); else ensureMountSoon();
  })
    .observe(document.documentElement, { childList: true, subtree: true });
  setInterval(ensureMount, 2000);
  ensureMount();

  // Space starts/stops only the scroll mode selected in UG's menu. UG's own handler (Autoscroll in My tempo, the video in
  // Original song, even while Voice scroll is selected) is left alone in its own modes. While Voice scroll is selected
  // (or UG has no mode menu: signed-out) we catch space first, in the capture phase, and UG never sees it.
  const SPACE_SKIP = 'input,textarea,select,button,a,summary,[contenteditable],[role=button],[role=option],[role=slider],' +
    '[role=spinbutton],[role=textbox],[role=listbox],[role=menuitem],[role=checkbox],[role=switch],[role=tab]';
  // The whole press is taken, not just keydown: UG may act on keypress or keyup, and a focused button would otherwise
  // "click" on keyup. Our own buttons (data-ugvf) count as the page here: space on them does the same as anywhere.
  function spaceHandled(e) {
    if (e.key !== ' ' && e.code !== 'Space') return false;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return false;
    const t = e.target;
    const own = t && t.nodeType === 1 && t.closest('[data-ugvf]');
    const tab = findTabEl();
    const inTab = t && t.nodeType === 1 && tab && tab.contains(t);     // UG's lyric lines are role=button spans: still ours
    if (!own && !inTab && t && t.nodeType === 1 && (t.isContentEditable || t.closest(SPACE_SKIP))) return false;
    const hasModeMenu = mount.bars.some(b => b.modeBtn && b.modeBtn.isConnected);
    if (hasModeMenu && !voiceOn) return false;      // UG's mode selected: UG handles space itself
    if (IS_SR && !voiceOn) return false;            // Songsterr's autoscroll selected: Songsterr handles space itself
    if (!mount.bars.length && mount.mode !== 'float') return false;           // our toolbar isn't on the page
    return true;
  }
  ['keydown', 'keypress', 'keyup'].forEach(type => window.addEventListener(type, e => {
    if (e.key === 'Enter' && e.target && e.target.nodeType === 1 && voiceSelected()) {
      const tab = findTabEl();
      if (tab && tab.contains(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    }
    const handled = spaceHandled(e);
    if (!handled) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (type !== 'keydown' || e.repeat) return;
    state.running ? stop() : start();
  }, true));

  // After a pick in UG's Scroll type dialog, UG hands focus back to the Scroll type button, and the next space press would
  // reopen the dialog instead of starting the selected mode. Focus that the page returns by itself (no pointer press or
  // Tab key on the button just before) is taken off the button again, in every mode.
  let modeBtnTouchedAt = 0;
  const isModeBtnEl = t => !!(t && t.nodeType === 1 && mount.bars.some(b => b.modeBtn && (b.modeBtn === t || b.modeBtn.contains(t))));
  ['pointerdown', 'mousedown'].forEach(ev => document.addEventListener(ev, e => { if (isModeBtnEl(e.target)) modeBtnTouchedAt = performance.now(); }, true));
  document.addEventListener('keydown', e => { if (e.key === 'Tab' && isModeBtnEl(document.activeElement)) modeBtnTouchedAt = performance.now(); }, true);
  document.addEventListener('focusin', e => {
    const t = e.target;
    if (!isModeBtnEl(t) || performance.now() - modeBtnTouchedAt < 600) return;
    setTimeout(() => {
      const ae = document.activeElement;
      if (ae && isModeBtnEl(ae) && ae.blur) {
        ae.blur();
      }
    }, 0);
  }, true);

  // While Voice scroll is selected, UG's own line highlight (left over from its video/autoscroll modes) is hidden: only our
  // highlight shows. Done in CSS, so it needs no knowledge of UG's class names and UG's own state is left untouched; the
  // highlight is back as soon as another mode is selected. Chord badges (data-name) keep their look.
  const hideUgStyle = document.createElement('style');
  hideUgStyle.setAttribute('data-ugvf', 'style');
  hideUgStyle.textContent = 'html.ugvf-voice pre[data-ugvf-tab] span:not([data-name]):not([data-name] *) ' +
    '{ background: none !important; background-color: transparent !important; box-shadow: none !important; }';
  (document.head || document.documentElement).appendChild(hideUgStyle);
  let lastVoiceCls = null;
  function syncVoiceClass() {
    const on = voiceSelected();
    const tab = findTabEl();
    if (tab && !tab.hasAttribute('data-ugvf-tab')) tab.setAttribute('data-ugvf-tab', '');
    if (on === lastVoiceCls) return;
    lastVoiceCls = on;
    document.documentElement.classList.toggle('ugvf-voice', on);
  }
  setInterval(syncVoiceClass, 500);
  syncVoiceClass();
})();
