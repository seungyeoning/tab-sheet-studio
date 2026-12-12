import test from "node:test";
import assert from "node:assert/strict";
import {
  fingerprint,
  distance,
  ChangeDetector,
  videoId,
  normaliseCrop,
  medianBytes,
  safeName,
  timecode,
} from "../src/detector.js";
function frame(
  n = 0,
  { cursor = -1, brightness = 1, blank = false, staff = 75 } = {},
) {
  const w = 320,
    h = 80,
    d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 15;
      if (!blank) {
        if ([15, 25, 35, 45, 55, 65].includes(y)) v = staff;
        if (x > 30 + n * 30 && x < 45 + n * 30 && y > 20 && y < 42) v = 230;
        if (x > 140 + n * 14 && x < 153 + n * 14 && y > 40 && y < 63) v = 230;
        if (Math.abs(x - cursor) < 2) v = Math.max(v, 85);
      }
      const i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v * brightness;
      d[i + 3] = 255;
    }
  return fingerprint(d, w, h);
}
test("accepts only genuine YouTube video IDs and hosts", () => {
  assert.equal(videoId("https://youtu.be/AT9fh9a1Gj0?list=abc"), "AT9fh9a1Gj0");
  assert.equal(
    videoId("https://www.youtube.com/watch?v=AT9fh9a1Gj0"),
    "AT9fh9a1Gj0",
  );
  assert.equal(
    videoId("https://youtube.com.evil.test/watch?v=AT9fh9a1Gj0"),
    null,
  );
  assert.equal(videoId("javascript:alert(1)"), null);
  assert.equal(videoId("ftp://youtu.be/AT9fh9a1Gj0"), null);
  assert.equal(videoId("https://other@youtu.be/AT9fh9a1Gj0"), null);
});
test("ignores moving cursor while detecting changed notation", () => {
  assert.equal(
    distance(frame(0, { cursor: 80 }), frame(0, { cursor: 110 })),
    0,
  );
  assert.ok(distance(frame(0), frame(1)) > 0.008);
});
test("ignores blank states, waits for stability, retains repeated passages", () => {
  const d = new ChangeDetector();
  const found = [];
  let t = 0;
  for (const n of [-1, -1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, -1, 0, 0, 0, 0, 0]) {
    const r = d.push(
      frame(Math.max(0, n), { blank: n < 0, cursor: t * 20 }),
      t,
    );
    if (r.capture) found.push(n);
    t += 0.2;
  }
  assert.deepEqual(found, [0, 1, 0]);
});
test("does not treat exposure-only changes as pages", () => {
  assert.ok(distance(frame(0), frame(0, { brightness: 0.7 })) < 0.002);
});
test("three-frame median removes a transient cursor and retains glyphs", () => {
  assert.deepEqual(
    [
      ...medianBytes([
        new Uint8Array([0, 255, 60]),
        new Uint8Array([0, 255, 0]),
        new Uint8Array([90, 255, 0]),
      ]),
    ],
    [0, 255, 0],
  );
});
test("crop remains within source boundaries and file names are safe", () => {
  assert.deepEqual(normaliseCrop({ x: 0.9, y: 0.8, w: 0.8, h: 0.5 }), {
    x: 0.9,
    y: 0.8,
    w: 1 - 0.9,
    h: 1 - 0.8,
  });
  assert.equal(timecode(62.123), "01:02.123");
  assert.equal(safeName("../a:b"), ".._a_b");
});

test("small staff contrast changes across the cutoff do not duplicate a system", () => {
  const a = frame(0, { staff: 80 }),
    b = frame(0, { staff: 88 });
  assert.notDeepEqual(a.pixels, b.pixels);
  assert.equal(distance(a, b), 0);
  assert.ok(distance(a, frame(1, { staff: 88 })) > 0.008);
});
