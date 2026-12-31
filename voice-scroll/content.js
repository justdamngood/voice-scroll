// Voice Scroll for Guitar Tabs — listens to you sing and scrolls the chords page to your line.
// © 2026 Andrii Prepiialo (aka justdamngood). All rights reserved.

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

  // Hindi: Google returns Devanagari ("प्यार") while tabs spell it with Latin letters ("pyar", "pyaar"). With Hindi selected,
  // both sides are turned into one rough Latin spelling, then into a loose key where common spelling variants coincide.
  const HI = { lang: false };
  const HI_C = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th',
    'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h' };
  const HI_M = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n', 'ृ': 'ri' };
  const HI_V = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au' };
  const DEVA_RE = /[\u0900-\u097F]/;
  function hiTranslit(w) {
    let o = '';
    const a = [...w.normalize('NFD').replace(/\u093c/g, '')];
    a.forEach((c, i) => {
      if (HI_C[c]) { o += HI_C[c]; const n = a[i + 1]; if (n && !(HI_M[n] && !'ंँ'.includes(n)) && n !== '्') o += 'a'; }
      else o += HI_M[c] || HI_V[c] || '';
    });
    return o;
  }
  function hiKey(w) {
    return w.replace(/(?<=[aeiou])y(?=[aeiou]|$)/g, '').replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/w/g, 'v').replace(/ph/g, 'f').replace(/z/g, 'j')
      .replace(/ai|ei|ey|ay/g, 'e').replace(/([kgcjtdpbs])h/g, '$1').replace(/(.)\1+/g, '$1').replace(/n$/, '').replace(/(?<=.)h$/, '')
      .replace(/(?<=[aeiou][^aeiou])a(?=[^aeiou][aeiou])/g, '');
  }
  function hiWord(w) { return hiKey(DEVA_RE.test(w) ? hiTranslit(w) : w); }

  function normalize(s) {
    const out = s.toLowerCase()
      .replace(/[’'`]/g, '')
      .replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map(w => OH_RE.test(w) ? 'oh' : w);
    return HI.lang ? out.map(hiWord) : out;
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
  // A word the recogniser cut off: heard "hallel" for "hallelujah". At least 4 letters, at least half of the lyric word, same start.
  function isPartial(a, b) {
    const s = a.length <= b.length ? a : b, l = s === a ? b : a;
    return s.length >= 4 && s.length < l.length && s.length / l.length >= CFG.partialMin && l.startsWith(s);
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
  // Sound-alike key for the loose matcher: "weary" and "very" are the same to the ear. Vowels drop out, w/v, c/k, ph/f merge.
  function soundKey(w) {
    let k = w.toLowerCase().replace(/ph/g, 'f').replace(/w/g, 'v').replace(/c(?=[eiy])/g, 's').replace(/[ckq]/g, 'k').replace(/x/g, 'ks')
      .replace(/y/g, 'i').replace(/(.)\1+/g, '$1');
    return k.charAt(0) + k.slice(1).replace(/[aeiou]/g, '');
  }
  // Loose word match: the usual fuzzy match, or the same sound skeleton on words of similar length.
  function looseHit(a, b) {
    if (wordSim(a, b) >= 0.8) return true;
    if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 2) return false;
    const ka = soundKey(a);
    return ka.length >= 2 && ka === soundKey(b);
  }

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
    partial: true,       // a cut-off word (4+ letters, half of the lyric word or more, same start) counts as a weak match; false = rollback
    partialMin: 0.5,
    partialAlone: 0.45,  // a line at the dashed line or the next one may be picked on cut-off words alone (then still provisional)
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
    stepMargin: 0.2,
    looseFarExtra: 0.7,  // loose matcher: extra evidence per line beyond cur+2
    farMargin: 0.2,      // a step of more than two lines must beat the best of the lines up to two ahead by this much (unless at the dashed line)     // a 2-line step must beat both the current line and the skipped line by this much
    // Loose matcher (0.7.4): a second, forward-only way to move when Google returns only a few words. Set loose to false to
    // go back to the strict matcher of 0.7.3 (nothing else changes).
    loose: true,
    looseNear: 1.4,      // evidence needed for a line within looseNearD lines of the aim (the dashed line): two interim words...
    looseNearD: 1.5,
    looseMid: 2.0,       // ...and for a line further away, up to looseMidD lines from the aim: two finished words or three interim
    looseMidD: 4,
    backMargin: 0.3,     // going back (undo) must fit this much better than the current line and the two after it
    farCoast: 3,         // dashed line this many lines past the last match: the copy nearest it beats copies near the highlight
    looseMaxStep: 2,     // a loose step goes at most this many lines past the last match (plus the coast)
    looseInterim: 0.7,   // a word from a phrase Google has not finished counts this much (finished words count 1)
    looseStartLines: 6,  // before the first match the aim is the top of the song: only the first few lines can be locked on
    looseConfirmMs: 8000,// a weak match is provisional: the next distinctive word that fits a line from it to two lines on confirms it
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
      this.wordLines = new Map();   // distinctive word -> number of lines it appears in (rare words are stronger evidence)
      song.lyrics.forEach(l => { new Set(l.words.filter(w => !STOP.has(w) && w.length >= 3)).forEach(w => this.wordLines.set(w, (this.wordLines.get(w) || 0) + 1)); });
      this.paceKnown = false;       // false until a line-to-line step has been timed: until then the dashed line and the page's guess stay put
      this.finalLen = 0;            // how many of the latest words belong to phrases Google has finished (set by the caller)
      this.loosePend = null;
      this.cur = -1;
      this.secPerLine = 4;
      this.reset(0);
    }

    // Pace: seconds per line, from the last few matched lines. Steadier than a plain running average: the newest lines weigh
    // more, but one odd line (a long pause, a double step) is clipped to within 40 % of the middle value of the recent ones.
    notePace(per) {
      this.paceKnown = true;
      if (!(this.paceHist && this.paceHist.length) && per < 3) per = 3;   // the first sample is never faster than 3 s per line (two lines recognised late and together look like one very short line)
      const h = this.paceHist || (this.paceHist = []);
      const med = h.length ? h.slice().sort((a, b) => a - b)[h.length >> 1] : per;
      h.push(Math.min(med * 1.4, Math.max(med * 0.6, per)));
      if (h.length > 6) h.shift();
      let sw = 0, sv = 0;
      h.forEach((v, i) => { const w = i + 1; sw += w; sv += w * v; });
      this.secPerLine = Math.min(12, Math.max(1.5, sv / sw));
    }

    reset(now) {
      this.loosePend = null;
      this.sung = 0;            // seconds of actual singing since the last move
      this.coastAhead = 0;      // lines the page has coasted past the last match (set by the page side)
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

    // True when the dashed line has run well past the last match and line p sits right at it (within 2 lines).
    nearDashed(p) {
      return this.cur >= 0 && (this.coastAhead || 0) >= CFG.farCoast && Math.abs(p - (this.cur + this.coastAhead)) <= 2;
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
      const lb = this.lookBehind(words, now, r);
      if (lb) return lb;
      if (CFG.loose && !(r && r.move != null)) {
        const m = this.looseStep(words, now);
        if (m) return m;
      }
      return r;
    }

    // Loose, forward-only step for sparse recognition. The aim is where the dashed line expects you (the last match plus the
    // time sung or coasted since), or the top of the song before the first match. A line near the aim needs little evidence
    // (two distinctive words, in order), a line further away needs more, and anything beyond that is left to the strict matcher.
    // The first sighting is only provisional; the next distinctive word that fits that line, or one of the next two, confirms it.
    // It never moves backwards: going back stays with the strict look-behind (nearly perfect match only).
    looseStep(words, now) {
      const n = this.order.length;
      const heard = words.slice(-CFG.heardWindow);
      if (heard.length < 1 || n < 1) return null;
      const key = heard.join(' ');
      if (key === this.looseKey) return null;
      this.looseKey = key;
      if (this.loosePend && now - this.loosePend.t > CFG.looseConfirmMs) this.loosePend = null;
      const firmFrom = words.length - heard.length;               // index in `words` of heard[0]
      const aim = this.cur < 0 ? 0 : this.cur + Math.max(this.sung / this.secPerLine, this.coastAhead || 0);
      const lo = this.cur + 1;
      const hi = this.cur < 0 ? Math.min(n - 1, CFG.looseStartLines - 1) : Math.min(n - 1, this.cur + CFG.looseMaxStep + Math.ceil(this.coastAhead || 0));   // never more than 2 lines past the last match, plus what the page has coasted
      const hit = (p) => {                 // evidence for line p: distinctive words in order, firm ones count fully
        const lw = this.lineAt(p).words;
        let at = -1, score = 0, partialScore = 0; const used = [];
        heard.forEach((h, i) => {
          if (STOP.has(h) || h.length < 3) return;
          for (let k = at + 1; k < lw.length; k++) {
            if (!STOP.has(lw[k]) && looseHit(h, lw[k])) { at = k; score += (firmFrom + i < this.finalLen) ? 1 : CFG.looseInterim; used.push(h); break; }
          }
          if (at < 0 || !used.includes(h)) {
            if (!CFG.partial) return;
            for (let k = at + 1; k < lw.length; k++) {
              if (!STOP.has(lw[k]) && isPartial(h, lw[k])) { at = k; partialScore += (firmFrom + i < this.finalLen) ? 0.6 : 0.4; used.push(h); break; }
            }
          }
        });
        return { score: score + partialScore, used, partialOnly: score === 0 && partialScore > 0 };
      };
      let best = null, second = 0;
      for (let p = lo; p <= hi; p++) {
        if (this.isVocalPos(p)) continue;
        const d = Math.abs(p - aim);
        let need = d <= CFG.looseNearD ? CFG.looseNear : d <= CFG.looseMidD ? CFG.looseMid : Infinity;
        const h = hit(p);
        if (h.partialOnly && d <= 1 && p <= this.cur + 2) need = Math.min(need, CFG.partialAlone);
        if (this.cur >= 0 && p > this.cur + 2) need += CFG.looseFarExtra * (p - this.cur - 2);   // further than two lines past the last match: more proof, even at the dashed line   // only at the dashed line or the next line, never a longer jump
        if (h.score + 1e-9 < need) continue;
        const cand = { p, d, ...h };
        // Identical lines (a repeated chorus) tie on evidence: the one clearly nearer the aim wins, not a tie.
        const nearer = (a, b) => Math.abs(a.score - b.score) < 1e-9 && b.d - a.d >= 2;
        if (!best || cand.score > best.score + 1e-9 || (Math.abs(cand.score - best.score) < 1e-9 && cand.d < best.d)) { if (best && !nearer(cand, best)) second = Math.max(second, best.score); best = cand; }
        else if (!nearer(best, cand)) second = Math.max(second, cand.score);
      }
      // Not while your recent words fit a line at or just behind the current one: you are still there (e.g. a repeated line).
      if (best && this.cur >= 1 && !this.nearDashed(best.p)) {
        const bh = this.behindBest(heard, true);
        if (bh && bh.raw >= CFG.gapBehindMax) best = null;
      }
      const pend = this.loosePend;
      if (best && !(best.score > second + 1e-9)) best = null;     // two lines fit equally well: no guess
      if (best) {
        if (pend && best.p >= pend.p && best.p <= pend.p + 2 && best.used.some(w => !pend.words.has(w))) return this.looseMove(best.p, now, key);
        if (!pend || best.p < pend.p || best.p > pend.p + 2) this.loosePend = { p: best.p, words: new Set(best.used), t: now };
        else best.used.forEach(w => pend.words.add(w));
      }
      const pend2 = this.loosePend;
      if (pend2) {          // one more distinctive word that fits the pending line or the next two lines confirms it
        const last = heard.slice(-3).filter(w => !STOP.has(w) && w.length >= 3 && !pend2.words.has(w));
        for (let p = pend2.p; p <= Math.min(n - 1, pend2.p + 2, hi); p++) {   // never past the first search window: a confirmation must not carry it further
          if (p <= this.cur || this.isVocalPos(p)) continue;
          const lw = this.lineAt(p).words;
          for (const w of last) {
            if ((this.wordLines.get(lw.find(x => looseHit(w, x)) || '') || 99) <= 2 && lw.some(x => !STOP.has(x) && looseHit(w, x))) return this.looseMove(p, now, key);
          }
        }
      }
      return null;
    }

    looseMove(p, now, key) {
      this.why = 'loose dist ' + (p - this.cur) + ' coast ' + (this.coastAhead || 0).toFixed(1);
      if (this.cur >= 0) {
        const dist = p - this.cur, el = (now - this.lastMoveT) / 1000;
        if (dist >= 1 && dist <= 2 && el > 0.8 && el < 12) this.notePace(el / dist);
      }
      this.undo = (this.cur >= 0 && p - this.cur > 2) ? { from: this.cur, t: now, dashed: this.nearDashed(p) } : null;   // a far loose step can be taken back like a strict one
      this.cur = p;
      const keepLen = this.prevLen, keepWordT = this.lastWordT;
      this.reset(now);
      this.prevLen = keepLen; this.lastWordT = keepWordT;
      this.lastKey = key;
      return { move: p, back: false, lost: false, loose: true };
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
        if (g > this.cur && this.coastAhead >= CFG.farCoast) g = -1;   // the dashed line is far ahead: let the search below pick the copy nearest it
        if (g - this.cur === 2) {   // skipping a line: not while your words still fit the current line or just behind it
          const bh = this.behindBest(heard, true);
          if (bh && bh.raw >= CFG.gapBehindMax) g = -1;
        }
        if (g > this.cur) {
          const el = (now - this.lastMoveT) / 1000;
          const dist = g - this.cur;
          if (el > 0.8 && el < 12) this.notePace(el / dist);
          this.why = 'gapstep dist ' + dist;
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
        // After a long coast (no words recognised, the page kept moving at your pace) you may be far from the last match:
        // the search window and the expected spot move along with the coast.
        const ca = Math.ceil(this.coastAhead || 0);
        const nearHi = Math.min(n - 1, this.cur + Math.min(reach, CFG.maxAhead) + ca);
        const hi = lost ? n - 1 : Math.min(n - 1, this.cur + CFG.maxAhead + ca);
        const est = this.cur + Math.max(this.sung / this.secPerLine, this.coastAhead || 0);
        for (let p = Math.max(0, this.cur); p <= hi; p++) {
          const d = p - est;
          // Ahead of the expected spot the prior fades; so does the part behind it once the dashed line has run well past the last
          // match (identical lines in a later chorus: the copy nearest the dashed line wins, not the one nearest the highlight).
          const prior = d <= 2 ? (d < -2 && this.coastAhead >= CFG.farCoast ? Math.max(0.5, Math.pow(0.95, -d - 2)) : 1) : Math.pow(0.95, d - 2);
          cands.push({ p, prior, far: p > nearHi });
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
      // A way back (undo) only competes when it passes the going-back test below; otherwise it must not push the forward lines out.
      let nearFit = 0;
      for (let q = this.cur; q <= Math.min(n - 1, this.cur + 2); q++) nearFit = Math.max(nearFit, scores.get(q) || 0);
      for (const c of cands) {
        const raw = scores.get(c.p) || 0;
        if (c.back && (raw < CFG.backRaw || raw - nearFit < CFG.backMargin || (this.undo && this.undo.dashed && nearFit > CFG.backCurMax))) continue;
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

      // Going back to where you were before a big jump is not allowed just because the same words exist there (a repeated
      // chorus): it needs a near-perfect match that also fits clearly better than the lines around where you are now.
      // After a jump to the dashed line it also needs the current lines to hardly fit at all.
      if (best.back) {
        let near = 0;
        for (let q = this.cur; q <= Math.min(n - 1, this.cur + 2); q++) near = Math.max(near, scores.get(q) || 0);
        if (best.raw < CFG.backRaw || best.raw - near < CFG.backMargin || (this.undo && this.undo.dashed && near > CFG.backCurMax)) {
          this.pending = null; return { lost };
        }
      }

      // A jump of more than two lines to a line that is word for word a copy of the current line or one of the three before it
      // (a repeated chorus) is the same text you are already on, not a new place; only the dashed line can justify it.
      if (!best.back && best.p - this.cur > 2 && !this.nearDashed(best.p)) {
        const bw = this.lineAt(best.p).words.join(' ');
        for (let q = Math.max(0, this.cur - CFG.backLines); q <= this.cur; q++) {
          if (this.lineAt(q).words.join(' ') === bw) { this.pending = null; return { lost }; }
        }
      }

      // A far jump (or a whole-song search result) loses to a line you are still on or just passed: that is the nearest
      // copy of what you are singing, and it is probably an identical line in a later verse or chorus.
      if (!best.back && best.p - this.cur > CFG.backLines && (best.far || lost) && !this.nearDashed(best.p)) {
        const bh = this.behindBest(heard, true);
        if (bh && bh.raw >= best.raw - 0.05) {
          this.pending = null; return { lost };
        }
      }

      const dist = best.p - this.cur;
      const small = dist >= 1 && dist <= 2 && !best.back;
      // Small steps: strong match moves at once, weaker needs a second confirmation.
      // Big jumps / undo / recovery: need a good match confirmed by a later word.
      const minRaw = (lost || best.far || (dist > 2 && !best.back && this.cur >= 0)) ? 0.7 : small ? this.threshold : 0.6;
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

      // A step of more than two lines needs a clear win over everything within two lines of where you are (a later copy of the
      // line you are singing must not beat the line itself on damaged words), unless the dashed line has run out that far.
      if (dist > 2 && !best.back && this.cur >= 0 && !this.nearDashed(best.p) && best.raw - nearFit < CFG.farMargin) {
        this.pending = null; return { lost };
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
      this.why = 'strict' + (lost ? '-lost' : '') + (best.far ? '-far' : '') + ' dist ' + dist + ' raw ' + best.raw.toFixed(2) + ' est ' + (this.cur + Math.max(this.sung / this.secPerLine, this.coastAhead || 0)).toFixed(1) + ' coast ' + (this.coastAhead || 0).toFixed(1);
      this.undo = (this.cur >= 0 && dist > 2 && !best.back) ? { from: this.cur, t: now, dashed: this.nearDashed(best.p) } : null;   // dashed: the jump went to where the dashed line was
      this.cur = best.p;
      const keepLen = this.prevLen, keepWordT = this.lastWordT;
      this.reset(now);
      this.prevLen = keepLen; this.lastWordT = keepWordT;
      this.lastKey = key;
      return { move: best.p, back: !!best.back, lost: false };
    }
  }

  // --- chord-only / tab-only parts between two sung lines (interludes, bridges, solos) -------------------------------------
  // kinds: one letter per page line between the two lyric lines: '.' blank, 'T' section label, 'I' label of an instrumental part (Intro, Solo...), 'C' chord line, 'b' tablature line,
  // '?' anything else. Returns null when it is an ordinary gap, else { first, last, extra } (indices into kinds; extra = how many
  // rows of music it adds). On UG one chord line above the next lyric line is normal. Tablature that sits right above a sung line
  // (optionally with its chord line between) belongs to that line (a picking pattern for it), so it is not an interlude; a tab
  // block separated from the next lyric by a blank line or a label is a solo or riff and counts like chords. Songsterr: 'e' = a
  // chord-only paragraph.
  function analyzeGap(kinds, isSR) {
    const n = kinds.length;
    const rows = [];
    if (isSR) {
      let named = 0;
      kinds.forEach((k, i) => { if (k === 'e') rows.push(i); if (k === 'I') { named++; rows.push(i); } });   // a label naming an instrumental part holds even with no rows under it
      return rows.length ? { first: rows[0], last: rows[rows.length - 1], extra: rows.length + named } : null;
    }
    const belong = new Set();
    let j = n - 1;
    if (kinds[j] === 'C') j--;
    while (j >= 0 && kinds[j] === 'b') { belong.add(j); j--; }
    let chords = 0, runs = 0, prev = '', named = 0;
    kinds.forEach((k, i) => {
      if (k === 'I') { named++; rows.push(i); }   // a label that names an instrumental part (Intro, Solo, Interlude...) holds even with no rows under it
      if (k === 'C') { chords++; rows.push(i); }
      if (k === 'b' && !belong.has(i)) { rows.push(i); if (prev !== 'b') runs++; }
      prev = k === 'b' && !belong.has(i) ? 'b' : k;
    });
    if (chords < 2 && !runs && !named) return null;
    return { first: Math.min(...rows), last: Math.max(...rows), extra: Math.max(0, chords - 1) + 2 * runs + 2 * named };
  }
  // Does a hold on the page still stand? It lets go when the singer is audibly singing but nothing matches (HOLD_WORDS
  // recognised words after the part began), or when it has lasted HOLD_LINES lines at the learned pace (most instrumental
  // parts are 4 lines, some 8), counted from when the last sung line should have ended. Speech heard without words does not
  // let it go. A real match of the next verse ends it earlier (handled by the caller).
  const HOLD_WORDS = 5, HOLD_LINES = 8;
  function holdVerdict(wordsAfter, msAfter, secPerLine) {
    if (wordsAfter >= HOLD_WORDS) return 'words';
    if (msAfter >= HOLD_LINES * secPerLine * 1000) return 'limit';
    return 'hold';
  }

  if (typeof window === 'undefined') {
    module.exports = { isPartial, normalize, isVocalWord, parseLabel, isLyricLine, isChordLine, wordSim, analyzeGap, holdVerdict, buildSong, scoreLine, alignScores, buildStream, Tracker, CFG };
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
    'Follows you through solos, instrumental parts and parts it can\u2019t recognise, and keeps the chords in view.',
    'Picks the singing language by itself, and has a Report a problem window behind the toolbar icon.',
  ];
  const BUILD_TAG = String.fromCharCode(65, 80, 47, 106, 100, 103);   // build tag, written into the problem log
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
    langPref: 'auto',                           // 'auto' (every song page starts here) or a language picked by hand for this page
    langKey: '',
    lang: 'en-US',                                  // the language actually used for recognition
    autoOk: false,                                  // Auto found the language from the lyrics (not just the last one used)
    threshold: +store.get('ugvf-thr', 0.4),
    topPct: +store.get('ugvf-top', 25),
    lastGuess: -1,
    prevPos: null,
  };
  // Every song page starts on Auto. A hand pick lasts for that page (it survives a reload, kept in this tab's session storage)
  // and is also remembered as "the language last picked by hand", which Auto falls back on when it is not sure.
  function pageKey() { const m = location.pathname.match(/(\d+)\/?$/); return location.hostname + ':' + (m ? m[1] : location.pathname); }
  function lastPick() { const v = store.get('ugvf-lang', ''); return v && v !== 'auto' ? v : 'en-US'; }
  function pagePick() {
    try { const o = JSON.parse(sessionStorage.getItem('ugvf-langpick') || 'null'); return o && o.k === pageKey() ? o.code : 'auto'; } catch (_) { return 'auto'; }
  }
  function syncPageLang() {   // a new song page (also Songsterr's switch without a page load) goes back to Auto
    const k = pageKey();
    if (k === state.langKey) return;
    state.langKey = k;
    state.langPref = pagePick();
    state.autoOk = false;
    autoSig = '';
    applyLang(state.langPref === 'auto' ? lastPick() : state.langPref);
    repaintLang();
  }
  state.langKey = pageKey();
  state.langPref = pagePick();
  state.lang = state.langPref === 'auto' ? lastPick() : state.langPref;
  HI.lang = state.lang === 'hi-IN';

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
  // The view menu can still hold the PREVIOUS song's entries right after the page changes. Picking "Chords" from it would send
  // Songsterr back to that song, so the entry's link must carry this page's song id (…-s14…) before we click it; otherwise
  // the menu is closed again and we try again a moment later.
  const srAttempts = new Map();
  const srFastBusy = new Set(), srFastFailed = new Set();
  function srPreferChords() {
    if (!IS_SR || srTried.has(location.href)) return;
    if (performance.now() - srViewClickT < 3000) { srTried.add(location.href); return; }   // the user just picked a view: leave it
    const idM = location.pathname.match(/-s(\d+)/);
    // Fast path: a song opened in the Tab view. Songsterr needs seconds to load the Tab view's data before its view menu is right,
    // so instead ask its own API whether the song has chords and go straight to the Chords address (about 0.3 s instead of ~4 s).
    const tabM = idM && location.pathname.match(/-tab-s(\d+)/);
    if (tabM && !srFastFailed.has(location.href)) {
      const href0 = location.href;
      if (!srFastBusy.has(href0)) {
        srFastBusy.add(href0);
        fetch('/api/song/' + tabM[1], { credentials: 'same-origin' }).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(info => {
          if (location.href !== href0 || srTried.has(href0)) return;
          if (!info || !info.hasChords) { srTried.add(href0); return; }
          srTried.add(href0);
          const u = new URL(href0);
          u.pathname = u.pathname.replace(/-tab-s(\d+)/, '-chords-s$1');
          history.pushState(history.state, '', u.pathname + u.search + u.hash);
          window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
        }).catch(() => { srFastFailed.add(href0); });
      }
      if (!srFastFailed.has(href0)) return;     // wait for the answer; the slow menu way below is only the fallback
    }
    const btn = document.querySelector('[class*="selectWrapper"] [class*="chosenValue"]');
    if (!btn || !idM) return;
    const n = srAttempts.get(location.href) || { c: 0, t: 0 };
    if (n.c >= 30 || performance.now() - n.t < 150) return;
    srAttempts.set(location.href, { c: n.c + 1, t: performance.now() });
    const href0 = location.href;
    const idRe = new RegExp('-s' + idM[1] + '(?!\\d)');
    if (btn.textContent.trim() === 'Chords') { srTried.add(href0); return; }
    btn.click();
    setTimeout(() => {
      if (location.href !== href0) return;     // the page moved on meanwhile: leave everything alone
      const opt = [...document.querySelectorAll('[class*="listItem"]')].find(el => el.textContent.trim() === 'Chords' && el.getBoundingClientRect().height > 0);
      const link = opt && (opt.tagName === 'A' ? opt : opt.querySelector('a'));
      if (!opt) { btn.click(); srTried.add(href0); return; }          // this song has no Chords view: close the menu
      if (link && !idRe.test(link.href)) { btn.click(); setTimeout(srPreferChords, 150); return; }   // stale menu of the previous song: close it, retry in 0.15 s (not on the 2 s timer)
      ['mousedown', 'mouseup', 'click'].forEach(t => opt.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
      srTried.add(href0);
    }, 80);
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

  // --- Auto language ("Sing in" > Auto): pick the recognition language from the song's lyrics -------------------------
  // On-device only: Chrome's built-in LanguageDetector (Chrome 138+), else chrome.i18n.detectLanguage. Nothing is sent anywhere.
  // It only switches when confident; otherwise it keeps the last language it used, and the button says so.
  const AUTO_MAP = { en: 'en-US', fr: 'fr-FR', de: 'de-DE', hi: 'hi-IN', it: 'it-IT', pl: 'pl-PL', pt: 'pt-BR', es: 'es-ES', uk: 'uk-UA', ru: 'ru-RU' };
  let autoSig = '', autoRun = 0, langDetector = null, repaintLang = () => {};   // repaintLang is set once the panel exists
  async function detectCandidates(text) {
    try {
      if (typeof LanguageDetector !== 'undefined') {
        const av = await LanguageDetector.availability();
        if (av !== 'unavailable') {
          if (!langDetector) langDetector = await LanguageDetector.create();
          return (await langDetector.detect(text)).slice(0, 3).map(r => ({ lang: r.detectedLanguage, p: r.confidence }));
        }
      }
    } catch (_) { langDetector = null; }
    try {
      if (chrome.i18n && chrome.i18n.detectLanguage) {
        return await new Promise(res => chrome.i18n.detectLanguage(text, o => res(o && o.languages ? o.languages.slice(0, 3).map(x => ({ lang: x.language, p: x.percentage / 100 })) : [])));
      }
    } catch (_) {}
    return [];
  }
  function pickLang(cands, text) {
    const top = cands[0];
    if (!top || !top.lang) return null;
    const parts = String(top.lang).split('-'), base = parts[0].toLowerCase(), latn = /latn/i.test(top.lang);
    const code = AUTO_MAP[base];
    if (!code) return null;
    const letters = text.match(/\p{L}/gu) || [], cyr = (text.match(/[\u0400-\u04FF]/g) || []).length / Math.max(1, letters.length);
    if (base === 'hi') return top.p >= 0.55 && cyr < 0.1 ? code : null;   // Hindi written in Latin letters is what tabs use
    if (base === 'ru' || base === 'uk') return !latn && cyr > 0.5 && top.p >= 0.8 ? code : null;   // Latin-letter ru/uk is unreliable: no guess
    return !latn && cyr < 0.1 && top.p >= 0.8 ? code : null;
  }
  function applyLang(code) {
    if (code === state.lang) return;
    state.lang = code;
    HI.lang = code === 'hi-IN';
    if (state.pre) buildIndex(state.pre);     // the tab's words are spelled for the new language
    if (state.running) { stop(); start(true); }
  }
  async function autoDetect(force) {
    if (state.langPref !== 'auto') return;
    const text = state.song ? state.song.lyrics.map(l => l.text || '').join('\n').slice(0, 4000) : '';
    const sig = text.length + ':' + text.slice(0, 60);
    if (!force && sig === autoSig) return;
    autoSig = sig;
    const my = ++autoRun;
    let code = null;
    if ((text.match(/\p{L}+/gu) || []).length >= 30) code = pickLang(await detectCandidates(text), text);
    if (my !== autoRun || state.langPref !== 'auto') return;
    state.autoOk = !!code;
    applyLang(code || lastPick());
    repaintLang();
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
    syncPageLang();
    autoDetect(false);
    if (old && old.cur >= 0 && old.order.length === song.order.length) {
      state.tracker.cur = old.cur;
      state.tracker.secPerLine = old.secPerLine;
      state.tracker.paceKnown = old.paceKnown; state.tracker.paceHist = old.paceHist;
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
      borderRadius: '3px', transition: 'top .5s ease-in-out, height .5s ease-in-out',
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

  // Songsterr: horizontal extent of the lyric text over ALL lines (cached briefly; lines are measured in page coordinates).
  let srExtCache = null;
  function srTextExtent() {
    const now = performance.now();
    if (srExtCache && now - srExtCache.t < 400 && srExtCache.n === state.lines.length && srExtCache.sx === window.scrollX) return srExtCache.v;
    let l = Infinity, r = -Infinity;
    for (const ln of state.lines) {
      if (!ln || !ln.el || !ln.el.isConnected) continue;
      const rg = document.createRange(); rg.selectNodeContents(ln.el);
      const t = rg.getBoundingClientRect();
      if (!t.width) continue;
      l = Math.min(l, t.left); r = Math.max(r, t.right);
    }
    const v = isFinite(l) && r > l ? { left: l, right: r } : null;
    srExtCache = { t: now, n: state.lines.length, sx: window.scrollX, v };
    return v;
  }

  function placeMarker(el, p) {
    const rect = markersOn() && rectAtPos(p);
    if (!rect) { el.style.display = 'none'; return; }
    const preRect = state.pre.getBoundingClientRect();
    if (IS_SR) {
      // Songsterr's text block spans the whole page behind its right-hand panels: cover only the width of the lyrics themselves,
      // never reaching the panels (and sit below them).
      // One constant width for every line: from the leftmost to the rightmost text on the page (the longest line).
      let left = rect.left, right = rect.right;
      const ext = srTextExtent();
      if (ext) { left = ext.left; right = ext.right; }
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

  // --- highlight display shift (display only) begin ---
  // While the dashed line waits at an instrumental part and the matched line is 1 or 2 lines before the last lyric line ahead of
  // that part, the highlight is drawn on that last lyric line. The tracker position, the scrolling and the hold are not touched.
  // Stays put (never moves back) until the matched line passes it, a line is picked by hand, or the song changes.
  // To remove: delete this block, the hlShown() call and the Math.max(..., hlLastShown) in placeMarkers, the check in the tick and hlShiftOff in the click handler.
  const HL_SHIFT_MAX = 2;
  let hlLatch = null, hlShiftOff = -1, hlLastShown = -1;
  function hlShown(t) {
    if (!t || t.cur < 0) return t ? t.cur : -1;
    try { return hlShownInner(t); } catch (_) { return t.cur; }
  }
  function hlShownInner(t) {
    if (hlLatch && !(hlLatch.t === t && t.cur >= hlLatch.cur0 && t.cur <= hlLatch.q && state.running)) hlLatch = null;
    if (!hlLatch && hlShiftOff !== t.cur && !hold.ended && !hold.released && hold.tArm && hold.cur === t.cur) {
      const d = hold.q - t.cur;
      if (d >= 1 && d <= HL_SHIFT_MAX) hlLatch = { t, cur0: t.cur, q: hold.q };
    }
    return hlLatch ? hlLatch.q : t.cur;
  }
  // --- highlight display shift (display only) end ---
  function placeMarkers() {
    const t = state.tracker;
    hlLastShown = hlShown(t);   // highlight display shift
    placeMarker(hl, t ? hlLastShown : -1);
    placeMarker(ghost, t && state.lastGuess > Math.max(t.cur, hlLastShown) ? state.lastGuess : -1);   // highlight display shift: the dashed line is only drawn ahead of the highlight as drawn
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
  function scrollToPos(p, lines, gentle, track) {
    const rect = rectAtPos(p);
    if (!rect) return;
    // A match that lands behind where the page already is (the dashed line ran ahead) is a correction of a line or two:
    // the page stays put and the pace catches up, instead of going backwards and then forward again.
    if (track && lineTarget(rect) < window.scrollY && window.scrollY - lineTarget(rect) <= 3 * Math.max(14, rect.height)) return;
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
  // usual; a match glides the page back to it. Silence pauses (no coasting). It keeps going until the end of the song.
  const COAST_LEAD = 0.25;   // lines: the dashed line starts this far past the matched line, because the recognizer answers after the words are sung
  const COAST_SPEECH_MS = 15000;   // keep the pace going this long while the engine reports speech but returns no words
  const coast = { free: 0, freeMax: null, t0: performance.now(), sec: 0, ahead: 0, shown: 0, lastVoiceT: 0, speaking: false, off: false, last: performance.now(), key: '' };
  function coastReset() { coast.free = 0; coast.freeMax = null; coast.t0 = performance.now(); coast.sec = 0; coast.ahead = 0; coast.shown = 0; coast.off = false; coast.key = ''; if (state.tracker) state.tracker.coastAhead = 0; }
  function voiceActive(now) { return now - coast.lastVoiceT < 1500 || (coast.speaking && now - coast.lastVoiceT < COAST_SPEECH_MS); }   // sound heard but no words yet (held notes): keep the pace going while the engine is still listening
  function noteVoice(words) {
    const key = words.length + '|' + words.slice(-3).join(' ');
    if (key !== coast.key) { coast.key = key; coast.lastVoiceT = performance.now(); }
  }
  function coastAhead(sec, secPerLine) {
    const raw = sec / secPerLine + COAST_LEAD;   // starts the moment a line matches (a match usually lands mid-line, hence the small lead)
    return sec > 0 ? raw : 0;     // no cap: it keeps going at your pace until the end of the song
  }
  ['wheel', 'touchstart', 'mousedown'].forEach(ev =>
    window.addEventListener(ev, e => { if (!ctlHost.contains(e.target)) coast.off = true; }, { passive: true, capture: true }));
  // Chord-only (or tab-only) parts: an interlude, bridge or solo with no sung lines. The guess must not carry the page past
  // them: from the last sung line before one, the page only scrolls as far as needed to show them, until a line of what comes
  // next is really matched. Only recognised words (the singer is audibly singing but nothing matches) let it go, see holdVerdict.
  const hold = { key: '', cur: -1, q: -1, tArm: 0, w0: 0, ended: true, released: false };
  function holdEnd(reason) {
    if (hold.ended) return;
    hold.ended = true;
    DBG.log('hold', { end: reason, q: hold.q, cur: hold.cur, ms: hold.tArm ? Math.round(performance.now() - hold.tArm) : 0 });   // DBG
  }
  const INSTR_LABEL_RE = /^(intro|outro|interlude|solo|instrumental|coda|програш|вступ|кода|проигрыш)\b/i;
  function lineKind(i) {
    const l = state.lines[i];
    if (!l) return '?';
    const t = (l.text || '').trim();
    if (IS_SR) { if (!t && l.el) return 'e'; const lab = t && parseLabel(t); return lab && INSTR_LABEL_RE.test(lab.base) ? 'I' : '?'; }   // Songsterr: only a label naming an instrumental part (Intro, Solo...) is told apart
    if (!t) return '.';
    const lab = parseLabel(t);
    if (lab) return INSTR_LABEL_RE.test(lab.base) ? 'I' : 'T';
    if (isChordLine(t)) return 'C';
    if ((t.match(/[-|0-9]/g) || []).length / t.length > 0.4) return 'b';
    return '?';
  }
  function holdGapAfter(q) {
    const t = state.tracker;
    if (!t || q < 0 || q + 1 >= t.order.length || t.order[q + 1] !== t.order[q] + 1) return null;
    const a = t.lineAt(q), b = t.lineAt(q + 1);
    if (!a || !b || b.idx <= a.idx + 1) return null;
    const kinds = [];
    for (let i = a.idx + 1; i < b.idx; i++) kinds.push(lineKind(i));
    const g = analyzeGap(kinds, IS_SR);
    return g ? { first: a.idx + 1 + g.first, last: a.idx + 1 + g.last, extra: g.extra } : null;
  }
  // Distance (in lines from the matched line) to the first line of the next section (verse, chorus...) after line p, or null at the end of the song.
  function nextSectionAhead(p) {
    const t = state.tracker;
    if (!t) return null;
    for (let i = p + 1; i < t.order.length; i++) {
      const a = t.lineAt(i - 1), b = t.lineAt(i);
      if (!a || !b) return null;
      if (t.order[i] !== t.order[i - 1] + 1) return i - t.cur;
      for (let k = a.idx + 1; k < b.idx; k++) { const kk = lineKind(k); if (kk === 'T' || kk === 'I') return i - t.cur; }
    }
    return null;
  }
  // While a hold stands, how far ahead of the matched line the dashed line may be: the first line after the part.
  function holdAheadMax() {
    const t = state.tracker;
    if (hold.ended || hold.released || !t || t.cur !== hold.cur) return null;
    return hold.q + 1 - t.cur;
  }
  // The highest page position the guess may scroll to, or null when no such part is in the way.
  function holdCapY(ahead) {
    const t = state.tracker;
    if (!t || t.cur < 0) return null;
    const now = performance.now();
    const hi = Math.min(t.order.length - 2, t.cur + Math.ceil(ahead));
    for (let q = t.cur; q <= hi; q++) {
      const g = holdGapAfter(q);
      if (!g) continue;
      const key = t.cur + ':' + q;
      if (hold.key !== key) {
        holdEnd('match');
        Object.assign(hold, { key, cur: t.cur, q, tArm: 0, w0: 0, ended: false, released: false });
        DBG.log('hold', { start: 1, q, cur: t.cur, extra: g.extra });   // DBG
      }
      if (hold.released) continue;
      // Armed once the pace says the last sung line is over; words that arrive after that count toward letting go.
      // The clock runs whether you sing or not: from the match, the part starts when the pace says the last sung line is over.
      if (!hold.tArm && (ahead >= q - t.cur + 1 || (now - coast.t0) / 1000 >= (q + 1 - t.cur - COAST_LEAD) * t.secPerLine)) { hold.tArm = now; hold.w0 = t.wordsSince; }
      if (hold.tArm) {
        const v = holdVerdict(t.wordsSince - hold.w0, now - hold.tArm, t.secPerLine);
        if (v !== 'hold') {
          holdEnd(v); hold.released = true;
          if (v === 'limit') {   // nothing was heard: the dashed line restarts at the first line of what comes next, not where it ran to during the part
            const target = q + 1 - t.cur;
            coast.sec = Math.max(0, (target - COAST_LEAD) * t.secPerLine);
            coast.ahead = coastAhead(coast.sec, t.secPerLine); coast.shown = Math.min(coast.shown, coast.ahead);
            coast.free = Infinity;   // from here the clock counts on until a line matches, but not past the start of the next verse or chorus
            coast.freeMax = nextSectionAhead(q + 1); if (coast.freeMax == null) coast.freeMax = q + 1 - t.cur + 8;   // no section label ahead: never more than 8 lines on the clock alone
          }
          continue;
        }
      }
      const ra = rectAtPos(q), r1 = lineRect(g.first), r2 = lineRect(g.last);
      if (!ra || !r1 || !r2) return null;
      const top = stickyOffset(), vh = window.innerHeight;
      const showBottom = window.scrollY + r2.bottom - vh * 0.9;      // enough to see the last row
      const keepTop = window.scrollY + r1.top - top - 8;             // but never past the first row
      return Math.min(Math.max(lineTarget(ra), showBottom), Math.max(lineTarget(ra), keepTop));
    }
    return null;
  }
  const follow = { y: 0, v: 0 }, FOLLOW_VMAX = 45, FOLLOW_TAU = 1.2, FOLLOW_TAU_V = 0.45;   // px/s limit, seconds to close a gap, seconds to build speed
  setInterval(() => {
    const now = performance.now(), dt = Math.min(0.25, (now - coast.last) / 1000);
    coast.last = now;
    const t = state.tracker;
    if (!hold.ended && (!state.running || !t || t.cur !== hold.cur || coast.off)) holdEnd(!state.running ? 'stop' : coast.off ? 'manual' : 'match');
    if (!state.running || state.away || !t || t.cur < 0 || coast.off) return;
    const hmax = holdAheadMax();      // a hold is on: the dashed line waits on the first line after the part and the count stops
    if ((voiceActive(now) || now < coast.free) && hmax == null && t.paceKnown) coast.sec += dt;   // the clock waits until the pace has been timed from real line-to-line steps   // coast.free: after a hold ran out the clock counts on whether the recogniser hears you or not (it cannot tell playing from singing)
    coast.ahead = Math.max(coast.ahead, coastAhead(coast.sec, t.secPerLine));   // where the pace says you are
    // The page follows that target with a little lag, so pauses and restarts of the pace never look like jerks.
    const prevShown = coast.shown;
    coast.shown += (coast.ahead - coast.shown) * (1 - Math.exp(-dt / 0.5));
    if (hmax != null) { coast.ahead = Math.min(coast.ahead, hmax); coast.shown = Math.min(coast.shown, hmax); }
    if (hmax == null && coast.freeMax != null && now < coast.free) { coast.ahead = Math.min(coast.ahead, coast.freeMax); coast.shown = Math.min(coast.shown, coast.freeMax); }
    const ahead = coast.shown;
    t.coastAhead = ahead;
    const cap = holdCapY(ahead);       // every tick: it also decides when a hold lets go
    if (hlShown(t) !== hlLastShown) placeMarkers();   // highlight display shift
    if (anim || ahead < 0.01) { follow.v = 0; return; }
    const n = t.order.length, a = Math.floor(ahead), pa = Math.min(n - 1, t.cur + a), pb = Math.min(n - 1, pa + 1);
    const ra = rectAtPos(pa), rb = rectAtPos(pb);
    if (!ra) return;
    const ya = lineTarget(ra), y = rb ? ya + (lineTarget(rb) - ya) * (ahead - a) : ya;
    const yy = cap == null ? y : Math.min(y, cap);
    // While matches keep coming the page stays within half a line of the matched line; it follows the dashed line fully
    // only once matches have stopped for a while (coasting through parts that can't be recognised).
    const sinceMatch = (now - coast.t0) / 1000, spl = Math.max(1, t.secPerLine || 4);
    const leadCap = 0.5 + Math.max(0, 2 * (sinceMatch - 2 * spl) / spl);
    let yl = yy;
    if (leadCap < ahead) {
      const la = Math.floor(leadCap), rl = rectAtPos(Math.min(n - 1, t.cur + la)), rl2 = rectAtPos(Math.min(n - 1, t.cur + la + 1));
      if (rl) { const y0 = lineTarget(rl); yl = Math.min(yy, rl2 ? y0 + (lineTarget(rl2) - y0) * (leadCap - la) : y0); }
    }
    // Smooth follow: the speed builds up and eases out (first-order lag on the velocity), never above FOLLOW_VMAX, so a gap
    // that opens at a match or after a hold is absorbed by going a little faster, not by a step.
    if (Math.abs(follow.y - window.scrollY) > 2) { follow.y = window.scrollY; follow.v = 0; }
    const gap = yl - follow.y;
    const want = gap > 0 ? Math.min(FOLLOW_VMAX, gap / FOLLOW_TAU) : 0;
    follow.v += (want - follow.v) * (1 - Math.exp(-dt / FOLLOW_TAU_V));
    if (follow.v > 0.5 && gap > 0) { follow.y += Math.min(gap, follow.v * dt); window.scrollTo(0, follow.y); } else follow.v = 0;
    const g = Math.min(n - 1, t.cur + a);
    if (g > t.cur && g !== state.lastGuess) { state.lastGuess = g; placeMarkers(); }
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
    scrollToPos(p, lines, coasted, true);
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
      hlShiftOff = bestP; hlLatch = null;   // highlight display shift: a line picked by hand is shown as picked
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
  const WATCHDOG_SPEECH_MS = 18000;   // the recognizer already reported hearing speech but sent no words yet: give it longer (held notes)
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

  // DBG-BEGIN ----------------------------------------------------------------------------------------------------
  // Quiet log for bug reports. While Voice scroll runs, the log of the current song is kept in memory, and the one before it
  // (also across a page reload in the same tab, in sessionStorage). Nothing is written to a file or sent anywhere. The
  // toolbar popup (popup.html) asks this script for a log only when the user presses Save there.
  // It records what Chrome's recognizer returned (words + confidence, no audio), what the matcher did, moves, errors and
  // restarts. The song is identified by its page link, line count and a fingerprint of its words, not by its lyrics.
  const LOG_KEY = 'ugvf-logprev';
  const DBG = {
    on: false, ev: [], t0: 0, cap: 30000, dropped: 0, prevWords: [], page: '', title: '', started: '', prev: null,
    t() { return Math.round(performance.now() - this.t0); },
    log(k, o) {
      if (!this.on) return;
      if (this.ev.length >= this.cap) { this.dropped++; return; }
      this.ev.push(Object.assign({ t: this.t(), k }, o));
    },
    fingerprint() {
      const w = (state.song ? state.song.lyrics : []).map(l => l.words.join(' ')).join('|');
      let h = 5381; for (let i = 0; i < w.length; i++) h = ((h * 33) ^ w.charCodeAt(i)) >>> 0;
      return h.toString(16);
    },
    header() {
      const ua = navigator.userAgentData;
      this.log('header', { v: VERSION, wall0: this.wall0, started: new Date().toISOString(), page: location.origin + location.pathname,
        title: document.title, lang: state.lang, langPref: state.langPref, thr: state.threshold, ua: navigator.userAgent, platform: (ua && ua.platform) || navigator.platform,
        screen: screen.width + 'x' + screen.height, site: IS_SR ? 'songsterr' : 'ultimate-guitar', mode: mount.mode,
        lines: state.song ? state.song.lyrics.length : 0, fp: this.fingerprint(), order: state.song ? state.song.order : null,
        cur: state.tracker ? state.tracker.cur : null, secPerLine: state.tracker ? state.tracker.secPerLine : null, cfg: CFG, b: BUILD_TAG });
    },
    result(e, words) {
      if (!this.on) return;
      const rs = Array.from(e.results).slice(e.resultIndex).map((r, i) => [e.resultIndex + i, r.isFinal ? 1 : 0, r[0] ? +(r[0].confidence || 0).toFixed(2) : 0, r[0] ? r[0].transcript : '',
        Array.from(r).slice(1, 3).map(a => a.transcript)]);
      this.log('result', { r: rs });
      let k = 0; const a = this.prevWords;
      while (k < a.length && k < words.length && a[k] === words[k]) k++;
      if (k < words.length || k < a.length) this.log('words', { from: k, w: words.slice(k), n: words.length, dropped: Math.max(0, a.length - k) });
      this.prevWords = words.slice();
    },
    slug(page) {
      const segs = String(page || location.pathname).split('/').filter(x => x && !/^https?:$/.test(x) && !/\./.test(x) && !['a', 'wsa', 'tab', 'tabs'].includes(x)).slice(-2);
      return segs.join('-').replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 80) || 'page';
    },
    // One log as a file text. Long ones drop the scroll samples first, then the oldest events (the header stays).
    fileText(ev, dropped) {
      const mk = a => JSON.stringify({ meta: { dropped, savedAt: new Date().toISOString() }, events: a });
      let t = mk(ev);
      if (t.length > 1800000) { ev = ev.filter(x => x.k !== 'scroll'); t = mk(ev); }
      if (t.length > 1800000) { ev = ev.slice(0, 1).concat(ev.slice(-12000)); t = mk(ev); }
      return t;
    },
    entry() {
      if (!this.on || !this.ev.length) return null;
      return { page: this.page, title: this.title, started: this.started, count: this.ev.length, file: this.fileText(this.ev, this.dropped) };
    },
    // Called whenever a listening session starts. A different song page begins a new log; the one it replaces becomes "previous".
    begin() {
      const key = location.origin + location.pathname;
      if (!this.on || this.page !== key) {
        const old = this.entry();
        if (old) this.prev = old;
        this.ev = []; this.dropped = 0; this.prevWords = []; this.t0 = performance.now(); this.wall0 = Date.now();
        this.page = key; this.title = document.title; this.started = new Date().toISOString(); this.on = true;
      }
      this.header();
    },
    persist() {
      const e = this.entry();
      if (!e || e.file.length > 2000000) return;
      try { sessionStorage.setItem(LOG_KEY, JSON.stringify(e)); } catch (_) {}
    },
    load() { try { const v = JSON.parse(sessionStorage.getItem(LOG_KEY) || 'null'); if (v && v.file) this.prev = v; } catch (_) {} },
    info() {
      const sum = e => e && { page: e.page, title: e.title, started: e.started, count: e.count };
      return { version: VERSION, site: IS_SR ? 'songsterr' : 'ultimate-guitar', page: location.origin + location.pathname, title: document.title,
        cur: sum(this.entry()), prev: sum(this.prev) };
    },
    get(which) {
      const e = which === 'prev' ? this.prev : this.entry();
      if (!e) return null;
      const d = new Date(), p2 = n => String(n).padStart(2, '0');
      return { name: `voice-scroll-log-${this.slug(e.page)}-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.json`, text: e.file };
    },
  };
  DBG.load();
  {
    let lastS = 0;
    window.addEventListener('scroll', () => { if (!DBG.on) return; const n = performance.now(); if (n - lastS > 400) { lastS = n; DBG.log('scroll', { y: Math.round(scrollY) }); } }, { passive: true });
    window.addEventListener('pagehide', () => DBG.persist());
    // The toolbar popup asks for the log list and, on Save, for one log's text. Nothing leaves the browser from here.
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((m, _s, send) => {
        if (!m || !m.vsLog) return;
        send(m.vsLog === 'get' ? DBG.get(m.which) : DBG.info());
      });
    }
  }
  // DBG-END ------------------------------------------------------------------------------------------------------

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
    sp.speechHeard = false;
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
      { let fl = sp.carry.length; const rs = Array.from(e.results); for (const r of rs) { if (!r.isFinal) break; fl += normalize(r[0].transcript).length; } sp.finalLen = fl; }
      DBG.result(e, sp.words);   // DBG
      onTranscript(sp.words);
    };
    rec.onspeechstart = () => { DBG.log('speechstart', { stale: gen !== sp.gen });   // DBG
      if (gen === sp.gen) { sp.speechHeard = true; coast.speaking = true; coast.lastVoiceT = performance.now(); } };
    rec.onspeechend = () => { DBG.log('speechend', {});   // DBG
      if (gen === sp.gen) coast.speaking = false; };
    rec.onerror = e => {
      DBG.log('sr-error', { err: e.error, stale: gen !== sp.gen });   // DBG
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
      DBG.log('sr-end', { stale: gen !== sp.gen, gotResult: sp.gotResult, ranMs: Math.round(performance.now() - sp.sessionStart) });   // DBG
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
    const wd = sp.speechHeard && !sp.gotResult ? WATCHDOG_SPEECH_MS : WATCHDOG_MS;
    if (now - sp.lastResultT > wd && now - sp.sessionStart > wd) restartSession();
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
    const before = t.cur;   // DBG
    const snap = Object.assign({}, t);
    t.finalLen = (sp && sp.finalLen) || 0;
    const paceBefore = t.secPerLine, knownBefore = t.paceKnown, histBefore = t.paceHist ? t.paceHist.slice() : null, lastMoveBefore = t.lastMoveT;
    let r = t.onWords(words, now);
    if (r && r.move != null && !r.back && before >= 0 && r.move > before) {   // Gap guard: a step over a detected instrumental part (chord rows, or a label like Intro or Solo) is taken only if the words fit the far side clearly better than the near side
      let q = -1; for (let k = before; k < r.move; k++) if (holdGapAfter(k)) { q = k; break; }
      if (q >= 0 && !(hold.key === before + ':' + q && hold.released)) {   // once the part has been waited out (words heard after it, or its time limit) the guard stands aside
        const heardW = words.slice(-CFG.heardWindow); const tg = scoreLine(heardW, t.lineAt(r.move).words); let near = 0;
        for (let p = before; p <= q; p++) near = Math.max(near, scoreLine(heardW, t.lineAt(p).words));
        if (near >= tg - 0.05) {
          const newW = Math.max(0, words.length - snap.prevLen), gapS = snap.lastWordT != null ? (now - snap.lastWordT) / 1000 : 99;
          Object.assign(t, snap); t.paceHist = histBefore; r = null;   // the step is not taken, but the words still count as heard (the part is only let go by words that arrive after it)
          if (words.length < snap.prevLen) { t.prevLen = words.length; t.lastWordT = now; }
          else if (newW > 0) { if (gapS <= CFG.speechGap) t.sung += gapS; t.lastWordT = now; t.wordsSince += newW; t.prevLen = words.length; }
          DBG.log('gapguard', { from: before, to: q + 1, near: +near.toFixed(2), tg: +tg.toFixed(2) }); }
      }
    }
    if (r && r.move != null && before >= 0 && r.move > before && holdGapAfter(r.move - 1) && r.move - before <= 2) { t.secPerLine = paceBefore; if (!knownBefore) { t.paceKnown = false; t.paceHist = histBefore; } }   // an interlude is not singing pace
    if (r && r.move != null && !r.back && before >= 0 && !t.paceKnown) {   // the pace is still unknown and the tracker did not time this step (it only times one or two lines): time a jump of 3 or more lines here, divided by the lines crossed, unless it crossed an instrumental part
      let gap = false; for (let k = before; k < r.move; k++) if (holdGapAfter(k)) gap = true;
      const el = (now - lastMoveBefore) / 1000;
      if (!gap && r.move - before >= 3 && el > 0.8 && el / (r.move - before) < 12) t.notePace(el / (r.move - before));   // one or two lines are timed by the tracker itself; only the bigger first jump is divided here
    }
    DBG.log('track', { n: words.length, tail: words.slice(-12), from: before, cur: t.cur, mv: r && r.move != null ? r.move : undefined, loose: r && r.loose ? 1 : undefined, fl: t.finalLen, coast: +(coast.shown || 0).toFixed(2) });   // DBG
    state.heard = words.slice(-7).join(' ');
    state.lost = t.isLost(now);
    if (r && r.move != null) goTo(r.move);
    else {
      render();   // no match: the coasting timer (above) keeps the page moving at your pace
    }
    maybeLineRestart(t, words);
  }

  const LAST_LINE_STOP_MS = 10000;
  let lastLineT = 0, endByGuess = false;
  // Vocal lines ("oh oh oh") are often not recognised at all: step into them by time after a finished line.
  setInterval(() => {
    const t = state.tracker;
    if (!state.running || state.away || !t) { lastLineT = 0; endByGuess = false; return; }
    // The last line of the song: 10 seconds after reaching it, stop listening by itself.
    // It also counts when only the dashed (coasting) line has reached the last line, whether or not anything more is recognised.
    const nL = t.order.length;
    if (nL > 1 && t.cur >= 0 && t.cur + Math.floor(coast.shown) >= nL - 1) endByGuess = true;
    else if (endByGuess && coast.shown < 0.05 && t.cur < nL - 3) { endByGuess = false; lastLineT = 0; }   // a real match well before the end: it was not the end after all
    if (nL > 1 && (t.cur === nL - 1 || endByGuess)) {
      const nowT = performance.now();
      if (!lastLineT) lastLineT = nowT;
      else if (nowT - lastLineT >= LAST_LINE_STOP_MS) { lastLineT = 0; endByGuess = false; stop(); return; }
    } else lastLineT = 0;
    const r = t.tick(performance.now());
    if (!r || r.move == null) return;
    DBG.log('tick-move', { to: r.move });   // DBG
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
    DBG.begin();   // DBG
    placeMarkers();
    render();
  }

  function stop() {
    DBG.log('stop', {});   // DBG
    coastReset(); coast.speaking = false;
    state.running = false;
    document.documentElement.classList.remove('ugvf-still');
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

  // English first, then alphabetical, Russian always last (shown in lower case, as asked).
  const LANGS = [['auto', 'Auto'], ['en-US', 'English'], ['fr-FR', 'French'], ['de-DE', 'German'], ['hi-IN', 'Hindi'], ['it-IT', 'Italian'], ['pl-PL', 'Polish'],
    ['pt-BR', 'Portuguese'], ['es-ES', 'Spanish'], ['uk-UA', 'Ukrainian'], ['ru-RU', 'russian']];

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
    .langcol { display: flex; flex-direction: column; gap: 8px; }
    .pill select { appearance: none; -webkit-appearance: none; border: 0; background: transparent; color: var(--fg);
                   font: inherit; font-size: 14px; padding: 0; cursor: pointer; outline: none; position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
    .pill .lv { font-size: 14px; color: var(--fg); white-space: nowrap; padding-right: 18px; min-width: 8.6em; }
    .pill .lv i { font-style: normal; opacity: .45; }   /* the same grey as the disabled "Stop & save" button text */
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
    .tray { position: relative; padding-bottom: 14px; }   /* the same room as at the top; fitVer() adds the strip below only when the version label would cover a control */
    .tray.strip { padding-bottom: 26px; }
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
    .float .tray { flex-direction: column; align-items: stretch; gap: 14px; padding: 14px; }   /* the version label sits beside the Sing in pill, see fitVer() */
    .float .tray.strip { padding-bottom: 34px; }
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
      <div class="langcol"><label class="pill"><small>Sing in</small><span class="lv" data-k="lv"></span><select data-k="lang" aria-label="Sing in">${LANGS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>
        <svg viewBox="0 0 20 20" width="14" height="14"><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg></label></div>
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

  // The version label sits in the bottom-right corner of the panel and takes no room of its own, so the space below the
  // controls equals the space above and beside them. Where the label would cover a control (a narrow, wrapped panel), the
  // panel gets a strip for it; in the single column of the floating panel it sits beside the "Sing in" pill instead.
  function fitVer() {
    const tray = ui.tray, vw = root.querySelector('.vwrap');
    if (!tray || !vw || !tray.offsetHeight) return;
    tray.classList.remove('strip'); vw.style.top = vw.style.bottom = '';
    const tr = tray.getBoundingClientRect(), kids = [...tray.children].filter(c => c !== vw);
    const hit = () => { const v = vw.getBoundingClientRect(); return kids.some(c => { const r = c.getBoundingClientRect(); return r.width && r.height && r.left < v.right + 4 && r.right > v.left - 4 && r.top < v.bottom + 2 && r.bottom > v.top - 2; }); };
    if (getComputedStyle(tray).flexDirection === 'column') {
      const lc = root.querySelector('.langcol'), pill = lc && lc.querySelector('.pill');
      if (lc && pill) {
        const lr = lc.getBoundingClientRect(), v = vw.getBoundingClientRect();
        vw.style.bottom = 'auto'; vw.style.top = Math.round(lr.top - tr.top + (lr.height - v.height) / 2) + 'px';
        if (pill.getBoundingClientRect().right + 8 > vw.getBoundingClientRect().left) { vw.style.top = ''; vw.style.bottom = ''; tray.classList.add('strip'); }
      } else tray.classList.add('strip');
    } else if (hit()) tray.classList.add('strip');
  }
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => fitVer()); ro.observe(ui.tray); const lc = root.querySelector('.langcol'); if (lc) ro.observe(lc); }
  window.addEventListener('resize', fitVer);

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
  function langName(code) { const l = LANGS.find(x => x[0] === code); return l ? l[1] : code; }
  function paintLang() {
    ui.lang.value = LANGS.some(l => l[0] === state.langPref) ? state.langPref : 'auto';
    // "Auto" in the normal text, then the language in lighter grey; a manual pick shows just the language
    ui.lv.textContent = '';
    if (state.langPref === 'auto') {
      ui.lv.append('Auto ');
      const i = document.createElement('i');
      i.textContent = '(' + (state.autoOk ? '' : 'using ') + langName(state.lang) + ')';
      ui.lv.append(i);
    } else ui.lv.textContent = langName(state.langPref);
  }
  paintLang();
  repaintLang = () => paintLang();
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
    state.langPref = ui.lang.value;
    try { sessionStorage.setItem('ugvf-langpick', JSON.stringify({ k: pageKey(), code: state.langPref })); } catch (_) {}
    if (state.langPref !== 'auto') store.set('ugvf-lang', state.langPref);   // the language last picked by hand
    autoRun++;     // a manual pick always wins over a detection still running
    if (state.langPref === 'auto') { state.autoOk = false; applyLang(lastPick()); paintLang(); autoDetect(true); }
    else { state.autoOk = false; applyLang(state.langPref); paintLang(); }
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
      // On Songsterr our block takes the exact colour of Songsterr's own block (its side pane), in its light and its dark theme.
      const sr = IS_SR ? document.querySelector('aside[class*="pane"]') : null;
      const ref = sr || document.body;
      setTheme(ref);
      const bgc = sr ? effectiveBg(sr) : (pageIsDark(document.body) ? '#1d1d21' : '#fff');
      ctlHost.style.setProperty('--bg', bgc);
      colorSig = 'f' + effectiveBg(ref) + bgc;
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
    if (mount.mode === 'float') {
      const sr = IS_SR ? document.querySelector('aside[class*="pane"]') : null;
      return colorSig !== 'f' + effectiveBg(sr || document.body) + (sr ? effectiveBg(sr) : (pageIsDark(document.body) ? '#1d1d21' : '#fff'));
    }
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
      if (IS_SR) { srTried.clear(); srAttempts.clear(); srFastBusy.clear(); srFastFailed.clear(); }   // a song opened again later gets the Chords view again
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
    // Songsterr has no toolbar to wait for: its side pane is enough, so the block appears as soon as the chords do.
    if (!mount.mode && (performance.now() - firstSeen > 4000 || (IS_SR && srStack())) && findTabEl()) {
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

  // While we are listening, the page scrolls under a resting mouse pointer. Chrome then sends the chords that slide under it
  // "mouse over/out" events as if the pointer had moved, and the site pops up a chord diagram. So while we are listening and the
  // page scrolls without the mouse moving, the lyrics area ignores the pointer (pointer-events: none: nothing under the pointer
  // can be "hovered"); the first real mouse move (new position) gives it back, so moving onto a chord still shows its diagram.
  const stillStyle = document.createElement('style');
  stillStyle.textContent = 'html.ugvf-still pre, html.ugvf-still pre *, html.ugvf-still main[class*="chords"], html.ugvf-still main[class*="chords"] * { pointer-events: none !important; }';
  (document.head || document.documentElement).appendChild(stillStyle);
  let ptrX = null, ptrY = null, ptrMoveT = 0;
  window.addEventListener('mousemove', e => {
    if (!e.isTrusted) return;
    if (ptrX === null || e.clientX !== ptrX || e.clientY !== ptrY) {
      ptrX = e.clientX; ptrY = e.clientY; ptrMoveT = performance.now();
      document.documentElement.classList.remove('ugvf-still');
    }
  }, true);
  window.addEventListener('scroll', () => {
    if (state.running && performance.now() - ptrMoveT > 150) document.documentElement.classList.add('ugvf-still');
  }, { passive: true, capture: true });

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
