/* The big "CHRISTMAS" title on the loading screen, decoded from random characters. */
import { reducedMotion } from "./config.js";

const NOISE = "01#%&*+=?<>/\\$@";
const random = () => NOISE[Math.floor(Math.random() * NOISE.length)];

export function playBanner(canvas) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width) return;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);

  // Draw the word once off-screen, then note which character cells it covers.
  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;
  const m = mask.getContext("2d", { willReadFrequently: true });
  const fontSize = Math.min(height * 1.2, width / 5.6);
  m.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
  m.textAlign = "center";
  m.textBaseline = "middle";
  m.fillText("CHRISTMAS", width / 2, height / 2 + 2, width - 4);
  const pixels = m.getImageData(0, 0, width, height).data;
  const cellW = width < 420 ? 3.6 : 5, cellH = cellW * 1.35;
  const cells = [];
  for (let y = cellH / 2; y < height; y += cellH) {
    for (let x = cellW / 2; x < width; x += cellW) {
      if (pixels[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] > 110) {
        cells.push({ x, y, ch: random(), at: (x / width) * 900 + Math.random() * 500 });
      }
    }
  }

  const start = performance.now();
  function draw(now) {
    const elapsed = reducedMotion ? Infinity : now - start;
    ctx.clearRect(0, 0, width, height);
    ctx.font = `700 ${cellH * 1.1}px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // A soft solid copy underneath keeps the word readable on small screens.
    const shade = ctx.createLinearGradient(0, 0, 0, height);
    shade.addColorStop(0.2, "#ffd166");
    shade.addColorStop(0.55, "#ff5555");
    shade.addColorStop(0.85, "#00ff9c");
    ctx.save();
    ctx.globalAlpha = 0.35 * Math.min(1, elapsed / 1400);
    ctx.fillStyle = shade;
    ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.fillText("CHRISTMAS", width / 2, height / 2 + 2, width - 4);
    ctx.restore();
    ctx.font = `700 ${cellH * 1.1}px "JetBrains Mono", monospace`;
    for (const cell of cells) {
      const settled = elapsed > cell.at;
      const hue = cell.y / height;
      ctx.fillStyle = !settled ? "#1d5c47" : hue < 0.4 ? "#ffd166" : hue < 0.62 ? "#ff5555" : "#00ff9c";
      ctx.fillText(settled ? cell.ch : random(), cell.x, cell.y);
    }
    if (elapsed < 1500 && canvas.isConnected) requestAnimationFrame(draw);
  }
  draw(start);
}
