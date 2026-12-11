import test from "node:test";
import assert from "node:assert/strict";
import { planScorePages, SCORE_PAGE } from "../src/score-layout.js";

function verify(items, options = {}) {
  const pages = planScorePages(items, options);
  assert.deepEqual(
    pages.flat().map((s) => s.index),
    items.map((_, i) => i),
  );
  pages.forEach((page, i) => {
    let top = i ? SCORE_PAGE.continuationTop : (options.firstTop ?? 677.89);
    for (const s of page) {
      assert.ok(s.top <= top + 0.01, "systems must not overlap");
      assert.ok(
        s.y >= SCORE_PAGE.bottom - 0.01,
        "system must fit above footer",
      );
      assert.ok(s.x + s.width <= SCORE_PAGE.width - SCORE_PAGE.right + 0.01);
      assert.ok(
        Math.abs(
          s.width / s.height - items[s.index].width / items[s.index].height,
        ) < 1e-8,
      );
      top = s.y;
    }
  });
  return pages;
}

test("26 varying systems retain complete ordered coverage, aspect ratio and bounds", () => {
  verify(
    Array.from({ length: 26 }, (_, i) => ({
      width: 3400,
      height: 500 + (i % 4) * 90,
      hasLabel: i % 2 === 0,
    })),
  );
});

test("multi-part systems retain readable full-width size and use additional pages", () => {
  const items = Array.from({ length: 8 }, () => ({ width: 1600, height: 800 }));
  const pages = verify(items, { rows: 7 });
  assert.ok(pages.length >= 4);
  for (const s of pages.flat()) assert.ok(Math.abs(s.width - 535.276) < 0.01);
});

test("long title header reduces first-page capacity; later pages use the full area", () => {
  const items = Array.from({ length: 12 }, () => ({
    width: 1600,
    height: 500,
  }));
  const pages = verify(items, { firstTop: 600, gap: 24 });
  assert.equal(pages[0].length, 3);
  assert.equal(pages[1].length, 4);
});

test("manual maximum of two systems is respected without stretching or splitting", () => {
  const pages = verify(
    Array.from({ length: 9 }, () => ({ width: 1600, height: 300 })),
    { rows: 2 },
  );
  assert.deepEqual(
    pages.map((p) => p.length),
    [2, 2, 2, 2, 1],
  );
});

test("orphaned last system is paired when the previous page can spare one", () => {
  const pages = verify(
    Array.from({ length: 8 }, () => ({ width: 1600, height: 100 })),
  );
  assert.deepEqual(
    pages.map((p) => p.length),
    [6, 2],
  );
});

test("an oversized system fits intact on one page and empty or invalid input is handled", () => {
  verify([{ width: 100, height: 2000, hasLabel: true }]);
  assert.deepEqual(planScorePages([]), []);
  assert.throws(() => planScorePages([{ width: 0, height: 100 }]));
  assert.throws(() => planScorePages([{ width: Infinity, height: 100 }]));
});
