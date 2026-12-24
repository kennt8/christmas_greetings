/* Message retrieval animation and the typewritten letter. */
import { CONFIG, reducedMotion } from "./config.js";
import { el, print, rule, clear, typeLine, typeInto, wait, createSkipper } from "./terminal.js";

/**
 * friend: public details. content: the decrypted { letter, signature }.
 * signal: aborted when the letter is locked; typing stops and nothing more is written.
 */
export async function showLetter(box, friend, content, signal) {
  clear(box);
  const intro = createSkipper(box, "[ skip ]");
  let active = intro;
  signal.addEventListener("abort", () => {
    active.skipped = true;
    active.wake?.();
    active.done();
    content = null;
    clear(box);
  }, { once: true });
  await typeLine(box, "C:\\CHRISTMAS> retrieve_message.exe", { className: "green", skipper: intro });
  for (const text of ["Searching personal message database...", "Matching visitor...", "Loading Christmas letter..."]) {
    if (signal.aborted) return;
    await typeLine(box, text, { className: "dim", speed: 14, skipper: intro });
    await wait(300, intro);
  }
  if (signal.aborted) return;
  await typeLine(box, "[OK] MESSAGE FOUND.", { className: "gold", skipper: intro });
  await wait(700, intro);
  intro.done();
  if (signal.aborted) return;

  clear(box);
  rule(box);
  const heading = print(box, "PERSONAL MESSAGE FOUND", "gold heading");
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  print(box);
  const signature = content.signature?.trim() || CONFIG.defaultSignature;
  print(box, `TO:   ${friend.display_name}`, "blue");
  print(box, `FROM: ${signature}`, "blue");
  print(box, `DATE: ${CONFIG.letterDate}`, "blue");
  print(box);

  const paragraphs = [...content.letter, "MERRY CHRISTMAS.", `— ${signature}`];

  // Screen readers get the whole letter at once; the animation is decoration for them.
  const spoken = el("div", "sr-only", paragraphs.join("\n\n"));
  box.append(spoken);

  const visible = el("div");
  visible.setAttribute("aria-hidden", "true");
  box.append(visible);

  const skipper = createSkipper(box, "[ show the whole letter — Enter ]");
  active = skipper;
  if (!reducedMotion) box.scrollTop = 0;
  // Keep the skip button on screen while a long letter is typing.
  skipper.row?.style.setProperty("position", "sticky");
  skipper.row?.style.setProperty("bottom", "0");

  for (const paragraph of paragraphs) {
    if (signal.aborted) return;
    const line = el("div", "line");
    visible.append(line);
    await typeInto(line, paragraph, CONFIG.letterSpeed, skipper, box);
    visible.append(el("div", "line"));
    await wait(260, skipper);
  }
  if (signal.aborted) return;
  const jumped = skipper.skipped;
  skipper.done();
  spoken.remove();
  visible.removeAttribute("aria-hidden");

  print(box, "C:\\CHRISTMAS> message_complete.exe", "green");
  print(box, "[OK] Your message has been delivered.", "gold");
  // After skipping, start at the top so a long letter is read from the beginning.
  if (jumped) box.scrollTop = 0;
}
