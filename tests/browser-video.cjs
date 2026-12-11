const { chromium } = require("@playwright/test");
const fs = require("fs");
(async () => {
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:5173/");
  await page.locator("#menuToggle").click();
  await page.locator('[data-open="file"]').click();
  await page
    .locator("#videoFile")
    .setInputFiles(
      process.env.MADI_SOURCE || "../work/AT9fh9a1Gj0/source.webm",
    );
  await page.locator("#analyze").waitFor({ state: "visible" });
  await page.waitForFunction(
    () => !document.querySelector("#analyze").disabled,
  );
  await page.locator(".crop-details summary").click();
  await page.locator("#crop-h").fill("28.7");
  await page.locator("#crop-h").dispatchEvent("change");

  await page.locator("#analyze").click();
  const progress = setInterval(async () => {
    try {
      console.log(
        await page.locator("#statusTitle").textContent(),
        await page.locator("#sampleCount").textContent(),
      );
      await page.screenshot({ path: "qa/real-progress.png" });
    } catch {}
  }, 15000);
  try {
    await page.waitForFunction(
      () =>
        /개의 악보 화면을 모았습니다|분석이 중단됐습니다/.test(
          document.querySelector("#statusTitle").textContent,
        ),
      null,
      { timeout: 600000 },
    );
  } finally {
    clearInterval(progress);
  }
  if ((await page.locator("#statusTitle").textContent()).includes("중단"))
    throw Error(await page.locator("#statusText").textContent());
  const count = await page.locator(".capture-card").count();
  await page.locator("#scoreTitle").fill("좋지 아니한가 · 웹 분석 검증");
  await page.screenshot({ path: "qa/real-video.png", fullPage: true });
  const download = page.waitForEvent("download");
  await page.locator("#pdf").click();
  await (await download).saveAs("qa/real-video.pdf");
  const times = await page.locator(".capture-card-top>span").allTextContents();
  fs.writeFileSync(
    "qa/browser-real-video.json",
    JSON.stringify(
      {
        captures: count,
        times,
        errors,
        status: await page.locator("#statusTitle").textContent(),
      },
      null,
      2,
    ),
  );
  await browser.close();
  if (errors.length || count !== 26)
    throw Error(`Expected 26, found ${count}; errors ${errors}`);
  console.log("PASS real video: 26 captures, PDF saved");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
