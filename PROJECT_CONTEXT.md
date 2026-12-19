# Voice Scroll for Guitar Tabs — project context (state at v0.5.2)

## What it is
A personal Chrome extension (Manifest V3) by Andrii, working name "UG Smart Scroll", public name **"Voice Scroll for Guitar Tabs"**.
It listens to you sing (Chrome Web Speech API) and scrolls an Ultimate Guitar chords page (`https://tabs.ultimate-guitar.com/*`)
so the line you're singing stays in view, hands-free while playing guitar.

**Release plan (stated by Andrii):** publish on the Chrome Web Store, first unlisted, and share the link on Reddit for feedback. Then go public. The privacy page will be on GitHub Pages.

## Files (v0.5.1)
- `voice-scroll/manifest.json`: MV3. One content script, no permissions, matches `https://tabs.ultimate-guitar.com/*`, `run_at: document_idle`.
- `voice-scroll/content.js`: the whole extension (~1,400 lines, one IIFE).
- `voice-scroll/icons/icon-{16,32,48,128}.png`
- `voice-scroll-0.5.1.zip`: the same files, ready for Chrome Web Store upload.
- `tests/rep_test.js`, `tests/rep_test2.js`: Node repro scripts for the open repeated-line bug (see below).
  Run: `node tests/rep_test2.js ./voice-scroll/content.js`

On Andrii's Mac the working copy is at `~/Downloads/voice-scroll-0.5.0/voice-scroll/`, with the zip next to it. 0.5.0 is the parent folder.

## Architecture of content.js
1. **Pure text logic (no DOM)**, also runs in Node: when `window` is undefined it exports
   `normalize, parseLabel, isLyricLine, buildSong, scoreLine, alignScores, buildStream, Tracker, CFG`.
   - `buildSong(lines)`: finds lyric lines (skips chord lines and tab lines) and section labels like `[Chorus]` or `Chorus x2`.
     A bare label points back to the earlier section with the same name. Output: `lyrics[]` plus `order[]`, the sung order with repeats expanded.
   - `alignScores`: local alignment of the last heard words against the song as one stream of words. Gives a score for each position.
   - `Tracker.onWords(words, now)`: moves forward only, in small steps. Big jumps need a strong match confirmed twice. A wrong big jump can be undone for 8 s.
     It also tracks the singer's pace (`secPerLine`), gives a soft "probably here" guess (dashed box), and has a "lost" mode that searches the whole song.
     Threshold = the "Match confidence" slider.
2. **Page side**
   - Line index: text-node offsets for each line of the largest `<pre>`. UG's DOM is never modified.
   - Yellow highlight and dashed guess markers.
   - Gliding scroll: 1 line ≈ 1.8 s, faster for bigger jumps (max 7.5×, at least 450 ms).
   - Speech: `continuous` plus interim results. It restarts in the breath after every 4th line, has a 12 s watchdog, retries with growing delays,
     and carries the last 8 words across restarts. The mic goes off when the tab is hidden and comes back if it was listening.
   - Shortcut: space bar (Voice scroll mode only). Clicking a lyric line re-syncs to it. ↺ goes back to the song start.
   - Settings are saved in localStorage: `ugvf-lang`, `ugvf-thr`, `ugvf-top` (space above the current line, in %), `ugvf-open`.
3. **UI**
   - A shadow-DOM panel (the "tray" or "widget") sits under UG's toolbar. If no toolbar is found it's a floating panel.
   - The panel holds: the Start/Stop button, status, "Line X of N", ↺, Sing-in language, the Match confidence slider, the Space-above-line slider, and info tooltips.
   - In every copy of UG's toolbar, UG's Autoscroll and Speed are hidden and replaced by:
     - **"Voice scroll" (called "Voice scroll" until 0.5.2)** (yellow pill, clone of UG's Autoscroll, play icon; becomes a square while listening): click starts/stops right away.
     - **Round yellow cog** (36 px, UG's Settings nut icon): opens/closes the panel, turns 90° when open.
   - UG has two toolbars: the normal one, and a **pinned copy that UG mounts when you scroll down** (inside a sticky container at `top: 51px`, below UG's sticky sale banner, 0–51 px).
     The panel moves to whichever toolbar is showing. In the pinned toolbar it starts closed (`pinOpen`).

## UG page facts (measured live on 12 Dec 2026)
- Autoscroll button: `<button>` holding an svg and `<span>Autoscroll</span>`. Its label reads **"Pause"** while UG's own autoscroll runs.
  The next element is the Speed `role=spinbutton` (`aria-valuemin=0.1`, `aria-valuemax=1.5`).
- Button height is 36 px, yellow `rgb(255,215,6)`, pill radius. The toolbar group has `gap: 8px`.
- CSS class names are hashed and change. Detection uses text plus structure, not classes.
- The variable `--ug-tab-sticky-controls-height` (65 px) is set on the wrapper of the sticky holder. Covered top area when scrolled = sticky `top` (51) + 65 = **116 px**.
- While you scroll, the page changes about every 124 ms (median), because of ads and the countdown banner.

## Changes in 0.5.1 (all done)
1. **Pinned toolbar showed UG's Autoscroll instead of Voice scroll.** Cause: the 150 ms *debounced* observer never fired during scrolling, because the page changes faster than that, so only the 2 s timer fixed it.
   Fix: the MutationObserver swaps the button in immediately (before paint) when a toolbar copy appears or disappears. Other checks are *throttled* (at least once every 150 ms, can't be postponed).
   Detection is also more robust: "Pause" label, other languages, icon button next to Speed. Verified: 0 of 150 frames showed UG's button.
2. Widget button text "Scroll" → **"Start"**. Square Stop unchanged. Help text and messages updated.
3. **Two yellow toolbar buttons**: Voice scroll (play icon, starts at once) plus a round yellow cog (opens/closes the widget).
4. **First scroll overshot** (the line ended up almost hidden at the top). Causes:
   (a) when the open panel moved from the normal toolbar into the pinned one mid-glide, the page jumped up by the panel's height (measured 90 px). Fix: the panel's old spot keeps its height until it returns.
   (b) the offset ignored UG's 51 px sticky banner. `stickyOffset()` now uses the pinned bar's bottom, predicted from UG's CSS before the bar appears.
   (c) after every glide, if the line didn't land where intended, a short 350 ms correction runs.

Testing note: the 0.5.1 pieces were tested on a live UG page in a browser harness plus Node. The full extension had not yet been run in Andrii's Chrome when this summary was written.

## Changes in 0.5.2
Issues: #1 (floating panel), #2 (repeated lines), #3 (Voice scroll mode).
1. **UG's toolbar changed** (measured live 14 Dec 2026): no "Autoscroll"/Speed any more. It now has a yellow Play button ("Pause" while running) plus a mode button ("Original"/"My tempo") that opens a `role=listbox` menu portal. 0.5.1 found nothing and fell back to the floating panel.
2. **"Voice scroll" mode**: a row in that menu, second (above "Original song" and its "Request this song" button) (subtitle "Page scrolls automatically as you sing"), selected by default on every page load. While selected: UG's Play + speed hidden, our Voice scroll + cog shown, UG's mode button reads "Scroll type". Picking UG's own modes hides ours and restores UG's toolbar. The floating panel is still the fallback when no toolbar fits. The menu row is cloned from UG's first row ("My tempo", never disabled; UG greys out/`aria-disabled` "Original song" on songs without an original), selection look comes from `aria-selected`, and the row is re-added whenever the menu opens. UG's menu closes on the press itself, so we listen to pointerup/mouseup/click. In My tempo mode UG shows Autoscroll + an icon mode button (aria-label "Change auto-scroll mode") + Speed; we hide Autoscroll and the Speed siblings while Voice scroll is on.
3. **Identical repeated lines** now advance: after ~85% of a line's words have been heard since the last move, and the next line has the same words, the tracker steps to it (`Tracker.wordsSince`).
4. Hardening: looser Autoscroll label match (old layout still supported), never use body/html as the toolbar, mounting wrapped in try/catch.
5. Repo: `docs/` (privacy page for GitHub Pages; Pages publishes from /docs), `.gitignore`, `.DS_Store` untracked, folder `voice-scroll/` (load unpacked) edited in place instead of zips, `tests/toolbar_modes_test.js`.
Later fixes (issues #4-#6): in the My tempo layout the mode button is only a grey circle with an arrow, so our "Scroll type" label is a sibling after it (not inside); UG rebuilds the toolbar when the mode changes, so every update re-checks each mounted bar (layout kind, mode button) and rebuilds/re-places Voice scroll + cog right after UG's Play/Autoscroll; UG's own check mark is hidden while Voice scroll is on and restored afterwards; if UG leaves its menu open after a pick we close it.
Verified live (14 Dec, Claude in Chrome on Andrii's Chrome): default Voice scroll, menu order/colours, switching to My tempo and back on a normal song and on one without an original. Not tested live: actually singing / scrolling.

## Changes in 0.5.3 (rollback point = branch `release-0.5.2`, i.e. v0.5.2)
1. **Missed words**: cheaper alignment cost for lyric words the recognizer didn't hear (`CFG.missPenalty` 0.08 -> 0.05) and a gap-tolerant step (`Tracker.gapStep`): if the distinctive words heard since the last move (minus words that belong to the current line) fit the next line, or the one after, in order (`CFG.gapMinHits` 3, `CFG.gapPrecision` 0.7), it moves there. Tuned on synthetic made-up lyrics (`tests/missed_words_test.js`): with only half the distinctive words heard, right-line rate 88% -> 92%; with 40%, 69% -> 79%. Lower penalties cost more overshoot on very repetitive text, so it was kept moderate. Real singing still needs testing.
2. **Default Match confidence** 0.45 -> 0.40 (one slider step left; the slider runs 0.25-0.75 in 0.05 steps). Only affects installs that never moved the slider (saved value wins).
3. **Scroll on start**: pressing Voice scroll on a fresh start scrolls the page so the first line of the tab sits right under UG's compact pinned toolbar (title/band/views scroll away). Not when resuming mid-song.
To roll back to 0.5.2: `git checkout release-0.5.2 -- voice-scroll` (then reload the extension), or reset main to that branch.

## Working style notes for the next model
- Andrii is a product manager (ex-engineer). He wants honest answers: say clearly what isn't known, and keep facts apart from guesses.
- He batches fixes into numbered versions (0.5.0 → 0.5.1 → next 0.5.2) and wants an unpacked folder plus a store zip for each one.
- Keep UG's DOM untouched apart from the toolbar button swap. Don't rely on UG's hashed class names.

## Changes in 0.5.4 / 0.5.5
- Signed-out UG shows Autoscroll + Speed with no mode menu. 0.5.4 showed them beside Voice scroll (two yellow buttons). 0.5.5 (final): Voice scroll and the cog replace UG's Autoscroll and Speed in that layout. Issue #7. Test: `tests/toolbar_modes_test.js`.

## Changes in 0.6.0
- Tracker: state kept across page re-indexing (#10), 2-line step margin (#11), nearest identical copy wins (#12), bounded step-back of up to 3 lines (#13), vocal lines and "oh" spellings (#14), recognizer restart every 16 lines or 59 s plus 6 s silent watchdog (#15).
- Page: space, Enter and line clicks never reach UG in Voice scroll mode (#8, #9, #16); focus taken off the Scroll type button after a mode pick (#17); our highlight only in Voice scroll mode (#18); UG's highlight hidden in Voice scroll mode (#19); 8 px panel gap (#20); Alt+S removed (#21).
- Rollback: tag `pre-0.6.0` (0.5.5), branch `release-0.5.2`.
