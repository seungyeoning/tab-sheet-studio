import test from "node:test";
import assert from "node:assert/strict";
import { suggestScoreRegion, consensusRegion } from "../src/region.js";
function frame(top, height, dark = true) {
  const w = 640,
    h = 360,
    data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const g =
        y >= top && y < top + height
          ? dark
            ? 12
            : 245
          : 35 + ((x * 3 + y * 7) % 180);
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = g;
      data[i + 3] = 255;
    }
  for (let j = 0; j < 6; j++)
    for (let x = 20; x < 620; x++) {
      const y = top + 24 + j * 9,
        i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = dark ? 220 : 20;
    }
  return suggestScoreRegion(data, w, h);
}
test("top score plate excludes the changing performance below", () => {
  const c = frame(0, 108);
  assert.equal(c.y, 0);
  assert.ok(c.h >= 0.29 && c.h < 0.33);
});
test("bottom light score plate includes all staff lines without the performance above", () => {
  const c = frame(245, 115, false);
  assert.ok(c.y > 0.66 && c.y < 0.69);
  assert.ok(c.y + c.h > 0.99);
});

test("the persistent staff wins over a title card and a transient band", () => {
  const intro = { confidence: 0, crop: { x: 0, y: 0, w: 1, h: 0.39 } };
  const performance = {
    confidence: 0.45,
    crop: { x: 0, y: 0.29, w: 1, h: 0.39 },
  };
  const score = { confidence: 1, crop: { x: 0, y: 0.705, w: 1, h: 0.295 } };
  const selected = consensusRegion([intro, performance, score]);
  assert.deepEqual(selected, score.crop);
});
