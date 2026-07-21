import assert from "node:assert/strict";
import test from "node:test";
import { chooseAnalysisWidth, findBestOverlap } from "../app/stitch.js";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

function screenshot(contentStart) {
  const width = 48;
  const height = 120;
  const headerHeight = 10;
  const data = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const contentY = contentStart + Math.max(0, y - headerHeight);
      const value = y < headerHeight ? (x * 19) % 256 : (x * 13 + contentY * 17 + ((x * contentY) % 37)) % 256;
      const index = (y * width + x) * 4;
      data[index] = value;
      data[index + 1] = (value * 3 + contentY) % 256;
      data[index + 2] = (value * 7 + x) % 256;
      data[index + 3] = 255;
    }
  }

  return { width, height, data };
}

test("detects the duplicated top of the next scrolling screenshot", () => {
  const result = findBestOverlap(screenshot(0), screenshot(60));
  assert.ok(Math.abs(result.overlap - 60) <= 2, `expected about 60px, got ${result.overlap}`);
  assert.ok(result.confidence > 0.5, `expected useful confidence, got ${result.confidence}`);
});

test("keeps enough vertical detail when matching wide screenshots", () => {
  assert.equal(chooseAnalysisWidth({ width: 3440, height: 1380 }, { width: 3440, height: 1380 }), 512);
  assert.equal(chooseAnalysisWidth({ width: 1080, height: 2400 }, { width: 1080, height: 2400 }), 128);
});

test("renders the Korean, privacy-first public tool", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html[^>]+lang="ko"/i);
  assert.match(html, /스크린샷 이어붙이기/);
  assert.match(html, /사진 업로드 없음/);
  assert.match(html, /github\.com\/lavenzaP\/stitchline/);
  assert.match(html, /application\/ld\+json/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape|react-loading-skeleton/i);
});
