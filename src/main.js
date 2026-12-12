import { canSharePlayer, requestVideoTab, startPlayer } from "./tab-player.js";
import "./style.css";
import { musicXML } from "./musicxml.js";
import { scoreName } from "./notation.js";
import "./entry.css";
import { renderApp } from "./view.js";
import { regionCandidate, consensusRegion } from "./region.js";
import {
  ChangeDetector,
  distance,
  fingerprint,
  DEFAULTS,
  clamp,
  videoId,
  timecode,
  normaliseCrop,
  safeName,
  medianBytes,
} from "./detector.js";
import {
  exportPDF,
  exportZIP,
  download,
  renderClean,
  buildPDF,
  getScore,
} from "./outputs.js";
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const icons = {
  music: '<path d="M5 6h14M5 12h14M5 18h14M8 3v18M16 3v18"/>',
  play: '<path d="m9 5 11 7-11 7z"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  download: '<path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  crop: '<path d="M6 3v15h15M3 6h15v15"/>',
  spark:
    '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  file: '<path d="M14 3H5v18h14V8zM14 3v6h5M8 13h8M8 17h6"/>',
  link: '<path d="m10 13 4-4M8 15l-2 2a4 4 0 0 1-5-5l5-5a4 4 0 0 1 6 0m0 2 2-2a4 4 0 0 1 5 5l-5 5a4 4 0 0 1-6 0"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  settings: '<path d="M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6"/>',
};
const icon = (n) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n] || icons.music}</svg>`;
$("#app").innerHTML = renderApp(icon);
const state = {
  video: document.createElement("video"),
  mode: null,
  blobURL: null,
  stream: null,
  player: null,
  crop: { x: 0, y: 0, w: 1, h: 0.29 },
  captures: [],
  deleted: [],
  running: false,
  cancel: false,
  samples: 0,
  source: "",
  score: 0,
  projectDirty: false,
};
state.video.muted = true;
state.video.playsInline = true;
state.video.preload = "auto";
const canvas = $("#preview"),
  ctx = canvas.getContext("2d", { willReadFrequently: true });
const scratch = document.createElement("canvas"),
  sctx = scratch.getContext("2d", { willReadFrequently: true });
let raf = 0,
  toastTimer,
  drag,
  jobAbort;
function toast(text) {
  $("#toast").textContent = text;
  $("#toast").classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.remove("visible"), 4300);
}
function status(title, text) {
  $("#statusTitle").textContent = title;
  $("#statusText").textContent = text;
}
function modal(html) {
  $("#modalBody").innerHTML = html;
  $("#modal").showModal();
}
$("#closeModal").onclick = () => {
  $("#modal").close();
};
$("#modal").onclick = (e) => {
  if (e.target === $("#modal")) $("#modal").close();
};
function drawPlaceholder() {
  ctx.fillStyle = "#eceee7";
  ctx.fillRect(0, 0, 1280, 720);
  ctx.strokeStyle = "#d2d9cf";
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(190, 255 + i * 28);
    ctx.lineTo(1090, 255 + i * 28);
    ctx.stroke();
  }
  ctx.fillStyle = "#9ea99c";
  ctx.font = "40px monospace";
  [3, 5, 7, 5, 3, 0].forEach((n, i) =>
    ctx.fillText(n, 310 + i * 115, 270 + (i % 3) * 28),
  );
}
drawPlaceholder();
function updateCrop() {
  state.crop = normaliseCrop(state.crop);
  const c = state.crop,
    b = $("#cropBox");
  Object.assign(b.style, {
    left: `${c.x * 100}%`,
    top: `${c.y * 100}%`,
    width: `${c.w * 100}%`,
    height: `${c.h * 100}%`,
  });
  for (const k of ["x", "y", "w", "h"])
    $(`#crop-${k}`).value = (c[k] * 100).toFixed(1);
}
function drawVideo() {
  if (state.video.readyState >= 2) {
    canvas.width = state.video.videoWidth;
    canvas.height = state.video.videoHeight;
    ctx.drawImage(state.video, 0, 0);
    $("#stage").style.aspectRatio = `${canvas.width}/${canvas.height}`;
    $("#currentTime").textContent = timecode(state.video.currentTime);
    if (!state.running) $("#seek").value = state.video.currentTime;
  }
}
function animate() {
  drawVideo();
  if (!state.video.paused && !state.running)
    raf = requestAnimationFrame(animate);
}
function enableSource() {
  const yes = Boolean(state.mode);
  if (yes) showWorkspace();
  if (yes) $(".source-panel").style.display = "";
  $("#editor").hidden = !yes;
  document.body.classList.toggle("has-source", yes);
  $("#stageEmpty").hidden = yes;
  $("#cropBox").hidden = !yes;
  $("#analyze").disabled = !yes || state.mode === "images";
  $("#analyze").hidden = state.running || state.mode !== "file";
  $("#captureNow").disabled = !yes;
  $("#previewPlay").disabled = !yes || state.mode === "images";
  $("#seek").disabled = !yes || state.mode !== "file";
  $("#step2").classList.toggle("active", yes);
  updateCrop();
}
function releaseSharing() {
  state.player?.close();
  state.player = null;
  state.stream?.getTracks().forEach((t) => t.stop());
  state.stream = null;
  state.video.srcObject = null;
  document.body.classList.remove("playing-tab");
}
function cleanupSource() {
  state.video.pause();
  cancelAnimationFrame(raf);
  drag = null;
  releaseSharing();
  if (state.blobURL) URL.revokeObjectURL(state.blobURL);
  state.blobURL = null;
  state.video.removeAttribute("src");
  state.video.load();
}
function once(target, event, timeout = 20000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        finish(
          new Error(
            "영상 응답 시간이 초과됐습니다. 다른 파일 형식으로 시도해주세요.",
          ),
        ),
      timeout,
    );
    const good = () => finish(),
      bad = () =>
        finish(
          new Error(
            "이 브라우저에서 영상을 재생할 수 없습니다. MP4 또는 WebM으로 시도해주세요.",
          ),
        );
    function finish(err) {
      clearTimeout(timer);
      target.removeEventListener(event, good);
      target.removeEventListener("error", bad);
      err ? reject(err) : resolve();
    }
    target.addEventListener(event, good, { once: true });
    target.addEventListener("error", bad, { once: true });
  });
}
async function seekTo(t) {
  const v = state.video;
  if (Math.abs(v.currentTime - t) < 0.001 && v.readyState >= 2) return;
  const wait = once(v, "seeked");
  v.currentTime = t;
  await wait;
}
async function loadVideo(file, title, signal) {
  signal.throwIfAborted();
  cleanupSource();
  state.blobURL = URL.createObjectURL(file);
  const ready = once(state.video, "loadeddata");
  state.video.src = state.blobURL;
  await ready;
  signal.throwIfAborted();
  const duration = state.video.duration;
  if (!Number.isFinite(duration) || duration <= 0)
    throw Error("영상 길이를 확인할 수 없습니다.");
  $("#seek").max = duration;
  $("#linkFeedback").textContent = "악보 영역을 찾는 중…";
  const samples = [];
  for (const time of [
    Math.min(2, duration * 0.15),
    duration * 0.33,
    duration * 0.65,
  ]) {
    await seekTo(time);
    signal.throwIfAborted();
    drawVideo();
    samples.push(measureRegion());
  }
  state.crop = consensusRegion(samples);
  state.mode = "file";
  state.source = title ? state.source : file.name || "영상 파일";
  $("#videoMeta").textContent = timecode(duration).slice(0, 5);
  setScoreTitle(
    title || state.source.replace(/\.(mp4|m4v|webm|mov|ogv|ogg)$/i, ""),
  );
  enableSource();
}
function setScoreTitle(raw) {
  const { title, artist } = scoreName(raw);
  $("#scoreTitle").value = title;
  $("#scoreArtist").value = artist;
}
function lockImport(controller) {
  clearTimeout(linkTimer);
  jobAbort = controller;
  $("#linkForm").classList.add("busy");
  $("#connectionActions").hidden = true;
  $("#openYoutube").disabled = true;
  $("#youtubeUrl").disabled = true;
  for (const el of $$(
    "[data-tab], #demo, #imageFiles, #videoFile, #loadProject, #menuLoad, [data-open]",
  ))
    el.disabled = true;
}
function unlockImport(controller) {
  if (jobAbort !== controller) return;
  jobAbort = null;
  $("#linkForm").classList.remove("busy");
  $("#connectionActions").hidden = false;
  $("#linkFeedback").textContent = "";
  for (const el of $$(
    "[data-tab], #demo, #imageFiles, #videoFile, #loadProject, #menuLoad, [data-open], #openYoutube, #youtubeUrl",
  ))
    el.disabled = false;
}
async function handleVideo(file) {
  if (!file || jobAbort || state.running) return;
  if ((state.mode || state.captures.length) && !resetProject()) return;
  showWorkspace();
  $('[data-tab="file"]').click();
  const controller = new AbortController();
  lockImport(controller);
  $("#linkFeedback").textContent = "영상을 여는 중…";
  try {
    await loadVideo(file, "", controller.signal);
    controller.signal.throwIfAborted();
  } catch (e) {
    if (!controller.signal.aborted) {
      cleanupSource();
      state.mode = null;
      enableSource();
      toast(e.message);
    }
    return;
  } finally {
    unlockImport(controller);
  }
  await analyze();
}
$("#videoFile").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  handleVideo(file);
};
function fileDrop(e) {
  return e.dataTransfer?.types.includes("Files");
}
document.addEventListener("dragover", (e) => {
  if (!fileDrop(e)) return;
  e.preventDefault();
  if (!jobAbort && !state.running)
    document.body.classList.add("dragging-video");
});
document.addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) document.body.classList.remove("dragging-video");
});
document.addEventListener("drop", (e) => {
  if (!fileDrop(e)) return;
  e.preventDefault();
  document.body.classList.remove("dragging-video");
  const file = e.dataTransfer.files[0];
  if (
    !file ||
    !(
      file.type.startsWith("video/") ||
      /\.(mp4|m4v|webm|mov|ogv|ogg)$/i.test(file.name)
    )
  )
    return toast("영상 파일을 넣어주세요.");
  handleVideo(file);
});
$$("[data-tab]").forEach(
  (b) =>
    (b.onclick = () => {
      $$("[data-tab]").forEach((t) => {
        t.classList.toggle("selected", t === b);
        t.setAttribute("aria-selected", String(t === b));
      });
      ["youtube", "file", "images"].forEach(
        (t) => ($(`#source-${t}`).hidden = t !== b.dataset.tab),
      );
    }),
);
$("#seek").oninput = async (e) => {
  if (state.running) return;
  try {
    state.video.pause();
    await seekTo(+e.target.value);
    drawVideo();
  } catch (err) {
    toast(err.message);
  }
};
$("#previewPlay").onclick = async () => {
  if (state.running) return;
  if (state.video.paused) {
    await state.video.play();
    animate();
  } else state.video.pause();
};
$$("[data-crop]").forEach(
  (b) =>
    (b.onclick = () => {
      if (state.running) return;
      state.crop =
        b.dataset.crop === "all"
          ? { x: 0, y: 0, w: 1, h: 1 }
          : { x: 0, y: b.dataset.crop === "top" ? 0 : 0.72, w: 1, h: 0.28 };
      updateCrop();
    }),
);
for (const k of ["x", "y", "w", "h"])
  $(`#crop-${k}`).onchange = (e) => {
    if (state.running) return;
    state.crop[k] = +e.target.value / 100;
    updateCrop();
  };
$("#stage").onpointerdown = (e) => {
  if (!state.mode || state.running) return;
  const r = e.currentTarget.getBoundingClientRect();
  drag = {
    x: clamp((e.clientX - r.left) / r.width, 0, 1),
    y: clamp((e.clientY - r.top) / r.height, 0, 1),
  };
  e.currentTarget.setPointerCapture(e.pointerId);
};
$("#stage").onpointermove = (e) => {
  if (!drag) return;
  const r = e.currentTarget.getBoundingClientRect(),
    x = clamp((e.clientX - r.left) / r.width, 0, 1),
    y = clamp((e.clientY - r.top) / r.height, 0, 1);
  state.crop = {
    x: Math.min(x, drag.x),
    y: Math.min(y, drag.y),
    w: Math.abs(x - drag.x),
    h: Math.abs(y - drag.y),
  };
  updateCrop();
};
$("#stage").onpointerup = () => (drag = null);
function measureRegion() {
  const w = 640,
    h = Math.round((canvas.height * w) / canvas.width);
  scratch.width = w;
  scratch.height = h;
  sctx.drawImage(canvas, 0, 0, w, h);
  return regionCandidate(sctx.getImageData(0, 0, w, h).data, w, h);
}
$("#autoCrop").onclick = () => {
  if (!state.mode || state.running) return;
  state.crop = measureRegion().crop;
  updateCrop();
  toast("악보 전체가 들어오는지 확인해주세요.");
};
function cropCanvas(source = canvas, crop = state.crop) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(source.width * crop.w));
  c.height = Math.max(1, Math.round(source.height * crop.h));
  c.getContext("2d").drawImage(
    source,
    source.width * crop.x,
    source.height * crop.y,
    source.width * crop.w,
    source.height * crop.h,
    0,
    0,
    c.width,
    c.height,
  );
  return c;
}
function getFingerprint() {
  const c = state.crop;
  scratch.width = 640;
  scratch.height = clamp(
    Math.round((640 * canvas.height * c.h) / (canvas.width * c.w)),
    40,
    400,
  );
  sctx.drawImage(
    canvas,
    canvas.width * c.x,
    canvas.height * c.y,
    canvas.width * c.w,
    canvas.height * c.h,
    0,
    0,
    scratch.width,
    scratch.height,
  );
  return fingerprint(
    sctx.getImageData(0, 0, scratch.width, scratch.height).data,
    scratch.width,
    scratch.height,
  );
}
async function canvasBlob(c) {
  return new Promise((resolve, reject) =>
    c.toBlob(
      (b) =>
        b ? resolve(b) : reject(new Error("이미지 저장에 실패했습니다.")),
      "image/png",
    ),
  );
}
async function makeCapture(time, { manual = false, cleaned = null } = {}) {
  if (state.captures.length >= 300) {
    state.cancel = true;
    toast("한 프로젝트는 최대 300장입니다. 구간을 나눠 작업해주세요.");
    return;
  }
  const band = cropCanvas();
  const full = await canvasBlob(canvas),
    raw = await canvasBlob(band),
    clean = cleaned || raw;
  const item = {
    id: crypto.randomUUID(),
    time,
    label: "",
    full,
    raw,
    clean,
    fullURL: URL.createObjectURL(full),
    rawURL: URL.createObjectURL(raw),
    cleanURL: URL.createObjectURL(clean),
    width: band.width,
    height: band.height,
    crop: { ...state.crop },
    manual,
  };
  state.captures.push(item);
  state.projectDirty = true;
  if (state.running) updateStats();
  else renderCaptures();
  return item;
}
function updateStats() {
  $("#capturesSection").hidden =
    state.running || (!state.captures.length && !state.deleted.length);
  $("#exportPanel").hidden = !state.captures.length || state.running;
  const n = state.captures.length;
  $("#captureBadge").textContent = n;
  $("#countSummary").textContent = `${n}장 캡처`;
  $("#sampleCount").textContent =
    `${state.samples.toLocaleString()}개 프레임 확인`;
  $("#changeScore").textContent = `변화량 ${(state.score * 100).toFixed(2)}%`;
  $("#pdf").disabled = !n || state.running;
  $("#previewPDF").disabled = !n || state.running;
  $("#zip").disabled = !n || state.running;
  $("#saveProject").disabled = !n || state.running;
  $("#step3").classList.toggle("active", n > 0 && !state.running);
}
function releaseCapture(c) {
  for (const u of [c.fullURL, c.rawURL, c.cleanURL]) URL.revokeObjectURL(u);
}
function renderCaptures() {
  updateStats();
  const list = $("#captureList");
  list.replaceChildren();
  if (!state.captures.length) {
    list.innerHTML =
      '<div class="empty-captures"><span>01 — 02 — 03</span><p>캡처한 악보가 여기에 차곡차곡 쌓입니다.</p></div>';
    return;
  }
  state.captures.forEach((c, i) => {
    const el = document.createElement("article");
    el.className = "capture-card";
    el.innerHTML = `<div class="capture-card-top"><strong>${String(i + 1).padStart(2, "0")}</strong><span>${timecode(c.time)}${c.manual ? " · 직접 추가" : ""}</span><button class="icon-button delete-capture" title="이 캡처 삭제">${icon("close")}</button></div><button class="capture-image" title="크게 보고 자르기 수정"><img alt="${i + 1}번째 악보 캡처"/></button><div class="capture-card-bottom"><input class="capture-label" placeholder="마디 번호 / 메모" aria-label="${i + 1}번째 캡처 메모" maxlength="80"/><div><button class="move-up" title="앞으로 이동" ${i === 0 ? "disabled" : ""}>←</button><button class="move-down" title="뒤로 이동" ${i === state.captures.length - 1 ? "disabled" : ""}>→</button></div></div>`;
    el.querySelector("img").src = c.cleanURL;
    if (!state.running)
      renderClean(c, outputOptions(), 800)
        .then((preview) => {
          if (el.isConnected)
            el.querySelector("img").src = preview.toDataURL("image/png");
        })
        .catch(() => {});
    el.querySelector("input").value = c.label;
    el.querySelector("input").oninput = (e) => {
      c.label = e.target.value;
      state.projectDirty = true;
    };
    el.querySelector(".delete-capture").onclick = () => {
      if (state.running) return;
      state.deleted.push({ c, i });
      state.captures.splice(i, 1);
      $("#undoDelete").hidden = false;
      renderCaptures();
    };
    el.querySelector(".move-up").onclick = () => move(i, -1);
    el.querySelector(".move-down").onclick = () => move(i, 1);
    el.querySelector(".capture-image").onclick = () => reviewCapture(c);
    list.append(el);
  });
}
function move(i, by) {
  if (state.running) return;
  const [c] = state.captures.splice(i, 1);
  state.captures.splice(i + by, 0, c);
  state.projectDirty = true;
  renderCaptures();
}
$("#undoDelete").onclick = () => {
  if (state.running) return;
  const a = state.deleted.pop();
  if (a) state.captures.splice(Math.min(a.i, state.captures.length), 0, a.c);
  $("#undoDelete").hidden = !state.deleted.length;
  renderCaptures();
};
async function reviewCapture(c) {
  if (state.running) return toast("분석을 마친 뒤 캡처를 수정해주세요.");
  modal(
    `<span class="eyebrow">CAPTURE REVIEW</span><h2>캡처 ${timecode(c.time)}</h2><img class="review-image" id="reviewImage" alt="전체 캡처 원본"/><p>아래 수치는 전체 화면 기준입니다. 잘린 코드나 기호가 있다면 영역을 넓혀주세요.</p><div class="review-crop">${["x", "y", "w", "h"].map((k, i) => `<label>${["왼쪽", "위쪽", "너비", "높이"][i]} %<input id="review-${k}" type="number" min="0" max="100" step="0.1" value="${(c.crop[k] * 100).toFixed(1)}"/></label>`).join("")}</div><button class="button primary" id="applyRecrop">이 캡처의 영역 적용</button>`,
  );
  $("#reviewImage").src = c.fullURL;
  $("#applyRecrop").onclick = async () => {
    try {
      const im = await createImageBitmap(c.full),
        full = document.createElement("canvas");
      full.width = im.width;
      full.height = im.height;
      full.getContext("2d").drawImage(im, 0, 0);
      im.close();
      const box = normaliseCrop(
          Object.fromEntries(
            ["x", "y", "w", "h"].map((k) => [
              k,
              +$(`#review-${k}`).value / 100,
            ]),
          ),
        ),
        cropped = cropCanvas(full, box),
        blob = await canvasBlob(cropped);
      URL.revokeObjectURL(c.rawURL);
      URL.revokeObjectURL(c.cleanURL);
      Object.assign(c, {
        crop: box,
        raw: blob,
        clean: blob,
        rawURL: URL.createObjectURL(blob),
        cleanURL: URL.createObjectURL(blob),
        width: cropped.width,
        height: cropped.height,
      });
      renderCaptures();
      $("#modal").close();
      toast("자르기 영역을 수정했습니다. 원본 전체 화면은 보존됩니다.");
    } catch (e) {
      toast(e.message);
    }
  };
}
$("#captureNow").onclick = async () => {
  if (state.running) return;
  await makeCapture(
    state.mode === "images" ? state.captures.length : state.video.currentTime,
    { manual: true },
  );
  toast("현재 화면을 추가했습니다.");
};
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
function nextVideoFrame(video) {
  return new Promise((resolve) => {
    let done = false,
      id;
    const finish = (t) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (id !== undefined) video.cancelVideoFrameCallback?.(id);
      resolve(t);
    };
    const timer = setTimeout(() => finish(video.currentTime), 350);
    if (video.requestVideoFrameCallback)
      id = video.requestVideoFrameCallback((_, metadata) =>
        finish(metadata.mediaTime),
      );
    else setTimeout(() => finish(video.currentTime), 40);
  });
}
function detectorOptions() {
  const sensitivity = +$("#sensitivity").value;
  return {
    threshold: 0.02 - (sensitivity - 1) * 0.0019,
    stableThreshold: 0.0035,
    stableSamples: +$("#settle").value,
    ignoreColumns: $("#ignorePlayhead").checked ? 0.025 : 0,
  };
}
function busy(on) {
  state.running = on;
  document.body.classList.toggle("processing", on);
  $("#menuToggle").disabled = on;
  $("#analyze").textContent = "다시 캡처";
  $("#stop").textContent = state.mode === "live" ? "여기까지 저장" : "중지";
  if (!on && state.mode === "file") $("#seek").value = state.video.currentTime;
  $("#analyze").hidden = on;
  $("#stop").hidden = !on;
  $("#captureNow").disabled = on || !state.mode;
  $("#seek").disabled = on || state.mode !== "file";
  $$(
    ".crop-values input, [data-crop], #autoCrop, #previewPlay, #reset, #home, #demo, #sensitivity, #sampleRate, #settle, #ignorePlayhead, #videoFile, #imageFiles, #loadProject, #openYoutube, #youtubeUrl, #shareTab, #showCompanion, #menuCompanion, [data-open]",
  ).forEach((e) => (e.disabled = on));
  updateStats();
}
async function cleanStableFrames(time, end) {
  if (state.mode !== "file" || !$("#ignorePlayhead").checked) return null;
  const frames = [],
    c = state.crop;
  for (const t of [
    time,
    Math.min(time + 0.3, end),
    Math.min(time + 0.65, end),
  ]) {
    await seekTo(t);
    drawVideo();
    const band = cropCanvas();
    frames.push(
      band.getContext("2d").getImageData(0, 0, band.width, band.height),
    );
  }
  if (frames.length !== 3) return null;
  const median = medianBytes(frames.map((f) => f.data)),
    out = document.createElement("canvas");
  out.width = frames[0].width;
  out.height = frames[0].height;
  out
    .getContext("2d")
    .putImageData(new ImageData(median, out.width, out.height), 0, 0);
  return canvasBlob(out);
}
async function analyze() {
  if (!state.mode || state.running) return;
  if (
    state.captures.length &&
    !confirm("기존 캡처를 비우고 이 영상 전체를 다시 분석할까요?")
  )
    return;
  state.captures.forEach(releaseCapture);
  state.deleted.forEach((a) => releaseCapture(a.c));
  state.captures = [];
  state.deleted = [];
  $("#undoDelete").hidden = true;
  state.samples = 0;
  state.cancel = false;
  renderCaptures();
  busy(true);
  cancelAnimationFrame(raf);
  state.video.pause();
  $("#progressFill").style.width = "0%";
  $(".progress-panel").scrollIntoView({ block: "nearest" });
  let finished = false;
  const detector = new ChangeDetector(detectorOptions()),
    step = +$("#sampleRate").value;
  const events = [];
  try {
    status("자동 캡처 중", "");
    if (state.mode === "file") {
      const duration = state.video.duration;
      await seekTo(0);
      state.video.playbackRate = 2;
      await state.video.play();
      let lastSample = -Infinity;
      while (
        state.video.currentTime < duration - 0.03 &&
        !state.video.ended &&
        !state.cancel
      ) {
        const t = await nextVideoFrame(state.video);
        if (t - lastSample < step * 0.9) continue;
        lastSample = t;
        drawVideo();
        const result = detector.push(getFingerprint(), t);
        state.samples++;
        state.score = result.score;
        $("#progressFill").style.width = `${(t / duration) * 80}%`;
        if (result.capture) {
          state.video.pause();
          events.push({ time: t, start: result.start });
          await makeCapture(t);
          if (!state.cancel) await state.video.play();
        }
        if (state.samples % 5 === 0) {
          updateStats();
          await delay(0);
        }
      }
      state.video.pause();
      state.video.playbackRate = 1;
      if (!state.cancel && events.length) {
        status("악보 정리 중", "");
        for (let i = 0; i < events.length && !state.cancel; i++) {
          $("#statusText").textContent = `${i + 1} / ${events.length}`;
          $("#progressFill").style.width = `${80 + (20 * i) / events.length}%`;
          const c = state.captures[i],
            end = (events[i + 1]?.start || duration) - step;
          if (end > c.time + 0.7) {
            const cleaned = await cleanStableFrames(c.time, end);
            if (cleaned) {
              URL.revokeObjectURL(c.cleanURL);
              c.clean = cleaned;
              c.cleanURL = URL.createObjectURL(cleaned);
            }
          }
        }
      }
    } else if (state.mode === "live") {
      await state.video.play();
      const start = performance.now();
      let lastSample = -Infinity,
        regionSet = false;
      const candidates = [];
      let lastProgress = performance.now();
      while (!state.cancel && state.stream?.active) {
        const position = state.player?.sample();
        if (position?.ended) break;
        const t = position?.time ?? (performance.now() - start) / 1000;
        if (position && (!position.playing || t - lastSample < step * 0.8)) {
          if (performance.now() - lastProgress > 35000)
            throw Error(
              "유튜브 재생이 멈췄어요. 영상 파일로 다시 시도해주세요.",
            );
          if (position.preparing)
            status(state.samples ? "이어서 재생하는 중" : "영상 준비 중", "");
          await delay(90);
          continue;
        }
        lastProgress = performance.now();
        if (position) status("자동 캡처 중", "");
        lastSample = t;
        drawVideo();
        if (!regionSet) {
          const candidate = measureRegion();
          // Reject the thumbnail, intro and transient controls while the player settles.
          if (candidate.confidence) candidates.push(candidate);
          if (candidates.length > 6) candidates.shift();
          const reliable = candidates.filter((c) => c.confidence === 1);
          if (
            reliable.length < 3 &&
            t < Math.min(4, (position?.duration || 16) / 4)
          ) {
            await delay(130);
            continue;
          }
          state.crop = consensusRegion(
            reliable.length
              ? reliable
              : candidates.length
                ? candidates
                : [candidate],
          );
          updateCrop();
          regionSet = true;
        }
        const frame = getFingerprint();
        const previous = detector.reference;
        const r = detector.push(frame, t);
        state.samples++;
        state.score = r.score;
        if (r.capture) {
          // The YouTube title fades out above the staff. Replace an early
          // frame only when notation underneath that overlay stayed put.
          const prior = state.captures.at(-1);
          const replaceIntro =
            position &&
            prior &&
            prior.time < 4.5 &&
            t >= 3.5 &&
            t < 6 &&
            state.crop.y < 0.12 &&
            distance(frame, previous, detector.options.ignoreColumns, 0.35) <
              0.038 &&
            distance(frame, previous, detector.options.ignoreColumns, 0.68) <
              detector.options.threshold;
          const item = await makeCapture(t);
          if (item && replaceIntro) {
            state.captures.splice(-2, 1);
            releaseCapture(prior);
          }
        }
        updateStats();
        if (position?.duration > 0)
          $("#progressFill").style.width =
            Math.min(99, (100 * t) / position.duration) + "%";
        else $("#statusText").textContent = timecode(t).slice(0, 5);
        await delay(step * 1000);
      }
      releaseSharing();
      state.mode = state.captures.length ? "images" : null;
      enableSource();
    } else
      throw new Error(
        "자동 감지는 영상 파일 또는 공유한 유튜브 탭에서 시작할 수 있습니다.",
      );
    finished =
      (!state.cancel || state.mode === "images") && state.captures.length > 0;
    if (finished) {
      $("#progressFill").style.width = "100%";
      status("오선보와 TAB를 그리는 중", "");
      $("#stop").disabled = true;
      await previewScore(true);
      status(
        state.cancel ? "여기까지 저장" : "악보 완성",
        state.captures.length + "장",
      );
    } else if (state.cancel)
      status(
        "캡처 중지",
        state.captures.length ? "저장한 캡처는 남아 있습니다." : "",
      );
    else status("악보를 찾지 못했어요", "영역을 조절하고 다시 캡처하세요.");
    if (!state.mode)
      showTabOptions("감지한 악보가 없어요. 다른 영상으로 시도해주세요.");
  } catch (e) {
    if (state.mode === "live") {
      releaseSharing();
      state.mode = state.captures.length ? "images" : null;
      enableSource();
      if (!state.mode) showTabOptions(e.message);
      else {
        state.cancel = true;
        $("#stop").disabled = true;
        status("재생 중단 · 일부만 캡처됨", e.message);
        try {
          await previewScore(true, e.message);
        } catch (error) {
          toast(error.message);
        }
        return;
      }
    }
    status(
      finished ? "PDF를 만들지 못했어요" : "분석이 중단됐습니다",
      e.message,
    );
    toast(e.message);
  } finally {
    state.video.pause();
    state.video.playbackRate = 1;
    $("#stop").disabled = false;
    busy(false);
    enableSource();
    $("#analyze").hidden = state.mode !== "file";
    renderCaptures();
  }
}
$("#analyze").onclick = analyze;
$("#stop").onclick = () => {
  state.cancel = true;
  jobAbort?.abort();
};
$("#sensitivity").oninput = (e) =>
  ($("#sensitivityValue").textContent = `${e.target.value} / 10`);
$("#resetDetection").onclick = () => {
  if (state.running) return;
  $("#sensitivity").value = 6;
  $("#sensitivityValue").textContent = "균형";
  $("#sampleRate").value = "0.2";
  $("#settle").value = 3;
  $("#ignorePlayhead").checked = true;
};
$("#contrast").oninput = (e) =>
  ($("#contrastValue").textContent = `${e.target.value}%`);
$("#contrast").onchange = () => renderCaptures();
$("#whitePaper").onchange = () => renderCaptures();
function showWorkspace() {
  document.body.classList.add("working");
  $("#workspace").hidden = false;
  closeMenu();
}
function closeMenu() {
  $("#siteMenu").hidden = true;
  $("#menuToggle").setAttribute("aria-expanded", "false");
}
$("#menuToggle").onclick = () => {
  $("#siteMenu").hidden = !$("#siteMenu").hidden;
  $("#menuToggle").setAttribute(
    "aria-expanded",
    String(!$("#siteMenu").hidden),
  );
};
document.addEventListener("click", (e) => {
  if (!e.target.closest(".menu-wrap")) closeMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMenu();
});
$$("[data-open]").forEach(
  (button) =>
    (button.onclick = () => {
      if (state.running || jobAbort) return;
      if (button.dataset.open === "file") {
        closeMenu();
        $("#videoFile").click();
        return;
      }
      showWorkspace();
      $(".source-panel").style.display = "block";
      $(`[data-tab="${button.dataset.open}"]`).click();
    }),
);
$("#home").onclick = () => $("#reset").click();
$("#menuLoad").onclick = () => {
  if (!state.running && !jobAbort) $("#loadProject").click();
  closeMenu();
};
let linkTimer;
$("#youtubeUrl").oninput = (e) => {
  clearTimeout(linkTimer);
  const valid = Boolean(videoId($("#youtubeUrl").value));
  $("#linkForm").classList.toggle("valid", valid);
  $("#linkForm").classList.remove("invalid");
  $("#youtubeUrl").removeAttribute("aria-invalid");
  $("#linkFeedback").textContent = "";
  $("#linkFeedback").classList.remove("error");
  if (valid && e && !e.isComposing && !state.running && !jobAbort) {
    // Let Enter take precedence and never issue two requests for one paste.
    linkTimer = setTimeout(
      () => $("#linkForm").requestSubmit(),
      e.inputType === "insertFromPaste" ? 80 : 380,
    );
  }
};
$("#landing").onpointermove = (e) => {
  if (document.body.classList.contains("working")) return;
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty(
    "--pointer-x",
    `${(e.clientX - r.left - r.width / 2) * 0.025}px`,
  );
  e.currentTarget.style.setProperty(
    "--pointer-y",
    `${(e.clientY - r.top - r.height / 2) * 0.025}px`,
  );
};
function bridgeOrigin(value) {
  const u = new URL(value);
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
    u.protocol !== "http:" ||
    u.username ||
    u.password
  )
    throw Error("로컬 연결 도구 주소를 확인해주세요.");
  return u.origin;
}
function savedBridge() {
  try {
    const value = JSON.parse(sessionStorage.getItem("madi-bridge"));
    if (!value?.token) return null;
    return { base: bridgeOrigin(value.base), token: String(value.token) };
  } catch {
    return null;
  }
}
function rememberBridge(connection) {
  try {
    sessionStorage.setItem("madi-bridge", JSON.stringify(connection));
  } catch {}
}
function pairFromLink() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (!p.has("connect")) return;
  const token = p.get("connect"),
    port = p.get("port") || "8767";
  history.replaceState(null, "", location.pathname + location.search);
  if (
    !/^[\w-]{16,128}$/.test(token) ||
    !/^\d{1,5}$/.test(port) ||
    +port < 1 ||
    +port > 65535
  )
    return;
  rememberBridge({ base: `http://127.0.0.1:${port}`, token });
  toast("자동 연결 준비 완료");
}
pairFromLink();
window.addEventListener("hashchange", pairFromLink);
$("#linkForm").onsubmit = async (e) => {
  e.preventDefault();
  clearTimeout(linkTimer);
  if (state.running || jobAbort || $("#modal").open) return;
  const id = videoId($("#youtubeUrl").value);
  if (!id) {
    $("#linkForm").classList.add("invalid");
    $("#youtubeUrl").setAttribute("aria-invalid", "true");
    $("#linkFeedback").classList.add("error");
    $("#linkFeedback").textContent = "유튜브 영상 링크를 넣어주세요.";
    $("#youtubeUrl").focus();
    return;
  }
  if (state.mode || state.captures.length) {
    if (!resetProject()) return;
    $("#youtubeUrl").value = `https://www.youtube.com/watch?v=${id}`;
    $("#youtubeUrl").oninput();
  }
  showWorkspace();
  $(".source-panel").style.display = "";
  $('[data-tab="youtube"]').click();
  state.source = `https://www.youtube.com/watch?v=${id}`;
  $("#openSource").href = state.source;
  $("#youtubePreview").hidden = true;
  $("#youtubePreview").replaceChildren();
  const connection = savedBridge();
  if (connection) await connectYoutube(connection);
  else if (canSharePlayer()) await captureTab(true);
  else showTabOptions();
};
function showTabOptions(message) {
  const canShare = Boolean(navigator.mediaDevices?.getDisplayMedia);
  $("#connectionStatus").classList.remove("pending");
  $("#connectionStatus").textContent =
    message ||
    (canShare
      ? "유튜브 영상 탭을 공유하면 캡처가 시작됩니다."
      : "여기서는 탭 공유가 지원되지 않아요. 영상 파일을 선택하면 바로 시작됩니다.");
  $("#connectionActions").hidden = false;
  $("#shareTab").hidden = !canSharePlayer();
  $("#externalTab").hidden = !canShare;
  $("#otherMethods").open = !canSharePlayer() && canShare;
  $("#fallbackFile").hidden = canShare;
  $("#youtubePreview").replaceChildren();
  $("#youtubePreview").hidden = true;
}
async function captureTab(self) {
  const id = videoId(state.source);
  if (!id || state.running || jobAbort) return;
  if (!navigator.mediaDevices?.getDisplayMedia || (self && !canSharePlayer()))
    return showTabOptions();
  const controller = new AbortController();
  const { signal } = controller;
  const container = $("#youtubePreview");
  lockImport(controller);
  let stream, player;
  try {
    $("#connectionStatus").textContent = self
      ? "공유 창에서 ‘현재 탭’을 선택하세요."
      : "유튜브 영상이 열린 탭을 선택하세요.";
    container.hidden = !self;
    if (self) {
      document.body.classList.add("playing-tab");
      $("#connectionStatus").classList.add("pending");
    }
    stream = await requestVideoTab(self ? container : null, signal);
    signal.throwIfAborted();
    stream.getVideoTracks()[0].onended = () => {
      if (state.running && state.stream === stream) state.cancel = true;
      else if (jobAbort === controller) controller.abort();
    };
    $("#connectionStatus").classList.remove("pending");
    $("#connectionStatus").textContent = "영상 준비 중…";
    if (self) player = await startPlayer(container, id, signal);
    signal.throwIfAborted();
    state.stream = stream;
    state.player = player;
    state.video.srcObject = stream;
    await state.video.play();
    signal.throwIfAborted();
    state.mode = "live";
    drawVideo();
    setScoreTitle(player?.title || "YouTube 악보");
    $("#videoMeta").textContent = "탭 캡처";
    enableSource();
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop());
    if (jobAbort === controller) {
      releaseSharing();
      const message =
        e.name === "NotAllowedError" ||
        e.name === "InvalidStateError" ||
        signal.aborted
          ? "공유를 허용하면 바로 시작됩니다."
          : e.message;
      showTabOptions(message);
    }
    return;
  } finally {
    unlockImport(controller);
  }
  await analyze();
}
$("#shareTab").onclick = () => captureTab(true);
$("#externalTab").onclick = () => captureTab(false);
$("#fallbackFile").onclick = () => $("#videoFile").click();
function showConnectionSettings() {
  if (state.running || jobAbort) return;
  closeMenu();
  const saved = savedBridge();
  modal(
    `<div class="connection-modal"><h2>자동 연결</h2><p><a class="text-button" href="https://github.com/seungyeoning/tab-sheet-studio/tree/main/companion" target="_blank" rel="noopener">연결 도구 받기 ↗</a></p><p>연결 도구가 연 탭에 링크를 붙여넣으세요.</p><details><summary>직접 연결 코드 입력</summary><label>주소<input id="bridgeUrl" value="http://127.0.0.1:8767"/></label><label>연결 코드<input id="bridgeToken" type="password" autocomplete="off"/></label></details><button id="importVideo" class="button primary">연결 저장</button><p id="importStatus" role="status"></p></div>`,
  );
  if (saved) {
    $("#bridgeUrl").value = saved.base;
    $("#bridgeToken").value = saved.token;
  }
  $("#importVideo").onclick = async () => {
    const msg = $("#importStatus");
    try {
      const connection = {
        base: bridgeOrigin($("#bridgeUrl").value),
        token: $("#bridgeToken").value.trim(),
      };
      if (!connection.token) {
        $(".connection-modal details").open = true;
        throw Error("연결 코드를 넣어주세요.");
      }
      $("#importVideo").disabled = true;
      const res = await fetch(connection.base + "/health", {
        headers: { "X-Madi-Token": connection.token },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok || (await res.json()).service !== "madi-companion")
        throw Error("연결 코드와 도구 실행 상태를 확인해주세요.");
      if (!msg.isConnected || !$("#modal").open) return;
      rememberBridge(connection);
      $("#modal").close();
      toast("자동 연결 준비 완료");
      if (videoId($("#youtubeUrl").value)) $("#linkForm").requestSubmit();
    } catch (e) {
      msg.textContent = e.message;
      if ($("#importVideo")) $("#importVideo").disabled = false;
    }
  };
}
$("#showCompanion").onclick = showConnectionSettings;
$("#menuCompanion").onclick = showConnectionSettings;
async function connectYoutube(connection) {
  const id = videoId($("#youtubeUrl").value);
  if (!id) return;
  const headers = {
    "Content-Type": "application/json",
    "X-Madi-Token": connection.token,
  };
  const controller = new AbortController();
  lockImport(controller);
  const timer = setTimeout(() => controller.abort(), 600000);
  const progress = (message) => ($("#connectionStatus").textContent = message);
  try {
    progress("영상을 가져오는 중…");
    const response = await fetch(connection.base + "/jobs", {
      method: "POST",
      headers,
      body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${id}` }),
      signal: controller.signal,
    });
    const job = await response.json();
    if (!response.ok) throw Error(job.error || "연결 코드를 확인해주세요.");
    if (!/^[a-f0-9]{32}$/.test(job.id))
      throw Error("연결 도구의 응답이 올바르지 않습니다.");
    let result;
    while (!controller.signal.aborted) {
      await delay(1100);
      const res = await fetch(connection.base + "/jobs/" + job.id, {
        headers,
        signal: controller.signal,
      });
      if (!res.ok) throw Error("영상 상태를 확인하지 못했습니다.");
      result = await res.json();
      progress(result.message || "영상을 준비하는 중…");
      if (result.status === "error") throw Error(result.message);
      if (result.status === "ready") break;
    }
    controller.signal.throwIfAborted();
    const res = await fetch(connection.base + "/media/" + job.id, {
      headers,
      signal: controller.signal,
    });
    if (!res.ok) throw Error("영상 파일을 받지 못했습니다.");
    const blob = await res.blob();
    controller.signal.throwIfAborted();
    await loadVideo(blob, result.title || "YouTube 영상", controller.signal);
    controller.signal.throwIfAborted();
    $("#youtubePreview").replaceChildren();
  } catch (e) {
    if (jobAbort === controller) {
      cleanupSource();
      state.mode = null;
      enableSource();
      showTabOptions(
        controller.signal.aborted
          ? "가져오기 시간 초과"
          : "자동 연결 실패. 탭 공유나 영상 파일로 계속할 수 있어요.",
      );
    }
    return;
  } finally {
    clearTimeout(timer);
    unlockImport(controller);
  }
  await analyze();
}
function outputOptions() {
  return {
    title: $("#scoreTitle").value || "나의 연습 악보",
    artist: $("#scoreArtist").value,
    rows:
      $("#rowsPerPage").value === "auto" ? "auto" : +$("#rowsPerPage").value,
    style: $("#scoreStyle").value,
    subtitle: $("#scoreSubtitle").value,
    credits: $("#scoreCredits").value,
    partName: $("#partName").value,
    showSource: $("#showSource").checked,
    gap: +$("#rowGap").value,
    white: $("#whitePaper").checked,
    contrast: +$("#contrast").value / 100,
    showTime: $("#showTime").checked,
    source: state.source,
  };
}
async function outputTask(kind) {
  const btn = $("#" + kind),
    label = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = "파일을 만드는 중…";
  try {
    const options = outputOptions();
    if (kind === "pdf") {
      const score =
        options.style === "classic"
          ? await getScore(state.captures, options)
          : null;
      if (score?.skipped.length) {
        await previewScore();
        return;
      }
      await exportPDF(state.captures, options, score);
    } else await exportZIP(state.captures, options);
    toast(
      kind === "pdf"
        ? "PDF 악보를 저장했습니다."
        : "원본 캡처와 악보 이미지를 ZIP으로 저장했습니다.",
    );
  } catch (e) {
    toast("내보내기 실패: " + e.message);
  } finally {
    btn.innerHTML = label;
    btn.disabled = false;
  }
}
let pdfPreviewURL;
function updateLayoutHint() {
  const classic = $("#scoreStyle").value === "classic";
  for (const id of ["#showTime", "#whitePaper"])
    $(id).closest("label").hidden = classic;
  $("#layoutHint").textContent = classic
    ? "표준 튜닝 · 4/4 기준 · 프렛과 박자 자동 판독"
    : "캡처 모음에 제목과 시각을 함께 표시하는 기존 양식";
}
updateLayoutHint();
$("#scoreStyle").onchange = () => {
  const classic = $("#scoreStyle").value === "classic";
  updateLayoutHint();
  $("#showTime").checked = !classic;
  $("#rowsPerPage").value = classic ? "auto" : "5";
};
async function previewScore(automatic = false, interruption = "") {
  const options = outputOptions();
  const score =
    options.style === "classic"
      ? await getScore(state.captures, options)
      : null;
  const bytes = await buildPDF(state.captures, options, score);
  if (pdfPreviewURL) URL.revokeObjectURL(pdfPreviewURL);
  pdfPreviewURL = URL.createObjectURL(
    new Blob([bytes], { type: "application/pdf" }),
  );
  modal(
    '<div class="score-ready"><h2 id="previewHeading"></h2><p id="scoreDetails" hidden></p><iframe id="pdfPreviewFrame" class="pdf-preview-frame" title="악보 PDF"></iframe><div class="ready-actions"><button class="text-button" id="editResult">편집</button><a id="pdfPreviewOpen" class="text-button" target="_blank" rel="noopener">새 탭 ↗</a><button class="text-button" id="saveXML" hidden>MusicXML</button><a id="saveResult" class="button primary">PDF 다운로드</a></div></div>',
  );
  $("#previewHeading").textContent = score?.skipped.length
    ? "일부 화면 판독 실패"
    : automatic
      ? state.cancel
        ? "여기까지 저장"
        : "악보 완성"
      : "미리보기";
  if (score) {
    const info = $("#scoreDetails"),
      xml = $("#saveXML");
    const notes = [score.measures.length + "마디", "표준 튜닝", "4/4 추정"];
    if (score.review.length) notes.push("검토 " + score.review.length + "마디");
    if (score.skipped.length)
      notes.push("판독 실패 " + score.skipped.join(", ") + "번 화면");
    info.textContent = notes.join(" · ");
    if (score.review.length) {
      const toggle = document.createElement("button");
      toggle.className = "text-button";
      toggle.textContent = "번호 보기";
      const numbers = document.createElement("span");
      numbers.textContent = "  " + score.review.join(", ");
      numbers.hidden = true;
      toggle.onclick = () => {
        numbers.hidden = !numbers.hidden;
        toggle.textContent = numbers.hidden ? "번호 보기" : "접기";
      };
      info.append(" ", toggle, numbers);
    }
    info.hidden = false;
    xml.hidden = false;
    xml.onclick = () =>
      download(
        new Blob([musicXML(score.measures, options)], {
          type: "application/vnd.recordare.musicxml+xml",
        }),
        safeName(options.title) + ".musicxml",
      );
  }
  if (interruption) {
    $("#previewHeading").textContent = "재생 중단 · 일부만 캡처됨";
    const warning = document.createElement("p");
    warning.textContent = interruption;
    $("#previewHeading").after(warning);
  }
  $("#pdfPreviewFrame").src = pdfPreviewURL + "#view=FitH";
  $("#pdfPreviewOpen").href = pdfPreviewURL;
  $("#saveResult").href = pdfPreviewURL;
  $("#saveResult").download =
    safeName(options.title) +
    (automatic && state.cancel ? "_일부.pdf" : ".pdf");
  $("#editResult").onclick = () => $("#modal").close();
}
$("#modal").addEventListener("close", () => {
  if ($("#pdfPreviewFrame")) {
    $("#modalBody").replaceChildren();
    if (pdfPreviewURL) URL.revokeObjectURL(pdfPreviewURL);
    pdfPreviewURL = null;
  }
});
$("#previewPDF").onclick = async () => {
  const button = $("#previewPDF");
  button.disabled = true;
  button.textContent = "만드는 중…";
  try {
    await previewScore();
  } catch (e) {
    toast("미리보기 생성 실패: " + e.message);
  } finally {
    button.disabled = state.running || !state.captures.length;
    button.textContent = "미리보기";
  }
};
$("#pdf").onclick = () => outputTask("pdf");
$("#zip").onclick = () => outputTask("zip");
async function dataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}
$("#saveProject").onclick = async () => {
  try {
    toast("프로젝트를 저장하고 있습니다…");
    const data = {
      format: "madi-project",
      version: 1,
      source: state.source,
      options: outputOptions(),
      crop: state.crop,
      detection: {
        sensitivity: +$("#sensitivity").value,
        sampleRate: +$("#sampleRate").value,
        settle: +$("#settle").value,
        ignorePlayhead: $("#ignorePlayhead").checked,
      },
      captures: await Promise.all(
        state.captures.map(async (c) => ({
          time: c.time,
          label: c.label,
          crop: c.crop,
          width: c.width,
          height: c.height,
          manual: c.manual,
          full: await dataURL(c.full),
          raw: await dataURL(c.raw),
          clean: await dataURL(c.clean),
        })),
      ),
    };
    download(
      new Blob([JSON.stringify(data)], { type: "application/json" }),
      safeName(data.options.title) + ".madi.json",
    );
    state.projectDirty = false;
  } catch (e) {
    toast(e.message);
  }
};
$("#loadProject").onchange = async (e) => {
  try {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 500 * 1024 * 1024)
      throw Error("프로젝트가 너무 큽니다. 최대 500MB까지 불러올 수 있습니다.");
    const p = JSON.parse(await f.text());
    if (
      p.format !== "madi-project" ||
      p.version !== 1 ||
      !Array.isArray(p.captures) ||
      p.captures.length > 300
    )
      throw Error("지원하지 않는 프로젝트입니다.");
    const loaded = [];
    for (const c of p.captures) {
      for (const k of ["full", "raw", "clean"])
        if (!/^data:image\/(png|jpeg|webp);base64,/.test(c[k] || ""))
          throw Error("프로젝트 이미지 형식이 올바르지 않습니다.");
      const [full, raw, clean] = await Promise.all(
        ["full", "raw", "clean"].map((k) => fetch(c[k]).then((r) => r.blob())),
      );
      const im = await createImageBitmap(raw);
      loaded.push({
        ...c,
        time: Number(c.time) || 0,
        label: String(c.label || "").slice(0, 80),
        crop: normaliseCrop(c.crop || { x: 0, y: 0, w: 1, h: 1 }),
        id: crypto.randomUUID(),
        width: im.width,
        height: im.height,
        full,
        raw,
        clean,
        fullURL: URL.createObjectURL(full),
        rawURL: URL.createObjectURL(raw),
        cleanURL: URL.createObjectURL(clean),
      });
      im.close();
    }
    cleanupSource();
    state.mode = "images";
    state.captures.forEach(releaseCapture);
    state.deleted.forEach((a) => releaseCapture(a.c));
    state.deleted = [];
    $("#undoDelete").hidden = true;
    state.captures = loaded;
    state.source = String(p.source || "");
    $("#scoreTitle").value = p.options?.title || "";
    $("#scoreArtist").value = p.options?.artist || "";
    $("#scoreStyle").value =
      p.options?.style === "classic" ? "classic" : "studio";
    updateLayoutHint();
    $("#scoreSubtitle").value = p.options?.subtitle || "";
    $("#scoreCredits").value = p.options?.credits || "";
    $("#partName").value = p.options?.partName || "";
    $("#showSource").checked = Boolean(p.options?.showSource);
    $("#rowsPerPage").value =
      p.options?.rows === "auto" ? "auto" : clamp(+p.options?.rows || 5, 2, 7);
    $("#whitePaper").checked = p.options?.white !== false;
    $("#contrast").value = clamp((+p.options?.contrast || 1) * 100, 50, 180);
    $("#showTime").checked = p.options?.showTime !== false;
    $("#rowGap").value = [12, 24, 40].includes(+p.options?.gap)
      ? p.options.gap
      : 24;
    $("#contrastValue").textContent = $("#contrast").value + "%";
    if (p.detection) {
      $("#sensitivity").value = clamp(+p.detection.sensitivity || 6, 1, 10);
      $("#sensitivityValue").textContent = $("#sensitivity").value + " / 10";
      $("#sampleRate").value = [0.1, 0.2, 0.5].includes(+p.detection.sampleRate)
        ? p.detection.sampleRate
        : 0.2;
      $("#settle").value = [2, 3, 5].includes(+p.detection.settle)
        ? p.detection.settle
        : 3;
      $("#ignorePlayhead").checked = p.detection.ignorePlayhead !== false;
    }
    if (loaded[0]) {
      const im = await createImageBitmap(loaded[0].full);
      canvas.width = im.width;
      canvas.height = im.height;
      ctx.drawImage(im, 0, 0);
      im.close();
      state.crop = normaliseCrop(p.crop || loaded[0].crop);
      $("#stage").style.aspectRatio = canvas.width + "/" + canvas.height;
    }
    enableSource();
    state.projectDirty = false;
    renderCaptures();
    status(
      "저장한 작업을 불러왔습니다",
      "캡처를 검토하거나 바로 PDF로 내보낼 수 있습니다.",
    );
  } catch (err) {
    toast(err.message);
  }
};
$("#imageFiles").onchange = async (e) => {
  const files = [...e.target.files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  if (files.length + state.captures.length > 300)
    return toast("한 프로젝트는 최대 300장입니다.");
  try {
    for (const file of files) {
      const im = await createImageBitmap(file);
      if (im.width * im.height > 50000000) {
        im.close();
        throw Error("이미지가 너무 큽니다. 5천만 픽셀 이하를 사용해주세요.");
      }
      canvas.width = im.width;
      canvas.height = im.height;
      ctx.drawImage(im, 0, 0);
      im.close();
      state.mode = "images";
      state.crop =
        canvas.height > canvas.width * 0.32
          ? measureRegion().crop
          : { x: 0, y: 0, w: 1, h: 1 };
      const c = await makeCapture(state.captures.length, { manual: true });
      c.label = file.name.replace(/\.[^.]+$/, "");
    }
    enableSource();
    $("#stage").style.aspectRatio = `${canvas.width}/${canvas.height}`;
    renderCaptures();
    status(
      "캡처 이미지를 불러왔습니다",
      "각 이미지의 크게 보기에서 자르기 영역을 수정할 수 있습니다.",
    );
  } catch (err) {
    toast(err.message);
  }
};
function demoFrame(index) {
  canvas.width = 1280;
  canvas.height = 720;
  ctx.fillStyle = "#253a31";
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = "#14251e";
  ctx.fillRect(0, 0, 1280, 210);
  ctx.strokeStyle = "#c1cec7";
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(40, 75 + i * 19);
    ctx.lineTo(1240, 75 + i * 19);
    ctx.stroke();
  }
  ctx.fillStyle = "white";
  ctx.font = "18px Georgia";
  for (let m = 0; m < 4; m++) {
    const x = 65 + m * 295;
    ctx.fillText(String(index * 4 + m + 1), x, 55);
    ctx.font = "bold 24px Georgia";
    ctx.fillText(["G", "D", "Em", "C"][(m + index) % 4], x + 44, 30);
    ctx.font = "21px monospace";
    for (let n = 0; n < 4; n++) {
      const xx = x + 40 + n * 60,
        yy = 75 + ((n + m + index) % 5) * 19;
      ctx.fillStyle = "#14251e";
      ctx.fillRect(xx - 7, yy - 13, 24, 22);
      ctx.fillStyle = "white";
      ctx.fillText(String([0, 2, 3, 5, 7][(n + index + m) % 5]), xx, yy + 7);
    }
    ctx.strokeStyle = "#c1cec7";
    ctx.beginPath();
    ctx.moveTo(x - 23, 75);
    ctx.lineTo(x - 23, 170);
    ctx.stroke();
  }
  ctx.fillStyle = "#91ab9d";
  ctx.font = "22px sans-serif";
  ctx.fillText("MADI · ORIGINAL PRACTICE DEMO", 50, 660);
  ctx.strokeStyle = "#42614f";
  ctx.lineWidth = 3;
  for (let j = 0; j < 6; j++) {
    ctx.beginPath();
    ctx.moveTo(400, 300 + j * 20);
    ctx.lineTo(1150, 500 + j * 15);
    ctx.stroke();
  }
}
$("#demo").onclick = async () => {
  if (state.running) return;
  if (
    state.captures.length &&
    !confirm("현재 캡처를 비우고 샘플 프로젝트를 열까요?")
  )
    return;
  cleanupSource();
  state.captures.forEach(releaseCapture);
  state.captures = [];
  state.mode = "images";
  state.crop = { x: 0, y: 0, w: 1, h: 210 / 720 };
  state.source = "마디에서 만든 연습용 데모";
  $("#scoreTitle").value = "한 마디씩, 차곡차곡";
  $("#scoreArtist").value = "MADI · 연습용 예제";
  for (let i = 0; i < 4; i++) {
    demoFrame(i);
    await makeCapture(i * 5);
    state.captures.at(-1).label = `${i * 4 + 1}-${i * 4 + 4}마디`;
  }
  demoFrame(0);
  $("#stage").style.aspectRatio = "16/9";
  enableSource();
  renderCaptures();
  $("#videoMeta").textContent = "직접 제작한 샘플 · 4개 악보";
  status("샘플 프로젝트를 열었습니다", "캡처를 확인하고 PDF로 저장하세요.");
  $("#workspace").scrollIntoView({ behavior: "smooth" });
};
function resetProject() {
  if (state.running) return false;
  clearTimeout(linkTimer);
  if (
    state.captures.length &&
    !confirm("현재 작업을 비울까요? 필요한 작업은 먼저 저장해주세요.")
  )
    return false;
  if (jobAbort) {
    jobAbort.abort();
    unlockImport(jobAbort);
  }
  $("#linkForm").classList.remove("busy");
  $("#openYoutube").disabled = false;
  $("#youtubeUrl").disabled = false;
  cleanupSource();
  state.captures.forEach(releaseCapture);
  state.deleted.forEach((a) => releaseCapture(a.c));
  state.captures = [];
  state.deleted = [];
  state.mode = null;
  state.samples = 0;
  state.source = "";
  state.projectDirty = false;
  $("#scoreTitle").value = "";
  $("#scoreArtist").value = "";
  $("#scoreSubtitle").value = "";
  $("#scoreCredits").value = "";
  $("#partName").value = "";
  $("#scoreStyle").value = "classic";
  updateLayoutHint();
  $("#rowsPerPage").value = "auto";
  $("#showTime").checked = false;
  $("#showSource").checked = false;
  $("#youtubePreview").hidden = true;
  $("#youtubePreview").replaceChildren();
  $("#connectionStatus").classList.remove("pending");
  $("#connectionStatus").textContent = "";
  $("#connectionActions").hidden = true;
  $("#youtubeUrl").value = "";
  $("#youtubeUrl").oninput();
  $("#videoFile").value = "";
  $("#workspace").hidden = true;
  $(".source-panel").style.display = "";
  document.body.classList.remove("working", "has-source");
  $("#scoreOptions").open = false;
  $("#detectionSettings").open = false;
  $("#undoDelete").hidden = true;
  $("#progressFill").style.width = "0%";
  canvas.width = 1280;
  canvas.height = 720;
  $("#stage").style.aspectRatio = "16/9";
  drawPlaceholder();
  enableSource();
  renderCaptures();
  status("영역을 확인해주세요", "");
  $("#youtubeUrl").focus();
  return true;
}
$("#reset").onclick = resetProject;
$("#aboutAlgorithm").onclick = () => {
  closeMenu();
  modal(
    `<h2>영상 → 캡처 → 악보</h2><p>6줄 TAB를 읽어 오선보와 TAB로 옮깁니다.</p><a href="https://github.com/seungyeoning/tab-sheet-studio/blob/main/docs/ALGORITHM.md" target="_blank" rel="noopener" class="text-button">자세한 작동 방식 ↗</a>`,
  );
};
window.addEventListener("beforeunload", (e) => {
  if (state.running || state.projectDirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});
