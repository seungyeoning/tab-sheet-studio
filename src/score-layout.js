import { clamp } from "./detector.js";

export const SCORE_PAGE = Object.freeze({
  width: 595.276,
  height: 841.89,
  left: 36,
  right: 24,
  bottom: 48,
  continuationTop: 807.89,
});

/** Preserve each complete source system and its aspect ratio; paginate by real height. */
export function planScorePages(
  items,
  { firstTop = 677.89, rows = "auto", gap = 24 } = {},
) {
  const { width, left, right, bottom, continuationTop } = SCORE_PAGE;
  const usable = width - left - right;
  const rowLimit =
    rows === "auto" || !Number.isFinite(Number(rows))
      ? 7
      : clamp(Math.floor(Number(rows)), 2, 7);
  const minimumGap = clamp(Number(gap) || 24, 12, 48);
  if (!items.length) return [];
  const groups = [];
  let group = [],
    used = 0;
  const heightOf = (item) => {
    if (!(
      Number.isFinite(item.width) &&
      Number.isFinite(item.height) &&
      item.width > 0 &&
      item.height > 0
    ))
      throw new Error("악보 이미지 크기가 올바르지 않습니다.");
    const natural = (usable * item.height) / item.width;
    return { natural, labelHeight: item.hasLabel ? 13 : 0 };
  };
  for (let index = 0; index < items.length; index++) {
    const item = items[index],
      metric = heightOf(item);
    let top = groups.length ? continuationTop : firstTop;
    let available = top - bottom;
    let imageHeight = Math.min(metric.natural, available - metric.labelHeight);
    let total = imageHeight + metric.labelHeight;
    if (
      group.length &&
      (group.length >= rowLimit || used + minimumGap + total > available)
    ) {
      groups.push(group);
      group = [];
      used = 0;
      top = continuationTop;
      available = top - bottom;
      imageHeight = Math.min(metric.natural, available - metric.labelHeight);
      total = imageHeight + metric.labelHeight;
    }
    group.push({ index, imageHeight, total, labelHeight: metric.labelHeight });
    used += (group.length > 1 ? minimumGap : 0) + total;
  }
  if (group.length) groups.push(group);
  // Avoid a lone system on the final page when the preceding page can give one up.
  if (
    groups.length > 1 &&
    groups.at(-1).length === 1 &&
    groups.at(-2).length > 2
  ) {
    const previous = groups.at(-2),
      final = groups.at(-1),
      candidate = previous.at(-1);
    if (
      candidate.total + minimumGap + final[0].total <=
      continuationTop - bottom
    )
      final.unshift(previous.pop());
  }
  return groups.map((systems, pageIndex) => {
    const top = pageIndex ? continuationTop : firstTop;
    const usedHeight = systems.reduce((sum, s) => sum + s.total, 0);
    // A full page breathes evenly. A short final page stays anchored at the top.
    const effectiveGap =
      systems.length > 1
        ? Math.min(
            minimumGap + 18,
            Math.max(
              minimumGap,
              (top - bottom - usedHeight) / (systems.length - 1),
            ),
          )
        : minimumGap;
    let y = top;
    return systems.map((s) => {
      const item = items[s.index],
        imageWidth = (s.imageHeight * item.width) / item.height;
      const result = {
        ...s,
        page: pageIndex + 1,
        x: left,
        y: y - s.total,
        width: imageWidth,
        height: s.imageHeight,
        labelY: y - s.labelHeight,
        top: y,
      };
      y -= s.total + effectiveGap;
      if (result.y < bottom - 0.01)
        throw new Error("악보 페이지 범위를 벗어났습니다.");
      return result;
    });
  });
}
