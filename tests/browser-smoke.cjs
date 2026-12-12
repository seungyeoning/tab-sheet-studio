const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
(async () => {
  fs.mkdirSync("qa", { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1050 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(process.env.MADI_URL || "http://127.0.0.1:5173/", {
    waitUntil: "networkidle",
  });
  await page.screenshot({ path: "qa/desktop-initial.png", fullPage: true });
  await page.locator("#menuToggle").click();
  await page.locator("#demo").click();
  await page.locator(".capture-card").nth(3).waitFor();
  await page.screenshot({ path: "qa/desktop-demo.png", fullPage: true });
  const pdfWait = page.waitForEvent("download");
  await page.locator("#pdf").click();
  const pdf = await pdfWait;
  await pdf.saveAs("qa/demo.pdf");
  const zipWait = page.waitForEvent("download");
  await page.locator("#zip").click();
  const zip = await zipWait;
  await zip.saveAs("qa/demo.zip");
  await page.locator(".delete-capture").first().click();
  if ((await page.locator(".capture-card").count()) !== 3)
    throw Error("Delete failed");
  await page.locator("#undoDelete").click();
  if ((await page.locator(".capture-card").count()) !== 4)
    throw Error("Undo failed");
  const before = await page.locator(".capture-label").first().inputValue();
  await page.locator(".move-down").first().click();
  if ((await page.locator(".capture-label").nth(1).inputValue()) !== before)
    throw Error("Reorder failed");
  const saveWait = page.waitForEvent("download");
  await page.locator("#saveProject").click();
  const project = await saveWait;
  await project.saveAs("qa/demo.madi.json");
  page.on("dialog", (d) => d.accept());
  await page.locator("#reset").click();
  await page.locator("#loadProject").setInputFiles("qa/demo.madi.json");
  await page.locator(".capture-card").nth(3).waitFor();
  await page.locator(".capture-image").first().click();
  await page.locator("#review-h").fill("40");
  await page.locator("#applyRecrop").click();
  await page.locator("#modal").waitFor({ state: "hidden" });
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(process.env.MADI_URL || "http://127.0.0.1:5173/", {
    waitUntil: "networkidle",
  });
  await mobile.screenshot({ path: "qa/mobile.png", fullPage: true });
  const overflow = await mobile.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  );
  if (overflow) throw Error("Mobile horizontal overflow");
  if (errors.length) throw Error(errors.join("\n"));
  fs.writeFileSync(
    "qa/browser-smoke.json",
    JSON.stringify(
      {
        demoCaptures: 4,
        pdf: true,
        zip: true,
        deleteUndo: true,
        reorder: true,
        saveReload: true,
        recrop: true,
        mobileWidth: 390,
        overflow: false,
        pageErrors: errors,
      },
      null,
      2,
    ),
  );
  await browser.close();
  console.log("PASS browser smoke");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
