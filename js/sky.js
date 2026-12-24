import { addTask } from "./loop.js";
import { CONFIG, reducedMotion } from "./config.js";

const random = (min, max) => min + Math.random() * (max - min);

export function startSky(canvas) {
  const ctx = canvas.getContext("2d");
  let width = 0, height = 0, stars = [], flakes = [], shooting = null;
  let nextShot = random(3000, 8000);

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const newWidth = canvas.clientWidth, newHeight = canvas.clientHeight;
    const widthChanged = newWidth !== width;
    width = newWidth;
    height = newHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Keep the same sky when only the height changes (mobile address bar, keyboard).
    if (widthChanged) {
      const area = width * height;
      stars = Array.from({ length: Math.min(220, Math.round(area / 6000)) }, () => ({
        x: Math.random() * width, y: Math.random() * height, size: random(0.5, 1.6), phase: random(0, 6.3),
      }));
      flakes = Array.from({ length: Math.min(CONFIG.snowflakes, Math.round(area / 9000)) }, () => ({
        x: Math.random() * width, y: Math.random() * height, r: random(0.6, 2.2), speed: random(12, 38), phase: random(0, 6.3),
      }));
    }
    draw(0, 0);
  }

  function draw(delta, now) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#e8e8e8";
    for (const star of stars) {
      ctx.globalAlpha = 0.25 + 0.3 * (1 + Math.sin(now / 900 + star.phase)) / 2;
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
    ctx.globalAlpha = 0.6;
    for (const flake of flakes) {
      flake.y += (flake.speed * delta) / 1000;
      flake.x += Math.sin(now / 1400 + flake.phase) * delta * 0.008;
      if (flake.y > height + 3) { flake.y = -3; flake.x = Math.random() * width; }
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.r, 0, 6.3);
      ctx.fill();
    }
    nextShot -= delta;
    if (nextShot <= 0) {
      shooting = { x: random(0, width * 0.7), y: random(0, height * 0.35), age: 0 };
      nextShot = random(7000, 15000);
    }
    if (shooting) {
      shooting.age += delta;
      const x = shooting.x + shooting.age * 0.45, y = shooting.y + shooting.age * 0.18;
      const trail = ctx.createLinearGradient(x - 90, y - 36, x, y);
      trail.addColorStop(0, "transparent");
      trail.addColorStop(1, "#e8e8e8");
      ctx.globalAlpha = Math.max(0, 1 - shooting.age / 900);
      ctx.strokeStyle = trail;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 90, y - 36);
      ctx.lineTo(x, y);
      ctx.stroke();
      if (shooting.age > 900) shooting = null;
    }
    ctx.globalAlpha = 1;
  }

  new ResizeObserver(resize).observe(canvas);
  resize();
  if (!reducedMotion) addTask(draw); // reduced motion: a still sky
}
