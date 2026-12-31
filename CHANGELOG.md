# Changelog

All notable changes to Voice Scroll for Guitar Tabs, newest version first.

## 1.0.0 (2026-12-31)

Voice Scroll listens while you sing and scrolls your chords page to the line you are on, so your hands stay on the guitar.

### Supported sites

- Ultimate Guitar: chords pages on tabs.ultimate-guitar.com
- Songsterr: the Chords view on www.songsterr.com (a song opens in its Chords view straight away when it has one)

Every feature below works on both sites.

### Main features

- Follows your singing instead of a fixed timer, so it keeps up when you slow down, speed up or pause. Chord lines and tab lines are ignored; only lyrics are matched.
- Keeps scrolling when words are not recognised. A dashed "probably here" line runs at the pace it has learned from your singing and the page follows it, through parts it cannot hear such as "oh oh oh" lines. When a line is recognised again, the highlight and the page snap back to it.
- Solos, interludes and other instrumental parts: the page holds with the chords in view, the highlight waits on the last line before the part, and it moves on when you start singing again (or after at most eight lines at your own pace). A part named Intro, Solo, Interlude or Outro counts too.
- Repeated choruses are followed in the order they are sung, and a wrong jump can be taken back. Click any lyric line to re-sync to it.
- Picks the singing language by itself (Auto, the default). You can also choose English, French, German, Hindi, Italian, Polish, Portuguese, Spanish, Ukrainian or Russian. Hindi is new and has not been tried with real songs yet.
- Report a problem: the toolbar icon opens a small window that saves the log of the current or the previous song as a file and can open an email draft or a new GitHub issue about it. The log holds no sound, only the words the recognition engine returned, the pace and the song link. Nothing is sent automatically: you attach the file yourself, and a GitHub issue is public.
- Space bar starts and stops listening while Voice scroll is selected. Listening stops by itself 10 seconds after the last line.

### Good to know

- Use a headset or a microphone close to your mouth, lower the volume of the video or backing track, and keep the guitar away from the microphone. Recognition is the weak point of any singing app: long held notes, a loud guitar or a quiet voice can make the recognizer return nothing, and then the line may be lost for a while.
- Speech recognition is Chrome's own Web Speech API; in Chrome it is normally processed by Google's speech service.

## 0.7.0

### New
- Songsterr is now supported (Chords view on songsterr.com).
- Unrecognised lines (nonsense or vocal-call parts such as "oh oh oh") no longer stall the page. The extension learns your pace from the lines it matches (recent lines weigh more, and it keeps updating). While you keep singing but nothing matches, the page keeps scrolling at that pace. Its current line does not change and it keeps searching for the next line as before. When a line matches, the page glides back to it. Silence pauses the scrolling. It coasts at most 6 lines past the last match and then eases to a stop.
- Listening stops by itself 10 seconds after the tracker reaches the last line of the song.
- Version label in the bottom-right corner of the panel. Clicking it opens a "What's new" window with the highlights of the version and a link to this changelog.
- After an update, a NEW badge appears next to the version, the "What's new" window gets a coloured outline and a "Got it" button, and it also opens on hover. The badge goes away when you press "Got it" or after 3 separate Voice scroll sessions, whichever comes first. While the badge shows, the panel opens on every page load.
- New icon: a guitar pick with sound-wave bars.

### Fixed
- The panel opened by itself on page load. It now stays closed until you press the cogwheel (except while the NEW badge shows).
- Clicking any line of the tab on Ultimate Guitar in Voice scroll mode (intro or vocal lines, chord-only lines, section labels) no longer starts UG's song video. Before, only clicks that landed on a lyric line were caught.
- The (i) help text next to the status still mentioned the removed Alt+S shortcut. It now says the space bar starts and stops listening while Voice scroll is selected.

## 0.6.0 (2026-12-19)

### New
- The space bar starts and stops listening while Voice scroll is selected. It replaces the Alt+S shortcut, which is removed.
- Vocal lines ("oh oh oh" and similar spellings) pass through: the tracker steps into them by time after a finished line.
- The recognizer restarts every 16 lines or 59 seconds (in a breath between lines), and a watchdog restarts it after 6 seconds without results.
- Bounded step-back: if your words clearly fit a line up to 3 lines behind, the highlight steps back to it.

### Fixed
- Tracking state is kept when UG re-renders the page, which used to cause wrong jumps and stalls.
- A two-line step needs a clear margin over the current and the skipped line.
- When identical lines occur in several verses or choruses, the nearest copy wins over a far jump.
- Clicking a lyric line to re-sync no longer starts UG's song video.
- Space and Enter in Voice scroll mode no longer reach UG (no video play or pause, no Scroll type dialog).
- Focus is taken off the Scroll type button after picking a mode, so the next space press starts Voice scroll.
- Our line highlight shows only in Voice scroll mode, and UG's own highlight is hidden there.
- Panel gap of 8 px above and below the open panel.

## 0.5.5 (2026-12-14)

### Changed
- On signed-out UG pages, which have no scroll mode menu, Voice scroll and the cogwheel fully replace UG's Autoscroll and Speed.

## 0.5.4 (2026-12-14)

### Fixed
- UG's Autoscroll and Speed controls stay visible when UG has no mode menu (signed-out pages).

## 0.5.3 (2026-12-14)

### New
- Gap-tolerant line tracking: the recognizer often misses words, and the highlight now moves on if the words heard fit the next line in order.
- Default match confidence is one step lower (0.40).
- On start, the page scrolls past the song header so the tab begins right under the compact toolbar.

## 0.5.2 (2026-12-14)

### New
- Voice scroll is a mode in UG's scroll mode menu (second row), styled like My tempo, and hides in UG's own modes.
- Privacy policy page (GitHub Pages, `docs/`).

### Fixed
- Identical repeated lines are told apart (repeated-line fix).
- Floating toolbar layout problems on some pages.
- Mode switch glitches: label placement, layout rebuild on UG re-render, menu check mark and closing.
- The button is named "Voice scroll".

## 0.5.1 (2026-12-13)

- First version in the repository: the extension listens to you singing and auto-scrolls the Ultimate Guitar tab page to the line you are on.
