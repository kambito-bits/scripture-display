// The app's "main process": opens the two windows and connects them.
//
//  - Control window: on the laptop. The operator searches and chooses verses.
//  - Output window: full-screen on the TV. Shows the verse over a background.

import { app, BrowserWindow, dialog, ipcMain, screen, session, Display } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { autoUpdater } from "electron-updater";
import { Bible, listTranslations, notInMessage, sameVerseIn, Verse, VerseRef } from "./bible";
import { parseCommand } from "./commands";
import { Direction, Presenter, Slide } from "./presenter";
import { findMissing, findReferences } from "./refs";
import { SettingsStore, Settings } from "./settings";
import { SpeechListener } from "./speech";

// The app folder (where package.json is), both when developing and once installed.
const ROOT = app.getAppPath();
const RENDERER = join(ROOT, "dist", "renderer");
const DATA = join(ROOT, "data");
// The speech model is too big for the app's archive, so the installer puts it next to it.
const SPEECH_MODEL = join(app.isPackaged ? process.resourcesPath : ROOT, "models", "speech");

let bible: Bible;
let settings: SettingsStore;
let controlWindow: BrowserWindow | null = null;
let outputWindow: BrowserWindow | null = null;
/** Keeps track of what is on the TV right now, and where "next" and "previous" lead. */
const presenter = new Presenter(() => bible);

function webPreferences() {
  return {
    preload: join(__dirname, "preload.js"),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
  };
}

/** The screen that is not the laptop's own screen, if one is plugged in. */
function externalDisplay(): Display | undefined {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().find((d) => d.id !== primary.id);
}

function chooseOutputDisplay(): Display | undefined {
  const saved = settings.get().outputDisplayId;
  const all = screen.getAllDisplays();
  return all.find((d) => d.id === saved && d.id !== screen.getPrimaryDisplay().id) ?? externalDisplay();
}

function createControlWindow() {
  controlWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: "Scripture Display",
    backgroundColor: "#15171c",
    webPreferences: webPreferences(),
  });
  controlWindow.removeMenu();
  controlWindow.loadFile(join(RENDERER, "control.html"));
  controlWindow.on("closed", () => {
    controlWindow = null;
    speech.stop();
    // Closing the control window closes the whole app.
    outputWindow?.destroy();
    app.quit();
  });
}

/**
 * Opens (or moves) the verse window. On a second screen it is borderless and
 * full-screen. With only one screen it opens as a normal window so you can test.
 */
function openOutputWindow(display: Display | undefined) {
  if (outputWindow) {
    outputWindow.destroy();
    outputWindow = null;
  }

  const onTv = display !== undefined;
  const bounds = display?.bounds ?? { x: 80, y: 80, width: 960, height: 540 };

  outputWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: !onTv,
    fullscreen: onTv,
    autoHideMenuBar: true,
    title: "Scripture Display - Output",
    backgroundColor: "#000000",
    show: false,
    webPreferences: webPreferences(),
  });
  outputWindow.removeMenu();
  outputWindow.loadFile(join(RENDERER, "output.html"));
  outputWindow.once("ready-to-show", () => {
    outputWindow?.show();
    if (onTv) outputWindow?.setFullScreen(true);
    pushStyle();
    // A re-opened verse window shows what was on the TV before.
    const slide = presenter.current();
    if (slide) outputWindow?.webContents.send("output:show", slide);
    controlWindow?.focus();
  });
  outputWindow.on("closed", () => {
    outputWindow = null;
    notifyDisplays();
  });

  if (display) settings.update({ outputDisplayId: display.id });
  notifyDisplays();
}

/** Sends a slide to both windows. With null (nowhere to go) the TV stays as it is. */
function pushSlide(slide: Slide | null) {
  if (!slide) return;
  outputWindow?.webContents.send("output:show", slide);
  controlWindow?.webContents.send("output:show", slide);
}

/** Sends background and text settings to both windows' views of the output. */
function pushStyle() {
  const s = settings.get();
  const style = {
    ...s,
    customBackgroundUrl: s.customBackgroundPath ? pathToFileURL(s.customBackgroundPath).href : undefined,
  };
  outputWindow?.webContents.send("output:style", style);
  controlWindow?.webContents.send("output:style", style);
}

function displayList() {
  const primaryId = screen.getPrimaryDisplay().id;
  const outputBounds = outputWindow?.getBounds();
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    label: `${d.id === primaryId ? "Laptop screen" : `Screen ${i + 1}`} (${d.size.width}×${d.size.height})`,
    isPrimary: d.id === primaryId,
    inUse:
      !!outputBounds &&
      outputBounds.x >= d.bounds.x &&
      outputBounds.x < d.bounds.x + d.bounds.width &&
      outputBounds.y >= d.bounds.y &&
      outputBounds.y < d.bounds.y + d.bounds.height,
  }));
}

function notifyDisplays() {
  controlWindow?.webContents.send("displays:changed", {
    displays: displayList(),
    outputOpen: outputWindow !== null,
  });
}

/** The chosen translation's details, for the control window. */
function currentTranslation() {
  return listTranslations(DATA).find((t) => t.id === bible.translation.id);
}

/** Switches Bible, and swaps what is on the TV for the same verses in the new one. */
function setTranslation(id: string) {
  const from = bible;
  let notice = "";
  try {
    if (!listTranslations(DATA).some((t) => t.id === id)) throw new Error(`Unknown translation: ${id}`);
    bible = Bible.load(DATA, id);
    settings.update({ translationId: id });
  } catch {
    bible = from;
    notice = `That Bible could not be opened. Still using the ${from.translation.name}.`;
  }

  const live = presenter.current();
  if (live && bible !== from) {
    // The TV may still show an older choice of Bible, if an earlier switch had to leave it alone.
    const shown = live.verses[0].translation;
    const source = shown === from.translation.id ? from : Bible.load(DATA, shown);
    const reason = presenter.translate((verse) => sameVerseIn(verse, source, bible));
    if (reason) notice = `The TV still shows ${live.label} (${shown}). ${reason}.`;
    else pushSlide(presenter.current());
  }
  controlWindow?.webContents.send("translation:changed", { translation: currentTranslation(), notice });
}

function registerIpc() {
  ipcMain.handle("bible:search", (_e, text: string) => {
    return findReferences(String(text), bible).map((found) => ({
      matched: found.matched,
      verses: found.passages.flatMap((p) => bible.getPassage(p)),
    }));
  });

  // Messages such as "Genesis is not in the Twentieth Century New Testament".
  ipcMain.handle("bible:missing", (_e, text: string) =>
    findMissing(String(text), bible).map((what) => notInMessage(what, bible)),
  );

  // "Next four verses" and the like, or null when the text is not a command.
  ipcMain.handle("bible:command", (_e, text: string) => parseCommand(String(text)) ?? null);

  ipcMain.handle("bible:translation", () => currentTranslation());
  ipcMain.handle("bible:translations", () => listTranslations(DATA));
  ipcMain.handle("bible:setTranslation", (_e, id: string) => setTranslation(String(id)));

  ipcMain.handle("output:show", (_e, verses: Verse[]) => pushSlide(presenter.show(verses)));

  ipcMain.handle("output:move", (_e, direction: Direction, count: number, from?: VerseRef) =>
    pushSlide(presenter.move(direction, count, from)),
  );

  ipcMain.handle("output:clear", () => {
    presenter.clear();
    outputWindow?.webContents.send("output:clear");
    controlWindow?.webContents.send("output:clear");
  });

  ipcMain.handle("settings:get", () => settings.get());

  ipcMain.handle("settings:update", (_e, patch: Partial<Settings>) => {
    const next = settings.update(patch);
    pushStyle();
    return next;
  });

  ipcMain.handle("background:import", async () => {
    if (!controlWindow) return null;
    const result = await dialog.showOpenDialog(controlWindow, {
      title: "Choose a background image or video",
      properties: ["openFile"],
      filters: [{ name: "Images and videos", extensions: ["jpg", "jpeg", "png", "webp", "mp4", "webm", "mov"] }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    settings.update({ background: "custom", customBackgroundPath: result.filePaths[0] });
    pushStyle();
    return settings.get();
  });

  ipcMain.handle("displays:list", () => ({ displays: displayList(), outputOpen: outputWindow !== null }));

  ipcMain.handle("displays:open", (_e, displayId: number | null) => {
    const display = screen.getAllDisplays().find((d) => d.id === displayId);
    openOutputWindow(display && display.id !== screen.getPrimaryDisplay().id ? display : undefined);
  });

  ipcMain.handle("displays:close", () => {
    outputWindow?.destroy();
    outputWindow = null;
    notifyDisplays();
  });
}

function watchDisplays() {
  // A TV was plugged in: move the verse window onto it.
  screen.on("display-added", () => {
    const tv = chooseOutputDisplay();
    if (tv) openOutputWindow(tv);
    else notifyDisplays();
  });
  // The TV was unplugged: fall back to a normal window on the laptop.
  screen.on("display-removed", () => {
    if (outputWindow) openOutputWindow(chooseOutputDisplay());
    else notifyDisplays();
  });
  screen.on("display-metrics-changed", notifyDisplays);
}

// ---------- Microphone and speech ----------

const speech = new SpeechListener(
  SPEECH_MODEL,
  // Final text is a finished phrase, such as "john three sixteen". The control window acts on it.
  (text, isFinal) => controlWindow?.webContents.send("speech:text", { text, isFinal }),
  (status) => controlWindow?.webContents.send("speech:status", status),
);

function registerSpeech() {
  ipcMain.handle("speech:start", () => speech.start());
  ipcMain.handle("speech:stop", () => speech.stop());
  ipcMain.on("speech:audio", (_e, samples: unknown) => {
    if (samples instanceof Float32Array) speech.feed(samples);
  });

  // The control window may use the microphone. Everything else (camera, location...) is refused.
  const isControl = (contents: Electron.WebContents | null) => !!contents && contents === controlWindow?.webContents;
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const types = "mediaTypes" in details ? details.mediaTypes ?? [] : [];
    callback(isControl(contents) && permission === "media" && types.length > 0 && types.every((t) => t === "audio"));
  });
  session.defaultSession.setPermissionCheckHandler(
    (contents, permission, _origin, details) =>
      isControl(contents) && permission === "media" && details.mediaType === "audio",
  );
}

// Only one copy of the app at a time.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => controlWindow?.focus());

  app.whenReady().then(() => {
    settings = new SettingsStore(join(app.getPath("userData"), "settings.json"));
    bible = Bible.loadOrKjv(DATA, settings.get().translationId);
    registerIpc();
    registerSpeech();
    createControlWindow();
    openOutputWindow(chooseOutputDisplay());
    watchDisplays();

    if (app.isPackaged) {
      // Checks GitHub Releases for a newer version and installs it on next restart.
      autoUpdater.checkForUpdatesAndNotify().catch(() => {
        /* Offline, or no release yet. Try again next launch. */
      });
    }
  });

  app.on("window-all-closed", () => app.quit());
}
