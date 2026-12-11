import "./style.css";
import {
  ChangeDetector,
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
$("#app").innerHTML = `
<header class="header"><a class="brand" href="#"><span class="brand-symbol">${icon("music")}</span><strong>마디<span>TAB SHEET STUDIO</span></strong></a><nav><a href="#workspace">작업실</a><a href="#guide">사용 방법</a><button class="text-button" id="aboutAlgorithm">알고리즘</button><a class="github-link" href="https://github.com/seungyeoning/tab-sheet-studio" target="_blank" rel="noopener">GitHub ↗</a></nav></header>
<main><section class="hero"><div><span class="eyebrow"><i></i> 영상에서 연습까지, 한 흐름으로</span><h1>영상의 한 줄을,<br>나만의 <em>악보</em>로.</h1><p>바뀌는 타브를 놓치지 않고 모아보세요.<br>캡처를 다듬고, 차곡차곡 이어 한 권의 연습 악보로.</p><div class="hero-actions"><a class="button primary" href="#workspace">악보 만들기 ${icon("arrow")}</a><button class="button ghost" id="demo">샘플로 둘러보기</button></div><small class="privacy">영상 파일과 캡처는 이 브라우저 안에서 처리됩니다.</small></div><div class="hero-sheet" aria-hidden="true"><div class="sheet-top"><span>MY PRACTICE SHEET</span><span>01 / 04</span></div><h2>한 마디씩, 차곡차곡.</h2><div class="example-staff"></div><div class="example-staff second"></div><div class="sheet-bottom"><span><b>01</b> 영상</span><i>→</i><span><b>02</b> 캡처</span><i>→</i><span><b>03</b> 악보</span></div><span class="sheet-stamp">READY TO PLAY ${icon("check")}</span></div></section>
<section id="workspace" class="workspace"><div class="section-heading"><div><span class="eyebrow">YOUR WORKSPACE</span><h2>한 곡을 완성하는 작업실</h2></div><button id="reset" class="text-button muted">새 프로젝트</button></div><div class="stepper"><span class="active"><b>1</b> 영상 가져오기</span><i></i><span id="step2"><b>2</b> 영역 · 변경 감지</span><i></i><span id="step3"><b>3</b> 검토 · 악보 만들기</span></div>
<div class="workspace-grid"><div class="main-column"><section class="panel source-panel"><div class="tabs" role="tablist"><button class="selected" data-tab="youtube" role="tab" aria-selected="true">${icon("link")} 유튜브 링크</button><button data-tab="file" role="tab" aria-selected="false">${icon("upload")} 영상 파일</button><button data-tab="images" role="tab" aria-selected="false">${icon("file")} 기존 캡처</button></div><div id="source-youtube" class="source-body"><label for="youtubeUrl">연습할 영상의 링크</label><div class="input-action"><input id="youtubeUrl" type="url" placeholder="https://www.youtube.com/watch?v=…"/><button class="button dark" id="openYoutube">영상 확인 ${icon("arrow")}</button></div><p class="hint">링크를 확인한 뒤 <b>유튜브 탭 캡처</b>로 연결하세요. 연결 도구가 있다면 링크를 자동으로 가져올 수 있습니다.</p><div class="source-actions"><button class="button small" id="shareTab">${icon("play")} 유튜브 탭 캡처</button><button class="text-button" id="showCompanion">링크 자동 가져오기 ↗</button></div><div id="youtubePreview" hidden></div></div><div id="source-file" class="source-body" hidden><label class="dropzone" id="dropzone"><input type="file" id="videoFile" accept="video/*" hidden/>${icon("upload")}<strong>영상 파일을 놓거나 선택하세요</strong><span>MP4 · WebM · 브라우저에서 재생 가능한 영상</span></label><p class="hint">파일을 업로드하지 않습니다. 브라우저가 영상을 순서대로 살펴봅니다.</p></div><div id="source-images" class="source-body" hidden><label class="dropzone"><input type="file" id="imageFiles" accept="image/png,image/jpeg,image/webp" multiple hidden/>${icon("file")}<strong>이미 캡처한 이미지 가져오기</strong><span>파일명 순서로 정렬합니다. 아래에서 순서를 바꿀 수 있어요.</span></label></div></section>
<section class="panel video-panel"><div class="panel-heading"><h3>${icon("crop")} 악보 영역</h3><span id="videoMeta" class="meta">영상을 연결해주세요</span></div><div class="stage" id="stage"><canvas id="preview" width="1280" height="720"></canvas><div id="cropBox" class="crop-box" hidden><span>악보만 포함하도록 드래그</span><i></i></div><div class="stage-empty" id="stageEmpty">${icon("music")}<strong>악보가 있는 영역을 선택하세요</strong><span>위쪽이든 아래쪽이든, 한 줄 전체가 들어가게.</span></div></div><div class="scrubber"><button id="previewPlay" class="icon-button" title="재생 / 일시정지" disabled>${icon("play")}</button><input id="seek" type="range" min="0" max="1" value="0" step="0.05" aria-label="영상 위치" disabled/><span id="currentTime">00:00.000</span></div><div class="crop-toolbar"><div class="segmented"><button data-crop="top">위쪽</button><button data-crop="bottom">아래쪽</button><button data-crop="all">전체</button></div><button id="autoCrop" class="text-button">${icon("spark")} 자동 영역 찾기</button><button id="captureNow" class="text-button" disabled>+ 현재 화면 추가</button></div><div class="crop-values">${["x", "y", "w", "h"].map((v, i) => `<label>${["왼쪽", "위쪽", "너비", "높이"][i]} <input id="crop-${v}" type="number" min="0" max="100" step="0.1" value="${[0, 0, 100, 29][i]}"/> %</label>`).join("")}</div></section>
<section class="panel progress-panel"><div class="progress-header"><div><strong id="statusTitle">영상을 연결하면 준비 완료</strong><p id="statusText" role="status" aria-live="polite">악보 영역을 선택한 뒤 자동 감지를 시작하세요.</p></div><button id="analyze" class="button primary" disabled>${icon("spark")} 자동 캡처 시작</button><button id="stop" class="button" hidden>중지</button></div><div class="progress-track"><i id="progressFill"></i></div><div class="progress-meta"><span id="sampleCount">0개 프레임 확인</span><span id="changeScore">변화량 0.00%</span><span id="countSummary">0장 캡처</span></div></section>
</div><aside class="sidebar"><section class="panel settings-panel"><div class="panel-heading"><h3>${icon("settings")} 감지 조절</h3><button id="resetDetection" class="text-button muted">기본값</button></div><label class="control-label">변경 민감도 <output id="sensitivityValue">균형</output></label><input id="sensitivity" type="range" min="1" max="10" value="6"/><div class="range-caption"><span>큰 변화만</span><span>작은 변화도</span></div><label class="control-label" for="sampleRate">검사 간격 <select id="sampleRate"><option value="0.1">0.1초 · 정밀</option><option value="0.2" selected>0.2초 · 기본</option><option value="0.5">0.5초 · 빠르게</option></select></label><label class="control-label" for="settle">전환 대기 <select id="settle"><option value="2">2회 안정</option><option value="3" selected>3회 안정</option><option value="5">5회 안정</option></select></label><label class="check-row"><input id="ignorePlayhead" type="checkbox" checked/><span>움직이는 재생선 무시</span></label><p class="hint">검사 간격보다 짧은 악보는 놓칠 수 있습니다. 빠른 곡은 정밀 검사를 선택하세요.</p><div class="algorithm-note"><i></i><span>빈 화면 제외 → 숫자 변화 감지 → 전환 완료 확인 → 한 장 저장</span></div></section>
<section class="panel export-panel"><div class="panel-heading"><h3>${icon("file")} 악보 편집</h3><span class="pill">A4</span></div><label>출력 양식<select id="scoreStyle"><option value="classic" selected>클래식 악보 · 샘플 기준</option><option value="studio">캡처 모음 · 기존 양식</option></select></label><p class="hint layout-hint" id="layoutHint">명조 제목, 오른쪽 크레딧, 실제 악보 높이에 맞춘 배치</p><label>악보 제목<input id="scoreTitle" placeholder="나의 연습 악보" maxlength="80"/></label><label>부제 / 앨범·튜닝 정보<input id="scoreSubtitle" placeholder="앨범, 튜닝, 카포 등 (선택)" maxlength="120"/></label><label>아티스트 / 연주<input id="scoreArtist" placeholder="아티스트 이름" maxlength="100"/></label><label>작사·작곡·편곡 정보<textarea id="scoreCredits" placeholder="작곡 · 이름&#10;편곡 · 이름" rows="2" maxlength="240"></textarea></label><label>파트명<input id="partName" placeholder="Gt. 1 (선택)" maxlength="20"/></label><div class="two-controls"><label>페이지당 최대 단<select id="rowsPerPage"><option value="auto" selected>자동 맞춤</option><option>2</option><option>3</option><option>4</option><option>5</option><option>6</option><option>7</option></select></label><label>줄 사이 여백<select id="rowGap"><option value="12">좁게</option><option value="24" selected>보통</option><option value="40">넓게</option></select></label></div><label class="check-row"><input id="whitePaper" type="checkbox" checked/><span>흰 배경 · 검은 악보</span></label><label class="control-label">선명도 <output id="contrastValue">100%</output></label><input id="contrast" type="range" min="50" max="180" value="100"/><label class="check-row"><input id="showTime" type="checkbox"/><span>캡처 시각 표시</span></label><label class="check-row"><input id="showSource" type="checkbox"/><span>하단에 영상 출처 표시</span></label><button class="button full" id="previewPDF" disabled>악보 모양 미리보기</button><button class="button primary full" id="pdf" disabled>${icon("download")} PDF 악보 다운로드</button><button class="button full" id="zip" disabled>캡처 원본 + 악보 ZIP</button><div class="project-actions"><button id="saveProject" class="text-button" disabled>작업 저장</button><label class="text-button" tabindex="0">작업 불러오기<input id="loadProject" type="file" accept=".json" hidden/></label></div><p class="hint">프렛·코드·리듬은 영상의 표기를 그대로 보존합니다. 음표를 새로 채보하는 기능은 아닙니다.</p></section></aside></div>
<section class="captures-section"><div class="section-heading"><div><h2>모아둔 악보 <span id="captureBadge">0</span></h2><p>겹친 화면은 빼고, 빠진 화면은 추가하세요. 반복 연주는 순서대로 남겨둡니다.</p></div><button class="text-button" id="undoDelete" hidden>삭제 되돌리기</button></div><div id="captureList" class="capture-list"><div class="empty-captures"><span>01 — 02 — 03</span><p>캡처한 악보가 여기에 차곡차곡 쌓입니다.</p></div></div></section></section>
<section id="guide" class="guide"><span class="eyebrow">A LITTLE GUIDE</span><h2>좋은 악보를 만드는 세 가지.</h2><div class="guide-grid"><article><b>01</b><h3>한 줄을 온전히 담기</h3><p>마디 번호, 코드와 주법 기호까지 포함하세요. 연주자 화면은 영역 밖으로 빼면 감지가 정확해집니다.</p></article><article><b>02</b><h3>겹치는 순간은 기다리기</h3><p>페이지 전환 효과가 길면 전환 대기를 늘리세요. 재생선만 움직이는 장면은 자동으로 걸러냅니다.</p></article><article><b>03</b><h3>마지막은 직접 확인하기</h3><p>반복 구간과 첫·마지막 마디를 확인하세요. 캡처는 원래 순서를 유지하며 손으로 고칠 수 있습니다.</p></article></div></section></main><footer><a class="brand" href="#"><span class="brand-symbol">${icon("music")}</span><strong>마디</strong></a><p>한 곡을, 나의 속도로.</p><span>개인 연습 · 브라우저 안에서 처리</span></footer>
<dialog id="modal"><button id="closeModal" class="modal-close icon-button" aria-label="닫기">${icon("close")}</button><div id="modalBody"></div></dialog><div id="toast" role="status" aria-live="polite"></div>`;
const state = {
  video: document.createElement("video"),
  mode: null,
  blobURL: null,
  stream: null,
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
  jobAbort?.abort();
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
  if (!state.video.paused || state.mode === "live")
    raf = requestAnimationFrame(animate);
}
function enableSource() {
  const yes = Boolean(state.mode);
  $("#stageEmpty").hidden = yes;
  $("#cropBox").hidden = !yes;
  $("#analyze").disabled = !yes || state.mode === "images";
  $("#captureNow").disabled = !yes;
  $("#previewPlay").disabled = !yes || state.mode === "images";
  $("#seek").disabled = !yes || state.mode !== "file";
  $("#step2").classList.toggle("active", yes);
  updateCrop();
}
function cleanupSource() {
  state.video.pause();
  cancelAnimationFrame(raf);
  state.stream?.getTracks().forEach((t) => t.stop());
  state.stream = null;
  state.video.srcObject = null;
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
async function loadVideo(file, title) {
  if (state.running) return toast("현재 작업을 먼저 중지해주세요.");
  cleanupSource();
  state.mode = "file";
  state.source = title || file.name || "영상 파일";
  state.blobURL = URL.createObjectURL(file);
  const ready = once(state.video, "loadeddata");
  state.video.src = state.blobURL;
  await ready;
  if (!Number.isFinite(state.video.duration) || state.video.duration <= 0)
    throw new Error("길이를 확인할 수 없는 영상입니다.");
  $("#seek").max = state.video.duration;
  await seekTo(Math.min(2, state.video.duration * 0.15));
  drawVideo();
  enableSource();
  $("#videoMeta").textContent =
    `${state.video.videoWidth} × ${state.video.videoHeight} · ${timecode(state.video.duration)}`;
  if (!$("#scoreTitle").value)
    $("#scoreTitle").value = state.source.replace(/\.[^.]+$/, "");
  status("영상이 준비됐습니다", "악보 영역을 잡고 자동 캡처를 시작하세요.");
}
async function handleVideo(file) {
  if (!file) return;
  try {
    await loadVideo(file);
  } catch (e) {
    toast(e.message);
    status("영상을 열지 못했습니다", e.message);
  }
}
$("#videoFile").onchange = (e) => handleVideo(e.target.files[0]);
$("#dropzone").ondragover = (e) => {
  e.preventDefault();
  e.currentTarget.classList.add("dragging");
};
$("#dropzone").ondragleave = (e) =>
  e.currentTarget.classList.remove("dragging");
$("#dropzone").ondrop = (e) => {
  e.preventDefault();
  e.currentTarget.classList.remove("dragging");
  handleVideo(e.dataTransfer.files[0]);
};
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
$("#autoCrop").onclick = () => {
  if (!state.mode || state.running)
    return toast("먼저 영상이나 샘플을 연결해주세요.");
  const w = 640,
    h = Math.round((canvas.height * w) / canvas.width);
  scratch.width = w;
  scratch.height = h;
  sctx.drawImage(canvas, 0, 0, w, h);
  const d = sctx.getImageData(0, 0, w, h).data;
  const scores = [];
  for (let y = 2; y < h - 2; y++) {
    let edges = 0;
    for (let x = 4; x < w - 4; x++) {
      const i = (y * w + x) * 4,
        above = ((y - 2) * w + x) * 4,
        below = ((y + 2) * w + x) * 4;
      const g = (d[i] + d[i + 1] + d[i + 2]) / 3,
        a = (d[above] + d[above + 1] + d[above + 2]) / 3,
        b = (d[below] + d[below + 1] + d[below + 2]) / 3;
      if (Math.abs(g - (a + b) / 2) > 16) edges++;
    }
    scores.push({ y, score: edges / w });
  }
  let best = { score: 0, y: h * 0.15 };
  const band = Math.max(35, Math.round(h * 0.26));
  for (let y = 0; y < h - band; y++) {
    const score = scores
      .filter((v) => v.y >= y && v.y < y + band)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .reduce((s, v) => s + v.score, 0);
    if (score > best.score) best = { score, y };
  }
  state.crop = {
    x: 0,
    y: Math.max(0, (best.y - h * 0.045) / h),
    w: 1,
    h: Math.min(1, (band + h * 0.13) / h),
  };
  updateCrop();
  toast("자동 제안 영역입니다. 코드와 주법 기호까지 들어가는지 확인해주세요.");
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
  renderCaptures();
  return item;
}
function updateStats() {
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
  $("#step3").classList.toggle("active", n > 0);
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
  if (!on && state.mode === "file") $("#seek").value = state.video.currentTime;
  $("#analyze").hidden = on;
  $("#stop").hidden = !on;
  $("#captureNow").disabled = on || !state.mode;
  $("#seek").disabled = on || state.mode !== "file";
  $$(
    ".crop-values input, [data-crop], #autoCrop, #previewPlay, #reset, #demo, #sensitivity, #sampleRate, #settle, #ignorePlayhead, #videoFile, #imageFiles, #loadProject, #openYoutube, #shareTab, #showCompanion",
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
  state.video.pause();
  const detector = new ChangeDetector(detectorOptions()),
    step = +$("#sampleRate").value;
  const events = [];
  try {
    status(
      "악보가 바뀌는 순간을 찾고 있어요",
      "전환이 끝나 숫자가 안정된 화면만 저장합니다.",
    );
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
        status(
          "재생선을 정리하고 있어요",
          "같은 악보의 여러 프레임을 대조합니다.",
        );
        for (let i = 0; i < events.length && !state.cancel; i++) {
          $("#statusText").textContent =
            `같은 악보의 여러 프레임을 대조합니다. ${i + 1} / ${events.length}`;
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
      animate();
      const start = performance.now();
      while (!state.cancel && state.stream?.active) {
        drawVideo();
        const t = (performance.now() - start) / 1000,
          r = detector.push(getFingerprint(), t);
        state.samples++;
        state.score = r.score;
        if (r.capture) await makeCapture(t);
        updateStats();
        $("#progressFill").style.width = "100%";
        await delay(step * 1000);
      }
    } else
      throw new Error(
        "자동 감지는 영상 파일 또는 공유한 유튜브 탭에서 시작할 수 있습니다.",
      );
    if (!state.cancel) $("#progressFill").style.width = "100%";
    status(
      state.cancel
        ? "분석을 중지했습니다"
        : `${state.captures.length}개의 악보 화면을 모았습니다`,
      state.cancel
        ? "지금까지 모은 캡처는 그대로 남아 있습니다."
        : "첫·마지막 마디와 반복 구간을 검토한 뒤 악보를 다운로드하세요.",
    );
  } catch (e) {
    status("분석이 중단됐습니다", e.message);
    toast(e.message);
  } finally {
    state.video.pause();
    state.video.playbackRate = 1;
    busy(false);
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
  $("#sampleRate").value = ".2";
  $("#sampleRate").value = "0.2";
  $("#settle").value = 3;
  $("#ignorePlayhead").checked = true;
};
$("#contrast").oninput = (e) =>
  ($("#contrastValue").textContent = `${e.target.value}%`);
$("#contrast").onchange = () => renderCaptures();
$("#whitePaper").onchange = () => renderCaptures();
$("#openYoutube").onclick = () => {
  const id = videoId($("#youtubeUrl").value);
  if (!id) return toast("올바른 유튜브 영상 링크를 넣어주세요.");
  state.source = `https://www.youtube.com/watch?v=${id}`;
  const p = $("#youtubePreview");
  p.hidden = false;
  p.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}" title="YouTube 영상 미리보기" allow="fullscreen; encrypted-media" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe><a class="text-button" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${id}">유튜브를 새 탭에서 열기 ↗</a><p class="hint">이 미리보기 자체는 분석할 수 없습니다. 새 탭을 열고 ‘유튜브 탭 캡처’로 공유해주세요.</p>`;
};
$("#shareTab").onclick = async () => {
  if (!navigator.mediaDevices?.getDisplayMedia)
    return toast(
      "탭 캡처는 데스크톱 Chrome 또는 Edge에서 사용해주세요. 영상 파일 분석은 계속 사용할 수 있습니다.",
    );
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 10, displaySurface: "browser" },
      audio: false,
      preferCurrentTab: false,
      selfBrowserSurface: "exclude",
    });
    cleanupSource();
    state.stream = stream;
    state.mode = "live";
    state.video.srcObject = stream;
    await state.video.play();
    drawVideo();
    animate();
    enableSource();
    $("#videoMeta").textContent = "탭 캡처 · 실시간";
    status(
      "유튜브 탭이 연결됐습니다",
      "악보 영역 선택 → 자동 캡처 시작 → 유튜브 영상을 처음부터 재생하세요. 시간은 캡처 시작 기준입니다.",
    );
    stream.getVideoTracks()[0].onended = () => {
      state.cancel = true;
      status(
        "화면 공유가 종료됐습니다",
        "모아둔 캡처를 검토하고 내보낼 수 있습니다.",
      );
    };
  } catch (e) {
    toast(
      e.name === "NotAllowedError" ? "화면 공유를 취소했습니다." : e.message,
    );
  }
};
$("#showCompanion").onclick = () => {
  if (state.running) return;
  modal(
    `<span class="eyebrow">YOUTUBE AUTO IMPORT</span><h2>링크를 자동으로 가져오기</h2><p>내 컴퓨터에서 연결 도구를 한 번 실행하면, 링크의 영상을 작업실로 바로 가져올 수 있습니다. 별도 서버에 영상을 올리지 않습니다.</p><ol><li><a href="https://github.com/seungyeoning/tab-sheet-studio/tree/main/companion" target="_blank" rel="noopener">연결 도구 설치 안내 ↗</a>를 따라 실행하세요.</li><li>터미널에 표시된 연결 코드를 아래에 넣으세요.</li><li>유튜브 링크를 입력하고 가져오기를 누르세요.</li></ol><label>유튜브 링크<input id="importUrl" type="url" placeholder="https://youtu.be/…"/></label><label>연결 도구 주소<input id="bridgeUrl" value="http://127.0.0.1:8767"/></label><label>연결 코드<input id="bridgeToken" type="password" autocomplete="off" placeholder="터미널에 표시되는 코드"/></label><button id="importVideo" class="button primary">영상 가져오기</button><p id="importStatus" role="status"></p>`,
  );
  $("#importUrl").value = $("#youtubeUrl").value;
  $("#importVideo").onclick = importYoutube;
};
async function importYoutube() {
  const id = videoId($("#importUrl").value);
  if (!id) return toast("유튜브 링크를 확인해주세요.");
  let base;
  try {
    const u = new URL($("#bridgeUrl").value);
    if (
      !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
      u.protocol !== "http:"
    )
      throw Error();
    base = u.origin;
  } catch {
    return toast(
      "연결 도구는 http://127.0.0.1:8767 같은 로컬 주소를 사용합니다.",
    );
  }
  const token = $("#bridgeToken").value.trim();
  if (!token) return toast("연결 코드를 넣어주세요.");
  $("#importVideo").disabled = true;
  const headers = { "Content-Type": "application/json", "X-Madi-Token": token };
  jobAbort = new AbortController();
  const msg = $("#importStatus");
  try {
    msg.textContent = "연결 도구에 요청하고 있습니다…";
    const response = await fetch(base + "/jobs", {
      method: "POST",
      headers,
      body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${id}` }),
      signal: jobAbort.signal,
    });
    const job = await response.json();
    if (!response.ok)
      throw new Error(job.error || "연결 코드 또는 요청을 확인해주세요.");
    let result;
    const deadline = Date.now() + 600000;
    while (Date.now() < deadline) {
      await delay(1200);
      const res = await fetch(base + "/jobs/" + job.id, {
        headers,
        signal: jobAbort.signal,
      });
      if (!res.ok) throw Error("영상 상태를 확인하지 못했습니다.");
      result = await res.json();
      msg.textContent = result.message || "영상을 준비하고 있습니다…";
      if (result.status === "error") throw new Error(result.message);
      if (result.status === "ready") break;
    }
    if (result?.status !== "ready")
      throw new Error(
        "가져오기 제한 시간을 넘었습니다. 영상 파일로 연결해보세요.",
      );
    msg.textContent = "준비된 영상을 브라우저로 가져오고 있습니다…";
    const res = await fetch(base + "/media/" + job.id, {
      headers,
      signal: jobAbort.signal,
    });
    if (!res.ok) throw Error("영상 파일을 받지 못했습니다.");
    const blob = await res.blob();
    await loadVideo(blob, result.title || "YouTube 영상");
    state.source = `https://www.youtube.com/watch?v=${id}`;
    $("#modal").close();
    toast("유튜브 영상을 가져왔습니다. 악보 영역을 확인해주세요.");
  } catch (e) {
    if (msg.isConnected)
      msg.textContent = `연결 실패: ${e.message}. 도구 실행 상태와 브라우저의 로컬 네트워크 접근 허용을 확인해주세요.`;
  } finally {
    if ($("#importVideo")) $("#importVideo").disabled = false;
    jobAbort = null;
  }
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
    if (kind === "pdf") await exportPDF(state.captures, options);
    else await exportZIP(state.captures, options);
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
  $("#layoutHint").textContent = classic
    ? "명조 제목, 오른쪽 크레딧, 실제 악보 높이에 맞춘 배치"
    : "캡처 모음에 제목과 시각을 함께 표시하는 기존 양식";
}
$("#scoreStyle").onchange = () => {
  const classic = $("#scoreStyle").value === "classic";
  updateLayoutHint();
  $("#showTime").checked = !classic;
  $("#rowsPerPage").value = classic ? "auto" : "5";
};
$("#previewPDF").onclick = async () => {
  const button = $("#previewPDF");
  button.disabled = true;
  button.textContent = "미리보기를 만드는 중…";
  try {
    const bytes = await buildPDF(state.captures, outputOptions());
    if (pdfPreviewURL) URL.revokeObjectURL(pdfPreviewURL);
    pdfPreviewURL = URL.createObjectURL(
      new Blob([bytes], { type: "application/pdf" }),
    );
    modal(
      '<span class="eyebrow">SCORE PREVIEW</span><h2>악보 모양 미리보기</h2><iframe id="pdfPreviewFrame" class="pdf-preview-frame" title="생성한 악보 PDF 미리보기"></iframe><p class="hint">브라우저에 PDF가 표시되지 않으면 새 탭에서 열어주세요.</p><a id="pdfPreviewOpen" class="button" target="_blank" rel="noopener">새 탭에서 보기 ↗</a>',
    );
    $("#pdfPreviewFrame").src = pdfPreviewURL;
    $("#pdfPreviewOpen").href = pdfPreviewURL;
  } catch (e) {
    toast("미리보기 생성 실패: " + e.message);
  } finally {
    button.disabled = !state.captures.length;
    button.textContent = "악보 모양 미리보기";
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
      state.crop = { x: 0, y: 0, w: 1, h: 1 };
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
  status(
    "샘플 프로젝트를 열었습니다",
    "캡처 편집과 PDF·ZIP 다운로드를 바로 시험해보세요.",
  );
  $("#workspace").scrollIntoView({ behavior: "smooth" });
};
$("#reset").onclick = () => {
  if (state.running) return;
  if (
    state.captures.length &&
    !confirm("현재 작업을 비울까요? 필요한 작업은 먼저 저장해주세요.")
  )
    return;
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
  $("#undoDelete").hidden = true;
  $("#progressFill").style.width = "0%";
  canvas.width = 1280;
  canvas.height = 720;
  $("#stage").style.aspectRatio = "16/9";
  drawPlaceholder();
  enableSource();
  renderCaptures();
  status(
    "새 프로젝트를 시작합니다",
    "영상 링크, 파일 또는 기존 캡처를 가져오세요.",
  );
};
$("#aboutAlgorithm").onclick = () =>
  modal(
    `<span class="eyebrow">HOW MADI WORKS</span><h2>변화는 찾고, 흔들림은 거르고.</h2><ol class="algorithm-list"><li><strong>악보 영역만 살펴보기</strong><p>지정한 영역을 작은 흑백 지문으로 만듭니다. 연주자의 움직임은 비교에서 제외합니다.</p></li><li><strong>재생선과 밝기 변화 걸러내기</strong><p>가장 많이 변한 좁은 세로 영역을 제외하고 숫자·리듬의 변화를 비교합니다. 배경 대비를 이용해 어두워지는 전환도 구분합니다.</p></li><li><strong>전환이 끝난 뒤 저장</strong><p>연속된 프레임이 안정될 때 한 장을 저장합니다. 같은 화면은 건너뛰고, 나중에 다시 나온 반복 구간은 남깁니다.</p></li><li><strong>원본과 편집본 따로 보존</strong><p>전체 화면 원본은 유지합니다. 파일 분석에서는 같은 악보의 세 프레임으로 재생선을 줄이고, 악보 영역을 흰 종이로 정리합니다.</p></li></ol><p class="hint">시각적 변화 감지 방식입니다. 숫자를 OCR로 읽거나 음표를 새로 채보하지 않습니다. 매우 작은 변화와 빠른 페이지는 검토가 필요합니다.</p><a href="https://github.com/seungyeoning/tab-sheet-studio/blob/main/docs/ALGORITHM.md" target="_blank" rel="noopener" class="button">알고리즘 문서 ↗</a>`,
  );
window.addEventListener("beforeunload", (e) => {
  if (state.running || state.projectDirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});
