# Scripture Display

A Windows app that shows Bible verses full-screen on a church TV, over a calm background.
The operator finds a verse on the laptop and presses **Show**; the verse fades in on the TV.

Voice detection (the app hearing "John three sixteen" and suggesting the verse) is the next step.
The reference finder it will use is already built and tested: you can paste a sentence from a
sermon into the search box and it will find every reference in it.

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

## Downloading

Each version is published on the repository's **Releases** page as `Scripture-Display-Setup-x.y.z.exe`.
Once installed, the app checks for new versions when it starts and updates itself.

The installer is not yet code-signed, so Windows shows **"Windows protected your PC"**.
Click **More info**, then **Run anyway**.

## For developers

You need [Node.js 22](https://nodejs.org/).

```bash
npm install      # once
npm start        # build and open the app
npm test         # run the tests
npm run dist     # build the Windows installer into release/ (on Windows)
```

| Folder | What is in it |
| --- | --- |
| `src/main/` | The main process: windows, Bible lookup (`bible.ts`), reference finder (`refs.ts`), what is on the TV (`presenter.ts`), settings |
| `src/renderer/` | The two windows: `control.*` (laptop) and `output.*` (TV); `stage.*` is shared |
| `data/kjv.json` | KJV text (31,102 verses), made by `npm run data:kjv` |
| `test/` | Tests for the reference finder, Bible lookup and moving through verses |
| `.github/workflows/` | `ci.yml` runs tests; `release.yml` builds the installer |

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
