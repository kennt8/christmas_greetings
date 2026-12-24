/* Easy settings. Colours live at the top of style.css. */
export const CONFIG = {
  lettersUrl: "data/letters.json",                  // relative path: works in any repository
  musicUrl: "assets/sounds/christmas-music.mp3",
  letterDate: "DECEMBER 25, 2026",
  defaultSignature: "Your friend",
  bootSpeed: 22,        // ms per character (lower = faster)
  letterSpeed: 32,      // ms per character
  treeBuildMs: 11000,   // how long the tree takes to build
  snowflakes: 130,      // maximum on large screens
};

export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
