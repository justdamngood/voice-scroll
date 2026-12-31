# Voice Scroll for Guitar Tabs

**Sing and play. The chords page scrolls to the line you're singing, so your hands stay on the guitar.**

Voice Scroll is a free Chrome extension (Manifest V3) that listens to you sing, works out which lyric line you're on, and smoothly scrolls the [Ultimate Guitar](https://tabs.ultimate-guitar.com/) or [Songsterr](https://www.songsterr.com/) chords page to keep that line in view.

> Status: **v1.0.0**. Chrome Web Store: [Voice Scroll for Guitar Tabs](https://chromewebstore.google.com/detail/voice-scroll-for-guitar-t/nmhpcnhibhdnkeflonjcnappcandneda).

## Features

- **Hands-free scrolling**: follows your singing instead of a fixed timer, so it keeps up when you slow down, speed up or pause.
- **Keeps going when nothing is recognised**: a dashed line shows where the learned pace says you are, and the page follows it until a line is recognised again.
- **Instrumental parts and solos**: the page holds with the chords in view, the highlight waits on the last line before the part, and it moves on when you sing again (or after at most eight lines at your pace). Parts named Intro, Solo, Interlude or Outro count too.
- **Auto singing language** (default), or a language chosen by hand: English, French, German, Hindi, Italian, Polish, Portuguese, Spanish, Ukrainian, Russian. Hindi has not been tested with real songs yet.
- **Report a problem**: the toolbar icon opens a window that saves the log of the current or previous song as a file (no sound), and can open an email draft or a new GitHub issue about it. Nothing is sent automatically: attach the saved file yourself. A GitHub issue is public, and the log holds the recognized words and the song link. Contact: justdamngood@gmail.com or GitHub issues.
- **Lyric-aware tracking**: ignores chord lines and tab lines and matches only lyrics. It copes with words the speech recognizer misses in the middle of a line.
- **Section labels understood**: `[Chorus]`, `[Verse 2]`, `Chorus x2`. A bare label such as `Chorus` jumps back to the earlier section with that name, so repeats are followed in the order they are actually sung.
- **Moves forward in small, safe steps**: big jumps need a strong match confirmed twice, and a wrong jump can be undone for 8 seconds. A "lost" mode searches the whole song if it loses your place.
- **Visual feedback**: the current line is highlighted in yellow, and a dashed box shows its "probably here" guess.
- **Smooth gliding scroll**: about 1.8 s per line, faster for bigger jumps.
- **Sits in UG's toolbar as a scroll mode**: UG's mode menu (the button that reads "Original") gets a new option, **Voice scroll** (second in the list, above "Original song"), selected by default on every page. While it is selected you get a yellow **Voice scroll** button (starts and stops listening) and a round yellow cog (opens the settings panel), UG's Play and speed controls are hidden, and UG's menu button reads "Scroll type". Pick My tempo or Original song and UG's toolbar is back to normal. It also works in the toolbar UG pins when you scroll down. If UG changes the page so the extension can't fit into the toolbar, it shows a separate floating panel instead.
- **Settings**: sing-in language, match confidence, and space above the current line.
- **Controls**: **Space bar** to start or stop while Voice scroll is selected (in UG's other modes UG handles space). Click any lyric line to re-sync to it. **↺** returns to the song start.
- **Keeps the mic reliable**: it restarts speech recognition between lines, has a watchdog and retries, and turns the mic off when the tab is hidden.
- Does not modify UG's page content beyond swapping the toolbar button.

## Supported sites

| Site | Supported |
|---|---|
| `https://tabs.ultimate-guitar.com/*` (chords pages) | Yes |
| `https://www.songsterr.com/*` (Chords view) | Yes |
| Other tab sites | No (only the patterns above are matched) |

Language: choose your singing language in the panel. The Ukrainian and Russian section words (куплет, приспів, припев and others) are recognised alongside English ones.

Browser: Chrome, or another Chromium browser that provides the Web Speech API.

## Install (load unpacked)

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `voice-scroll/` folder (the one that contains `manifest.json`).
4. Open a chords page on Ultimate Guitar or a Chords view on Songsterr.

## Usage

1. Open a chords page on `tabs.ultimate-guitar.com`.
2. Make sure **Voice scroll** is selected in UG's mode menu (it is by default), then click the yellow **Voice scroll** button in the toolbar, or press the **space bar**.
3. Allow microphone access when Chrome asks.
4. Start singing. The page scrolls to keep your line in view.
5. Click the **cog** to open the panel. There you can set the singing language, match confidence, and how much space to leave above the current line.
6. If it drifts, click the lyric line you're on. Use **↺** to go back to the start.
7. On Songsterr the panel sits above its controls block. **Scroll type** switches between **Voice** and **Auto** (Songsterr's own autoscroll); the space bar goes to the selected one. Listening stops by itself 10 seconds after the last line.

Tips:

- Higher match confidence means fewer wrong jumps but slower pick-up. Lower it if the tracker feels hesitant.
- Chords pages with clearly separated lyric lines work best.
- Use a headset or a microphone close to your mouth, lower the volume of the video or backing track, and keep the guitar away from the microphone.
- Long held notes, a loud guitar or a quiet voice can make the speech recognizer return nothing. Then the dashed line keeps going at your pace, and the highlight finds your line again when words come back.

## Permissions and privacy

- **Extension permissions:** none. The manifest requests no `permissions` or host permissions. It only runs content scripts on `tabs.ultimate-guitar.com` and `www.songsterr.com`.
- **Microphone:** used only while you have listening switched on. Chrome asks for your permission and shows its mic indicator.
- **Speech recognition:** the extension uses Chrome's built-in Web Speech API. In Chrome this is typically processed by Google's speech service, so your audio is sent to Google under Chrome's own terms. Voice Scroll itself does not record, store or transmit audio or transcripts, and it has no servers or analytics.
- **Stored data:** only your settings (language, confidence, spacing, scroll type on Songsterr, and which version's update notice you have seen), in the page's `localStorage`. The problem report log of the current and previous song is kept in memory and the tab's `sessionStorage`; it is saved as a file only when you press the button in the toolbar window.
- **Songsterr:** the extension asks songsterr.com (the site you are on) whether a song has a Chords view, to open it.
- **Privacy policy:** https://justdamngood.github.io/voice-scroll/ (source in `docs/`).

## Development

Layout:

```
voice-scroll/
  manifest.json      MV3 manifest, two content scripts
  content.js         the whole extension (one IIFE)
  songsterr-early.js Songsterr only, runs at document start: opens the Chords address of a song that has chords
  popup.html, popup.js  the toolbar icon window: saves the log of the current or previous song, opens an email draft or a GitHub issue page
  icons/             16, 32, 48, 128 px
tests/
  hold_gap_test.js, chorus_back_test.js, chorus_copy_test.js, partial_word_test.js, skip_verse_test.js
                     Node tests of the matcher, holds and repeated lines (made-up lines)
  page_replay.js, page_matrix.js, loose_replay.js, fuzz_replay.js, step_audit.js
                     replay tools for saved problem logs (need puppeteer and your own saved logs)
  rep_test.js        Node repro scripts for repeated identical lines
  rep_test2.js
  missed_words_test.js   Node test: tracking when the recognizer misses words (made-up lines)
  toolbar_modes_test.js  jsdom test of the toolbar / Voice scroll mode (needs `npm i jsdom`)
docs/                GitHub Pages site (privacy policy); Pages is set to publish from /docs
PROJECT_CONTEXT.md   design notes and handoff
```

`content.js` has two parts. The pure text logic (`normalize`, `parseLabel`, `isLyricLine`, `buildSong`, `scoreLine`, `alignScores`, `buildStream`, `Tracker`, `CFG`) has no DOM and is exported when run under Node. The page side handles the line index, highlighting, scrolling, speech, and the shadow-DOM panel and toolbar buttons.

### Tests

There is no test framework yet, only Node scripts:

```sh
node tests/rep_test2.js ./voice-scroll/content.js
for t in hold_gap chorus_back chorus_copy partial_word skip_verse; do node tests/${t}_test.js ./voice-scroll/content.js; done
node tests/missed_words_test.js ./voice-scroll/content.js
npm i jsdom && node tests/toolbar_modes_test.js ./voice-scroll/content.js
```

### Known issues

- Recognition quality depends on the microphone, the voice and the music around it. Long held notes can make the recognizer return nothing for a while.
- Hindi is available but has not been tested with real songs.
- Instrumental parts that last longer than eight lines at your pace: the page moves on without you and may need a click on your line.
- UG changes its page structure from time to time. Detection uses text and structure instead of CSS class names, but breakage is still possible.

### Packaging for the Web Store

Zip the contents of `voice-scroll/` so `manifest.json` is at the zip root.

## Disclaimer

Voice Scroll is an independent project and is not affiliated with or endorsed by Ultimate Guitar or Songsterr. "Ultimate Guitar" and "Songsterr" are trademarks of their owners.
