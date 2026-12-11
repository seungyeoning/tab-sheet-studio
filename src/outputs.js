import { PDFDocument } from "pdf-lib";
import { zipSync, strToU8 } from "fflate";
import { safeName, timecode, clamp } from "./detector.js";
import { SCORE_PAGE, planScorePages } from "./score-layout.js";
export function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function imageCanvas(blob, maxWidth = 0) {
  const im = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  const scale = maxWidth ? Math.min(1, maxWidth / im.width) : 1;
  c.width = Math.round(im.width * scale);
  c.height = Math.round(im.height * scale);
  c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
  im.close();
  return c;
}
export async function renderClean(item, options, maxWidth = 0) {
  const c = await imageCanvas(item.clean || item.raw, maxWidth);
  if (!options.white) return c;
  const ctx = c.getContext("2d", { willReadFrequently: true }),
    im = ctx.getImageData(0, 0, c.width, c.height),
    d = im.data,
    hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    hist[g]++;
  }
  let total = 0,
    background = 0;
  for (let i = 0; i < 256; i++) {
    total += hist[i];
    if (total >= c.width * c.height * 0.55) {
      background = i;
      break;
    }
  }
  const dark = background < 128,
    scale = options.contrast || 1;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    let ink = dark
      ? Math.max(0, g - background - 9)
      : Math.max(0, background - g - 9);
    ink = clamp((ink / 125) * scale, 0, 1);
    const v = Math.round(255 * (1 - ink) ** 1.65);
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  return c;
}
function png(c) {
  return new Promise((resolve, reject) =>
    c.toBlob(
      async (b) =>
        b
          ? resolve(new Uint8Array(await b.arrayBuffer()))
          : reject(Error("이미지 생성 실패")),
      "image/png",
    ),
  );
}
function textImage(
  text,
  width,
  height,
  size = 20,
  color = "#26352d",
  align = "left",
) {
  const c = document.createElement("canvas");
  c.width = Math.round(width * 3);
  c.height = Math.round(height * 3);
  const ctx = c.getContext("2d");
  ctx.scale(3, 3);
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = color;
  ctx.font = `${size}px "Noto Sans KR", sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = align;
  ctx.fillText(
    text,
    align === "right" ? width : align === "center" ? width / 2 : 0,
    height / 2,
    width,
  );
  return c;
}
async function buildStudioPDF(captures, o) {
  if (!captures.length) throw Error("캡처가 없습니다.");
  await document.fonts.ready;
  const pdf = await PDFDocument.create();
  pdf.setTitle(o.title);
  pdf.setAuthor(o.artist || "MADI");
  pdf.setSubject("영상에서 모은 TAB 악보 · 원본 표기 보존");
  const W = 595.276,
    H = 841.89,
    M = 34,
    usable = W - M * 2,
    rows = clamp(Number(o.rows) || 5, 2, 7),
    gap = clamp(o.gap || 24, 12, 40);
  const pages = Math.ceil(captures.length / rows);
  for (let p = 0; p < pages; p++) {
    const page = pdf.addPage([W, H]);
    const title = await pdf.embedPng(
      await png(
        textImage(
          o.title,
          usable,
          p === 0 ? 45 : 23,
          p === 0 ? 24 : 10,
          "#26352d",
          p === 0 ? "center" : "left",
        ),
      ),
    );
    page.drawImage(title, {
      x: M,
      y: H - M - (p === 0 ? 45 : 23),
      width: usable,
      height: p === 0 ? 45 : 23,
    });
    let top = H - M - (p === 0 ? 105 : 60);
    if (p === 0) {
      const artist = await pdf.embedPng(
        await png(
          textImage(
            o.artist || "Guitar TAB",
            usable,
            20,
            10,
            "#62705e",
            "right",
          ),
        ),
      );
      page.drawImage(artist, {
        x: M,
        y: H - M - 70,
        width: usable,
        height: 20,
      });
    }
    const group = captures.slice(p * rows, (p + 1) * rows),
      available = top - 57,
      slot = Math.min(
        (available - gap * (group.length - 1)) / group.length,
        120,
      );
    for (let j = 0; j < group.length; j++) {
      const item = group[j],
        clean = await renderClean(item, o),
        label = [item.label, o.showTime ? timecode(item.time) : ""]
          .filter(Boolean)
          .join("  ·  ");
      const labelH = label ? 14 : 0;
      const naturalH = (clean.height * usable) / clean.width;
      const height = Math.min(naturalH, slot - labelH),
        width = (height * clean.width) / clean.height;
      const pic = await pdf.embedPng(await png(clean));
      if (label) {
        const tag = await pdf.embedPng(
          await png(textImage(label, usable, 14, 7, "#819078")),
        );
        page.drawImage(tag, { x: M, y: top - 14, width: usable, height: 14 });
      }
      page.drawImage(pic, { x: M, y: top - labelH - height, width, height });
      top -= slot + gap;
    }
    const source =
      o.source && /^https:\/\//.test(o.source)
        ? o.source
        : "MADI · 영상 표기 보존 · 연주 순서";
    const foot = await pdf.embedPng(
      await png(
        textImage(
          `${source}    |    ${p + 1} / ${pages}`,
          usable,
          15,
          6.5,
          "#899380",
        ),
      ),
    );
    page.drawImage(foot, { x: M, y: 20, width: usable, height: 15 });
  }
  return pdf.save();
}
const SERIF = '"Noto Serif KR", "Batang", "Times New Roman", serif';
function wrapLine(ctx, text, width, maximumLines = 2) {
  const lines = [];
  let line = "";
  for (const char of String(text || "")) {
    if (line && ctx.measureText(line + char).width > width) {
      lines.push(line);
      line = char;
    } else line += char;
  }
  if (line) lines.push(line);
  if (lines.length > maximumLines) {
    lines.length = maximumLines;
    while (ctx.measureText(lines.at(-1) + "…").width > width)
      lines[lines.length - 1] = lines.at(-1).slice(0, -1);
    lines[lines.length - 1] += "…";
  }
  return lines;
}
function classicHeader(o) {
  const { width: W, left, right } = SCORE_PAGE;
  const c = document.createElement("canvas");
  c.width = Math.ceil(W * 3);
  c.height = 700;
  const ctx = c.getContext("2d");
  ctx.scale(3, 3);
  ctx.font = `32px ${SERIF}`;
  const title = wrapLine(ctx, o.title || "나의 연습 악보", W - left - right, 2);
  const extra = title.length > 1 ? 36 : 0;
  const credits = String(o.credits || "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);
  if (o.artist) credits.push(o.artist);
  const headerH = Math.max(164 + extra, 80 + extra + credits.length * 13 + 30);
  c.height = Math.ceil(headerH * 3);
  const g = c.getContext("2d");
  g.scale(3, 3);
  g.fillStyle = "white";
  g.fillRect(0, 0, W, headerH);
  g.fillStyle = "#111";
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.font = `32px ${SERIF}`;
  title.forEach((line, i) =>
    g.fillText(line, W / 2, 53 + i * 36, W - left - right),
  );
  g.textAlign = "left";
  g.font = `9.5px ${SERIF}`;
  wrapLine(g, o.subtitle, (W - left - right) * 0.58, 2).forEach((line, i) =>
    g.fillText(line, left, 94 + extra + i * 13),
  );
  g.textAlign = "right";
  g.font = `9.5px ${SERIF}`;
  credits.forEach((line, i) =>
    g.fillText(line, W - right, 80 + extra + i * 13, (W - left - right) * 0.4),
  );
  return { canvas: c, height: headerH };
}
function classicText(text, width, height, size = 8, align = "left") {
  const c = document.createElement("canvas");
  c.width = Math.ceil(width * 3);
  c.height = Math.ceil(height * 3);
  const g = c.getContext("2d");
  g.scale(3, 3);
  g.fillStyle = "white";
  g.fillRect(0, 0, width, height);
  g.fillStyle = "#111";
  g.font = `${size}px ${SERIF}`;
  g.textBaseline = "middle";
  g.textAlign = align;
  g.fillText(
    text,
    align === "center" ? width / 2 : align === "right" ? width : 0,
    height / 2,
    width,
  );
  return c;
}
async function buildClassicPDF(captures, o) {
  if (!captures.length) throw Error("캡처가 없습니다.");
  // Request the exact title/credit glyphs before painting the serif header.
  await Promise.allSettled([
    document.fonts.load('32px "Noto Serif KR"', String(o.title || "악보")),
    document.fonts.load(
      '10px "Noto Serif KR"',
      [
        o.subtitle,
        o.artist,
        o.credits,
        o.partName,
        ...captures.map((c) => c.label),
      ]
        .filter(Boolean)
        .join(" ") || "연주",
    ),
  ]);
  await document.fonts.ready;
  const pdf = await PDFDocument.create();
  pdf.setTitle(o.title);
  pdf.setAuthor(o.artist || "");
  pdf.setSubject("연주용 TAB 악보 · 원본 악보단과 표기 보존");
  const header = classicHeader(o),
    { width: W, height: H, left, right } = SCORE_PAGE,
    usable = W - left - right;
  const items = captures.map((c) => ({
    ...c,
    hasLabel: Boolean(c.label || o.showTime),
  }));
  const pages = planScorePages(items, {
    firstTop: H - header.height,
    rows: o.rows,
    gap: o.gap,
  });
  for (let pi = 0; pi < pages.length; pi++) {
    const page = pdf.addPage([W, H]);
    if (pi === 0) {
      const image = await pdf.embedPng(await png(header.canvas));
      page.drawImage(image, {
        x: 0,
        y: H - header.height,
        width: W,
        height: header.height,
      });
    }
    for (const place of pages[pi]) {
      const item = captures[place.index],
        image = await renderClean(item, o);
      const pic = await pdf.embedPng(await png(image));
      page.drawImage(pic, {
        x: place.x,
        y: place.y,
        width: place.width,
        height: place.height,
      });
      const label = [item.label, o.showTime ? timecode(item.time) : ""]
        .filter(Boolean)
        .join(" · ");
      if (label) {
        const tag = await pdf.embedPng(
          await png(classicText(label, usable, 13, 7.5)),
        );
        page.drawImage(tag, {
          x: left,
          y: place.labelY,
          width: usable,
          height: 13,
        });
      }
      if (pi === 0 && place.index === 0 && o.partName) {
        const tag = await pdf.embedPng(
          await png(classicText(o.partName, 29, 20, 7, "right")),
        );
        page.drawImage(tag, {
          x: 3,
          y: place.y + place.height * 0.48,
          width: 29,
          height: 20,
        });
      }
    }
    const number = await pdf.embedPng(
      await png(classicText(String(pi + 1), 40, 14, 8, "center")),
    );
    page.drawImage(number, { x: (W - 40) / 2, y: 18, width: 40, height: 14 });
    if (o.showSource && o.source) {
      const source = await pdf.embedPng(
        await png(classicText(o.source, usable, 12, 6.2)),
      );
      page.drawImage(source, { x: left, y: 34, width: usable, height: 12 });
    }
  }
  return pdf.save();
}
export async function buildPDF(captures, o) {
  return o.style === "studio"
    ? buildStudioPDF(captures, o)
    : buildClassicPDF(captures, o);
}
export async function exportPDF(captures, o) {
  const bytes = await buildPDF(captures, o);
  download(
    new Blob([bytes], { type: "application/pdf" }),
    safeName(o.title) + ".pdf",
  );
}
export async function exportZIP(captures, o) {
  const files = {},
    index = [];
  for (let i = 0; i < captures.length; i++) {
    const c = captures[i],
      name = `${String(i + 1).padStart(3, "0")}_${timecode(c.time).replace(/:/g, "-")}`;
    files[`original/${name}.png`] = new Uint8Array(await c.full.arrayBuffer());
    files[`score/${name}.png`] = await png(await renderClean(c, o));
    index.push({
      sequence: i + 1,
      time: c.time,
      timestamp: timecode(c.time),
      label: c.label,
      crop: c.crop,
      original: `original/${name}.png`,
      score: `score/${name}.png`,
    });
  }
  files["capture-index.json"] = strToU8(
    JSON.stringify(
      { title: o.title, source: o.source, captures: index },
      null,
      2,
    ),
  );
  files["README.txt"] = strToU8(
    "original: 전체 화면 캡처 원본\nscore: 선택한 악보 영역의 인쇄용 이미지\n순번은 재생 순서이며, 반복 연주는 포함됩니다.\n",
  );
  download(
    new Blob([zipSync(files, { level: 3 })], { type: "application/zip" }),
    safeName(o.title) + "_캡처.zip",
  );
}
