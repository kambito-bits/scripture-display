// The operator's window on the laptop.
import type { Verse, Settings, DisplayState, TranslationInfo } from "./api";
import { BACKGROUNDS, setupStage, applyStyle, showVerse, clearVerse } from "./stage.js";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const searchForm = $<HTMLFormElement>("search-form");
const searchInput = $<HTMLInputElement>("search");
const results = $("results");
const preview = $("preview");
const liveLabel = $("live-label");
const textScale = $<HTMLInputElement>("text-scale");
const textPosition = $<HTMLSelectElement>("text-position");
const displaySelect = $<HTMLSelectElement>("display");
const displayNote = $("display-note");
const translationSelect = $<HTMLSelectElement>("translation");
const notice = $("notice");

/** The chosen Bible's id. */
let translation = "KJV";
/** The text last searched for, so it can be looked up again in another Bible. */
let lastSearch = "";
/** Verses currently listed, in order. */
let listed: Verse[] = [];
let selectedIndex = -1;
let live: Verse | null = null;

const sameRef = (a: Verse | null, b: Verse | null) =>
  !!a && !!b && a.ref.book === b.ref.book && a.ref.chapter === b.ref.chapter && a.ref.verse === b.ref.verse;

// ---------- Search and results ----------

async function runSearch() {
  const text = searchInput.value.trim();
  if (!text) return;
  lastSearch = text;
  setNotice("");
  await listResults(text);
  results.focus();
}

/** Looks `text` up in the chosen Bible and lists the verses. Selects `keep` if it is among them. */
async function listResults(text: string, keep: Verse | null = null) {
  const [found, missing] = await Promise.all([window.api.search(text), window.api.missing(text)]);
  results.innerHTML = "";
  listed = [];
  selectedIndex = -1;

  for (const message of missing) {
    const row = document.createElement("div");
    row.className = "empty";
    row.textContent = `${message}.`;
    results.appendChild(row);
  }
  if (found.length === 0) {
    if (missing.length) return;
    results.innerHTML = `<div class="empty">No Bible reference found in that text. Try a book name and numbers, like "Psalm 23".</div>`;
    return;
  }

  for (const group of found) {
    const heading = document.createElement("h3");
    heading.textContent = group.matched;
    results.appendChild(heading);
    for (const verse of group.verses) {
      const index = listed.length;
      listed.push(verse);
      const row = document.createElement("div");
      row.className = "verse-row";
      row.dataset.index = String(index);
      const label = document.createElement("span");
      label.className = "verse-label";
      label.textContent = verse.label;
      const body = document.createElement("span");
      body.textContent = verse.text;
      row.append(label, body);
      row.addEventListener("click", () => select(index));
      row.addEventListener("dblclick", () => {
        select(index);
        showSelected();
      });
      results.appendChild(row);
    }
  }
  select(Math.max(0, listed.findIndex((v) => sameRef(v, keep))));
  markLive();
}

function select(index: number) {
  if (index < 0 || index >= listed.length) return;
  selectedIndex = index;
  results.querySelectorAll<HTMLElement>(".verse-row").forEach((row) => {
    row.classList.toggle("selected", Number(row.dataset.index) === index);
  });
  results.querySelector<HTMLElement>(`.verse-row[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
}

function markLive() {
  results.querySelectorAll<HTMLElement>(".verse-row").forEach((row) => {
    const verse = listed[Number(row.dataset.index)];
    row.classList.toggle("live", sameRef(verse, live) && verse.translation === live?.translation);
  });
}

// ---------- Showing verses ----------

function showSelected() {
  const verse = listed[selectedIndex];
  if (!verse) return;
  setNotice("");
  window.api.show(verse);
}

async function step(direction: "next" | "previous") {
  const from = live ?? listed[selectedIndex];
  if (!from) return;
  if (from.translation !== translation) {
    // The TV kept its verse when the Bible was switched, so "next" could jump somewhere else.
    setNotice(`The TV still shows ${from.label} (${from.translation}). Show a verse from the list first.`);
    return;
  }
  const verse = await window.api.neighbour(from.ref, direction);
  if (!verse) return;
  const i = listed.findIndex((v) => sameRef(v, verse));
  if (i >= 0) select(i);
  window.api.show(verse);
}

window.api.onShow((verse) => {
  live = verse;
  liveLabel.textContent = verse.label;
  showVerse(preview, verse);
  markLive();
});

window.api.onClear(() => {
  live = null;
  liveLabel.textContent = "Nothing showing";
  setNotice("");
  clearVerse(preview);
  markLive();
});

// ---------- Choosing a Bible ----------

const SCOPES = { full: "", nt: "New Testament only", ot: "Old Testament only", partial: "Some books only" };

function setNotice(text: string) {
  notice.textContent = text;
  notice.hidden = !text;
}

function renderTranslations(all: TranslationInfo[]) {
  translationSelect.innerHTML = "";
  for (const [group, title] of [["modern", "Modern"], ["classic", "Classic"]]) {
    const box = document.createElement("optgroup");
    box.label = title;
    for (const t of all.filter((one) => one.group === group)) {
      const option = document.createElement("option");
      option.value = t.id;
      option.textContent = [t.name, SCOPES[t.scope]].filter(Boolean).join(" - ");
      box.appendChild(option);
    }
    if (box.children.length) translationSelect.appendChild(box);
  }
}

function applyTranslation(t: TranslationInfo) {
  translation = t.id;
  translationSelect.value = t.id;
  $("bible-note").textContent = [t.note, t.credit].filter(Boolean).join(" ");
}

translationSelect.addEventListener("change", () => {
  // Give the keyboard back to the verse list, so the arrow keys don't change Bible again.
  results.focus();
  window.api.setTranslation(translationSelect.value);
});

window.api.onTranslation(async (change) => {
  applyTranslation(change.translation);
  setNotice(change.notice);
  if (lastSearch) await listResults(lastSearch, listed[selectedIndex] ?? null);
});

// ---------- Background and text settings ----------

function renderSwatches(settings: Settings) {
  const box = $("backgrounds");
  box.innerHTML = "";
  for (const bg of BACKGROUNDS) {
    const button = document.createElement("button");
    button.className = "swatch" + (settings.background === bg.id ? " active" : "");
    button.title = bg.name;
    const mini = document.createElement("div");
    setupStage(mini);
    mini.classList.add(`bg-${bg.id}`);
    const name = document.createElement("span");
    name.textContent = bg.name;
    button.append(mini, name);
    button.addEventListener("click", () => window.api.updateSettings({ background: bg.id }));
    box.appendChild(button);
  }
}

function applySettings(settings: Settings) {
  applyStyle(preview, settings);
  renderSwatches(settings);
  textScale.value = String(settings.textScale);
  textPosition.value = settings.textPosition;
}

window.api.onStyle(applySettings);
textScale.addEventListener("input", () => window.api.updateSettings({ textScale: Number(textScale.value) }));
textPosition.addEventListener("change", () =>
  window.api.updateSettings({ textPosition: textPosition.value as Settings["textPosition"] }),
);
$("import-bg").addEventListener("click", () => window.api.importBackground());

// ---------- TV screen picker ----------

function renderDisplays(state: DisplayState) {
  const previous = displaySelect.value;
  displaySelect.innerHTML = "";
  const externals = state.displays.filter((d) => !d.isPrimary);
  for (const d of externals) {
    const option = document.createElement("option");
    option.value = String(d.id);
    option.textContent = d.label + (d.inUse ? " - showing verses" : "");
    displaySelect.appendChild(option);
  }
  const windowOption = document.createElement("option");
  windowOption.value = "";
  windowOption.textContent = "A normal window on this laptop (for testing)";
  displaySelect.appendChild(windowOption);

  const inUse = externals.find((d) => d.inUse);
  displaySelect.value = inUse ? String(inUse.id) : previous && [...displaySelect.options].some((o) => o.value === previous) ? previous : displaySelect.options[0].value;

  displayNote.textContent = externals.length
    ? state.outputOpen
      ? "The verse screen is open."
      : "The verse screen is closed. Press Open to show it on the TV."
    : "No TV found. Plug one in by HDMI and set Windows to Extend (press Windows key + P). The verse screen will move there by itself.";
}

window.api.onDisplays(renderDisplays);
$("open-output").addEventListener("click", () => {
  const id = displaySelect.value ? Number(displaySelect.value) : null;
  window.api.openOutput(id);
});
$("close-output").addEventListener("click", () => window.api.closeOutput());

// ---------- Buttons and keyboard ----------

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runSearch();
});
$("show").addEventListener("click", showSelected);
$("clear").addEventListener("click", () => window.api.clear());
$("next").addEventListener("click", () => step("next"));
$("prev").addEventListener("click", () => step("previous"));

document.addEventListener("keydown", (e) => {
  const typing = document.activeElement === searchInput || document.activeElement instanceof HTMLSelectElement;
  if (e.key === "Escape") {
    e.preventDefault();
    window.api.clear();
    return;
  }
  if (typing) return;
  if (e.key === " " || e.key === "Enter") {
    e.preventDefault();
    showSelected();
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    select(selectedIndex + 1);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    select(selectedIndex - 1);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    step("next");
  } else if (e.key === "ArrowLeft") {
    e.preventDefault();
    step("previous");
  } else if (e.key === "/" || (e.ctrlKey && e.key.toLowerCase() === "f")) {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

// ---------- Start up ----------

setupStage(preview);
window.api.translations().then((all) => {
  renderTranslations(all);
  return window.api.translation().then(applyTranslation);
});
window.api.getSettings().then(applySettings);
window.api.listDisplays().then(renderDisplays);
results.innerHTML = `<div class="empty">Search for a verse to get started.</div>`;
