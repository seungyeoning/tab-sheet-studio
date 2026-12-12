// Pure, browser-independent change detection. See docs/ALGORITHM.md.
export const DEFAULTS = Object.freeze({
  threshold: 0.008,
  stableThreshold: 0.0035,
  stableSamples: 3,
  ignoreColumns: 0.025,
  minInk: 0.003,
  pixelThreshold: 28,
  minInterval: 0.75,
});
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function videoId(value) {
  try {
    const u = new URL(value);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
      return null;
    const h = u.hostname.toLowerCase().replace(/^www\./, "");
    let id;
    if (h === "youtu.be") id = u.pathname.split("/")[1];
    else if (["youtube.com", "m.youtube.com", "music.youtube.com"].includes(h))
      id =
        u.searchParams.get("v") ||
        u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1];
    return /^[\w-]{11}$/.test(id || "") ? id : null;
  } catch {
    return null;
  }
}
export function fingerprint(rgba, width, height) {
  const gray = new Uint8Array(width * height),
    hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) {
    let g = Math.round(
      0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2],
    );
    gray[i] = g;
    hist[g]++;
  }
  let n = 0,
    bg = 0;
  for (let i = 0; i < 256; i++) {
    n += hist[i];
    if (n >= gray.length * 0.5) {
      bg = i;
      break;
    }
  }
  // Polarity-independent foreground contrast; global fade does not become a new page.
  let peak = 0;
  for (let i = 0; i < 256; i++)
    if (hist[i] > gray.length * 0.0005) peak = Math.max(peak, Math.abs(i - bg));
  const pixels = new Uint8Array(gray.length);
  let ink = 0,
    energy = 0;
  for (let i = 0; i < gray.length; i++) {
    const v = Math.abs(gray[i] - bg);
    energy += v;
    gray[i] = v;
    pixels[i] = v > Math.max(22, peak * 0.32) ? 255 : 0;
    if (pixels[i]) ink++;
  }
  return {
    pixels,
    contrast: gray,
    contrastFloor: Math.min(40, Math.max(10, peak * 0.25)),
    width,
    height,
    ink: ink / gray.length,
    energy: energy / gray.length,
    background: bg,
  };
}
export function distance(a, b, ignoreColumns = 0.025, skipTop = 0) {
  if (!a || !b || a.width !== b.width || a.height !== b.height) return 1;
  const cols = new Uint32Array(a.width);
  const minChange = Math.max(a.contrastFloor, b.contrastFloor);
  // Thin staff lines may cross the binary threshold together after a
  // quality change. Count only edges with a real change in contrast.
  const firstRow = Math.floor(a.height * skipTop);
  for (let i = firstRow * a.width; i < a.pixels.length; i++)
    if (
      a.pixels[i] !== b.pixels[i] &&
      Math.abs(a.contrast[i] - b.contrast[i]) >= minChange
    )
      cols[i % a.width]++;
  const sorted = Array.from(cols).sort((x, y) => x - y),
    trim = Math.floor(a.width * ignoreColumns);
  return (
    sorted.slice(0, a.width - trim).reduce((s, v) => s + v, 0) /
    (a.width * (a.height - firstRow))
  );
}
export class ChangeDetector {
  constructor(options = {}) {
    this.options = { ...DEFAULTS, ...options };
    this.reset();
  }
  reset() {
    this.reference = null;
    this.previous = null;
    this.stable = 0;
    this.lastTime = -Infinity;
    this.pendingStart = null;
    this.recent = [];
  }
  push(frame, time) {
    const o = this.options,
      valid = frame.ink >= o.minInk && frame.energy >= 2.4;
    const local = this.previous
      ? distance(frame, this.previous, o.ignoreColumns)
      : 1;
    this.previous = frame;
    if (!valid) {
      this.stable = 0;
      this.recent = [];
      this.pendingStart = null;
      return { capture: false, score: 0, reason: "blank" };
    }
    const score = this.reference
      ? distance(frame, this.reference, o.ignoreColumns)
      : 1;
    if (this.reference && score <= o.threshold) {
      this.stable = 0;
      this.pendingStart = null;
      this.recent = [];
      return { capture: false, score, reason: "unchanged" };
    }
    this.pendingStart ??= time;
    this.stable = local < o.stableThreshold ? this.stable + 1 : 0;
    this.recent.push(time);
    if (this.recent.length > o.stableSamples + 1) this.recent.shift();
    if (
      this.stable >= o.stableSamples &&
      time - this.lastTime >= o.minInterval
    ) {
      this.reference = frame;
      this.lastTime = time;
      const start = this.pendingStart;
      this.pendingStart = null;
      this.stable = 0;
      return { capture: true, score, start, time, reason: "settled-change" };
    }
    return { capture: false, score, reason: "settling" };
  }
}
export function medianBytes(images) {
  if (!images.length) throw new Error("No images");
  if (images.some((a) => a.length !== images[0].length))
    throw new Error("Image dimensions differ");
  const out = new Uint8ClampedArray(images[0].length),
    v = [];
  if (images.length === 3) {
    const [a, b, c] = images;
    for (let i = 0; i < out.length; i++)
      out[i] = Math.max(
        Math.min(a[i], b[i]),
        Math.min(Math.max(a[i], b[i]), c[i]),
      );
    return out;
  }
  for (let i = 0; i < out.length; i++) {
    v.length = 0;
    for (const a of images) v.push(a[i]);
    v.sort((a, b) => a - b);
    out[i] = v[Math.floor(v.length / 2)];
  }
  return out;
}
export function safeName(name) {
  return (name || "마디_악보")
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .slice(0, 100);
}
export function timecode(t) {
  const ms = Math.round(Math.max(0, t) * 1000);
  return `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}
export function normaliseCrop(c) {
  const x = clamp(Number(c.x) || 0, 0, 0.98),
    y = clamp(Number(c.y) || 0, 0, 0.98);
  return {
    x,
    y,
    w: clamp(Number(c.w) || 0.02, 0.02, 1 - x),
    h: clamp(Number(c.h) || 0.02, 0.02, 1 - y),
  };
}
