/* Password screen. The password is used once and never stored. */
import { el, print } from "./terminal.js";
import { canDecrypt, openLetter } from "./crypto.js";
import { festiveCard, quietButton } from "./visitor.js";

/** Resolves to { content } or { action: "back" | "tree" }. */
export function askPassword(box, friend) {
  const card = festiveCard(box, "🔐", `A sealed letter for ${friend.display_name}`);
  print(card, "Enter the password that was sent to you.", "dim");

  const form = el("form", "field");
  form.noValidate = true;
  const label = el("label", "", "PASSWORD:");
  label.htmlFor = "letter-password";
  const input = el("input");
  Object.assign(input, { id: "letter-password", type: "password", maxLength: 128, autocomplete: "off", spellcheck: false });
  input.setAttribute("autocapitalize", "none");
  input.setAttribute("autocorrect", "off");
  input.setAttribute("enterkeyhint", "go");
  const show = el("button", "quiet", "show password");
  show.type = "button";
  show.addEventListener("click", () => {
    const hidden = input.type === "password";
    input.type = hidden ? "text" : "password";
    show.textContent = hidden ? "hide password" : "show password";
  });
  const submit = el("button", "gold-button", "✨ Unlock my letter");
  form.append(label, input, show, submit);

  const reply = el("div", "reply");
  reply.setAttribute("role", "alert");
  const links = el("div", "actions");
  card.append(form, reply, links);

  return new Promise((resolve) => {
    let finished = false;
    const finish = (result) => {
      finished = true;
      input.value = "";
      card.remove();
      resolve(result);
    };
    links.append(
      quietButton("[ not you? change name ]", () => finish({ action: "back" })),
      quietButton("[ back to the tree ]", () => finish({ action: "tree" })));
    input.focus({ preventScroll: true });
    box.scrollTop = 0;

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      reply.replaceChildren();
      if (!input.value.trim()) { print(reply, "Type your password first.", "dim"); input.focus(); return; }
      if (!canDecrypt()) { print(reply, "Please open this page with its https:// link to unlock letters.", "red"); return; }
      submit.disabled = true;
      submit.textContent = "Unlocking…";
      try {
        const content = await openLetter(friend, input.value);
        if (!finished) finish({ content });
      } catch {
        // One message for every failure: no technical details.
        if (finished) return;
        submit.disabled = false;
        submit.textContent = "✨ Unlock my letter";
        print(reply, "🎅 That password didn't open this letter. Check it and try again.", "red");
        input.select();
      }
    });
  });
}
