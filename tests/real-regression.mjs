import { spawn } from "node:child_process";
import { ChangeDetector, fingerprint } from "../src/detector.js";
const source = process.argv[2];
if (!source) throw Error("Pass a local source video path");
const w = 640,
  h = 103,
  bytes = w * h * 4,
  d = new ChangeDetector({ threshold: 0.0105 });
const child = spawn(process.env.FFMPEG || "ffmpeg", [
  "-hide_banner",
  "-loglevel",
  "error",
  "-i",
  source,
  "-vf",
  "crop=3840:620:0:0,scale=640:103,fps=5",
  "-pix_fmt",
  "rgba",
  "-f",
  "rawvideo",
  "-",
]);
let buffer = Buffer.alloc(0),
  n = 0,
  events = [];
child.stdout.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length >= bytes) {
    const f = buffer.subarray(0, bytes);
    buffer = buffer.subarray(bytes);
    const r = d.push(fingerprint(f, w, h), n / 5);
    if (r.capture) events.push({ time: n / 5, score: r.score });
    n++;
  }
});
child.stderr.pipe(process.stderr);
child.on("close", (code) => {
  console.log(
    JSON.stringify({ frames: n, captures: events.length, events }, null, 2),
  );
  process.exitCode = code || Number(events.length !== 26);
});
