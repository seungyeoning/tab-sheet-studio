import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { pitch, groups, dotted, tuplet } from "./notation.js";
const W = 595.276,
  H = 841.89,
  L = 46,
  R = W - 31,
  unit = 4.45,
  tabGap = 6.05;
const total = (arr) => arr.reduce((a, b) => a + b, 0);
const black = rgb(0.035, 0.035, 0.035),
  white = rgb(1, 1, 1);
const weight = (e) => (e.ticks === 0 ? 0.7 : Math.sqrt(e.ticks / 6));
const width = (m) =>
  20 +
  total(
    m.events.map(
      (e) =>
        Math.max(10, weight(e) * 12.6) + (e.chord ? 4 : 0) + (e.bend ? 4 : 0),
    ),
  ) +
  (m.repeatStart ? 9 : 0) +
  (m.repeatEnd ? 9 : 0);
// Break and justify on musical bar boundaries. Input image widths and heights
// never enter page layout. Minimize ragged last lines over each section.
export function systems(measures) {
  const cost = new Array(measures.length + 1).fill(Infinity),
    ends = [];
  cost[measures.length] = 0;
  for (let i = measures.length - 1; i >= 0; i--) {
    let w = 0;
    const available = R - L - 34 - Math.abs(measures[i].fifths || 0) * 4;
    for (let j = i; j < Math.min(i + 6, measures.length); j++) {
      const m = measures[j];
      if (j > i && (m.newLine || m.fifths !== measures[i].fifths)) break;
      w += width(m);
      if (w > available * 1.16 && j > i) break;
      const n = j - i + 1;
      const badness =
        Math.pow((w - available) / available, 2) * (w > available ? 3 : 1) +
        0.1 +
        Math.pow(n - 4, 2) * 0.037;
      const candidate = badness + cost[j + 1];
      if (candidate < cost[i]) {
        ends[i] = j + 1;
        cost[i] = candidate;
      }
    }
  }
  const result = [];
  for (let i = 0; i < measures.length; i = ends[i])
    result.push(measures.slice(i, ends[i]));
  return result;
}
export function paginate(rows, options = {}) {
  const pages = [];
  let i = 0;
  while (i < rows.length) {
    const first = !pages.length;
    const capacity = Math.min(
      Math.max(2, +options.rows || 5),
      (first ? 4 : 5) - (options.gap >= 40 ? 1 : 0),
    );
    let n = Math.min(rows.length - i, capacity);
    if (n > 2 && rows.length - i === n + 1) n--;
    pages.push(rows.slice(i, i + n));
    i += n;
  }
  return pages;
}
let loaded;
async function fonts() {
  if (!loaded)
    loaded = Promise.all(
      ["NanumMyeongjo-Regular.ttf", "Bravura.otf"].map(async (name) => {
        const res = await fetch(new URL("fonts/" + name, document.baseURI));
        if (!res.ok) throw Error("악보 글꼴을 불러오지 못했습니다.");
        return new Uint8Array(await res.arrayBuffer());
      }),
    ).catch((err) => {
      loaded = null;
      throw err;
    });
  return loaded;
}
export async function engrave(measures, o = {}, files) {
  if (!measures.length) throw Error("기보할 마디가 없습니다.");
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [korean, music] = files || (await fonts());
  const kr = await pdf.embedFont(korean),
    smufl = fontkit.create(music);
  const roman = await pdf.embedFont(StandardFonts.TimesRoman),
    bold = await pdf.embedFont(StandardFonts.TimesRomanBold),
    italic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const sans = await pdf.embedFont(StandardFonts.Helvetica),
    fretFont = await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle(o.title || "Guitar TAB");
  pdf.setAuthor(o.artist || "MADI");
  pdf.setCreator("MADI");
  const paths = new Map();
  let page;
  function line(x, y, a, b, th = 0.38) {
    page.drawLine({
      start: { x, y: H - y },
      end: { x: a, y: H - b },
      thickness: th,
      color: black,
    });
  }
  function text(
    s,
    x,
    y,
    size,
    font = roman,
    align = "center",
    maxWidth = Infinity,
  ) {
    if (!s) return;
    s = String(s);
    const tw = font.widthOfTextAtSize(s, size);
    if (tw > maxWidth) size *= maxWidth / tw;
    const w = font.widthOfTextAtSize(s, size);
    page.drawText(s, {
      x: x - (align === "center" ? w / 2 : align === "right" ? w : 0),
      y: H - y,
      size,
      font,
      color: black,
    });
  }
  function glyph(code, x, y, size = unit * 4, center = true) {
    if (!paths.has(code)) {
      const g = smufl.glyphForCodePoint(code),
        b = g.path.bbox;
      paths.set(code, {
        path: g.path.scale(1, -1).toSVG(),
        center: (b.minX + b.maxX) / 2,
      });
    }
    const g = paths.get(code),
      scale = size / smufl.unitsPerEm;
    page.drawSvgPath(g.path, {
      x: x - (center ? g.center * scale : 0),
      y: H - y,
      scale,
      color: black,
    });
  }
  function dot(x, y, r = 0.83) {
    page.drawCircle({ x, y: H - y, size: r, color: black });
  }
  function arc(a, b, y, side = 1) {
    if (b - a < 3) return;
    const len = b - a,
      d = side * Math.min(5, len * 0.29);
    const path =
      "M0 0 Q " +
      len * 0.5 +
      " " +
      (d + side * 0.82) +
      " " +
      len +
      " 0 Q " +
      len * 0.5 +
      " " +
      (d - side * 0.82) +
      " 0 0 Z";
    page.drawSvgPath(path, { x: a, y: H - y, color: black });
  }
  function header(pi) {
    if (!pi) {
      text(o.title || "Guitar TAB", W / 2, 57, 23, kr, "center", W - 78);
      text(o.artist, W / 2, 76, 10, kr, "center", 350);
      text(o.subtitle, L, 92, 8.4, kr, "left", 244);
      const credits = (o.credits || "")
        .split(/\r?\n/)
        .filter(Boolean)
        .slice(0, 3);
      credits.forEach((s, i) =>
        text(s, R, 95 - (credits.length - i - 1) * 11, 8, kr, "right", 180),
      );
      if (o.tempo) {
        glyph(0xe1d5, L + 3, 115, 13);
        text("= " + o.tempo, L + 9, 115, 9, bold, "left");
      }
    } else text(o.title, W / 2, 27, 8, kr, "center", 320);
    text(String(pi + 1), W / 2, H - 23, 9, roman);
    if (o.showSource && o.source)
      text(o.source, L, H - 23, 6.5, kr, "left", 218);
  }
  function clefs(y, tab, key, first) {
    for (let j = 0; j < 5; j++) line(L, y + j * unit, R, y + j * unit, 0.37);
    for (let j = 0; j < 6; j++)
      line(L, tab + j * tabGap, R, tab + j * tabGap, 0.38);
    line(L, y, L, tab + 5 * tabGap, 0.75);
    glyph(0xe052, L + 9.4, y + unit * 3);
    glyph(0xe06d, L + 10, tab + tabGap * 2.5, tabGap * 4.65);
    const order =
      key < 0 ? [2, 0.5, 2.5, 1, 3, 1.5, 3.5] : [0, 1.5, -0.5, 1, 2.5, 0.5, 2];
    let x = L + 21;
    for (let i = 0; i < Math.abs(key); i++, x += 4.35)
      glyph(key < 0 ? 0xe260 : 0xe262, x, y + unit * order[i], 16);
    if (first) {
      for (const k of [1, 3]) glyph(0xe084, x + 5, y + k * unit);
      x += 12;
    }
    return x;
  }
  function barline(x, y, tab, kind) {
    for (const [a, b, g] of [
      [y, y + unit * 4, unit],
      [tab, tab + tabGap * 5, tabGap],
    ]) {
      if (kind === "start" || kind === "end" || kind === "final") {
        const dir = kind === "start" ? 1 : -1;
        line(x + dir, a, x + dir, b, 2);
        line(x + dir * 4, a, x + dir * 4, b, 0.57);
        if (kind !== "final")
          for (const side of [-1, 1])
            dot(
              x + dir * 7.2,
              (a + b) / 2 + side * g * (a === y ? 0.5 : 1),
              0.95,
            );
      } else line(x, a, x, b, 0.6);
    }
  }
  function chord(name, x, y) {
    const [root, acc, suffix] = [
      name[0],
      /[b#]/.test(name[1] || "") ? name[1] : "",
      name.slice(/[b#]/.test(name[1] || "") ? 2 : 1),
    ];
    text(root, x - 3, y, 11.5, bold, "left");
    let a = x - 3 + bold.widthOfTextAtSize(root, 11.5);
    if (acc) {
      glyph(acc === "#" ? 0xe262 : 0xe260, a + 2.3, y - 5.5, 12);
      a += 4.7;
    }
    if (suffix)
      text(suffix, a + 0.2, y, suffix === "m" ? 10 : 7.4, bold, "left");
  }
  function rest(t, x, y, g) {
    const code =
      t >= 48
        ? 0xe4e3
        : t >= 24
          ? 0xe4e4
          : t >= 12
            ? 0xe4e5
            : t >= 6
              ? 0xe4e6
              : 0xe4e7;
    glyph(code, x, y - (t === 48 ? g : 0), g * 4);
    if (dotted(t)) dot(x + 5.4, y - g * 0.5);
  }
  function head(p, e, x, y, up, accidentals, key, sz) {
    const { position, step, muted, alter } = p;
    const ny = y + (8 - position) * unit * 0.5;
    if (position < -1)
      for (let k = -2; k >= position; k -= 2)
        line(
          x - 4.2,
          y + (8 - k) * unit * 0.5,
          x + 4.2,
          y + (8 - k) * unit * 0.5,
          0.54,
        );
    if (position > 9)
      for (let k = 10; k <= position; k += 2)
        line(
          x - 4.2,
          y + (8 - k) * unit * 0.5,
          x + 4.2,
          y + (8 - k) * unit * 0.5,
          0.54,
        );
    const initial = (key < 0 ? "BEADGCF" : "FCGDAEB")
      .slice(0, Math.abs(key))
      .includes(step)
      ? Math.sign(key)
      : 0;
    if (!muted) {
      if (!e.tie && (accidentals.get(position) ?? initial) !== alter)
        glyph(0xe261 + alter, x - 6, ny, sz * 0.88);
      accidentals.set(position, alter);
    }
    glyph(
      muted
        ? 0xe0a9
        : e.ticks === 48
          ? 0xe0a2
          : e.ticks >= 24
            ? 0xe0a3
            : 0xe0a4,
      x,
      ny,
      sz,
    );
    if (dotted(e.ticks)) dot(x + 5.25, ny - (position % 2 ? 0 : unit / 2));
  }
  function technique(e, x, y, tab, end) {
    if (e.chord) chord(e.chord, x, y - 19);
    if (e.label) text(e.label, x - 4, y - 37, 9, bold, "left");
    if (e.uncertain) text("?", x, y - (e.chord ? 32 : 22), 8, bold);
    if (e.mark === "down" || e.mark === "up")
      glyph(e.mark === "down" ? 0xe610 : 0xe612, x, tab - 5.5, 12);
    if (e.mark === "let ring")
      text("let ring", x - 3, tab - 6, 7, italic, "left");
    if (e.mark === "slide") text("gliss.", x - 2, tab - 7, 7, italic, "left");

    if (e.bend || e.release) {
      const tip = Math.min(x + 10, end - 1),
        a = e.release ? tab - 14 : tab - 4,
        b = e.release ? tab - 4 : tab - 14;
      page.drawSvgPath(
        "M0 0 Q " + (tip - x - 3) + " 0 " + (tip - x - 3) + " " + (b - a),
        { x: x + 3, y: H - a, borderColor: black, borderWidth: 0.58 },
      );
      for (const s of [-1, 1])
        line(tip, b, tip + s * 1.5, b + Math.sign(a - b) * 3, 0.72);
      if (!e.release) text("full", tip, tab - 16, 6.3, italic);
    }
  }
  function drawGroup(g, evs, xs, key, y, tab, accidentals, limit) {
    const nodes = g.indices.map((i) => {
      const e = evs[i],
        x = xs[i],
        ps = e.notes.map((n) => pitch(n, key));
      const ys = ps.map((p) => y + (8 - p.position) * unit * 0.5);
      return { i, e, x, ps, ys };
    });
    if (!nodes[0].ps.length) {
      const { e, x } = nodes[0];
      technique(e, x, y, tab, limit);
      rest(e.ticks, x, y + unit * 2, unit);
      rest(e.ticks, x, tab + tabGap * 2.5, unit);
      return;
    }
    const ys = nodes.flatMap((n) => n.ys),
      up = (Math.max(...ys) + Math.min(...ys)) / 2 > y + unit * 2;
    const dir = up ? -1 : 1;
    const beamY = up
      ? Math.min(y + 2 * unit, Math.min(...ys) - unit * 3.26)
      : Math.max(y + 2 * unit, Math.max(...ys) + unit * 3.26);
    const base = tab + tabGap * 5,
      tabEnd = base + 12.1;
    const beamed = nodes.length > 1;
    for (const { i, x, e, ps, ys } of nodes) {
      const sz = e.ticks ? unit * 4 : unit * 2.95;
      technique(e, x, y, tab, limit);
      for (const p of ps) head(p, e, x, y, up, accidentals, key, sz);
      const stemX = x - dir * sz * 0.142;
      if (e.ticks !== 48) {
        const start = up ? Math.max(...ys) : Math.min(...ys);
        const to = e.ticks ? beamY : start + dir * 10.3;
        line(stemX, start, stemX, to, 0.53);
        if (!beamed && e.ticks < 12) {
          glyph(
            (e.ticks && e.ticks < 4 ? 0xe242 : 0xe240) + (up ? 0 : 1),
            stemX - 0.24,
            to,
            sz,
            false,
          );
          if (!e.ticks)
            line(x - 3, start + dir * 3, x + 4, start + dir * 8, 0.65);
        }
        if (e.tremolo)
          for (let j = 0; j < 3; j++)
            line(
              stemX - 3.4,
              to - dir * (4.6 + 2.25 * j) + 1.2,
              stemX + 3.4,
              to - dir * (4.6 + 2.25 * j) - 1.2,
              1.05,
            );
        if (e.ticks) {
          line(x, base + (e.ticks >= 24 ? 7 : 4), x, tabEnd, 0.56);
          if (!beamed && e.ticks < 12)
            glyph(e.ticks < 4 ? 0xe243 : 0xe241, x - 0.25, tabEnd, 13.3, false);
          if (dotted(e.ticks)) dot(x + 2.7, tabEnd - 1);
        }
      }
      for (const n of e.notes) {
        const ty = tab + (n.string - 1) * tabGap;
        const label = String(n.fret),
          size = e.ticks ? 6.9 : 5.3;
        const tw = fretFont.widthOfTextAtSize(label, size) + 1.4;
        page.drawRectangle({
          x: x - tw / 2,
          y: H - ty - 2.92,
          width: tw,
          height: 5.84,
          color: white,
        });
        text(label, x, ty + 2.34, size, fretFont);
      }
      if (e.mark === "slide in")
        line(
          x - 9,
          tab + (e.notes[0].string - 1) * tabGap + 3,
          x - 4.5,
          tab + (e.notes[0].string - 1) * tabGap - 1,
          0.63,
        );
    }
    if (beamed) {
      const x = nodes[0].x,
        z = nodes.at(-1).x,
        sx = -dir * unit * 0.568;
      line(x + sx - 0.22, beamY, z + sx + 0.22, beamY, 1.93);
      line(x - 0.25, tabEnd, z + 0.25, tabEnd, 1.8);
      if (tuplet(nodes[0].e.ticks))
        text("3", (x + z) / 2 + sx, beamY + dir * 5 + 2, 7.6, italic);
      for (let i = 1; i < nodes.length; i++)
        if (nodes[i].e.ticks < 4 && nodes[i - 1].e.ticks < 4) {
          line(
            nodes[i - 1].x + sx,
            beamY - dir * 3.3,
            nodes[i].x + sx,
            beamY - dir * 3.3,
            1.5,
          );
          line(nodes[i - 1].x, tabEnd - 3.3, nodes[i].x, tabEnd - 3.3, 1.5);
        }
    }
  }
  function drawSystem(row, y) {
    const key = row[0].fifths || 0,
      tab = y + 51,
      first = row[0] === measures[0];
    const start = clefs(y, tab, key, first),
      stretch = (R - start) / total(row.map(width));
    text(o.partName || "Gt. 1", L - 6, y + 39, 7.5, kr, "right", 29);
    text(String(row[0].number), L - 3, y - 9, 7, italic, "right");
    let a = start,
      previous;
    for (const m of row) {
      const b = a + width(m) * stretch;
      if (m.ending) {
        const h = y - 40;
        line(a, h, a, h + 9, 0.6);
        line(a, h, b, h, 0.6);
        text(m.ending + ".", a + 4, h + 8, 8, bold, "left");
      }
      if (m.repeatStart) barline(a, y, tab, "start");
      const left = a + (m.repeatStart ? 19 : 11.8),
        right = b - (m.repeatEnd ? 12 : 4.4);
      const weights = m.events.map(weight),
        step = (right - left) / total(weights);
      let x = left;
      const xs = weights.map((w, i) => {
        const t =
          m.events.length === 1 && !m.events[i].notes.length ? (a + b) / 2 : x;
        x += w * step;
        return t;
      });
      const acc = new Map();
      for (const g of groups(m.events))
        drawGroup(g, m.events, xs, key, y, tab, acc, b);
      for (const [j, e] of m.events.entries()) {
        const x = xs[j];
        if (e.palm && !m.events[j - 1]?.palm) {
          let last = j;
          while (m.events[last + 1]?.palm) last++;
          text("P.M.", x, tab - 6, 6.3, bold);
          if (last > j) {
            const end = xs[last] + 2;
            for (let u = x + 8; u < end; u += 4)
              line(u, tab - 8, Math.min(u + 2.2, end), tab - 8, 0.64);
            line(end, tab - 10, end, tab - 6, 0.64);
          }
        }
        if (e.tie) {
          const from = previous?.x ?? start - 1;
          for (const n of e.notes) {
            const p = pitch(n, key),
              ny = y + (8 - p.position) * unit * 0.5,
              ty = tab + (n.string - 1) * tabGap;
            const side = p.position > 4 ? -1 : 1;
            arc(from + 3, x - 3, ny + side * 2.15, side);
            arc(from + 4.6, x - 4.6, ty + 1, 1);
          }
        }
        if (previous?.e.slide && e.notes.length) {
          const n = e.notes[0],
            ty = tab + (n.string - 1) * tabGap,
            dir = n.fret > previous.e.notes[0].fret ? -1 : 1;
          line(
            previous.x + 4.7,
            ty - 1.85 * dir,
            x - 4.7,
            ty + 1.85 * dir,
            0.64,
          );
        }
        previous = { e, x };
      }
      barline(
        b,
        y,
        tab,
        m.repeatEnd ? "end" : m === measures.at(-1) ? "final" : "normal",
      );
      a = b;
    }
  }
  const pages = paginate(systems(measures), o);
  for (const [pi, rows] of pages.entries()) {
    page = pdf.addPage([W, H]);
    header(pi);
    const top = pi ? 76 : 155;
    const step = Math.min(
      o.gap >= 40 ? 202 : 181,
      (H - 138 - top) / Math.max(1, rows.length - 1),
    );
    rows.forEach((row, i) => drawSystem(row, top + i * step));
  }
  return pdf.save();
}
