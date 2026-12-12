const { chromium } = require("@playwright/test");
const fs = require("node:fs");
const assert = require("node:assert/strict");
(async () => {
  fs.mkdirSync("qa", { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  const url = process.env.MADI_URL || "http://127.0.0.1:5173/";
  await page.route("https://www.youtube-nocookie.com/**", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<body style="background:#18241e;margin:0"></body>',
    }),
  );
  // Never open an OS permission picker in this automated test.
  await page.addInitScript(() => {
    window.permissionRequests = 0;
    navigator.mediaDevices.getDisplayMedia = async () => {
      window.permissionRequests++;
      throw new DOMException("Simulated cancellation", "NotAllowedError");
    };
  });
  await page.goto(url, { waitUntil: "networkidle" });
  assert.equal(await page.locator("#workspace").isVisible(), false);
  assert.equal(await page.locator("input:visible").count(), 1);
  assert.equal(await page.locator(".hero,.guide,footer").count(), 0);
  await page.screenshot({ path: "qa/entry-desktop.png", fullPage: true });
  await page.locator("#openYoutube").click();
  assert.equal(
    await page.locator("#youtubeUrl").getAttribute("aria-invalid"),
    "true",
  );
  await page
    .locator("#youtubeUrl")
    .fill("https://youtube.com.evil.test/watch?v=AT9fh9a1Gj0");
  await page.locator("#youtubeUrl").press("Enter");
  assert.equal(await page.locator("#workspace").isVisible(), false);
  await page
    .locator("#youtubeUrl")
    .fill("https://youtu.be/AT9fh9a1Gj0?list=example");
  await page.locator("#youtubeUrl").press("Enter");
  await page.locator("#shareTab").waitFor();
  assert.equal(await page.evaluate(() => window.permissionRequests), 1);
  assert.equal(await page.locator("#workspace").isVisible(), true);
  assert.equal(
    await page.locator("#openSource").getAttribute("href"),
    "https://www.youtube.com/watch?v=AT9fh9a1Gj0",
  );
  assert.equal(await page.locator("#editor").isVisible(), false);
  assert.equal(await page.locator("#shareTab").isVisible(), true);
  await page.screenshot({ path: "qa/entry-link.png", fullPage: true });
  await page.locator("#reset").click();
  assert.equal(await page.locator("#workspace").isVisible(), false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "qa/entry-mobile.png", fullPage: true });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.locator("#menuToggle").click();
  await page.locator("#demo").click();
  await page.locator(".capture-card").nth(3).waitFor();
  assert.equal(await page.locator("#scoreOptions").getAttribute("open"), null);
  assert.equal(
    await page.locator("#detectionSettings").getAttribute("open"),
    null,
  );
  assert.equal(await page.locator("#pdf").isEnabled(), true);
  await page.locator("#scoreOptions summary").click();
  assert.equal(await page.locator("#scoreCredits").isVisible(), true);
  await page.screenshot({ path: "qa/entry-editor-mobile.png", fullPage: true });
  await page.locator("#reset").click();
  // A synthetic, non-secret pairing link is consumed without leaking its fragment.
  const testToken = "test_pairing_token_123456789";
  let jobs = 0;
  await page.route("http://127.0.0.1:8767/**", async (r) => {
    const p = new URL(r.request().url()).pathname;
    assert.equal(r.request().headers()["x-madi-token"], testToken);
    if (p === "/jobs") {
      jobs++;
      await r.fulfill({ status: 202, json: { id: "a".repeat(32) } });
    } else
      await r.fulfill({
        json: { status: "error", message: "Test unavailable" },
      });
  });
  await page.goto(url + "#connect=" + testToken + "&port=8767");
  await page.waitForFunction(() => location.hash === "");
  assert.equal(await page.evaluate(() => location.hash), "");
  await page.locator("#youtubeUrl").fill("https://youtu.be/AT9fh9a1Gj0");
  await page.waitForFunction(() =>
    document
      .querySelector("#connectionStatus")
      .textContent.includes("자동 연결 실패"),
  );
  assert.equal(jobs, 1);
  assert.equal(await page.locator("#shareTab").isVisible(), true);
  assert.equal(await page.locator("#openYoutube").isEnabled(), true);
  assert.equal(await page.locator("#youtubeUrl").isEnabled(), true);
  // Cancelling a pending import returns to the empty entry and leaves it there.
  await page.unroute("http://127.0.0.1:8767/**");
  await page.route("http://127.0.0.1:8767/**", async (r) => {
    if (new URL(r.request().url()).pathname === "/jobs")
      await r.fulfill({ status: 202, json: { id: "b".repeat(32) } });
    else await r.fulfill({ json: { status: "working", message: "준비 중" } });
  });
  await page.locator("#youtubeUrl").press("Enter");
  await page.waitForFunction(
    () => document.querySelector("#youtubeUrl").disabled,
  );
  await page.locator("#reset").click();
  await page.waitForTimeout(1300);
  assert.equal(await page.locator("#workspace").isVisible(), false);
  assert.equal(await page.locator("#youtubeUrl").isEnabled(), true);
  assert.equal(await page.locator("#youtubeUrl").inputValue(), "");
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    "qa/browser-entry.json",
    JSON.stringify(
      {
        url,
        homepageInputs: 1,
        invalidUrlRejected: true,
        linkEnter: true,
        linkOnly: true,
        permissionRetry: true,
        progressiveEditor: true,
        pairingFragmentRemoved: true,
        rememberedBridgeRequested: true,
        bridgeErrorFallback: true,
        cancelImport: true,
        mobileOverflow: false,
        pageErrors: errors,
      },
      null,
      2,
    ),
  );
  await browser.close();
  console.log(
    "PASS minimal entry, link flow, pairing, cancellation and mobile",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
