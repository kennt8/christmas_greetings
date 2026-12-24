/*
 * A spinning 3D Christmas tree drawn entirely with characters.
 * Every frame, 3D points are rotated and dropped into a character grid. The nearest point
 * wins each cell, so the back of the tree hides behind the front.
 */
import { addTask, removeTask } from "./loop.js";
import { CONFIG, reducedMotion } from "./config.js";

const TAU = Math.PI * 2;
const GLYPHS = " .:;+*ox%#@&O=$|~^✦";
const INDEX = Object.fromEntries([...GLYPHS].map((ch, i) => [ch, i]));
const COLORS = ["#06804f", "#10c57c", "#00ff9c", "#ff5555", "#ffd166", "#54b9ff",
  "#e8e8e8", "#c59bff", "#ff9f43", "#b07a4f"];
const [DEEP, LEAF, BRIGHT, RED, GOLD, BLUE, WHITE, PURPLE, ORANGE, BROWN] = COLORS.map((_, i) => i);
const FOLIAGE_RAMP = ".:;+*ox%#@";

// Shape, in "tree units": the tree is 1 unit tall, from y = 0 (tip) to y = 1.
const RADIUS = 0.4, SKIRT = 0.6, GROUND = 1.06, TILT = 0.23;
const TOP = -0.21, BOTTOM = GROUND + SKIRT * TILT + 0.02;

const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const easeOut = (p) => 1 - (1 - p) ** 3;
const popEase = (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2; // overshoots, then settles
const frac = (v) => v - Math.floor(v);
const radiusAt = (t) => RADIUS * (0.04 + 0.96 * t) * (0.76 + 0.24 * frac(t * 6.999));

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ChristmasTree {
  constructor(canvas, onStats) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onStats = onStats;
    this.time = 0;                 // ms since the build started
    this.duration = CONFIG.treeBuildMs;
    this.angle = 0.6;
    this.velocity = 0;
    this.finale = false;
    this.animating = false;
    this.resolveBuild = null;
    this.particles = [];
    this.statsAt = 0;
    this.frame = this.frame.bind(this);
    new ResizeObserver(() => this.layout()).observe(canvas);
    this.listen();
  }

  /** Start from nothing. Resolves when everything has appeared. */
  build() {
    this.finale = false;
    return new Promise((resolve) => {
      this.resolveBuild = resolve;
      this.restart();
      if (reducedMotion) this.finish();
      else this.setAnimating(true);
    });
  }

  /** Play the build again (the [R] button). */
  restart() {
    this.time = reducedMotion ? this.duration : 0;
    this.particles = [];
    this.starBurst = false;
    this.layout();
  }

  finish() {
    this.time = Math.max(this.time, this.duration);
    this.starBurst = true;
    this.render();
    this.complete();
  }

  complete() {
    this.resolveBuild?.();
    this.resolveBuild = null;
  }

  setAnimating(on) {
    this.animating = on && !reducedMotion;
    if (this.animating) addTask(this.frame);
    else removeTask(this.frame);
  }

  setFinale(on) {
    this.finale = on;
    this.render();
  }

  /** Drag or swipe to spin; tap for sparkles. */
  listen() {
    let lastX = null, moved = 0;
    this.canvas.addEventListener("pointerdown", (e) => {
      lastX = e.clientX; moved = 0; this.velocity = 0;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (lastX === null || reducedMotion) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      moved += Math.abs(dx);
      this.angle += dx * 0.01;
      this.velocity = dx * 0.01;
    });
    this.canvas.addEventListener("pointerup", (e) => {
      if (lastX !== null && moved < 6 && !reducedMotion) {
        const box = this.canvas.getBoundingClientRect();
        this.burst((e.clientX - box.left) * this.ratio, (e.clientY - box.top) * this.ratio, 24);
      }
      lastX = null;
    });
    this.canvas.addEventListener("pointercancel", () => { lastX = null; });
  }

  layout() {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    if (width < 40 || height < 40) return;
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * this.ratio);
    this.canvas.height = Math.round(height * this.ratio);

    this.scale = Math.min(this.canvas.height / (BOTTOM - TOP), this.canvas.width / (SKIRT * 2.06));
    // About 72 rows of characters over the height of the scene.
    const fontSize = clamp((this.scale * (BOTTOM - TOP)) / 72, 5.5 * this.ratio, 13 * this.ratio);
    this.cellW = Math.max(3, Math.round(fontSize * 0.66));
    this.cellH = Math.max(5, Math.round(fontSize * 0.94));
    this.cols = Math.ceil(this.canvas.width / this.cellW);
    this.rows = Math.ceil(this.canvas.height / this.cellH);
    const size = this.cols * this.rows;
    this.zBuffer = new Float32Array(size);
    this.glyph = new Uint8Array(size);
    this.tint = new Uint8Array(size);
    this.alpha = new Float32Array(size);
    this.fill = new Uint8Array(size); // 1 = tinted block behind the character
    this.centerX = this.canvas.width / 2;
    this.originY = (this.canvas.height - (BOTTOM - TOP) * this.scale) / 2 - TOP * this.scale;

    this.makeAtlas(fontSize);
    this.makeScene();
    this.render();
  }

  /** Pre-draw every character in every colour once; copying them is very fast. */
  makeAtlas(fontSize) {
    this.atlas = document.createElement("canvas");
    this.atlas.width = this.cellW * GLYPHS.length;
    this.atlas.height = this.cellH * COLORS.length;
    const ctx = this.atlas.getContext("2d");
    ctx.font = `700 ${fontSize}px "JetBrains Mono", "Fira Code", Menlo, Consolas, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    COLORS.forEach((color, row) => {
      ctx.fillStyle = color;
      [...GLYPHS].forEach((ch, col) => ctx.fillText(ch, (col + 0.5) * this.cellW, (row + 0.5) * this.cellH, this.cellW + 1));
    });
  }

  makeScene() {
    const rand = seeded(2026);
    const cells = (this.scale / this.cellW) * (this.scale / this.cellH); // cells per square unit

    this.leaves = Array.from({ length: Math.round(cells * RADIUS * 3.6) }, (_, i) => {
      const t = Math.sqrt(rand()) * 0.999;
      const inner = i % 5 === 0;
      const a = rand() * TAU;
      return {
        t, a, r: radiusAt(t) * (inner ? 0.35 + rand() * 0.45 : 0.9 + rand() * 0.12), y: t + rand() * 0.012,
        noise: rand(), inner, stripe: a / TAU + t * 4.5,
        at: 900 + (1 - t) * 3000 + frac(a / TAU + t * 2) * 500,
      };
    });

    const rings = 8;
    this.skirt = [];
    for (let ring = 0; ring < rings; ring++) {
      const r = 0.16 + (SKIRT - 0.16) * (ring / (rings - 1));
      const count = Math.round((TAU * r * this.scale) / (this.cellW * 1.9));
      const color = [WHITE, BLUE, WHITE, PURPLE, WHITE, ORANGE][ring % 6];
      for (let i = 0; i < count; i++) {
        this.skirt.push({ a: (i / count) * TAU + ring, r, color, ch: "x%o*+"[(ring + (i % 2)) % 5], at: 700 + ring * 190 });
      }
    }

    const lightCount = this.canvas.width / this.ratio < 600 ? 110 : 170;
    this.lights = Array.from({ length: lightCount }, (_, i) => {
      const t = 0.07 + 0.91 * Math.sqrt((i + 0.5) / lightCount);
      return { t, a: t * TAU * 8.5, color: [GOLD, RED, GOLD, BLUE, WHITE][i % 5], phase: rand() * TAU, at: 4300 + (1 - t) * 1700 };
    });

    const baubleColors = [RED, GOLD, BLUE, PURPLE, ORANGE, WHITE];
    this.baubles = Array.from({ length: 26 }, (_, i) => {
      const t = 0.2 + 0.76 * Math.sqrt((i + 0.5) / 26);
      return { t, a: i * 2.39996, color: baubleColors[i % 6], at: 5300 + i * 110 };
    });

    this.gifts = Array.from({ length: 8 }, (_, i) => ({
      a: (i / 8) * TAU + 0.3,
      r: i % 2 ? 0.53 : 0.46,
      w: 0.13 + rand() * 0.04,
      h: 0.1 + rand() * 0.06,
      color: [RED, BLUE, GOLD, PURPLE, BRIGHT, ORANGE, RED, WHITE][i],
      ribbon: [GOLD, WHITE, RED, GOLD, RED, WHITE, WHITE, RED][i],
      at: 6900 + ((i * 5) % 8) * 260,
    }));

    this.canes = Array.from({ length: 8 }, (_, i) => ({ a: (i / 8) * TAU + 0.7, r: 0.62, at: 8600 + i * 110 }));
  }

  /** How far (0..1) something that starts at `at` has got, over `length` ms. */
  progress(at, length) {
    const k = this.duration / 11000;
    return clamp((this.time - at * k) / (length * k));
  }

  /** Rotate a point and put one character into the grid if it is the nearest there. */
  plot(x, y, z, ch, color, alpha, fill) {
    const rx = x * this.cos + z * this.sin;
    const rz = z * this.cos - x * this.sin;
    this.put(this.centerX + rx * this.scale, this.originY + (y + rz * TILT) * this.scale, rz, ch, color, alpha, fill);
  }

  put(px, py, depth, ch, color, alpha, fill = 0) {
    const col = Math.floor(px / this.cellW), row = Math.floor(py / this.cellH);
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return;
    const i = row * this.cols + col;
    if (depth <= this.zBuffer[i]) return;
    this.zBuffer[i] = depth;
    this.glyph[i] = INDEX[ch];
    this.tint[i] = color;
    this.alpha[i] = alpha;
    this.fill[i] = fill;
  }

  drawLeaves(seconds) {
    for (const leaf of this.leaves) {
      const p = this.progress(leaf.at, 900);
      if (!p) continue;
      const e = easeOut(p), loose = 1 - e; // leaves swirl inwards into place
      const a = leaf.a + loose * 2.6, r = leaf.r * (1 + loose * 1.8);
      const z = Math.cos(a) * r;
      const rz = z * this.cos - Math.sin(a) * r * this.sin;
      const near = clamp(0.5 + rz / (2 * RADIUS * (0.25 + leaf.t * 0.75)));
      // Coloured ribbons wind around the tree and drift slowly upwards.
      const band = frac(leaf.stripe + seconds * 0.05);
      let color = near > 0.72 && leaf.noise > 0.55 ? BRIGHT : leaf.noise > 0.3 ? LEAF : DEEP;
      if (!leaf.inner) {
        if (band < 0.11) color = RED;
        else if (band > 0.25 && band < 0.33) color = GOLD;
        else if (band > 0.5 && band < 0.57) color = BLUE;
        else if (band > 0.75 && band < 0.79) color = WHITE;
      }
      const level = clamp(near * 0.8 + leaf.noise * 0.35 - (leaf.inner ? 0.3 : 0));
      this.plot(Math.sin(a) * r, leaf.y - loose * 0.12, z, FOLIAGE_RAMP[Math.round(level * 9)], color,
        (0.3 + 0.7 * near) * e);
    }
    const trunk = this.progress(900, 600);
    for (let y = 0.98; trunk && y < GROUND; y += 0.012) {
      for (let a = 0; a < TAU; a += 0.35) this.plot(Math.sin(a) * 0.05, y, Math.cos(a) * 0.05, "#", BROWN, trunk);
    }
  }

  drawGround() {
    for (const dot of this.skirt) {
      const p = this.progress(dot.at, 700);
      if (!p) continue;
      const r = dot.r * easeOut(p);
      const near = 0.5 + (Math.cos(dot.a + this.angle) * r) / (2 * SKIRT);
      this.plot(Math.sin(dot.a) * r, GROUND, Math.cos(dot.a) * r, dot.ch, dot.color, (0.18 + 0.45 * near) * p);
    }
  }

  drawLights(seconds) {
    let lit = 0;
    for (const light of this.lights) {
      if (this.time < (light.at * this.duration) / 11000) continue;
      lit += 1;
      const r = radiusAt(light.t) * 1.07;
      const facing = Math.cos(light.a + this.angle);
      if (facing < -0.15) continue;
      const twinkle = 0.5 + 0.5 * Math.sin(seconds * 3 + light.phase);
      this.plot(Math.sin(light.a) * r, light.t, Math.cos(light.a) * r, twinkle > 0.85 ? "✦" : "@", light.color, 0.55 + 0.45 * twinkle);
    }
    return lit;
  }

  drawBaubles() {
    for (const ball of this.baubles) {
      const p = this.progress(ball.at, 650);
      if (!p) continue;
      const r = radiusAt(ball.t) * 1.1;
      const x = Math.sin(ball.a) * r, z = Math.cos(ball.a) * r;
      const rz = z * this.cos - x * this.sin;
      if (rz < -0.02) continue; // round the back
      const px = this.centerX + (x * this.cos + z * this.sin) * this.scale;
      const py = this.originY + (ball.t + rz * TILT) * this.scale;
      const size = 0.029 * this.scale * popEase(p);
      for (let dy = -size; dy <= size; dy += this.cellH * 0.8) {
        for (let dx = -size; dx <= size; dx += this.cellW * 0.8) {
          const d = Math.hypot(dx, dy) / size;
          if (d > 1) continue;
          const shine = dx < -size * 0.2 && dy < -size * 0.2;
          this.put(px + dx, py + dy, rz + 0.03, shine ? "*" : d > 0.65 ? "O" : "@", shine ? WHITE : ball.color, 1, 1);
        }
      }
    }
  }

  drawGifts() {
    const step = (this.cellW * 0.8) / this.scale;
    for (const gift of this.gifts) {
      const p = this.progress(gift.at, 900);
      if (!p) continue;
      // Drop in from above and bounce.
      const bounce = p < 0.6 ? 1 - (p / 0.6) ** 2 : Math.sin(((p - 0.6) / 0.4) * Math.PI) * 0.14;
      const floor = GROUND - bounce * 0.35;
      const sin = Math.sin(gift.a), cos = Math.cos(gift.a), half = gift.w / 2;
      const local = (u, y, v, ch, color, alpha) => // drawn as a solid block // u: sideways, v: outwards from the trunk
        this.plot(sin * (gift.r + v) + cos * u, y, cos * (gift.r + v) - sin * u, ch, color, alpha, 1);
      const sides = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      for (const [nu, nv] of sides) {
        const facing = Math.cos(gift.a + this.angle) * nv - Math.sin(gift.a + this.angle) * -nu;
        if (facing < 0) continue;
        for (let s = -half; s <= half; s += step) {
          for (let y = 0; y <= gift.h; y += step) {
            const ribbon = Math.abs(s) < step * 1.1;
            const edge = Math.abs(s) > half - step || y < step || y > gift.h - step;
            local(nu ? nu * half : s, floor - y, nv ? nv * half : s,
              ribbon ? "|" : edge ? "=" : ":", ribbon ? gift.ribbon : gift.color, 0.55 + 0.45 * facing);
          }
        }
      }
      const top = floor - gift.h;
      for (let u = -half; u <= half; u += step) {
        for (let v = -half; v <= half; v += step) {
          const ribbon = Math.abs(u) < step * 1.1 || Math.abs(v) < step * 1.1;
          local(u, top, v, ribbon ? "@" : "~", ribbon ? gift.ribbon : gift.color, 1);
        }
      }
      for (let a = 0; a < TAU; a += 0.3) { // bow: two loops
        const u = Math.sin(a) * half * 0.6;
        local(u, top - 0.004 - Math.abs(Math.sin(a * 2)) * 0.03 * (Math.abs(u) > 0.004 ? 1 : 0), 0, "&", gift.ribbon, 1);
      }
    }
  }

  drawCanes() {
    for (const cane of this.canes) {
      const p = this.progress(cane.at, 600);
      if (!p) continue;
      const grow = popEase(p), height = 0.12 * grow, hook = 0.022 * grow;
      const x = Math.sin(cane.a) * cane.r, z = Math.cos(cane.a) * cane.r;
      let n = 0;
      const dot = (dx, y) => this.plot(x + dx * this.cos, y, z + dx * this.sin,
        "@", Math.floor(n++ / 2) % 2 ? WHITE : RED, 1);
      for (let y = 0; y < height; y += 0.011) dot(0, GROUND - y);
      for (let a = 0; a <= Math.PI; a += 0.4) dot(hook * (1 - Math.cos(a)), GROUND - height - Math.sin(a) * hook);
    }
  }

  drawStar(seconds) {
    const p = this.progress(9500, 900);
    if (!p) return;
    const cx = this.centerX, cy = this.originY - 0.045 * this.scale;
    const size = (this.finale ? 0.12 : 0.09) * this.scale * popEase(p);
    const turn = Math.max(0.4, Math.abs(Math.cos(this.angle))); // the star spins too
    const points = Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.45 : 1;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    const inside = (x, y) => {
      let hit = false;
      for (let i = 0, j = 9; i < 10; j = i++) {
        const [xi, yi] = points[i], [xj, yj] = points[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    };
    for (let dy = -size; dy <= size; dy += this.cellH * 0.7) {
      for (let dx = -size * turn; dx <= size * turn; dx += this.cellW * 0.7) {
        const x = dx / (size * turn), y = dy / size;
        if (inside(x, y)) this.put(cx + dx, cy + dy, 9, Math.hypot(x, y) < 0.45 ? "@" : "#", GOLD, 1);
      }
    }
    const pulse = 0.5 + 0.5 * Math.sin(seconds * 2.4);
    const rays = this.finale ? 16 : 8;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * TAU + (this.finale ? seconds * 0.2 : 0);
      const length = (i % 2 ? 1.6 : 2.3) + pulse * 0.4 + (this.finale ? 0.7 : 0);
      for (let d = 1.15; d < length; d += 0.22) {
        const ch = d < 1.5 ? "+" : d < 1.9 ? ":" : ".";
        this.put(cx + Math.cos(a) * size * d, cy + Math.sin(a) * size * d, 8, ch, i % 4 === 0 ? WHITE : GOLD, 1.1 - d / 3.5);
      }
    }
    if (!this.starBurst && !reducedMotion) {
      this.starBurst = true;
      this.burst(cx, cy, 90);
    }
  }

  burst(x, y, count) {
    for (let i = 0; i < count && this.particles.length < 260; i++) {
      const a = Math.random() * TAU, speed = (0.08 + Math.random() * 0.32) * this.scale;
      this.particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 0.12 * this.scale,
        life: 1, ch: "✦*+."[i % 4], color: [GOLD, RED, BLUE, WHITE, BRIGHT][i % 5] });
    }
  }

  frame(delta, now) {
    if (!this.scale || !this.canvas.clientWidth) return;
    const dt = delta / 1000;
    this.time += delta;
    this.angle += dt * 0.42 + this.velocity * 0.4; // one turn about every 15 seconds
    this.velocity *= Math.pow(0.04, dt);
    for (const s of this.particles) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 0.3 * this.scale * dt; s.life -= dt * 0.65;
    }
    this.particles = this.particles.filter((s) => s.life > 0);
    if (this.finale && Math.random() < dt * 0.9) {
      this.burst(Math.random() * this.canvas.width, Math.random() * this.canvas.height * 0.45, 26);
    }
    this.render(now);
    if (this.time >= this.duration) this.complete();
  }

  render(now = 0) {
    if (!this.scale) return;
    const seconds = this.time / 1000;
    this.cos = Math.cos(this.angle);
    this.sin = Math.sin(this.angle);
    this.zBuffer.fill(-Infinity);

    this.drawGround();
    this.drawLeaves(seconds);
    const lights = this.drawLights(seconds);
    this.drawBaubles();
    this.drawGifts();
    this.drawCanes();
    this.drawStar(seconds);

    // Stars and sparks that float in before the tree takes shape.
    const intro = this.progress(0, 2400);
    if (intro < 1) {
      for (let i = 0; i < 110; i++) {
        const a = i * 2.39996 + seconds * 1.6, r = (1 - intro * 0.85) * (0.15 + frac(i * 0.618) * 0.6);
        this.put(this.centerX + Math.cos(a) * r * this.scale,
          this.originY + (0.55 + Math.sin(a) * r * 0.9) * this.scale, 10, i % 3 ? "." : "✦",
          i % 4 ? WHITE : GOLD, Math.sin(intro * Math.PI));
      }
    }
    for (const s of this.particles) this.put(s.x, s.y, 11, s.ch, s.color, clamp(s.life));

    const { ctx, cellW, cellH, cols, atlas } = this;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.progress(9500, 900)) {
      const y = this.originY - 0.045 * this.scale, radius = (this.finale ? 0.42 : 0.24) * this.scale;
      const glow = ctx.createRadialGradient(this.centerX, y, 0, this.centerX, y, radius);
      glow.addColorStop(0, "rgba(255, 209, 102, 0.38)");
      glow.addColorStop(1, "rgba(255, 209, 102, 0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.fillRect(this.centerX - radius, y - radius, radius * 2, radius * 2);
    }
    let count = 0;
    for (let i = 0; i < this.zBuffer.length; i++) {
      if (this.zBuffer[i] === -Infinity) continue;
      count += 1;
      if (this.fill[i]) {
        ctx.globalAlpha = 0.5 * clamp(this.alpha[i]);
        ctx.fillStyle = COLORS[this.tint[i]];
        ctx.fillRect((i % cols) * cellW, Math.floor(i / cols) * cellH, cellW, cellH);
      }
      ctx.globalAlpha = clamp(this.alpha[i]);
      ctx.drawImage(atlas, this.glyph[i] * cellW, this.tint[i] * cellH, cellW, cellH,
        (i % cols) * cellW, Math.floor(i / cols) * cellH, cellW, cellH);
    }
    ctx.globalAlpha = 1;

    if (!now || now - this.statsAt > 200) { // real numbers, refreshed a few times a second
      this.statsAt = now;
      this.onStats({ count, lights, degrees: ((this.angle * 180) / Math.PI % 360 + 360) % 360,
        seconds, complete: this.time >= this.duration });
    }
  }
}
