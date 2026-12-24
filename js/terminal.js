/* Terminal rendering: lines, typing, buttons and skipping. */
import { reducedMotion } from "./config.js";

export function el(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Keep the newest text in view, unless the reader has scrolled up. */
function follow(box, wasAtBottom) {
  if (wasAtBottom) box.scrollTop = box.scrollHeight;
}
const atBottom = (box) => box.scrollHeight - box.scrollTop - box.clientHeight < 40;

export function print(box, text = "", className = "") {
  const stick = atBottom(box);
  const line = el("div", `line ${className}`, text);
  box.append(line);
  follow(box, stick);
  return line;
}

export function rule(box) {
  const line = print(box, "=".repeat(48), "rule");
  line.setAttribute("aria-hidden", "true");
}

export function clear(box) {
  box.replaceChildren();
  box.scrollTop = 0;
}

/** Lets a visitor finish the current animation at once (Enter or the skip button). */
export function createSkipper(container, label) {
  const skipper = { skipped: reducedMotion, wake: null, done: () => {} };
  if (reducedMotion) return skipper;

  const row = el("div", "actions");
  const button = el("button", "quiet", label);
  button.type = "button";
  row.append(button);
  container.append(row);

  const skip = () => { skipper.skipped = true; row.hidden = true; skipper.wake?.(); };
  const onKey = (event) => {
    if (event.key !== "Enter" || event.repeat || event.target.closest?.("button, input")) return;
    event.preventDefault();
    skip();
  };
  button.addEventListener("click", skip);
  window.addEventListener("keydown", onKey);
  skipper.done = () => { window.removeEventListener("keydown", onKey); row.remove(); };
  skipper.row = row;
  return skipper;
}

export function wait(ms, skipper) {
  if (skipper?.skipped || reducedMotion) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (skipper) skipper.wake = () => { clearTimeout(timer); resolve(); };
  });
}

/** Typewriter effect driven by elapsed time, so speed is the same on slow devices. */
export function typeInto(node, text, speed, skipper, box) {
  const chars = [...text]; // by code point, so emoji are never cut in half
  if (skipper?.skipped || reducedMotion) { node.textContent = text; return Promise.resolve(); }
  return new Promise((resolve) => {
    const cursor = el("span", "cursor");
    const typed = document.createTextNode("");
    node.replaceChildren(typed, cursor);
    const start = performance.now();
    function step(now) {
      const count = skipper?.skipped ? chars.length : Math.min(chars.length, Math.floor((now - start) / speed));
      const stick = box && atBottom(box);
      typed.data = chars.slice(0, count).join("");
      if (box) follow(box, stick);
      if (count < chars.length) return requestAnimationFrame(step);
      cursor.remove();
      resolve();
    }
    requestAnimationFrame(step);
  });
}

export async function typeLine(box, text, { className = "", speed = 22, skipper } = {}) {
  const line = el("div", `line ${className}`);
  if (skipper?.row?.parentNode === box) box.insertBefore(line, skipper.row);
  else box.append(line);
  box.scrollTop = box.scrollHeight;
  await typeInto(line, text, speed, skipper, box);
  return line;
}

/**
 * Show one or more buttons and wait for a choice.
 * Enter picks the first one, and it also receives keyboard focus.
 * choices: [{ label, value, onPick? }]
 */
export function choose(container, choices, { enter = true, scroll = true } = {}) {
  return new Promise((resolve) => {
    const row = el("div", "actions");
    const pick = (choice) => {
      window.removeEventListener("keydown", onKey);
      row.remove();
      choice.onPick?.(); // runs inside the click, which browsers require for audio
      resolve(choice.value);
    };
    const onKey = (event) => {
      if (!enter || event.key !== "Enter" || event.repeat) return;
      if (event.target.closest?.("button, input")) return; // they handle Enter themselves
      event.preventDefault();
      pick(choices[0]);
    };
    for (const choice of choices) {
      const button = el("button", choice.className || "", choice.label);
      button.type = "button";
      button.addEventListener("click", () => pick(choice));
      row.append(button);
    }
    window.addEventListener("keydown", onKey);
    container.append(row);
    row.firstChild.focus({ preventScroll: true });
    if (scroll && container.scrollHeight > container.clientHeight) container.scrollTop = container.scrollHeight;
  });
}
