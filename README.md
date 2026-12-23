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
| Space or Enter | Show the selected verse |
| Esc | Clear the TV (background only) |
| ← → | Previous / next verse, straight to the TV |
| ↑ ↓ | Move through the list |
| / or Ctrl+F | Jump to the search box |

With no TV plugged in, the verse screen opens as a normal window so you can try things out.

## Choosing a Bible

Pick a translation from the **Bible** list at the top of the window. The app remembers your choice,
and everything works without the internet. If a verse is on the TV when you switch, it changes to the
same verse in the new translation. The initials after the reference on the TV show which Bible it is.

Some Bibles leave out a few verses or whole books. The app tells you when a verse isn't there,
and never shows a different one in its place.

**Modern**

| Bible | Contains | Notes |
| --- | --- | --- |
| Berean Standard Bible (BSB) | Whole Bible |  |
| World English Bible (WEB) | Whole Bible | Uses the name Yahweh. Romans 16:25-27 is at Romans 14:24-26. |
| World English Bible, British Edition (WEBBE) | Whole Bible | British spelling, and LORD in place of Yahweh. Romans 16:25-27 is at Romans 14:24-26. |
| New Heart English Bible (NHEB) | Whole Bible |  |
| New Heart English Bible, Jehovah Edition (NHEBJE) | Whole Bible | Uses the name Jehovah. |
| New Heart English Bible, Messianic Edition (NHEBME) | Whole Bible | Uses Hebrew names such as Yeshua. |
| Open English Bible (US spelling) (OEB) | Some books | Unfinished: the New Testament, Psalms and some shorter Old Testament books. |
| Open English Bible (UK spelling) (OEBCW) | Some books | Unfinished: the New Testament, Psalms and some shorter Old Testament books. |
| A Conservative Version (ACV) | Whole Bible |  |
| Catholic Public Domain Version (CPDV) | Whole Bible |  |
| American King James Version (AKJV) | Whole Bible | The King James wording with modern spelling. |
| Updated King James Version (UKJV) | Whole Bible | The King James wording with modern spelling. |
| Majority Standard Bible (MSB) | Whole Bible | Like the Berean Standard Bible, with the New Testament from the Majority Text. |
| World Messianic Bible (WMB) | Whole Bible | Uses Hebrew names such as Yeshua. Romans 16:25-27 is at Romans 14:24-26. |
| World Messianic Bible, British Edition (WMBB) | Whole Bible | Uses Hebrew names such as Yeshua. British spelling. Romans 16:25-27 is at Romans 14:24-26. |
| Literal Standard Version (LSV) | Whole Bible | Very literal. Uses the name YHWH. |
| Free Bible Version (FBV) | Whole Bible | Everyday modern English. |
| Unlocked Literal Bible (ULB) | Whole Bible |  |
| Text-Critical English New Testament (TCENT) | New Testament | Yoʋ, with a curved u, means more than one person. Romans 16:25-27 is at Romans 14:24-26. |

**Classic**

| Bible | Contains | Notes |
| --- | --- | --- |
| King James Version (KJV) | Whole Bible |  |
| American Standard Version (ASV) | Whole Bible |  |
| Revised Version (RV) | Whole Bible |  |
| Jewish Publication Society Bible (1917) (JPS) | Old Testament |  |
| Leeser Bible (LEESER) | Old Testament |  |
| Darby Bible (DARBY) | Whole Bible |  |
| Young's Literal Translation (YLT) | Whole Bible |  |
| Douay-Rheims Bible (Challoner) (DRC) | Whole Bible |  |
| Webster Bible (WEBSTER) | Whole Bible |  |
| Rotherham's Emphasized Bible (ROTHERHAM) | Whole Bible | Extra commas and dashes mark words to stress when reading aloud. |
| Geneva Bible (GENEVA) | Whole Bible | Original 1599 spelling. |
| Noyes Bible (NOYES) | Some books | Job to Malachi and the New Testament. |
| Twentieth Century New Testament (TCNT) | New Testament |  |
| Anderson New Testament (ANDERSON) | New Testament |  |
| Haweis New Testament (HAWEIS) | New Testament |  |
| Tyndale New Testament (TYNDALE) | New Testament | Original spelling from the 1500s. |
| Wycliffe Bible (WYCLIFFE) | Whole Bible | Middle English, with its original spelling. |

The Douay-Rheims, Catholic Public Domain Version and Wycliffe Bible follow the Latin numbering, where
"The Lord is my shepherd" is Psalm 22, not 23.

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
| `src/main/` | The main process: windows, Bible lookup (`bible.ts`), reference finder (`refs.ts`), settings |
| `src/renderer/` | The two windows: `control.*` (laptop) and `output.*` (TV); `stage.*` is shared |
| `data/kjv.json` | KJV text (31,102 verses), made by `npm run data:kjv` |
| `data/bibles/` | Every other translation, compressed, and `index.json`, the list the app shows. Made by `node scripts/build-bibles.mjs` |
| `test/` | Tests for the reference finder and Bible lookup |
| `.github/workflows/` | `ci.yml` runs tests; `release.yml` builds the installer |

### Making a release

1. Change `"version"` in `package.json` (for example to `0.2.0`) and merge it to `main`.
2. Create a tag with the same number and push it: `git tag v0.2.0 && git push origin v0.2.0`.
3. GitHub Actions builds the installer and publishes the release. It takes about 10 minutes.

Pull requests also build the installer: open the run under the **Actions** tab and download
**windows-installer** to test a change before it is released.

## Credits and licences

- Bible texts: from [eBible.org](https://ebible.org), [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases),
  [seven1m/open-bibles](https://github.com/seven1m/open-bibles) and
  [BibleNLP/ebible](https://github.com/BibleNLP/ebible) (Tyndale only). The licence, credit and source
  of each one are in `data/bibles/index.json`.
- **King James Version in the UK:** the KJV is public domain in most countries. In the UK, rights are held
  by the Crown and administered by Cambridge University Press; written permission should be sought before
  selling the app in the UK. Ask about the American and Updated King James Versions and the Webster Bible
  in the same letter, because they are light revisions of the KJV.
- **Creative Commons Bibles:** the Literal Standard Version, Free Bible Version and Unlocked Literal Bible
  (CC BY-SA 4.0) and the Text-Critical English New Testament (CC BY 4.0) may be shared and sold, as long as
  the credit shown in the app stays and the wording is not changed.
- "World English Bible" and "World Messianic Bible" are trademarks of eBible.org. Don't change their wording
  and keep the name.
- **Left out on purpose:** the Bible in Basic English (public domain in the US, but probably still in
  copyright in the UK) and the Lexham English Bible (free to give away, with conditions if the app is sold). Also the Translation for Translators, which is full of alternative wordings,
  and Brenton's Septuagint, whose chapters are numbered so differently that the wrong passage could appear.
- **NIV, ESV, NKJV, NLT and other copyrighted Bibles** need a licence from their publisher. Never add
  their text to this repository or the installer without one.
- Reference parsing: [Bible Passage Reference Parser](https://github.com/openbibleinfo/Bible-Passage-Reference-Parser) by OpenBible.info (MIT licence).
