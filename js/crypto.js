/*
 * Opens one encrypted letter with its password, entirely inside the browser.
 * PBKDF2-SHA256 turns the password into a key; AES-256-GCM decrypts and checks the letter.
 * Must match private/encrypt_letters.py. Nothing here is ever stored.
 */
const MIN_ITERATIONS = 600000;
const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

export const canDecrypt = () => Boolean(window.crypto?.subtle);

/** Resolves to { letter, signature }. Rejects if the password or data is wrong. */
export async function openLetter(entry, password) {
  if (!(entry.iterations >= MIN_ITERATIONS)) throw new Error("locked");
  const secret = new TextEncoder().encode(password.normalize("NFC").trim());
  const material = await crypto.subtle.importKey("raw", secret, "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: bytes(entry.salt), iterations: entry.iterations },
    material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt(
    // The id is authenticated too, so a letter cannot be moved to another person.
    { name: "AES-GCM", iv: bytes(entry.iv), additionalData: new TextEncoder().encode(entry.id) },
    key, bytes(entry.ciphertext));
  return JSON.parse(new TextDecoder().decode(plain));
}
