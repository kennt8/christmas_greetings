import { CONFIG } from "./config.js";

export function createMusic(toggle, slider, sliderWrap) {
  const audio = new Audio();
  audio.loop = true;
  audio.preload = "metadata";
  let available = true;
  let settle;

  const ready = new Promise((resolve) => { settle = resolve; setTimeout(resolve, 2000); });

  function update(message) {
    const playing = available && !audio.paused;
    toggle.textContent = message || (!available ? "♪ music: unavailable" : playing ? "♪ music: playing" : "♪ music: off");
    toggle.setAttribute("aria-pressed", String(playing));
    toggle.title = !available ? "No playable file found" : playing ? "Pause music" : "Play music";
    toggle.disabled = !available;
    slider.disabled = !available;
  }

  function play() {
    if (!available) return;
    audio.play().then(() => update()).catch(() => update("♪ music: tap to retry"));
  }

  audio.addEventListener("error", () => { available = false; update(); settle(); });
  audio.addEventListener("loadedmetadata", () => settle());
  audio.addEventListener("play", () => update());
  audio.addEventListener("pause", () => update());
  toggle.addEventListener("click", () => (audio.paused ? play() : audio.pause()));
  slider.addEventListener("input", () => { audio.volume = slider.value / 100; });

  audio.volume = slider.value / 100;
  // iPhones and iPads only allow the hardware buttons to set volume.
  if (Math.abs(audio.volume - slider.value / 100) > 0.01) sliderWrap.hidden = true;
  audio.src = CONFIG.musicUrl;
  update();

  return {
    play,
    ready,
    get canOffer() { return available && audio.paused; },
  };
}
