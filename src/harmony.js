// Cluster adjacent print components above the staff into possible chord labels.
// Use staff units throughout to reject measure numbers and small annotations.
export function labels({ w, at, staff: { gap, top, tilt } }) {
  const h = Math.ceil(Math.min(6 * gap, top + Math.abs(tilt) / 2));
  if (h < gap * 2) return [];
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h - gap * 1.3; y++)
    for (let x = 0; x < w; x++) mask[y * w + x] = at(x, (y - h) / gap) > 95;
  const regions = [];
  for (let i = 0; i < mask.length; i++)
    if (mask[i]) {
      const q = [i];
      mask[i] = 0;
      let l = w,
        r = 0,
        t = h,
        b = 0;
      while (q.length) {
        const u = q.pop(),
          x = u % w,
          y = (u - x) / w;
        l = Math.min(l, x);
        r = Math.max(r, x);
        t = Math.min(t, y);
        b = Math.max(b, y);
        for (const v of [u - w, u + w, u - 1, u + 1])
          if (mask[v]) {
            mask[v] = 0;
            q.push(v);
          }
      }
      if (b - t < gap * 0.37 || r - l > gap * 5 || b - t > gap * 1.6) continue;
      regions.push({ l, r, t, b });
    }
  const groups = [];
  for (const s of regions.sort((a, b) => a.l - b.l)) {
    const found = groups.find(
      (v) => s.l - v.r < gap * 0.27 && s.t < v.b && s.b > v.t,
    );
    if (found) {
      found.r = Math.max(s.r, found.r);
      found.t = Math.min(s.t, found.t);
      found.b = Math.max(s.b, found.b);
    } else groups.push({ ...s });
  }
  return groups
    .filter(
      ({ l, r, t, b }) =>
        b - t + 1 > 0.88 * gap &&
        r - l + 1 > 0.65 * gap &&
        r - l + 1 < 4.9 * gap,
    )
    .map(({ l, r, t, b }) => {
      const feature = [];
      for (let j = 0; j < 9; j++)
        for (let k = 0; k < 16; k++) {
          let v = 0;
          for (let u = 0; u < 3; u++)
            for (let f = 0; f < 3; f++)
              v += at(
                l + Math.floor(((k + (u + 0.5) / 3) * (r - l + 1)) / 16),
                (t + Math.floor(((j + (f + 0.5) / 3) * (b - t + 1)) / 9) - h) /
                  gap,
              );
          feature.push(Math.round(v / 153));
        }
      return {
        x: (l + r) / 2,
        bw: (r - l + 1) / gap,
        bh: (b - t + 1) / gap,
        feature,
      };
    });
}

// A closed vocabulary. Ignore other marks rather than guessing harmony from frets.
const chords = [
  [
    "A",
    115,
    "00000007c70000000000005efe300000000003dfffc1000000001cecfffa000000009e93ffff40000006ec24dfffc000002deaa99efff60003ce600009fffe618deed8007aaaaaa7",
  ],
  [
    "Ab",
    161,
    "000009900000000000005ff40004b6000002dffa0007f9000006eefe3007f900000e98ff9007fc51007e55ffe206fffc01ccbbcff705fefc1ae1004ffe34ffd4beec11ceefe6ca10",
  ],
  [
    "Abm",
    308,
    "006600000000000000bb00840000000001ee00a506a996a203ef30a506fcfaf6077f60a914f6f5f90b5f90ae84f6f5f91cadd09d74f6f5f97808f49e25f7f6f9dd0cda7607ecdcdb",
  ],
  [
    "B",
    104,
    "9efffffefffed82001bffff316efffd200affff301cffff801affff328efffb201affffffffffa3001affff304cfffe901affff3004ffffd01bffff404bffffa9effffffeffec730",
  ],
  [
    "Bb",
    158,
    "8ccccccc8100000007ffb19ffb04c40005ffb03ffe57f50005ffb17ffc27f50005fffeffd307f95205ffb04efe66fefc05ffb00cff94fbfc07ffb15ffe64ffd49eeeeeeea303c810",
  ],
  [
    "D",
    115,
    "7cdddddcdcb7410000bfffc138fffc40009fffc1007fffe5009fffc1001efff900afffc1000dfffc009fffc1000dfffa00afffb1003effe600bfffc127effd408deeeeeeedc84100",
  ],
  [
    "D#",
    172,
    "8efffeeb510033aa07ffa17ffb00accd07ffa01cff61bfff07ffa007ffa6ffed06ffa007ffc2cbcd06ffa006ffa1cefe06ffa00aff76fffd07ffa06ffa12cdcc8efffeeb40009a33",
  ],
  [
    "E",
    104,
    "7cddddddddddddb100affff900047de1007ffff911720350007ffff939f50000007ffffffff60000007ffff939f50001007ffff91172005a009ffffb10025aed7cddddddddddddc7",
  ],
  [
    "Eb",
    158,
    "8eeeeeeeda00000006ffd203bb04d50004ffd2341406f60005ffd4b90006f60005fffff90006fb9405ffd4b90005fefc05ffd2340663fcfb07ffd2018e83ffc19ddddddddc42b710",
  ],
  [
    "F",
    104,
    "7deeeeeeeeeeeee7009ffffc10015bfa008ffffc10464154008ffffc25dd7000008fffffeffd6000008ffffc15cd7000008ffffb1035300000affffd300000007bccccccc9100000",
  ],
  [
    "F#",
    156,
    "68888888882282fa39fff756cf65f8fc04fff4022959fefd04fff45c400ffbfb05fffdff3005f8fc04fff6ae300cfffc04fff415100cfafb05fff6000005f7a66ddddc6000015200",
  ],
  [
    "Fdim",
    349,
    "bddd71d7480000005f5390b96a0000005f534ae98779a6a35f697cd99a9fcdd85ffab9b98b7c9aba5f79c9b98b7c9aba5f53c9b98b7c9aaa5f509adb8b8d9aaacdc02db7adadcddc",
  ],
  [
    "Fsus4",
    391,
    "bddd1000000000275f2920000000007a5f24683a773920da5f64db5f9c8a72fa5ff4e81f7caa27ba5f84ae2f7c6f4bba5f223e5f7c1daffe5f209a5f9c7795cbbe80ad1ade8e4099",
  ],
  [
    "Gdim",
    383,
    "09eb704f3b3000006d17900f4c300000ba0191bf7b6b96b2e70019bf5f6fcec8f6000b7f5f4f7daaf74bbc6f5f4f7daaba0dab7f5f4f7daa7d1c9a9f6f5f7daa09ed34dd7fcfeeec",
  ],
  [
    "Gm",
    244,
    "02afea92000000002ed307f3000000009fa000b6ba9a3980ef500011ff9fdcf4ff500000ed4fa9f7ff50abbafd4fa9f7bf901ef4fd4fa9f72ed30df2fd4fa9f703beed74ffcfeefc",
  ],
].map(([name, bits, encoded]) => ({
  name,
  bw: bits / 100,
  ink: Array.from(encoded, (v) => parseInt(v, 16)),
}));
export function readChords(d) {
  const out = [];
  for (const g of labels(d)) {
    let best = 26,
      chosen;
    for (const { name, bw, ink } of chords) {
      const score =
        Math.abs(bw - g.bw) * 48 +
        g.feature.reduce((sum, c, i) => sum + (c - ink[i]) ** 2, 0) /
          ink.length;
      if (score < best) {
        best = score;
        chosen = name;
      }
    }
    if (chosen) out.push({ x: g.x, name: chosen });
  }
  return out;
}
