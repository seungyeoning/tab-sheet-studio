const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(process.env.MADI_URL || "http://127.0.0.1:5173/", {
    waitUntil: "networkidle",
  });
  assert.equal(await page.locator("#scoreStyle").inputValue(), "classic");
  assert.equal(await page.locator("#rowsPerPage").inputValue(), "auto");
  assert.equal(await page.locator("#showTime").isChecked(), false);
  await page.locator("#menuToggle").click();
  await page.locator("#demo").click();
  await page.locator(".capture-card").nth(3).waitFor();
  await page.locator("#scoreOptions").evaluate((el) => (el.open = true));
  await page.locator("#scoreTitle").fill("연습곡");
  await page.locator("#scoreSubtitle").fill("표준 튜닝 · 기타 연습");
  await page.locator("#scoreArtist").fill("Guitar");
  await page.locator("#scoreCredits").fill("작곡 · 연습용 예제\n편곡 · 마디");
  await page.locator("#partName").fill("Gt. 1");
  await page.locator("#previewPDF").click();
  await page.locator("#pdfPreviewFrame").waitFor();
  assert.equal(await page.locator("#saveXML").isVisible(), true);
  const preview = await page.locator("#pdfPreviewFrame").getAttribute("src");
  assert.ok(preview.startsWith("blob:"));
  const previewBytes = await page.evaluate(
    async (url) => (await (await fetch(url)).arrayBuffer()).byteLength,
    preview,
  );
  assert.ok(previewBytes > 10000);
  await page.screenshot({ path: "qa/classic-preview.png", fullPage: true });
  await page.locator("#closeModal").click();
  async function download(selector, file) {
    const wait = page.waitForEvent("download");
    await page.locator(selector).click();
    const item = await wait;
    await item.saveAs(file);
  }
  await download("#pdf", "qa/classic-demo.pdf");
  await download("#saveProject", "qa/classic.madi.json");
  const project = JSON.parse(fs.readFileSync("qa/classic.madi.json"));
  await page.locator("#reset").click();
  await page.locator("#loadProject").setInputFiles("qa/classic.madi.json");
  await page.locator(".capture-card").nth(3).waitFor();
  await page.locator("#scoreOptions").evaluate((el) => (el.open = true));
  assert.equal(await page.locator("#scoreStyle").inputValue(), "classic");
  assert.equal(await page.locator("#rowsPerPage").inputValue(), "auto");
  assert.equal(
    await page.locator("#scoreSubtitle").inputValue(),
    project.options.subtitle,
  );
  assert.equal(
    await page.locator("#scoreCredits").inputValue(),
    project.options.credits,
  );
  assert.equal(await page.locator("#partName").inputValue(), "Gt. 1");
  assert.equal(await page.locator("#showTime").isChecked(), false);
  const legacy = structuredClone(project);
  for (const key of ["style", "subtitle", "credits", "partName", "showSource"])
    delete legacy.options[key];
  legacy.options.rows = 5;
  legacy.options.showTime = true;
  await page.locator("#loadProject").setInputFiles({
    name: "legacy.madi.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(legacy)),
  });
  await page.waitForFunction(
    () => document.querySelector("#scoreStyle").value === "studio",
  );
  assert.ok((await page.locator("#layoutHint").textContent()).includes("기존"));
  await page.locator("#rowsPerPage").selectOption("auto");
  await download("#pdf", "qa/legacy-auto.pdf");
  await page.locator("#scoreStyle").selectOption("classic");
  await page
    .locator("#scoreTitle")
    .fill(
      "아주 긴 제목으로 두 줄 제목의 여백과 악보 시작 위치를 확인하는 연습곡",
    );
  await page
    .locator("#scoreCredits")
    .fill("작사 · 연습용\n작곡 · 연습용\n편곡 · 연습용\n기타 · 연습용");
  await download("#pdf", "qa/classic-long-title.pdf");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#scoreStyle").scrollIntoViewIfNeeded();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.screenshot({ path: "qa/classic-mobile.png", fullPage: true });
  let realCaptures = 0;
  if (process.env.MADI_PANEL_DIR) {
    // Isolate the larger fixture from Chrome's repeated-download permission state.
    const importedContext = await browser.newContext({ acceptDownloads: true });
    const imported = await importedContext.newPage();
    imported.setDefaultTimeout(60000);
    imported.on("pageerror", (e) => errors.push(e.message));
    await imported.goto(process.env.MADI_URL || "http://127.0.0.1:5173/");
    await imported.locator("#menuToggle").click();
    await imported.locator('[data-open="images"]').click();
    const files = fs
      .readdirSync(process.env.MADI_PANEL_DIR)
      .filter((f) => f.endsWith(".png"))
      .sort()
      .map((f) => path.join(process.env.MADI_PANEL_DIR, f));
    await imported.locator("#imageFiles").setInputFiles(files);
    await imported.waitForFunction(
      (count) => document.querySelectorAll(".capture-card").length === count,
      files.length,
    );
    realCaptures = await imported.locator(".capture-card").count();
    assert.equal(realCaptures, files.length);
    for (const input of await imported.locator(".capture-label").all())
      await input.fill("");
    await imported.locator("#scoreTitle").fill("악보 출력 검증");
    await imported.locator("#previewPDF").click();
    await imported.locator("#saveXML").waitFor();
    const xmlWait = imported.waitForEvent("download");
    await imported.locator("#saveXML").click();
    await (await xmlWait).saveAs("qa/classic-import.musicxml");
    if (process.env.MADI_EXPECT_STRINGS) {
      const xml = fs.readFileSync("qa/classic-import.musicxml", "utf8");
      assert.equal(
        xml.match(/<string>/g)?.length,
        2 * Number(process.env.MADI_EXPECT_STRINGS),
      );
    }
    await imported.locator("#closeModal").click();
    const downloadWait = imported.waitForEvent("download");
    await imported.locator("#pdf").click();
    await (await downloadWait).saveAs("qa/classic-import.pdf");
    await importedContext.close();
  }
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    "qa/browser-layout.json",
    JSON.stringify(
      {
        defaultClassic: true,
        autoPagination: true,
        previewBytes,
        metadataRoundTrip: true,
        legacyImport: true,
        legacyAutoExport: true,
        longTitleExport: true,
        mobileOverflow: false,
        realCaptures,
        pageErrors: errors,
      },
      null,
      2,
    ),
  );
  await browser.close();
  console.log(
    "PASS classic layout, preview, persistence, legacy and mobile checks",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
