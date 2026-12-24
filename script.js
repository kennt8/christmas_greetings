/* Scene controller: boot -> tree -> recipient -> password -> letter -> ending. */
import { CONFIG, reducedMotion } from "./js/config.js";
import { onFps } from "./js/loop.js";
import { startSky } from "./js/sky.js";
import { ChristmasTree } from "./js/tree.js";
import { print, rule, clear, typeLine, wait, choose, createSkipper } from "./js/terminal.js";
import { identifyVisitor, preloadFriends } from "./js/visitor.js";
import { askPassword } from "./js/unlock.js";
import { showLetter } from "./js/letter.js";
import { createMusic } from "./js/sound.js";
import { playBanner } from "./js/banner.js";

const $ = (id) => document.getElementById(id);
const terminal = $("terminal");

startSky($("sky"));
const music = createMusic($("music-toggle"), $("music-volume"), $("volume-wrap"));
const tree = new ChristmasTree($("tree"), (stats) => {
  $("hud-count").textContent = stats.count.toLocaleString("en-US");
  $("hud-lights").textContent = stats.lights;
  $("hud-rotation").textContent = stats.degrees.toFixed(2);
  $("hud-time").textContent = stats.seconds.toFixed(2);
  $("hud-state").textContent = stats.complete ? "complete" : "active";
});

function replayTree() {
  if (["tree", "ending"].includes(document.body.dataset.scene)) tree.restart();
}
$("replay-tree").addEventListener("click", replayTree);
window.addEventListener("keydown", (event) => {
  if (event.key.toLowerCase() !== "r" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!event.target.closest?.("input")) replayTree();
});
if (reducedMotion) $("hud-fps").textContent = "still";
else onFps((fps) => { $("hud-fps").textContent = fps; });

const TITLES = { boot: "initialize.exe", identify: "identify_visitor.exe", password: "unlock_letter.exe", letter: "personal_message.txt", ending: "goodbye.exe" };

function setScene(name) {
  document.body.dataset.scene = name;
  if (["identify", "password", "letter", "ending"].includes(name)) tree.finish();
  $("window-title").textContent = `C:\\CHRISTMAS\\${TITLES[name] || ""}`;
}

async function bootScene() {
  setScene("boot");
  clear(terminal);
  const banner = document.createElement("canvas");
  banner.className = "banner";
  banner.setAttribute("role", "img");
  banner.setAttribute("aria-label", "Christmas");
  const tagline = document.createElement("p");
  tagline.className = "tagline";
  tagline.textContent = "A little program. A lot of memories. Made just for you.";
  const meter = document.createElement("div");
  meter.className = "meter";
  meter.setAttribute("aria-hidden", "true");
  meter.innerHTML = '<div class="track"><div class="fill"></div></div><span>0%</span>';
  terminal.append(banner, tagline, meter);
  await document.fonts.load('700 40px "JetBrains Mono"').catch(() => { });
  playBanner(banner);

  const skipper = createSkipper(terminal, "[ skip intro ]");
  const speed = CONFIG.bootSpeed;
  await wait(900, skipper);
  await typeLine(terminal, "C:\\CHRISTMAS> initialize.exe", { className: "white", speed: speed * 2, skipper });
  await wait(300, skipper);
  const steps = ["Loading Christmas atmosphere...", "Connecting to the North Pole...",
    "Searching for little memories...", "Collecting stars...", "Preparing something special..."];
  for (const [index, step] of steps.entries()) {
    const line = await typeLine(terminal, step, { className: "green", speed, skipper });
    await wait(220, skipper);
    const status = document.createElement("span");
    status.className = "gold";
    status.textContent = " [OK]";
    line.append(status);
    const percent = Math.round(((index + 1) / steps.length) * 100); // steps finished
    meter.querySelector(".fill").style.width = `${percent}%`;
    meter.querySelector("span").textContent = `${percent}%`;
  }
  await typeLine(terminal, "SYSTEM READY.", { className: "green heading", speed, skipper });
  skipper.done();

  await music.ready;
  const choices = music.canOffer
    ? [{ label: "Press ENTER to continue (with music ♪)", onPick: music.play },
    { label: "continue without sound", className: "quiet" }]
    : [{ label: "Press ENTER to continue_" }];
  await choose(terminal, choices);
}

/** revisit: show the finished, spinning tree instead of building it again. */
async function treeScene({ revisit = false } = {}) {
  document.body.classList.remove("tree-done");
  setScene("tree");
  const prompt = $("tree-prompt");
  prompt.replaceChildren();
  if (revisit) {
    tree.setFinale(false);
    tree.finish();
    tree.setAnimating(true);
    document.body.classList.add("tree-done");
    await choose(prompt, [{ label: "Press ENTER to open a letter." }]);
    prompt.replaceChildren();
    return;
  }
  const building = tree.build();
  const skipper = createSkipper(prompt, "[ reveal the tree ]");
  skipper.wake = () => tree.finish();
  if (reducedMotion) tree.finish();
  await building;
  skipper.done();
  document.body.classList.add("tree-done");
  print(prompt, "A little something has been prepared for you.");
  await choose(prompt, [{ label: "Press ENTER to continue." }]);
  prompt.replaceChildren();
}

/** Returns "read" or "replay". */
async function endingScene(hasRead) {
  setScene("ending");
  clear(terminal);
  tree.setAnimating(true);
  tree.setFinale(true);
  const skipper = createSkipper(terminal, "[ skip ]");
  const lines = [
    ["Thank you for visiting.", ""],
    ["Remember:", "dim"],
    ["You don't have to be extraordinary to make someone's year extraordinary.", "gold"],
    ["Sometimes, just being there is enough.", "gold"],
    ["MERRY CHRISTMAS", "red heading"],
  ];
  rule(terminal);
  if (skipper.row) terminal.append(skipper.row);
  for (const [text, className] of lines) {
    await typeLine(terminal, text, { className, speed: CONFIG.letterSpeed, skipper });
    await wait(500, skipper);
  }
  skipper.done();
  rule(terminal);
  print(terminal, "C:\\CHRISTMAS> exit_", "green");
  return choose(terminal, [
    { label: hasRead ? "READ MY MESSAGE AGAIN" : "OPEN A LETTER", value: "read" },
    { label: "REPLAY CHRISTMAS EXPERIENCE", value: "replay" },
  ], { enter: false }); // a stray Enter should not restart anything
}

/** Shows one unlocked letter until the visitor locks it, then wipes it. */
async function letterScene(friend, content) {
  setScene("letter");
  tree.setAnimating(false);
  tree.setFinale(false);
  const lock = new AbortController();
  const lockButton = $("lock-letter");
  const onLock = () => lock.abort();
  const onKey = (event) => { if (event.key === "Escape") onLock(); };
  const locked = new Promise((resolve) => lock.signal.addEventListener("abort", resolve, { once: true }));
  lockButton.hidden = false;
  lockButton.addEventListener("click", onLock);
  window.addEventListener("keydown", onKey);
  window.addEventListener("pagehide", onLock); // leaving or reloading the page also locks

  showLetter(terminal, friend, content, lock.signal)
    .then(() => {
      if (lock.signal.aborted) return;
      const row = document.createElement("div");
      row.className = "actions";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gold-button";
      button.textContent = "🔒 Lock Letter / Return";
      button.addEventListener("click", onLock);
      row.append(button);
      terminal.append(row);
    });
  content = null;
  await locked;

  lockButton.hidden = true;
  lockButton.removeEventListener("click", onLock);
  window.removeEventListener("keydown", onKey);
  window.removeEventListener("pagehide", onLock);
  clear(terminal);
}

/** Recipient -> password -> letter -> ending, until the visitor replays everything. */
async function letterDesk() {
  let friend = null;
  let hasRead = false;
  for (;;) {
    if (!friend) {
      setScene("identify");
      tree.setAnimating(false); // the faint background tree stays still
      const answer = await identifyVisitor(terminal);
      if (answer.action === "tree") { await treeScene({ revisit: true }); continue; }
      if (answer.action === "ending") {
        if ((await endingScene(false)) === "replay") return;
        continue;
      }
      friend = answer.friend;
    }
    setScene("password");
    tree.setAnimating(false);
    const result = await askPassword(terminal, friend);
    if (result.action) {
      friend = null;
      if (result.action === "tree") await treeScene({ revisit: true });
      continue;
    }
    await letterScene(friend, result.content);
    result.content = null;
    hasRead = true;
    if ((await endingScene(hasRead)) === "replay") return;
  }
}

async function run() {
  preloadFriends().catch(() => { }); // problems are reported on the name screen
  for (; ;) {
    await bootScene();
    await treeScene();
    await letterDesk();
    tree.setAnimating(false);
  }
}

run();
