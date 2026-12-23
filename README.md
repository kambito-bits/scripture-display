# Scripture Display

A Windows app that shows Bible verses full-screen on a church TV, over a calm background.
The operator finds a verse on the laptop and presses **Show**; the verse fades in on the TV.

The app can also listen to the laptop's microphone and show the words it hears. It does this on the
laptop itself: no internet is needed, and the sound and the words are never saved or sent anywhere.

You can also paste a sentence from a sermon into the search box and it will find every reference in it.

## Using it

1. Plug the TV into the laptop by HDMI and press **Windows key + P**, then choose **Extend**.
2. Open Scripture Display. The verse screen opens on the TV by itself.
3. Type a reference, such as `John 3 16`, `romans eight twenty eight` or `Psalm 23`, and press Enter.
4. Press **Space** (or **Show**) to put the selected verse on the TV.

| Key | What it does |
| --- | --- |
| Space or Enter | Show the selected verse, or several verses together |
| Esc | Clear the TV (background only) |
| ← → | Previous / next verse (or screen, for a long passage), straight to the TV |
| ↑ ↓ | Move through the list |
| Shift + ↑ ↓ | Select several verses (or click one, then Shift + click another) |
| / or Ctrl+F | Jump to the search box |

Several verses are shown as one block of text. A long passage is split over as many screens as it
needs, so the text stays big enough to read.

With no TV plugged in, the verse screen opens as a normal window so you can try things out.

### Listening

1. In the **Microphone** panel, choose a microphone. A lead from the church sound desk, or a clip-on
   microphone, works much better than the laptop's built-in one at the back of the room.
2. Press **Start listening**. After a few seconds the panel says **Listening**, and shows what it hears.
3. Press **Stop listening** to turn the microphone off. It is always off when the app opens.

Say a reference clearly and pause for about a second. It will not hear everything correctly, above all
unusual book names, so always check the words. If nothing is heard, open Windows **Settings >
Privacy & security > Microphone** and turn on access for desktop apps.

## Downloading

Each version is published on the repository's **Releases** page as `Scripture-Display-Setup-x.y.z.exe`.
Once installed, the app checks for new versions when it starts and updates itself.

The installer is not yet code-signed, so Windows shows **"Windows protected your PC"**.
Click **More info**, then **Run anyway**.

## For developers

You need [Node.js 22](https://nodejs.org/).

```bash
npm install      # once
npm start        # build and open the app (the first time, downloads the 55 MB speech model)
npm test         # run the tests (run "npm run model" first to include the speech tests)
npm run dist     # build the Windows installer into release/ (on Windows)
npm run check:packaged   # after dist: check that the packaged app can hear
```

| Folder | What is in it |
| --- | --- |
| `src/main/` | The main process: windows, Bible lookup (`bible.ts`), reference finder (`refs.ts`), voice commands (`commands.ts`), what is on the TV (`presenter.ts`), settings |
| `src/main/speech*.ts`, `recognizer.ts` | Speech to text, in its own process so it cannot slow the windows down |
| `src/renderer/` | The two windows: `control.*` (laptop) and `output.*` (TV); `stage.*` is shared; `mic*` records the microphone |
| `models/` | The speech model, made by `npm run model` (not in Git) |
| `data/kjv.json` | KJV text (31,102 verses), made by `npm run data:kjv` |
| `test/` | Tests for the reference finder, Bible lookup, voice commands, moving through verses and speech recognition |
| `.github/workflows/` | `ci.yml` runs tests; `release.yml` builds the installer |

How speech gets to the app: `mic.ts` records 0.1 second pieces → `main.ts` → `speech.ts` → the worker
(`speech-worker.ts`, `recognizer.ts`) → `handleHeard(text)` in `main.ts`, once for each finished phrase.
The book names and commands the recogniser listens out for are listed in `scripts/fetch-speech-model.mjs`.

### Making a release

1. Change `"version"` in `package.json` (for example to `0.2.0`) and merge it to `main`.
2. Create a tag with the same number and push it: `git tag v0.2.0 && git push origin v0.2.0`.
3. GitHub Actions builds the installer and publishes the release. It takes about 10 minutes.

Pull requests also build the installer: open the run under the **Actions** tab and download
**windows-installer** to test a change before it is released.

## Credits and licences

- Bible text: King James Version (1769), from [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases).
  The KJV is public domain in most countries. In the UK, rights are held by the Crown and
  administered by Cambridge University Press; written permission should be sought before selling the app in the UK.
- Reference parsing: [Bible Passage Reference Parser](https://github.com/openbibleinfo/Bible-Passage-Reference-Parser) by OpenBible.info (MIT licence).
- Speech recognition: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache-2.0 licence), which includes
  [ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT licence).
- Speech model: English community model (2025-08-06) from [Kroko ASR](https://huggingface.co/Banafo/Kroko-ASR) by
  Banafo / Kroko.ai, unchanged. Its page gives the licence as CC BY-SA, which allows commercial use with credit.
  Newer Kroko models have different terms, so check them before changing the model.
- Voice detector: [Silero VAD](https://github.com/snakers4/silero-vad) (MIT licence).
- Test recordings: made with the [Piper](https://github.com/rhasspy/piper) voice "ljspeech" (public domain recordings).
