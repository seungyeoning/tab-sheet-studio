import { PDFDocument } from "pdf-lib";
import { zipSync, strToU8 } from "fflate";
import { safeName, timecode, clamp } from "./detector.js";
import { readPanel, combinePanels } from "./transcribe.js";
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
const parsed = new WeakMap();
export async function getScore(captures, o) {
  const panels = [];
  for (const item of captures) {
    const key = item.clean || item.raw;
    const cached = parsed.get(key);
    if (cached && cached.contrast === o.contrast) {
      panels.push(cached.panel);
      continue;
    }
    const canvas = await renderClean(item, {
      contrast: o.contrast,
      // Imported copies may already have been normalized on export. Preserve thin counters.
      white: !item.manual || o.contrast !== 1,
    });
    const image = canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height);
    const panel = readPanel(image);
    parsed.set(key, { contrast: o.contrast, panel });
    panels.push(panel);
    canvas.width = 0;
  }
  return combinePanels(panels);
}
export async function buildPDF(captures, o, score) {
  if (o.style === "studio") return buildStudioPDF(captures, o);
  const { engrave } = await import("./engrave.js");
  score ??= await getScore(captures, o);
  return engrave(score.measures, o);
}
export async function exportPDF(captures, o, score) {
  const bytes = await buildPDF(captures, o, score);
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
