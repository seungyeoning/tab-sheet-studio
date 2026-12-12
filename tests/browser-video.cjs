const { chromium } = require("@playwright/test");
const fs = require("fs");
const assert = require("node:assert/strict");
const { PDFDocument } = require("pdf-lib");
(async () => {
  fs.mkdirSync("qa", { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const paired = !!process.env.MADI_TEST_PAIR;
  const url = process.env.MADI_URL || "http://127.0.0.1:4173/";
  const tag = paired ? "score-link" : "score-file";
  if (paired) {
    const { token, port } = JSON.parse(
      fs.readFileSync(process.env.MADI_TEST_PAIR),
    );
    await page.goto(url + "#connect=" + token + "&port=" + port);
    await page.locator("#youtubeUrl").focus();
    await page.keyboard.insertText(
      "https://youtu.be/AT9fh9a1Gj0?list=RDIMxpxSaRj7Y",
    );
  } else {
    await page.goto(url);
    await page.locator("#menuToggle").click();
    await page.locator("[data-open=file]").click();
    await page
      .locator("#videoFile")
      .setInputFiles(
        process.env.MADI_SOURCE || "../work/AT9fh9a1Gj0/source.webm",
      );
  }
  await page.waitForFunction(
    () => document.body.classList.contains("processing"),
    null,
    { timeout: 120000 },
  );
  console.log("Automatic processing started");
  await page.waitForFunction(
    () => document.querySelector("#captureBadge").textContent !== "0",
    null,
    { timeout: 30000 },
  );
  await page.screenshot({ path: "qa/" + tag + "-progress.png" });
  const log = setInterval(async () => {
    try {
      console.log(
        await page.locator("#statusTitle").textContent(),
        await page.locator("#countSummary").textContent(),
        await page.locator("#currentTime").textContent(),
      );
    } catch {}
  }, 20000);
  await page.waitForFunction(
    () => !document.body.classList.contains("processing"),
    null,
    { timeout: 600000 },
  );
  clearInterval(log);
  console.log(
    await page.locator("#statusTitle").textContent(),
    await page.locator("#statusText").textContent(),
  );
  await page.locator("#pdfPreviewFrame").waitFor({ timeout: 10000 });
  const times = await page.locator(".capture-card-top>span").allTextContents();
  const xmlWait = page.waitForEvent("download");
  await page.locator("#saveXML").click();
  const xmlFile = "qa/" + tag + ".musicxml";
  await (await xmlWait).saveAs(xmlFile);
  const xml = fs.readFileSync(xmlFile, "utf8");
  assert.equal(xml.match(/<measure number=/g)?.length, 118);
  assert.ok(xml.includes("<sign>TAB</sign>"));
  assert.ok(xml.includes("<harmony>"));
  assert.equal(xml.match(/<string>/g)?.length, 1046 * 2);
  const wait = page.waitForEvent("download");
  await page.locator("#saveResult").click();
  const output = "qa/" + tag + ".pdf";
  await (await wait).saveAs(output);
  const pdf = await PDFDocument.load(fs.readFileSync(output));
  const report = {
    count: times.length,
    title: pdf.getTitle(),
    pages: pdf.getPageCount(),
    crop: await Promise.all(
      ["y", "h"].map((k) => page.locator("#crop-" + k).inputValue()),
    ),
    times,
    errors,
  };
  console.log(report);
  fs.writeFileSync("qa/" + tag + ".json", JSON.stringify(report, null, 2));
  assert.equal(times.length, 26);
  assert.ok(
    +report.crop[1] >= 28 && +report.crop[1] <= 29.1,
    "Rhythm flags and the performance boundary must stay intact",
  );
  assert.ok(pdf.getPageCount() >= 4);
  assert.deepEqual(errors, []);
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
