/**
 * Split a tall print canvas into page-sized slices.
 * Cuts land on row bottoms so a line is not torn across two pages.
 * Pages after the first repeat the table header when one sits above the slice.
 */

const MIN_BODY_PX = 24;

function headerAbove(start, headers) {
  if (start <= 1) return null;
  if (headers.some((band) => Math.abs(band.top - start) <= 3)) return null;
  let chosen = null;
  for (const band of headers) {
    if (band.bottom <= start + 2) chosen = band;
  }
  return chosen;
}

export function pdfPageSlices(canvasHeight, pageHeightPx, rowBottoms = [], headers = []) {
  const height = Math.max(0, Math.round(canvasHeight));
  const pageHeight = Math.max(1, Math.round(pageHeightPx));
  if (height === 0) return [];

  const cuts = [...new Set(rowBottoms.map((y) => Math.round(y)))]
    .filter((y) => y > 1 && y < height - 1)
    .sort((a, b) => a - b);

  const headerBands = headers
    .map((band) => ({
      top: Math.round(band.top),
      bottom: Math.round(band.bottom),
    }))
    .filter((band) => band.bottom > band.top && band.top >= 0 && band.bottom <= height)
    .sort((a, b) => a.top - b.top);

  const pages = [];
  let start = 0;
  let guard = 0;

  while (start < height - 1 && guard < 500) {
    guard += 1;
    let repeating = headerAbove(start, headerBands);
    let headerH = repeating ? repeating.bottom - repeating.top : 0;
    if (headerH >= pageHeight - MIN_BODY_PX) {
      repeating = null;
      headerH = 0;
    }
    const budget = pageHeight - headerH;
    const remaining = height - start;

    if (remaining <= budget + 1) {
      pages.push({ start, end: height, header: repeating });
      break;
    }

    const limit = start + budget;
    let end = 0;
    for (const y of cuts) {
      if (y <= start + 4) continue;
      if (y <= limit) end = y;
      else break;
    }
    if (end <= start) end = Math.min(height, start + budget);
    pages.push({ start, end, header: repeating });
    start = end;
  }

  return pages;
}
