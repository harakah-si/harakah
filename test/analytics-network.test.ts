// What Google Analytics actually receives from harakah.si, read off the wire. The built site is served as
// https://harakah.si inside a real Chrome, the real gtag.js loads from Google, and every request it makes to Google
// Analytics is caught and answered here (204), so nothing reaches Google. The test fails if any hit carries an
// address with a query (other than ?lang=) or a fragment, an email, Arabic outside the page title, or a probe string
// planted in the address, the referrer, a copied command or a history change; and if a page load counts as more than
// one page view. Unit tests check what the script asks gtag for; this checks what gtag sends (the 2026-12-09 lesson:
// gtag sent its own page view with the full address despite send_page_view: false).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import puppeteer, { type Browser, type HTTPRequest, type Page } from "puppeteer-core";
import { CHROME } from "../src/render.ts";

const TID = "G-JKC6J9TEJW";
const PROBE = "probe-secret-7f3";               // planted in query strings, fragments and referrers
const LINE = "خطتنا السرية";                     // a private Arabic line planted the same way
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json", ".mp4": "video/mp4", ".webm": "video/webm" };

let out = "";
let browser: Browser;
before(async () => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), "hz-ga-net-"));
  execFileSync(process.execPath, ["scripts/build-static.mjs"], { env: { PATH: process.env.PATH!, HARAKAH_SITE_OUT: out }, encoding: "utf8" });
  browser = await puppeteer.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
});
after(async () => { await browser?.close(); });

type Hit = { url: string; params: [string, string][] };

// every name=value in a hit: the URL's query and each line of the body (one line per batched event)
function paramsOf(url: string, body: string): [string, string][] {
  const all: [string, string][] = [...new URL(url).searchParams];
  for (const line of body.split("\n")) if (line.trim()) all.push(...new URLSearchParams(line));
  return all;
}

async function visit(pathAndQuery: string, opts: { referrer?: string; act?: (page: Page) => Promise<void> } = {}) {
  const page = await browser.newPage();
  await page.emulateTimezone("America/New_York");
  await page.setRequestInterception(true);
  const hits: Hit[] = [];
  let gtagLoaded = false;
  page.on("request", (req: HTTPRequest) => {
    const u = new URL(req.url());
    if (u.hostname === "harakah.si") {
      let file = path.join(out, decodeURIComponent(u.pathname));
      if (u.pathname.endsWith("/")) file = path.join(file, "index.html");
      if (!file.startsWith(out) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return void req.respond({ status: 404, body: "" });
      return void req.respond({ status: 200, contentType: TYPES[path.extname(file)] ?? "application/octet-stream", body: fs.readFileSync(file) });
    }
    if (u.hostname === "www.googletagmanager.com" && u.pathname === "/gtag/js") return void req.continue();
    if (/(^|\.)google-analytics\.com$|(^|\.)analytics\.google\.com$/.test(u.hostname)) {
      hits.push({ url: req.url(), params: paramsOf(req.url(), req.postData() ?? "") });
      return void req.respond({ status: 204, body: "" });
    }
    return void req.respond({ status: 204, body: "" });     // fonts from elsewhere, beacons: nothing leaves the test
  });
  page.on("requestfinished", (req) => { if (req.url().startsWith("https://www.googletagmanager.com/gtag/js")) gtagLoaded = true; });
  await page.goto("https://harakah.si" + pathAndQuery, { referer: opts.referrer, waitUntil: "networkidle0" });
  const title = await page.title();
  await new Promise((r) => setTimeout(r, 1500));
  const afterLoad = hits.length;
  if (opts.act) await opts.act(page);
  await new Promise((r) => setTimeout(r, 2500));
  await page.goto("about:blank");                         // pagehide flushes GA's queue
  await new Promise((r) => setTimeout(r, 1000));
  await page.close();
  return { hits, afterLoad, title, gtagLoaded };
}

function assertClean(r: Awaited<ReturnType<typeof visit>>, where: string) {
  if (!r.gtagLoaded) {
    assert.ok(!process.env.CI, `${where}: gtag.js did not load from Google in CI`);
    return false;
  }
  assert.ok(r.hits.length > 0, `${where}: GA sent nothing`);
  for (const h of r.hits) {
    for (const [k, v] of h.params) {
      const at = `${where}: ${k}=${v}`;
      assert.ok(!v.includes(PROBE) && !v.includes(LINE) && !/@/.test(v), `${at} carries planted or personal data`);
      if (k === "tid") assert.equal(v, TID, at);
      if (/^https?:\/\//i.test(v)) {
        const u = new URL(v);
        assert.ok(u.search === "" || /^\?lang=(ar|en)$/.test(u.search), `${at} keeps a query string`);
        assert.equal(u.hash, "", `${at} keeps a fragment`);
      }
      if (/[؀-ۿ]/.test(v)) assert.ok(k === "dt" && v === r.title, `${at}: Arabic outside the page title`);
    }
  }
  return true;
}

const pageViews = (hits: Hit[]) => hits.flatMap((h) => h.params.filter(([k, v]) => k === "en" && v === "page_view")).length;

test("GA on the wire: the landing page sends one clean page view, with a planted query, fragment and referrer", async (t) => {
  // q, s, search, query and keyword are the keys GA's site search reads from the address itself
  const r = await visit(`/?lang=ar&utm_source=${PROBE}&email=a%40b.co&q=${encodeURIComponent(LINE)}&s=${PROBE}&search=${PROBE}` +
    `&query=${PROBE}&keyword=${PROBE}#${PROBE}`, {
    referrer: `https://news.example/story?id=${PROBE}`,
    act: async (page) => { await page.evaluate((probe) => { location.hash = probe + "2"; history.back(); }, PROBE); },
  });
  if (!assertClean(r, "landing")) return t.skip("gtag.js unreachable from this machine (runs in CI)");
  assert.equal(pageViews(r.hits.slice(0, r.afterLoad)), 1, "one page view per load");
  const dl = r.hits.flatMap((h) => h.params).find(([k]) => k === "dl")![1];
  assert.equal(dl, "https://harakah.si/?lang=ar");
  const dr = r.hits.flatMap((h) => h.params).find(([k]) => k === "dr")?.[1];
  assert.equal(dr, "https://news.example/");
});

test("GA on the wire: copies, clicks and a history change on /tool/ stay clean", async (t) => {
  const r = await visit(`/tool/?lang=en&ref=${PROBE}`, {
    act: async (page) => {
      await page.evaluate(() => (document.querySelector("[data-copy]") as HTMLElement | null)?.click());
      await page.evaluate((line, probe) => {
        // the worst case: something on the page puts private text in the address
        history.pushState(null, "", `?text=${encodeURIComponent(line)}&p=${probe}#${probe}`);
        history.replaceState(null, "", `?text=${encodeURIComponent(line)}`);
        dispatchEvent(new PopStateEvent("popstate"));
      }, LINE, PROBE);
    },
  });
  if (!assertClean(r, "tool")) return t.skip("gtag.js unreachable from this machine (runs in CI)");
  const before = r.hits.slice(0, r.afterLoad);
  assert.equal(pageViews(before), 1, "one page view per load");
  assert.ok(r.hits.some((h) => h.params.some(([k, v]) => k === "en" && v === "code_copied")), "the copy was counted");
});
