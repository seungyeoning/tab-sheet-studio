// Sounding pitches, high E to low E. A guitar's treble staff reads an octave higher.
export const standard = [64, 59, 55, 50, 45, 40];
export function pitch(note, key = 0) {
  const muted = note.fret === "x",
    midi = standard[note.string - 1] + (muted ? 0 : note.fret);
  if (!Number.isInteger(midi)) throw Error("프렛과 줄 번호를 확인하세요.");
  const name = (
    key < 0
      ? ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
      : ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
  )[midi % 12];
  const octave = Math.floor(midi / 12) - 1,
    step = name[0],
    alter = name[1] === "#" ? 1 : name[1] === "b" ? -1 : 0;
  return {
    octave,
    step,
    alter,
    muted,
    position: (octave + 1) * 7 + "CDEFGAB".indexOf(step) - 30,
  };
}
export const noteType = (t) =>
  ({
    0: "eighth",
    1: "32nd",
    2: "16th",
    3: "16th",
    4: "eighth",
    6: "eighth",
    9: "eighth",
    12: "quarter",
    18: "quarter",
    24: "half",
    36: "half",
    48: "whole",
  })[t];
export const dotted = (t) => [9, 18, 36].includes(t);
export const tuplet = (t) => [1, 2, 4].includes(t);
export function groups(events) {
  const result = [];
  let offset = 0;
  for (const [i, e] of events.entries()) {
    const last = result.at(-1),
      beam = e.notes.length && e.ticks > 0 && e.ticks < 12;
    if (
      beam &&
      last?.beam &&
      offset % 12 !== 0 &&
      tuplet(e.ticks) === tuplet(events[i - 1].ticks)
    )
      last.indices.push(i);
    else result.push({ indices: [i], beam });
    offset += e.ticks;
  }
  return result;
}
export function scoreName(raw) {
  const s = raw
    .replace(/^\s*\[[^\]]*(?:tab|기타|악보)[^\]]*\]\s*/i, "")
    .split(/\s*[|│｜]\s*/)[0]
    .trim();
  const names = s.split(/\s+[-–—]\s+/);
  return names.length === 2
    ? { artist: names[0], title: names[1] }
    : { artist: "", title: s || raw };
}
