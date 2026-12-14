# Voice Scroll for Guitar Tabs

**Sing and play. The chords page scrolls to the line you're singing, so your hands stay on the guitar.**

Voice Scroll is a free Chrome extension (Manifest V3) that listens to you sing, works out which lyric line you're on, and smoothly scrolls the [Ultimate Guitar](https://tabs.ultimate-guitar.com/) chords page to keep that line in view.

> Status: **v0.5.3**, pre-release. Chrome Web Store listing is planned (first unlisted, then public).

## Features

- **Hands-free scrolling**: follows your singing instead of a fixed timer, so it keeps up when you slow down, speed up or pause.
- **Lyric-aware tracking**: ignores chord lines and tab lines and matches only lyrics. It copes with words the speech recognizer misses in the middle of a line.
- **Section labels understood**: `[Chorus]`, `[Verse 2]`, `Chorus x2`. A bare label such as `Chorus` jumps back to the earlier section with that name, so repeats are followed in the order they are actually sung.
- **Moves forward in small, safe steps**: big jumps need a strong match confirmed twice, and a wrong jump can be undone for 8 seconds. A "lost" mode searches the whole song if it loses your place.
- **Visual feedback**: the current line is highlighted in yellow, and a dashed box shows its "probably here" guess.
- **Smooth gliding scroll**: about 1.8 s per line, faster for bigger jumps.
- **Sits in UG's toolbar as a scroll mode**: UG's mode menu (the button that reads "Original") gets a new option, **Voice scroll** (second in the list, above "Original song"), selected by default on every page. While it is selected you get a yellow **Voice scroll** button (starts and stops listening) and a round yellow cog (opens the settings panel), UG's Play and speed controls are hidden, and UG's menu button reads "Scroll type". Pick My tempo or Original song and UG's toolbar is back to normal. It also works in the toolbar UG pins when you scroll down. If UG changes the page so the extension can't fit into the toolbar, it shows a separate floating panel instead.
- **Settings**: sing-in language, match confidence, and space above the current line.
- **Controls**: **Alt+S** to start or stop. Click any lyric line to re-sync to it. **↺** returns to the song start.
- **Keeps the mic reliable**: it restarts speech recognition between lines, has a watchdog and retries, and turns the mic off when the tab is hidden.
- Does not modify UG's page content beyond swapping the toolbar button.

## Supported sites

| Site | Supported |
|---|---|
| `https://tabs.ultimate-guitar.com/*` (chords pages) | Yes |
| Other tab sites | No (only the pattern above is matched) |

Language: choose your singing language in the panel. The Ukrainian and Russian section words (куплет, приспів, припев and others) are recognised alongside English ones.

Browser: Chrome, or another Chromium browser that provides the Web Speech API. *(Guess: other Chromium browsers are untested.)*

## Install

### From the Chrome Web Store

> **TODO:** add the link once published: `https://chromewebstore.google.com/detail/<EXTENSION-ID>`

### Load unpacked (for testing or development)

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `voice-scroll/` folder (the one that contains `manifest.json`).
4. Open a chords page on Ultimate Guitar.

## Usage

1. Open a chords page on `tabs.ultimate-guitar.com`.
2. Make sure **Voice scroll** is selected in UG's mode menu (it is by default), then click the yellow **Voice scroll** button in the toolbar, or press **Alt+S**.
3. Allow microphone access when Chrome asks.
4. Start singing. The page scrolls to keep your line in view.
5. Click the **cog** to open the panel. There you can set the singing language, match confidence, and how much space to leave above the current line.
6. If it drifts, click the lyric line you're on. Use **↺** to go back to the start.

Tips:

- Higher match confidence means fewer wrong jumps but slower pick-up. Lower it if the tracker feels hesitant.
- Chords pages with clearly separated lyric lines work best.

## Permissions and privacy

- **Extension permissions:** none. The manifest requests no `permissions` or host permissions. It only runs a content script on `tabs.ultimate-guitar.com`.
- **Microphone:** used only while you have listening switched on. Chrome asks for your permission and shows its mic indicator.
- **Speech recognition:** the extension uses Chrome's built-in Web Speech API. In Chrome this is typically processed by Google's speech service, so your audio is sent to Google under Chrome's own terms. Voice Scroll itself does not record, store or transmit audio or transcripts, and it has no servers or analytics. *(Check this wording against the current Chrome behaviour before publishing.)*
- **Stored data:** only your settings (language, confidence, spacing, panel open state), in the page's `localStorage`.
- **Privacy policy:** https://justdamngood.github.io/voice-scroll/ (source in `docs/`).

## Support the project

Voice Scroll is free and always will be. If it helps your playing and you'd like to say thanks, you can optionally chip in: **`TODO: add donation link (or delete this section)`**

## Development

Layout:

```
voice-scroll/
  manifest.json      MV3 manifest, one content script
  content.js         the whole extension (one IIFE)
  icons/             16, 32, 48, 128 px
tests/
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
node tests/missed_words_test.js ./voice-scroll/content.js
npm i jsdom && node tests/toolbar_modes_test.js ./voice-scroll/content.js
```

### Known issues

- Identical repeated lyric lines now advance (fixed in 0.5.2); `tests/rep_test2.js` shows the sequence.
- UG changes its page structure from time to time. Detection uses text and structure instead of CSS class names, but breakage is still possible.

### Packaging for the Web Store

Zip the contents of `voice-scroll/` so `manifest.json` is at the zip root.

## Disclaimer

Voice Scroll is an independent project and is not affiliated with or endorsed by Ultimate Guitar. "Ultimate Guitar" is a trademark of its owner.

## License

`TODO: choose a license (e.g. MIT) and add a LICENSE file.`
