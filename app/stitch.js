/**
 * Find how many pixels should be cropped from the top of `next` so its
 * remaining content continues from the bottom of `previous`.
 *
 * Both images must already be scaled to the same width. Sampling gradients
 * makes the matcher care about text and edges instead of large blank areas.
 */
export function chooseAnalysisWidth(previous, next) {
  const tallestRatio = Math.max(previous.height / previous.width, next.height / next.width);
  return Math.max(128, Math.min(512, Math.ceil(220 / tallestRatio)));
}

export function findBestOverlap(previous, next) {
  if (!previous || !next || previous.width !== next.width) {
    throw new Error("Images must have the same analysis width");
  }

  const width = previous.width;
  const shorterHeight = Math.min(previous.height, next.height);
  if (width < 8 || shorterHeight < 20) return { overlap: 0, score: 1, confidence: 0 };

  const minOverlap = Math.max(8, Math.round(shorterHeight * 0.08));
  const maxOverlap = Math.max(minOverlap, Math.round(shorterHeight * 0.88));
  const overlapStep = shorterHeight > 260 ? 2 : 1;
  const xStep = Math.max(1, Math.floor(width / 48));
  const candidates = [];

  for (let overlap = minOverlap; overlap <= maxOverlap; overlap += overlapStep) {
    const skipTop = Math.min(Math.round(next.height * 0.09), Math.floor(overlap * 0.28));
    const skipBottom = Math.min(Math.round(next.height * 0.03), Math.floor(overlap * 0.12));
    const startY = Math.max(1, skipTop);
    const endY = overlap - skipBottom;
    if (endY - startY < 6) continue;

    const yStep = Math.max(1, Math.floor((endY - startY) / 64));
    let weightedError = 0;
    let totalWeight = 0;

    for (let nextY = startY; nextY < endY; nextY += yStep) {
      const previousY = previous.height - overlap + nextY;
      if (previousY < 1 || previousY >= previous.height) continue;

      for (let x = 2; x < width - 2; x += xStep) {
        const previousIndex = (previousY * width + x) * 4;
        const nextIndex = (nextY * width + x) * 4;
        const previousLeft = previousIndex - 4;
        const nextLeft = nextIndex - 4;
        const previousUp = previousIndex - width * 4;
        const nextUp = nextIndex - width * 4;

        const previousLuma = luminance(previous.data, previousIndex);
        const nextLuma = luminance(next.data, nextIndex);
        const previousEdge =
          Math.abs(previousLuma - luminance(previous.data, previousLeft)) +
          Math.abs(previousLuma - luminance(previous.data, previousUp));
        const nextEdge =
          Math.abs(nextLuma - luminance(next.data, nextLeft)) +
          Math.abs(nextLuma - luminance(next.data, nextUp));
        const weight = 1 + Math.min(4, (previousEdge + nextEdge) / 48);
        const error =
          (Math.abs(previousLuma - nextLuma) / 255) * 0.35 +
          (Math.abs(previousEdge - nextEdge) / 510) * 0.65;

        weightedError += error * weight;
        totalWeight += weight;
      }
    }

    if (totalWeight) candidates.push({ overlap, score: weightedError / totalWeight });
  }

  candidates.sort((a, b) => a.score - b.score);
  const best = candidates[0];
  if (!best || best.score > 0.16) return { overlap: 0, score: best?.score ?? 1, confidence: 0 };

  const distant =
    candidates.find(
      (candidate) =>
        candidate !== best &&
        Math.abs(candidate.overlap - best.overlap) > Math.max(3, shorterHeight * 0.025),
    ) ?? candidates[1];
  const separation = distant ? Math.max(0, (distant.score - best.score) / Math.max(distant.score, 0.001)) : 1;
  const quality = 1 - Math.min(1, best.score / 0.16);
  const confidence = Math.max(0, Math.min(1, quality * 0.75 + Math.min(1, separation / 0.25) * 0.25));

  return confidence < 0.18
    ? { overlap: 0, score: best.score, confidence }
    : { overlap: best.overlap, score: best.score, confidence };
}

function luminance(data, index) {
  return data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114;
}
