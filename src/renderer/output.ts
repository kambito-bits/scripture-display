// The TV window: shows whatever the operator sends.
import { setupStage, applyStyle, fitText, showSlide, clearStage } from "./stage.js";

const stage = document.getElementById("stage")!;
setupStage(stage);

window.api.getSettings().then((s) => applyStyle(stage, s));
window.api.onStyle((s) => applyStyle(stage, s));
window.api.onShow((slide) => showSlide(stage, slide));
window.api.onClear(() => clearStage(stage));
window.addEventListener("resize", () => fitText(stage));
