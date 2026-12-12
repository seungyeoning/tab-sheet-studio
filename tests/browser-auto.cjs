const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

(async () => {
  fs.mkdirSync("qa", { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 860 },
    acceptDownloads: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  const url = process.env.MADI_URL || "http://127.0.0.1:5173/";
  // Feed the app a deterministic, explicitly synthetic video track, never an OS screen.
  await page.addInitScript(() => {
    window.opens = 0;
    window.failPlayback = false;
    window.CropTarget = { fromElement: async (el) => el };
    function sheet() {
      const c = document.createElement("canvas");
      c.width = 960;
      c.height = 540;
      const g = c.getContext("2d");
      const paint = (n) => {
        g.fillStyle = "#fff";
        g.fillRect(0, 0, 960, 540);
        for (let x = 0; x < 960; x += 8) {
          g.fillStyle =
            "rgb(" + ((x * 5) % 220) + ",90," + ((x * 13) % 250) + ")";
          g.fillRect(x, 0, 8, 360);
        }
        g.fillStyle = "#111";
        for (let i = 0; i < 6; i++) g.fillRect(8, 403 + i * 15, 944, 2);
        g.font = "bold 26px sans-serif";
        for (let i = 0; i < 17; i++)
          g.fillText(
            String((i + n * 3) % 10),
            30 + i * 53,
            409 + 15 * ((i + n) % 6),
          );
      };
      paint(0);
      return { c, paint };
    }
    window.fakeFile = async (empty = false) => {
      const { c, paint } = sheet();
      const stream = c.captureStream(20);
      const recorder = new MediaRecorder(stream, {
        mimeType: "video/webm;codecs=vp8",
      });
      const chunks = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      const finished = new Promise(
        (resolve) =>
          (recorder.onstop = () =>
            resolve(
              new File(chunks, "연습 영상.webm", { type: "video/webm" }),
            )),
      );
      recorder.start();
      for (let i = 0; i < 60; i++) {
        if (!empty) paint(Math.floor(i / 20));
        else {
          const g = c.getContext("2d");
          g.fillStyle = "#fff";
          g.fillRect(0, 0, 960, 540);
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      recorder.stop();
      const video = await finished;
      stream.getTracks().forEach((t) => t.stop());
      return video;
    };
    navigator.mediaDevices.getDisplayMedia = async (options) => {
      if (!options.preferCurrentTab) throw Error("Expected self capture");
      window.opens++;
      const { c, paint } = sheet();
      const stream = c.captureStream(20);
      window.fakeTrack = stream.getVideoTracks()[0];
      window.fakeTrack.cropTo = async (target) => {
        if (
          target.id !== "youtubePreview" ||
          target.getBoundingClientRect().height < 100
        )
          throw Error("invalid player crop");
        window.cropped = true;
      };
      window.YT = {
        Player: class {
          constructor(host, opts) {
            this.opts = opts;
            host.append(c);
            c.style = "display:block;width:100%;height:100%";
            setTimeout(() => opts.events.onReady({ target: this }), 20);
          }
          mute() {}
          playVideo() {
            this.start = performance.now();
            this.timer = setInterval(
              () => paint(Math.min(2, Math.floor(this.getCurrentTime() / 2))),
              65,
            );
            this.opts.events.onStateChange({ data: 1, target: this });
            if (window.failPlayback)
              this.failTimer = setTimeout(
                () => this.opts.events.onError({ data: 5, target: this }),
                1700,
              );
          }
          getCurrentTime() {
            return (performance.now() - this.start) / 1000;
          }
          getDuration() {
            return 6;
          }
          getPlayerState() {
            return this.getCurrentTime() < 6 ? 1 : 0;
          }
          getVideoData() {
            return { title: "연습곡" };
          }
          destroy() {
            clearTimeout(this.failTimer);
            clearInterval(this.timer);
            window.playerClosed = true;
            c.remove();
          }
        },
      };
      return stream;
    };
  });
  await page.goto(url);
  await page.locator("#youtubeUrl").fill("https://youtu.be/AT9fh9a1Gj0");
  await page.locator("body.processing").waitFor({ state: "attached" });
  await page.waitForFunction(
    () => document.querySelector("#captureBadge").textContent === "1",
  );
  await page.screenshot({ path: "qa/auto-tab-test.png" });
  await page.locator("#saveResult").waitFor();
  assert.equal(await page.locator(".capture-card").count(), 3);
  assert.deepEqual(
    await page.evaluate(() => [
      window.opens,
      window.cropped,
      window.playerClosed,
      window.fakeTrack.readyState,
    ]),
    [1, true, true, "ended"],
  );
  await page.locator("#editResult").click();
  await page.locator("#reset").click();
  await page.evaluate(() => (window.failPlayback = true));
  await page.locator("#youtubeUrl").fill("https://youtu.be/AT9fh9a1Gj0");
  await page.locator("#saveResult").waitFor();
  assert.match(await page.locator("#previewHeading").textContent(), /일부/);
  assert.match(
    await page.locator("#saveResult").getAttribute("download"),
    /_일부.pdf/,
  );
  assert.equal(await page.evaluate(() => window.fakeTrack.readyState), "ended");
  await page.locator("#editResult").click();
  await page.locator("#reset").click();
  // No file chooser, second confirmation, submit or manual capture after a drop.
  const dropped = await page.evaluateHandle(
    async () => await window.fakeFile(),
  );
  const drop = async () =>
    page.evaluate((file) => {
      const data = new DataTransfer();
      data.items.add(file);
      document.dispatchEvent(
        new DragEvent("drop", {
          cancelable: true,
          bubbles: true,
          dataTransfer: data,
        }),
      );
    }, dropped);
  await drop();
  await page.locator("#stop").waitFor({ timeout: 10000 });
  await page.locator("#stop").click();
  await page.locator("#analyze").waitFor();
  assert.equal(await page.locator("#modal").isVisible(), false);
  await page.locator("#reset").click();
  await drop();
  await page.locator("#saveResult").waitFor({ timeout: 20000 });
  assert.equal(await page.locator(".capture-card").count(), 3);
  assert.equal(await page.locator("#scoreTitle").inputValue(), "연습 영상");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "qa/auto-pdf-mobile.png" });
  assert.equal(
    await page.evaluate(
      () =>
        document.querySelector("#modal").scrollWidth >
        document.querySelector("#modal").clientWidth,
    ),
    false,
  );
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    "qa/browser-auto.json",
    JSON.stringify(
      {
        url,
        simulatedTab: true,
        autoEnded: true,
        tabCaptures: 3,
        streamReleased: true,
        interruptedPDFLabeled: true,
        fileDrop: true,
        stopAndRestart: true,
        fileCaptures: 3,
        mobilePreview: true,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS simulated tab ended, track released, file drop, stop, automatic PDF",
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
