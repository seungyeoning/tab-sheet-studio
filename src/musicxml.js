import { pitch, groups, noteType, dotted, tuplet } from "./notation.js";
const escape = (s) =>
  String(s ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
function harmony(symbol) {
  const [, root, alt, kind] = /^([A-G])([b#]?)(.*)$/.exec(symbol);
  return (
    "<harmony><root><root-step>" +
    root +
    "</root-step>" +
    (alt ? "<root-alter>" + (alt === "b" ? -1 : 1) + "</root-alter>" : "") +
    '</root><kind text="' +
    kind +
    '">' +
    ({ m: "minor", dim: "diminished", sus4: "suspended-fourth" }[kind] ||
      "major") +
    "</kind><staff>1</staff></harmony>"
  );
}
function attributes(key, first) {
  const fifths = "<key><fifths>" + key + "</fifths></key>";
  if (!first) return "<attributes>" + fifths + "</attributes>";
  return (
    "<attributes><divisions>12</divisions>" +
    fifths +
    "<time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves>" +
    '<clef number="1"><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef><clef number="2"><sign>TAB</sign><line>5</line></clef>' +
    '<staff-details number="2"><staff-lines>6</staff-lines>' +
    [6, 5, 4, 3, 2, 1]
      .map((string, i) => {
        const p = pitch({ string, fret: 0 });
        return (
          '<staff-tuning line="' +
          (i + 1) +
          '"><tuning-step>' +
          p.step +
          "</tuning-step><tuning-octave>" +
          p.octave +
          "</tuning-octave></staff-tuning>"
        );
      })
      .join("") +
    "</staff-details></attributes>"
  );
}
function notes(e, key, staff, next, prev, group, index) {
  const first = group[0] === index,
    last = group.at(-1) === index;
  const beam = first ? "begin" : last ? "end" : "continue";
  const tied = !!next?.tie;
  const ties = (tag) =>
    (e.tie ? "<" + tag + ' type="stop"/>' : "") +
    (tied ? "<" + tag + ' type="start"/>' : "");
  const buf = [];
  if (staff === 1) {
    if (e.chord) buf.push(harmony(e.chord));
    const words = [
      e.label,
      e.palm && !prev?.palm ? "P.M." : null,
      ["up", "down"].includes(e.mark) ? null : e.mark,
      e.uncertain ? "?" : null,
    ].filter(Boolean);
    if (words.length)
      buf.push(
        '<direction placement="above"><direction-type><words>' +
          escape(words.join(" · ")) +
          "</words></direction-type><staff>1</staff></direction>",
      );
  }
  for (const [k, n] of (e.notes.length ? e.notes : [null]).entries()) {
    const p = n ? pitch(n, key) : null;
    const technical = n
      ? "<technical>" +
        (e.mark === "up" || e.mark === "down" ? "<" + e.mark + "-bow/>" : "") +
        "<string>" +
        n.string +
        "</string>" +
        (p.muted ? "" : "<fret>" + n.fret + "</fret>") +
        (e.bend || e.release
          ? "<bend><bend-alter>" +
            (e.bend || 2) +
            "</bend-alter>" +
            (e.release ? "<release/>" : "") +
            "</bend>"
          : "") +
        "</technical>"
      : "";
    const notations =
      ties("tied") +
      (tuplet(e.ticks) && !k
        ? (first ? '<tuplet type="start"/>' : "") +
          (last ? '<tuplet type="stop"/>' : "")
        : "") +
      (prev?.slide && !k ? '<slide type="stop"/>' : "") +
      (e.slide && !k ? '<slide type="start"/>' : "") +
      (e.tremolo && !k
        ? '<ornaments><tremolo type="single">3</tremolo></ornaments>'
        : "") +
      technical;
    const secondary = !k && group.length > 1 && staff === 1 && e.ticks < 4;
    const secondBeam =
      prev?.ticks < 4 && !first
        ? next?.ticks < 4 && !last
          ? "continue"
          : "end"
        : next?.ticks < 4 && !last
          ? "begin"
          : last
            ? "backward hook"
            : "forward hook";
    buf.push(
      (staff === 2 ? '<note dynamics="0">' : "<note>") +
        (e.ticks ? "" : '<grace slash="yes"/>') +
        (k ? "<chord/>" : "") +
        (p
          ? "<pitch><step>" +
            p.step +
            "</step>" +
            (p.alter ? "<alter>" + p.alter + "</alter>" : "") +
            "<octave>" +
            p.octave +
            "</octave></pitch>"
          : "<rest/>") +
        (e.ticks ? "<duration>" + e.ticks + "</duration>" : "") +
        ties("tie") +
        "<voice>" +
        staff +
        "</voice><type>" +
        noteType(e.ticks) +
        "</type>" +
        (dotted(e.ticks) ? "<dot/>" : "") +
        (tuplet(e.ticks)
          ? "<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>"
          : "") +
        (p && staff === 2 ? "<stem>none</stem>" : "") +
        (p?.muted ? "<notehead>x</notehead>" : "") +
        "<staff>" +
        staff +
        "</staff>" +
        (group.length > 1 && staff === 1 && !k
          ? '<beam number="1">' + beam + "</beam>"
          : "") +
        (secondary ? '<beam number="2">' + secondBeam + "</beam>" : "") +
        (notations ? "<notations>" + notations + "</notations>" : "") +
        "</note>",
    );
  }
  return buf.join("");
}
export function musicXML(measures, o = {}) {
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<score-partwise version="4.0"><work><work-title>' +
      escape(o.title) +
      "</work-title></work>",
    "<identification>" +
      (o.artist
        ? '<creator type="performer">' + escape(o.artist) + "</creator>"
        : "") +
      (o.credits ? "<rights>" + escape(o.credits) + "</rights>" : "") +
      "<encoding><software>MADI</software></encoding></identification>",
    '<part-list><score-part id="G1"><part-name>' +
      escape(o.partName || "Guitar") +
      '</part-name><score-instrument id="G1-I1"><instrument-name>Electric Guitar</instrument-name></score-instrument><midi-instrument id="G1-I1"><midi-channel>1</midi-channel><midi-program>28</midi-program></midi-instrument></score-part></part-list><part id="G1">',
  ];
  let key;
  for (const [j, m] of measures.entries()) {
    const k = m.fifths ?? 0;
    xml.push('<measure number="' + m.number + '">');
    if (m.ending || m.repeatStart)
      xml.push(
        '<barline location="left">' +
          (m.ending ? '<ending number="' + m.ending + '" type="start"/>' : "") +
          (m.repeatStart ? '<repeat direction="forward"/>' : "") +
          "</barline>",
      );
    if (key !== k) xml.push(attributes(k, !j));
    key = k;
    if (!j && o.tempo)
      xml.push(
        "<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>" +
          o.tempo +
          '</per-minute></metronome></direction-type><sound tempo="' +
          o.tempo +
          '"/></direction>',
      );
    const parts = groups(m.events);
    for (const staff of [1, 2]) {
      if (staff === 2) xml.push("<backup><duration>48</duration></backup>");
      for (const { indices } of parts)
        for (const i of indices) {
          const prev = m.events[i - 1] || measures[j - 1]?.events.at(-1),
            next = m.events[i + 1] || measures[j + 1]?.events[0];
          xml.push(notes(m.events[i], key, staff, next, prev, indices, i));
        }
    }
    if (m.repeatEnd)
      xml.push(
        '<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>',
      );
    else if (m.ending === 2)
      xml.push(
        '<barline location="right"><ending number="2" type="discontinue"/></barline>',
      );
    else if (j === measures.length - 1)
      xml.push(
        '<barline location="right"><bar-style>light-heavy</bar-style></barline>',
      );
    xml.push("</measure>");
  }
  xml.push("</part></score-partwise>");
  return xml.join("\n");
}
