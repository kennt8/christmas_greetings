const tasks = new Set();
let frameId = 0;
let last = 0;
let frames = 0;
let fpsSince = 0;
let fpsListener = () => { };

export function onFps(callback) { fpsListener = callback; }

export function addTask(task) {
  tasks.add(task);
  if (!frameId) {
    last = fpsSince = performance.now();
    frames = 0;
    frameId = requestAnimationFrame(tick);
  }
}

export function removeTask(task) {
  tasks.delete(task);
  if (!tasks.size && frameId) {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }
}

function tick(now) {
  const delta = Math.min(100, Math.max(0, now - last));
  last = now;
  frames += 1;
  if (now - fpsSince >= 500) {
    fpsListener(Math.round((frames * 1000) / (now - fpsSince)));
    frames = 0;
    fpsSince = now;
  }
  tasks.forEach((task) => task(delta, now));
  frameId = tasks.size ? requestAnimationFrame(tick) : 0;
}
