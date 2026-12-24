/* Recipient screen: asks for a name until it matches. No letter is touched here. */
import { CONFIG } from "./config.js";
import { el, print, clear, choose } from "./terminal.js";
import { loadFriends, findFriend } from "./friends.js";

let friendIndex = null;

/** Start loading early so the answer is instant later. */
export function preloadFriends() {
  const loading = loadFriends(CONFIG.lettersUrl).then((index) => { friendIndex = index; });
  loading.catch((error) => console.error(error));
  return loading;
}

/** The festive card shared by the recipient and password screens. */
export function festiveCard(box, icon, title) {
  clear(box);
  const card = el("div", "card");
  const badge = el("div", "card-icon", icon);
  badge.setAttribute("aria-hidden", "true");
  card.append(badge, el("h2", "card-title", title));
  box.append(card);
  return card;
}

export function quietButton(label, onClick) {
  const button = el("button", "quiet", label);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

/** Resolves to { friend } or { action: "tree" | "ending" }. */
export function identifyVisitor(box) {
  const card = festiveCard(box, "🎄", "Who is this letter for?");
  print(card, "INCOMING VISITOR", "gold heading");
  print(card, "This Christmas tree has something prepared for someone special.");
  print(card, "Before proceeding, identify yourself.", "dim");

  const form = el("form", "field");
  form.noValidate = true;
  const label = el("label", "", "ENTER YOUR NAME OR ALIAS:");
  label.htmlFor = "visitor-name";
  const input = el("input");
  Object.assign(input, { id: "visitor-name", type: "text", maxLength: 60, autocomplete: "off", spellcheck: false });
  input.setAttribute("autocapitalize", "none");
  input.setAttribute("enterkeyhint", "go");
  const submit = el("button", "gold-button", "🎁 Find my letter");
  form.append(label, input, submit);

  const reply = el("div", "reply");
  reply.setAttribute("role", "status");
  const links = el("div", "actions");
  card.append(form, reply, links);

  return new Promise((resolve) => {
    links.append(
      quietButton("[ back to the tree ]", () => resolve({ action: "tree" })),
      quietButton("[ see the ending ]", () => resolve({ action: "ending" })));
    input.focus({ preventScroll: true });
    box.scrollTop = 0;

    let busy = false;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (busy) return;
      const name = input.value.trim().replace(/\s+/g, " ");
      reply.replaceChildren();
      if (!name) { print(reply, "Type a name first, then press enter.", "dim"); input.focus(); return; }
      busy = true;
      try {
        if (!friendIndex) await preloadFriends();
      } catch {
        print(reply, "[ERROR] The letters could not be opened.", "red");
        print(reply, "Check your connection and try again, or tell the sender.", "dim");
        busy = false;
        return;
      }
      busy = false;
      const friend = findFriend(friendIndex, name);
      if (!friend) {
        print(reply, "[WARNING] Visitor not found.", "red");
        print(reply, "Hmm... are you sure that's what I call you?");
        print(reply, "Try another name or nickname.", "dim");
        input.select();
        return;
      }
      form.remove();
      links.remove();
      print(reply, "[FOUND] Visitor recognized.", "green");
      print(reply, `Welcome, ${friend.display_name}.`, "gold");
      print(reply, "Your Christmas message is waiting.");
      await choose(card, [{ label: "Press ENTER to retrieve your message.", className: "gold-button" }]);
      resolve({ friend });
    });
  });
}
