import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PDFDocument, PDFName } from "pdf-lib";
import { PNG } from "pngjs";
import { combinePanels, fitRhythm, readPanel } from "../src/transcribe.js";
import { pitch, groups, scoreName } from "../src/notation.js";
import { engrave, paginate, systems } from "../src/engrave.js";
import { musicXML } from "../src/musicxml.js";

function synthetic(invert = false) {
  const width = 640,
    height = 240;
  const p = new PNG({ width, height });
  p.data.fill(255);
  const rect = (x, y, w, h, v = 0) => {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) {
        const k = (j * width + i) * 4;
        p.data.fill(v, k, k + 3);
      }
  };
  for (let i = 0; i < 6; i++) rect(10, 59 + 20 * i, 620, 2);
  for (const x of [10, 320, 629]) rect(x, 60, 2, 101);
  for (const x of [79, 162, 402, 501]) {
    rect(x - 10, 127, 20, 26, 255);
    // Draw a printed X with crossing diagonal strokes.
    for (let i = 0; i < 16; i++) {
      rect(x - 6 + Math.round(i * 0.64), 132 + i, 3, 1);
      rect(x + 4 - Math.round(i * 0.64), 132 + i, 3, 1);
    }
    rect(x, 190, 2, 18);
  }
  if (invert)
    for (let i = 0; i < p.data.length; i++)
      if (i % 4 !== 3) p.data[i] = 255 - p.data[i];
  return PNG.sync.read(PNG.sync.write(p));
}
test("six strings, bar boundaries and muted half notes in both polarities", () => {
  for (const reverse of [false, true]) {
    const bars = readPanel(synthetic(reverse));
    assert.equal(bars.length, 2);
    for (const m of bars) {
      assert.deepEqual(
        m.events.map((e) => e.ticks),
        [24, 24],
      );
      assert.deepEqual(m.events[0].notes, [{ string: 5, fret: "x" }]);
    }
  }
});
test("a blank screen cannot silently produce a score", () => {
  const panel = readPanel({
    width: 640,
    height: 220,
    data: new Uint8Array(640 * 220 * 4),
  });
  assert.deepEqual(panel, []);
  assert.throws(() => combinePanels([panel]), /TAB/);
});
test("fret positions use concert pitch in XML and octave treble in print", () => {
  assert.equal(pitch({ string: 6, fret: 0 }).octave, 2);
  assert.deepEqual(pitch({ string: 1, fret: 0 }), {
    step: "E",
    octave: 4,
    alter: 0,
    position: 7,
    muted: false,
  });
  assert.equal(pitch({ string: 5, fret: 1 }, -2).step, "B");
  assert.equal(pitch({ string: 5, fret: 1 }, -2).alter, -1);
  assert.equal(pitch({ string: 3, fret: "x" }).muted, true);
});
test("a quarter beat can contain two eighths, a triplet, or a mixed beam", () => {
  const values = [6, 6, 4, 4, 4, 6, 3, 3, 12];
  assert.deepEqual(fitRhythm(values), values);
  assert.deepEqual(fitRhythm([12, 6, 6, null]), [12, 6, 6, 24]);
  const notes = [{ string: 2, fret: 3 }];
  assert.deepEqual(
    groups(values.map((ticks) => ({ notes, ticks }))).map(
      (g) => g.indices.length,
    ),
    [2, 3, 3, 1],
  );
});
const panel = [
  {
    events: [
      {
        notes: [
          { string: 2, fret: 10 },
          { string: 3, fret: 11 },
        ],
        ticks: 12,
        chord: "D",
      },
      {
        notes: [
          { string: 2, fret: 10 },
          { string: 3, fret: 11 },
        ],
        ticks: 12,
        tie: true,
      },
      { notes: [], ticks: 24 },
    ],
  },
];
test("preserves nonconsecutive repeats, warns on an unreadable panel and exports editable XML", () => {
  const score = combinePanels([panel, [], panel]);
  assert.deepEqual(score.skipped, [2]);
  assert.equal(score.measures.length, 2);
  const xml = musicXML(score.measures, { title: "A & B <연습>" });
  assert.match(xml, /A &amp; B &lt;연습&gt;/);
  assert.match(xml, /<fret>10<\/fret>/);
  assert.match(xml, /<sign>TAB<\/sign>/);
  assert.match(xml, /<backup><duration>48<\/duration>/);
  assert.match(xml, /<chord\/>/);
  assert.match(xml, /<tied type="stop"/);
  assert.match(xml, /<harmony>/);
  assert.equal(xml.match(/<measure number=/g).length, 2);
  assert.deepEqual(scoreName("[TAB / Lv.6] 예제 - 곡명│Guitar Cover"), {
    title: "곡명",
    artist: "예제",
  });
});
test("system breaks keep complete measures; the printed score embeds no images", async () => {
  const { measures } = combinePanels(Array(38).fill(panel));
  const pages = paginate(systems(measures));
  assert.ok(pages.length > 1);
  assert.deepEqual(pages.flat(2), measures);
  const fonts = ["NanumMyeongjo-Regular.ttf", "Bravura.otf"].map((n) =>
    readFileSync(new URL("../public/fonts/" + n, import.meta.url)),
  );
  const pdf = await PDFDocument.load(
    await engrave(measures, { title: "테스트" }, fonts),
  );
  assert.equal(pdf.getTitle(), "테스트");
  assert.equal(pdf.getPageCount(), pages.length);
  for (const p of pdf.getPages()) {
    const objs = p.node.Resources().lookup(PDFName.of("XObject"));
    assert.equal(objs?.keys().length || 0, 0);
  }
});
