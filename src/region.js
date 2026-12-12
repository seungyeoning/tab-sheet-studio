import { normaliseCrop } from "./detector.js";

// Find long horizontal lines, then trim to the flat score background around them.
export function regionCandidate(data, width, height) {
  const edges = new Float32Array(height),
    flat = new Uint8Array(height);
  const start = Math.round(width * 0.025),
    end = width - start;
  for (let y = 2; y < height - 2; y++) {
    let count = 0;
    const histogram = new Uint32Array(16);
    for (let x = start; x < end; x++) {
      const i = (y * width + x) * 4,
        a = ((y - 2) * width + x) * 4,
        b = ((y + 2) * width + x) * 4;
      const g = (data[i] + data[i + 1] + data[i + 2]) / 3;
      histogram[Math.min(15, Math.floor(g / 16))]++;
      const neighbour =
        (data[a] +
          data[a + 1] +
          data[a + 2] +
          data[b] +
          data[b + 1] +
          data[b + 2]) /
        6;
      if (Math.abs(g - neighbour) > 16) count++;
    }
    edges[y] = count / (end - start);
    // Compression splits a uniform background across adjacent luma bins.
    let background = 0;
    for (let i = 1; i < histogram.length; i++)
      background = Math.max(background, histogram[i - 1] + histogram[i]);
    flat[y] = background / (end - start) > 0.62 ? 1 : 0;
  }
  const band = Math.max(35, Math.round(height * 0.26));
  let bestY = 0,
    bestScore = 0;
  for (let y = 0; y < height - band; y++) {
    const score = Array.from(edges.slice(y, y + band))
      .sort((a, b) => b - a)
      .slice(0, 8)
      .reduce((s, v) => s + v, 0);
    if (score > bestScore) {
      bestScore = score;
      bestY = y;
    }
  }
  const strong = [];
  const threshold = Math.max(
    0.28,
    Math.max(...edges.slice(bestY, bestY + band)) * 0.62,
  );
  for (let y = bestY; y < bestY + band; y++)
    if (edges[y] >= threshold) strong.push(y);
  if (strong.length >= 4) {
    const tolerance = Math.max(5, Math.round(height * 0.014));
    function boundary(from, direction) {
      let bad = 0;
      for (let y = from; y >= 2 && y < height - 2; y += direction) {
        bad = flat[y] ? 0 : bad + 1;
        if (bad >= tolerance) return y - direction * (bad - 1);
      }
      return direction < 0 ? 0 : height;
    }
    const top = boundary(strong[0], -1),
      bottom = boundary(strong.at(-1), 1);
    if (bottom - top >= height * 0.12 && bottom - top <= height * 0.65) {
      // Stop at the plate itself. Including performance pixels here causes
      // a moving hand to look like a new score even when the TAB is unchanged.
      const start = top === 0 ? 0 : top + 1;
      return {
        crop: normaliseCrop({
          x: 0,
          y: start / height,
          w: 1,
          h: (bottom - start - (bottom < height ? 1 : 0)) / height,
        }),
        confidence: 1,
      };
    }
  }
  return {
    confidence: strong.length >= 4 ? 0.45 : 0,
    crop: normaliseCrop({
      x: 0,
      y: Math.max(0, bestY - height * 0.045) / height,
      w: 1,
      h: (band + height * 0.13) / height,
    }),
  };
}

export function suggestScoreRegion(data, width, height) {
  return regionCandidate(data, width, height).crop;
}

// A title card or a fade can hide the score in an individual frame.
export function consensusRegion(samples) {
  const score = ({ crop, confidence }) =>
    confidence +
    samples.reduce(
      (sum, other) =>
        sum +
        (Math.abs(other.crop.y - crop.y) < 0.04 &&
        Math.abs(other.crop.h - crop.h) < 0.04
          ? other.confidence
          : 0),
      0,
    );
  return samples.reduce((best, next) =>
    score(next) > score(best) ? next : best,
  ).crop;
}
