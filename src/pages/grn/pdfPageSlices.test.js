import assert from "node:assert/strict";
import test from "node:test";
import { pdfPageSlices } from "./pdfPageSlices.js";

test("short content stays on one page", () => {
  const pages = pdfPageSlices(400, 800, [100, 200, 300]);
  assert.deepEqual(pages, [{ start: 0, end: 400, header: null }]);
});

test("cuts on row bottoms and repeats the table header", () => {
  const headers = [{ top: 180, bottom: 220 }];
  const rows = [220, 300, 400, 500, 600, 700, 800, 900];
  const pages = pdfPageSlices(1000, 350, rows, headers);

  assert.deepEqual(
    pages.map((page) => [page.start, page.end]),
    [
      [0, 300],
      [300, 600],
      [600, 900],
      [900, 1000],
    ]
  );
  assert.equal(pages[0].header, null);
  assert.deepEqual(pages[1].header, { top: 180, bottom: 220 });
  assert.deepEqual(pages[3].header, { top: 180, bottom: 220 });
  for (const page of pages) {
    const body = page.end - page.start;
    const headerH = page.header ? page.header.bottom - page.header.top : 0;
    assert.ok(body + headerH <= 350);
    if (page.end !== 1000) assert.ok(rows.includes(page.end));
  }
});

test("falls back to page height when a row is taller than the page", () => {
  const pages = pdfPageSlices(250, 100, [240]);
  assert.deepEqual(
    pages.map((page) => [page.start, page.end]),
    [
      [0, 100],
      [100, 200],
      [200, 250],
    ]
  );
});
