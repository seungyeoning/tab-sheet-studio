// Read printed, horizontal six-string TAB. All geometry is in line spacings
// after fitting the staff, so the recognizer works at different video sizes.
import { clamp } from "./detector.js";
import { templates } from "./symbols.js";
const sum = (a) => a.reduce((s, x) => s + x, 0);
function spans(flags, join = 0) {
  const found = [];
  for (let i = 0; i < flags.length; i++)
    if (flags[i]) {
      const prev = found.at(-1);
      if (prev && i <= prev[1] + join + 1) prev[1] = i;
      else found.push([i, i]);
    }
  return found;
}
function luminance({ data, width: w, height: h }) {
  const ink = new Uint8Array(w * h),
    hist = new Uint32Array(256);
  for (let k = 0; k < ink.length; k++) {
    const i = k * 4;
    ink[k] = Math.round((data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10);
    hist[ink[k]]++;
  }
  let mode = 0;
  for (let i = 0; i < 256; i++) if (hist[i] > hist[mode]) mode = i;
  const sign = mode < 128 ? 1 : -1;
  let n = 0,
    peak = 255;
  for (; peak > 0; peak--) {
    n += hist[mode + sign * peak] || 0;
    if (n > w * h * 0.002) break;
  }
  if (peak < 32) return null;
  for (let i = 0; i < ink.length; i++)
    ink[i] = clamp(Math.round(((ink[i] - mode) * sign * 255) / peak), 0, 255);
  return { w, h, ink };
}
function fit({ w, h, ink }) {
  const step = Math.max(1, Math.floor(w / 320)),
    start = Math.round(w * 0.045),
    end = w - start;
  let best = 0,
    staff;
  const limit = Math.min(h * 0.06, w * 0.007);
  const shifts = [0];
  for (let j = 1; j <= limit; j += Math.max(1, w / 2100)) shifts.push(j, -j);
  for (const tilt of shifts) {
    const rows = new Float32Array(h);
    for (let x = start; x < end; x += step) {
      const dy = Math.round(tilt * (x / w - 0.5));
      for (
        let y = Math.max(0, -dy), pos = Math.max(0, dy) * w + x;
        y < Math.min(h, h - dy);
        y++, pos += w
      )
        rows[y] +=
          (Math.min(1, Math.max(0, (ink[pos] - 9) / 28)) * step) /
          (end - start);
    }
    const peaks = spans(rows.map((v) => v > 0.32)).map(([a, b]) => {
      let wt = 0,
        y = 0,
        peak = 0;
      for (let j = a; j <= b; j++) {
        wt += rows[j];
        y += rows[j] * j;
        peak = Math.max(peak, rows[j]);
      }
      return { y: y / wt, peak, th: b - a + 1 };
    });
    for (let i = 0; i + 5 < peaks.length; i++) {
      const seq = peaks.slice(i, i + 6),
        gap = (seq[5].y - seq[0].y) / 5;
      if (gap < 5 || gap > h / 5 || gap > w * 0.05) continue;
      const avg = sum(seq.map((p, k) => p.y - gap * k)) / 6;
      const error = sum(seq.map((p, k) => Math.abs(p.y - avg - k * gap))) / gap;
      if (error > 0.8) continue;
      const score =
        sum(seq.map((p) => p.peak)) -
        0.5 * error -
        0.025 * sum(seq.map((p) => p.th));
      if (score > best) {
        best = score;
        staff = { top: avg, gap, tilt, score };
      }
    }
  }
  if (!staff) return null;
  // Fit subpixel tilt using local maxima along all six lines.
  const { top, gap, tilt } = staff;
  let sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0,
    n = 0;
  for (let j = 0; j < 6; j++)
    for (let a = 0; a < 20; a++) {
      const x = (a + 0.5) / 20 - 0.5,
        y = top + j * gap + tilt * x;
      let weight = 0,
        value = 0;
      for (let yy = Math.round(y - gap * 0.19); yy <= y + gap * 0.19; yy++) {
        let count = 0;
        for (let i = Math.ceil((a * w) / 20); i < ((a + 1) * w) / 20; i++)
          count += Math.min(1, Math.max(0, ((ink[yy * w + i] || 0) - 8) / 38));
        if (count > (w / 20) * 0.4) {
          weight += count;
          value += count * yy;
        }
      }
      if (weight) {
        const d = value / weight - j * gap;
        sx += x;
        sy += d;
        sxx += x * x;
        sxy += x * d;
        n++;
      }
    }
  if (n >= 30) {
    staff.tilt = (sxy * n - sx * sy) / (sxx * n - sx * sx);
    staff.top = (sy - sx * staff.tilt) / n;
  }
  return staff;
}
export function readGeometry(input) {
  const img = luminance(input);
  if (!img) return null;
  const staff = fit(img);
  if (!staff) return null;
  const { w, h, ink } = img,
    { top, gap, tilt } = staff;
  const y0 = (x) => top + tilt * (x / w - 0.5);
  const at = (x, line) =>
    x < 0 || x >= w ? 0 : ink[Math.round(y0(x) + line * gap) * w + x] || 0;
  const vertical = (x, from, to, threshold = 85) => {
    let count = 0,
      a = Math.round(y0(x) + from * gap),
      b = Math.round(y0(x) + to * gap);
    for (let y = a; y <= b; y++) if (ink[y * w + x] >= threshold) count++;
    return count / (b - a + 1);
  };
  const bars = spans(
    Array.from(
      { length: w },
      (_, x) =>
        vertical(x, 0.02, 4.98, 62) > 0.945 &&
        vertical(x, 5.18, 5.62, 62) < 0.5,
    ),
  ).map(([a, b]) => Math.round((a + b) / 2));
  const limits = [];
  for (const b of bars)
    if (!limits.length || b - limits.at(-1) > 0.86 * gap) limits.push(b);
  const width = (x) => Array.from({ length: w }, (_, i) => x(i));
  const columns = width((x) => {
    let hit = 0;
    for (let i = 0; i < 6; i++)
      if (Math.max(at(x, i), at(x, i + 0.05), at(x, i - 0.05)) > 15) hit++;
    return hit >= 4;
  });
  const L = columns.indexOf(true),
    R = columns.lastIndexOf(true);
  if (!limits.length || limits[0] > L + gap * 1.5)
    limits.unshift(Math.max(0, L));
  if (limits.at(-1) < R - gap * 1.4) limits.push(R);
  const strokes = spans(width((x) => vertical(x, 5.8, 6.58, 62) > 0.78)).map(
    ([a, b]) => (a + b) / 2,
  );
  const glyphs = [];
  for (let line = 0; line < 6; line++) {
    const flags = width((x) => {
      const cy = y0(x) + line * gap;
      let n = 0;
      for (let y = Math.round(cy - 0.45 * gap); y <= cy + 0.45 * gap; y++)
        if (Math.abs(y - cy) > gap * 0.105 && ink[y * w + x] > 94) n++;
      return n >= Math.max(1, gap * 0.066);
    });
    const runs = [];
    for (const [a, b] of spans(flags)) {
      const prev = runs.at(-1);
      if (prev && a - prev[1] - 1 < gap * 0.16 && b - prev[0] + 1 < gap * 0.82)
        prev[1] = b;
      else runs.push([a, b]);
    }
    for (const [left, right] of runs) {
      const x = (left + right) / 2,
        bw = (right - left + 1) / gap;
      if (bw < 0.18 || bw > 1.65 || x < limits[0] || x > limits.at(-1))
        continue;
      let lo = Infinity,
        hi = -Infinity,
        above = 0,
        below = 0;
      const cy = y0(x) + line * gap;
      for (let y = Math.round(cy - 0.47 * gap); y <= cy + 0.47 * gap; y++)
        for (let xx = left; xx <= right; xx++) {
          if (ink[y * w + xx] > 94 && Math.abs(y - cy) > 0.095 * gap) {
            if (y < cy) above++;
            else below++;
            lo = Math.min(lo, y);
            hi = Math.max(hi, y);
          }
        }
      const bh = (hi - lo + 1) / gap;
      if (bh < 0.52 || Math.min(above, below) < 0.025 * gap * gap) continue;
      const feature = extract(ink, w, left, right, lo, hi);
      glyphs.push({ line, x, left, right, bw, bh, feature });
    }
  }
  return { w, h, staff, bars: limits, strokes, glyphs, at, vertical };
}
function extract(ink, w, left, right, lo, hi) {
  const out = [];
  for (let j = 0; j < 12; j++)
    for (let k = 0; k < 8; k++) {
      let total = 0;
      for (let sy = 0; sy < 3; sy++)
        for (let sx = 0; sx < 3; sx++) {
          const y =
              lo + Math.floor(((j + (sy + 0.5) / 3) * (hi - lo + 1)) / 12),
            x =
              left +
              Math.floor(((k + (sx + 0.5) / 3) * (right - left + 1)) / 8);
          total += ink[y * w + x] || 0;
        }
      out.push(Math.round(total / (9 * 17)));
    }
  return out;
}

const library = templates.map(([name, b, s]) => ({
  name,
  bw: b / 100,
  feature: Array.from(s, (n) => parseInt(n, 16)),
}));
export function identify(g) {
  let pick = "?",
    best = 1e6,
    next = 1e6;
  for (const model of library) {
    let diff = 0;
    for (let i = 0; i < 96; i++) {
      const d = g.feature[i] - model.feature[i];
      diff += d * d;
    }
    const score = diff / 96 + Math.abs(g.bw - model.bw) * 52;
    if (score < best) {
      if (pick !== model.name) next = best;
      pick = model.name;
      best = score;
    } else if (model.name !== pick && score < next) next = score;
  }
  return {
    char: best > 66 ? "?" : pick,
    err: best,
    uncertain: best > 37 || next - best < 2,
  };
}
export function readEvents(d) {
  const {
    staff: { gap },
    glyphs,
    bars,
  } = d;
  const items = [];
  for (let g of glyphs) {
    if (
      g.x - bars[0] < 1.56 * gap ||
      bars.some((x) => Math.abs(g.x - x) < 0.76 * gap) ||
      g.bw < 0.22
    )
      continue;
    const id = identify(g);
    if (["-", "/", "\\", "(", ")"].includes(id.char)) continue;
    if (id.char === "?" && g.bh > 0.9) continue;
    if (/[Rr]/.test(id.char) && g.line !== 2) continue;
    if (id.char === "1" && g.bw > 0.52)
      g = { ...g, left: g.right - 0.3 * gap, x: g.right - 0.15 * gap };
    if (["2", "9"].includes(id.char) && g.bw > 0.78)
      g = { ...g, left: g.right - 0.54 * gap, x: g.right - 0.27 * gap };
    const last = items.at(-1);
    if (
      last &&
      last.line === g.line &&
      (g.left - last.right) / gap < 0.46 &&
      !/[rR]/.test(last.char)
    ) {
      if (/^[12]$/.test(last.char) && /^\d$/.test(id.char)) {
        last.char += id.char;
        last.right = g.right;
        last.x = (last.left + last.right) / 2;
        last.uncertain ||= id.uncertain;
        continue;
      }
    }
    items.push({ ...g, ...id });
  }
  const grouped = [];
  for (const g of items.sort((a, b) => a.x - b.x)) {
    let col = grouped.at(-1);
    if (!col || Math.abs(col.x - g.x) > 0.42 * gap) {
      col = { x: g.x, notes: [], glyphs: [] };
      grouped.push(col);
    }
    col.glyphs.push(g);
    if (g.char === "R" || g.char === "r") col.rest = g.char === "R" ? 12 : 6;
    else
      col.notes.push({
        string: g.line + 1,
        fret: g.char === "x" ? "x" : g.char === "?" ? "?" : Number(g.char),
      });
    col.uncertain ||= g.uncertain;
  }
  for (const col of grouped) col.notes.sort((a, b) => a.string - b.string);
  return grouped;
}
