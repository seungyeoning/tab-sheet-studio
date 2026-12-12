import { readGeometry, readEvents, identify } from "./recognize.js";

import { readChords } from "./harmony.js";
const closest = (x, values) =>
  values.reduce(
    (t, u) => (Math.abs(x - u) < Math.abs(x - t) ? u : t),
    Infinity,
  );
const beats = 48; // twelve divisions per quarter note
export function intervals(d) {
  const {
    bars,
    staff: { gap },
  } = d;
  let first = 0;
  while (first + 2 < bars.length && bars[first + 1] - bars[first] < 3 * gap)
    first++;
  return bars
    .slice(first, -1)
    .map((a, j) => [a, bars[j + first + 1]])
    .filter(([a, b]) => b - a >= 2 * gap);
}
// Measure the duration signs under the strings independently of fret height.
function marks(d, x) {
  const {
    staff: { gap },
    at,
    vertical,
  } = d;
  const stem = (y, z) => {
    let n = 0;
    for (let i = Math.round(x - gap * 0.085); i <= x + gap * 0.085; i++)
      n = Math.max(n, vertical(i, y, z, 68));
    return n > 0.75;
  };
  function amount(l, r, top, bottom) {
    let hit = 0,
      n = 0;
    for (let xx = Math.round(x + gap * l); xx < x + gap * r; xx++) {
      for (let y = top; y <= bottom; y += 0.045)
        if (at(xx, y) > 85) {
          hit++;
          break;
        }
      n++;
    }
    return hit / Math.max(1, n);
  }
  const full = stem(5.8, 6.58),
    foot = stem(6.67, 7.25);
  const left = amount(-0.92, -0.22, 6.6, 7.78) > 0.8,
    right = amount(0.22, 0.92, 6.6, 7.78) > 0.8;
  const flag = amount(0.18, 0.64, 5.74, 6.7) > 0.28;
  const dotted = amount(0.2, 0.87, 6.68, 7.65) > 0.22;
  // Two distinct horizontal strokes (rather than one thick stroke) mean sixteenths.
  function doubleBeam(side) {
    let votes = 0;
    for (const offset of [0.25, 0.4, 0.56]) {
      const u = Math.round(x + side * offset * gap);
      let count = 0,
        active = false;
      for (let y = 6.54; y < 7.63; y += 0.5 / gap) {
        const dark = at(u, y) > 104;
        if (dark && !active) count++;
        active = dark;
      }
      if (count === 2) votes++;
    }
    return votes >= 2;
  }
  const sixteenth = (left && doubleBeam(-1)) || (right && doubleBeam(1));
  const value = sixteenth
    ? 3
    : !full
      ? foot
        ? 24
        : null
      : left || right || flag
        ? 6
        : dotted
          ? 18
          : 12;
  return { left, right, full, foot, value };
}
function same(a, b) {
  return (
    a.length === b.length &&
    a.every((n, i) => n.fret === b[i].fret && n.string === b[i].string)
  );
}
// Choose a metrical solution with minimum disagreement with detected stems.
// Ambiguous durations never change a fret or add a new attack.
export function fitRhythm(values) {
  if (!values.length) return [];
  if (values.length > 48) return null;
  let states = new Map([[0, { cost: 0, ticks: [] }]]);
  for (const val of values) {
    const next = new Map();
    for (const [elapsed, path] of states)
      for (const t of val === 0
        ? [0]
        : [48, 36, 24, 18, 12, 9, 6, 4, 3, 2, 1]) {
        const end = elapsed + t;
        if (end > beats) continue;
        const cost =
          path.cost +
          (t === val
            ? 0
            : val != null
              ? 4 + Math.abs(t - val) / 6
              : 1 + Math.abs(t - beats / values.length) / 8) +
          (t % 3 && t !== val ? 4 : 0);
        if (!next.has(end) || cost < next.get(end).cost)
          next.set(end, { cost, ticks: [...path.ticks, t] });
      }
    states = next;
  }
  return states.get(beats)?.ticks;
}
function measure(d, cols, a, b) {
  const {
    staff: { gap },
    strokes,
  } = d;
  const positions = cols.map((c) => c.x);
  const stems = strokes.filter(
    (x) => x > a + gap * 0.5 && x < b - gap * 0.45 && marks(d, x).foot,
  );
  const pending = cols.slice();
  for (const x of stems)
    if (Math.abs(x - closest(x, positions)) > 0.56 * gap)
      pending.push({ x, carry: true });
  pending.sort((a, b) => a.x - b.x);
  const events = [],
    values = [];
  let review = false;
  for (const c of pending) {
    const prev = events.at(-1);
    if (c.carry && !prev?.notes.length) continue;
    const sx = closest(c.x, stems);
    const m = marks(d, Math.abs(sx - c.x) < gap * 0.52 ? sx : c.x);
    const invalid = c.notes?.some((n) => n.fret === "?" || n.fret > 29);
    const notes = c.carry ? prev.notes : invalid ? [] : c.notes;
    const tie =
      !!c.carry ||
      !!(
        notes.length &&
        c.glyphs?.some((g) =>
          d.glyphs.some(
            (h) =>
              h.line === g.line &&
              h.x > g.right &&
              h.x - g.right < gap * 0.6 &&
              identify(h).char === ")",
          ),
        )
      );
    const val = c.rest ?? m.value;
    events.push({
      notes,
      tie,
      x: c.x,
      uncertain: !!(c.uncertain || invalid),
      ...m,
    });
    review ||= !!(invalid || c.uncertain);
    values.push(val);
  }
  if (!events.length) {
    // Only a printed whole-rest block is positive evidence of a bar of silence.
    let width = 0;
    for (let u = Math.round(a + gap * 0.58); u < b - gap * 0.58; u++)
      if (d.vertical(u, 1.09, 1.34, 70) > 0.78) width++;
    const unclear = width < gap * 0.46 || cols.length > 0;
    return {
      events: [{ notes: [], ticks: 48, uncertain: unclear }],
      empty: true,
      review: unclear,
    };
  }
  if (events.length === 1 && values[0] === 12 && events[0].notes.length) {
    // A single attack followed by a dotted half rest.
    let blocks = 0;
    for (let x = Math.round(cols[0].x + gap); x < b - gap * 0.6; x++)
      if (d.vertical(x, 1.69, 1.94, 90) > 0.7) blocks++;
    if (blocks > 0.43 * gap) {
      events.push({ notes: [] });
      values.push(36);
    }
  }
  for (let i = 1; i < events.length - 1; i++)
    if (
      values[i] === 6 &&
      values[i - 1] === 6 &&
      values[i + 1] === 6 &&
      events[i].left &&
      events[i].right &&
      !events[i - 1].left &&
      !events[i + 1].right
    )
      values.splice(i - 1, 3, 4, 4, 4);
  if (
    events.length > 2 &&
    values[0] == null &&
    values.slice(1).reduce((a, b) => a + b, 0) === 48
  )
    values[0] = 0;
  // An unprinted tied half note can have only a short stem below the TAB.
  if (values.at(-1) === 6 && values.reduce((a, b) => a + b, 0) === 24) {
    for (let x = Math.round(pending.at(-1).x + gap); x < b - gap * 0.7; x++)
      if (d.vertical(x, 6.62, 7.24, 64) > 0.82) {
        if (events.at(-1).notes.length) {
          events.push({ notes: events.at(-1).notes, tie: true });
          values.push(24);
        }
        break;
      }
  }
  const ticks = fitRhythm(values);
  if (!ticks)
    return {
      review: true,
      empty: true,
      events: [{ notes: [], ticks: 48, uncertain: true }],
    };
  review ||= values.some((v, i) => v !== ticks[i]);
  return {
    review,
    events: events.map(({ notes, tie, uncertain, x }, i) => ({
      notes,
      tie,
      ticks: ticks[i],
      uncertain,
      x,
    })),
  };
}
export function transcribe(d) {
  if (!d) return [];
  const cols = readEvents(d),
    chords = readChords(d);
  return intervals(d).map(([a, b]) => {
    const selected = cols.filter((c) => c.x > a && c.x < b);
    const result = measure(d, selected, a, b);
    for (const label of chords) {
      if (label.x < a || label.x >= b) continue;
      const positions = result.events.map((e) => e.x);
      const j = positions.indexOf(closest(label.x, positions));
      result.events[Math.max(0, j)].chord = label.name;
    }
    return result;
  });
}
export const readPanel = (image) => transcribe(readGeometry(image));

export function combinePanels(panels) {
  const measures = [],
    skipped = [],
    review = [];
  let previous;
  panels.forEach((panel, i) => {
    if (!panel.length) {
      skipped.push(i + 1);
      previous = null;
    }
    for (const m of panel) {
      const number = measures.length + 1;
      const events = m.events.map((e) => {
        const tie = !!(e.tie && previous && same(previous.notes, e.notes));
        const { x, ...event } = e;
        previous = { ...event, tie };
        return previous;
      });
      if (m.review) review.push(number);
      measures.push({ events, number });
    }
  });
  if (!measures.some((m) => m.events.some((e) => e.notes.length)))
    throw Error("6줄 TAB의 프렛을 읽지 못했습니다. 악보 영역을 확인해 주세요.");
  return { measures, skipped, review };
}
