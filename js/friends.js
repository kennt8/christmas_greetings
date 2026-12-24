export function normalizeName(name) {
  return String(name)
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** Turn raw JSON into a lookup table. Broken entries are skipped, not fatal. */
export function buildIndex(data) {
  if (!data || !Array.isArray(data.recipients)) throw new Error('letters.json needs a "recipients" list');
  const index = new Map();
  data.recipients.forEach((friend, position) => {
    const sealed = ["id", "salt", "iv", "ciphertext"].every((k) => typeof friend?.[k] === "string" && friend[k]);
    const names = [friend?.display_name, ...(Array.isArray(friend?.names) ? friend.names : [])]
      .filter((n) => typeof n === "string" && n.trim());
    if (!sealed || !names.length) {
      console.warn(`letters.json: entry ${position + 1} skipped (needs a name and an encrypted letter)`);
      return;
    }
    const clean = { ...friend, display_name: (friend.display_name || names[0]).trim() };
    for (const name of names) {
      const key = normalizeName(name);
      if (!index.has(key)) index.set(key, clean);
      else if (index.get(key) !== clean) console.warn(`letters.json: "${name}" is used by two friends`);
    }
  });
  if (!index.size) throw new Error("letters.json has no usable recipients");
  return index;
}

export async function loadFriends(url) {
  const response = await fetch(url, { cache: "no-cache" }); // always pick up edited letters
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return buildIndex(await response.json());
}

export const findFriend = (index, input) => index.get(normalizeName(input)) || null;
