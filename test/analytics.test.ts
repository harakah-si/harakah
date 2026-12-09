// Google Analytics 4 on harakah.si (site-src/analytics.js): loads only on the production host, skips GPC/DNT and
// European visitors, sends one sanitized page view, and only allowlisted events with short fixed values. Copied text,
// commands as typed and waitlist emails never reach it. Run in a VM with a fake browser, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";

const SRC = fs.readFileSync("site-src/analytics.js", "utf8");

type Opts = { href?: string; zone?: string; gpc?: boolean; dnt?: string; referrer?: string; title?: string; lang?: string; selection?: string; withWaitlist?: boolean };

function page(o: Opts = {}) {
  const url = new URL(o.href ?? "https://harakah.si/");
  const scripts: string[] = [];
  const listeners: Record<string, ((e: any) => void)[]> = {};
  const observers: (() => void)[] = [];
  const cls = (init: string[] = []) => { const s = new Set(init); return { contains: (c: string) => s.has(c), add: (c: string) => { s.add(c); observers.forEach((f) => f()); }, set: (c: string[]) => { s.clear(); c.forEach((x) => s.add(x)); observers.forEach((f) => f()); } }; };
  const form = { classList: cls(), querySelector: (_: string) => null as any };
  const msg = { classList: cls() };
  const document = {
    title: o.title ?? "Harakah",
    referrer: o.referrer ?? "",
    documentElement: { lang: o.lang ?? "ar", getAttribute: (k: string) => (k === "data-lang" ? o.lang ?? "ar" : null) },
    head: { appendChild: (s: any) => scripts.push(s.src) },
    createElement: () => ({}),
    querySelector: (sel: string) => (scripts.some((s) => sel.includes(s)) ? {} : null),
    getElementById: (id: string) => (o.withWaitlist ? (id === "waitlist" ? form : id === "wl-msg" ? msg : null) : null),
    addEventListener: (t: string, f: any) => { (listeners[t] ||= []).push(f); },
  };
  const w: any = {
    location: { href: url.href, protocol: url.protocol, hostname: url.hostname, host: url.host, pathname: url.pathname, search: url.search, hash: url.hash },
    navigator: { globalPrivacyControl: o.gpc ?? false, doNotTrack: o.dnt ?? null },
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: o.zone ?? "Asia/Riyadh" }) }) },
    document,
    getSelection: () => o.selection ?? "",
    MutationObserver: class { f: () => void; constructor(f: () => void) { this.f = f; } observe() { observers.push(this.f); } },
    Date, Math, Object, String, isFinite, URLSearchParams, URL,
    history: { state: null, replaced: [] as string[], replaceState(_s: unknown, _t: string, u: string) { this.replaced.push(u); } },
    winListeners: {} as Record<string, ((e: any) => void)[]>,
    addEventListener(t: string, f: any) { (this.winListeners[t] ||= []).push(f); },
  };
  w.window = w;
  vm.runInNewContext(SRC, w);
  // JSON round trip: values made inside the VM have its own Array/Object prototypes, which deepEqual tells apart
  const commands = (): any[][] => JSON.parse(JSON.stringify([...(w.dataLayer ?? [])].map((a: any) => [...a])));
  const events = () => commands().filter((a) => a[0] === "event").map((a) => [a[1], a[2]]);
  const fire = (type: string, e: any = {}) => (listeners[type] || []).forEach((f) => f(e));
  return { w, scripts, commands, events, fire, form, msg };
}

// a clicked element: closest(sel) walks a fake ancestor chain of {tag, id, cls, attrs}
function el(chain: { tag?: string; id?: string; cls?: string[]; attrs?: Record<string, string>; code?: string }[]) {
  const nodes = chain.map((n) => ({
    tagName: (n.tag ?? "div").toUpperCase(), id: n.id ?? "",
    classList: { contains: (c: string) => (n.cls ?? []).includes(c) },
    getAttribute: (k: string) => n.attrs?.[k] ?? null,
    hasAttribute: (k: string) => !!n.attrs && k in n.attrs,
    parentNode: null as any,
    querySelector: (s: string) => (s === "code" && n.code != null ? { textContent: n.code } : null),
    closest: null as any,
  }));
  const match = (n: (typeof nodes)[number], i: number, sel: string) => sel.split(",").map((s) => s.trim()).some((s) => {
    const c = chain[i];
    if (s.startsWith("#")) return c.id === s.slice(1);
    if (s.startsWith(".")) return (c.cls ?? []).includes(s.slice(1));
    if (s.startsWith("[")) return !!c.attrs && s.slice(1, -1) in c.attrs;
    return (c.tag ?? "div") === s;
  });
  nodes.forEach((n, i) => {
    n.parentNode = nodes[i + 1] ?? null;
    n.closest = (sel: string) => { for (let j = i; j < nodes.length; j++) if (match(nodes[j], j, sel)) return nodes[j]; return null; };
  });
  return nodes[0];
}

test("analytics: loads once on https://harakah.si with Google signals and ad personalization off", () => {
  const { w, scripts, commands, events } = page({ href: "https://harakah.si/en/?lang=en&utm_source=x&email=a@b.co#top", referrer: "https://news.example/story?id=5", lang: "en" });
  assert.deepEqual(scripts, ["https://www.googletagmanager.com/gtag/js?id=G-JKC6J9TEJW"]);
  const cmds = commands();
  assert.deepEqual(cmds[0], ["consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" }]);
  const config = cmds.find((a) => a[0] === "config");
  assert.equal(config[1], "G-JKC6J9TEJW");
  assert.equal(config[2].send_page_view, undefined, "GA sends the single page view itself");
  assert.equal(config[2].allow_google_signals, false);
  assert.equal(config[2].allow_ad_personalization_signals, false);
  // the cleaned page fields are set for every hit (GA's page view, history page views, events), before the config
  const set = cmds.filter((a) => a[0] === "set");
  assert.equal(set.length, 1);
  assert.ok(cmds.indexOf(set[0]) < cmds.indexOf(config));
  // and before 'js': after it, GA's own page view keeps the full address (caught with the real tag)
  assert.ok(cmds.indexOf(set[0]) < cmds.findIndex((a) => a[0] === "js"));
  assert.equal(set[0][1].page_location, "https://harakah.si/en/?lang=en");
  assert.equal(set[0][1].page_referrer, "https://news.example/");
  assert.equal(set[0][1].site_language, "en");
  assert.equal(events().filter((e) => e[0] === "page_view").length, 0, "no second page view sent by hand");
  // a second copy of the tag on the page does nothing
  vm.runInNewContext(SRC, w);
  assert.equal(scripts.length, 1);
  assert.equal(commands().filter((a) => a[0] === "config" || a[0] === "set").length, 2);
});

test("analytics: never loads off production, under GPC/DNT, for Europe or an unknown time zone", () => {
  const off: Opts[] = [
    { href: "http://harakah.si/" }, { href: "https://www.harakah.si/" }, { href: "https://main.harakah.pages.dev/" },
    { href: "http://localhost:4747/" }, { href: "http://127.0.0.1:8788/" }, { href: "https://harakah.si/api/waitlist" },
    { gpc: true }, { dnt: "1" }, { zone: "Europe/Berlin" }, { zone: "Atlantic/Canary" }, { zone: "Asia/Nicosia" }, { zone: "" },
  ];
  for (const o of off) {
    const { w, scripts } = page(o);
    assert.equal(scripts.length, 0, JSON.stringify(o));
    assert.equal(w.dataLayer, undefined, JSON.stringify(o));
    assert.equal(w.harakahTrack, undefined, JSON.stringify(o));
  }
  for (const zone of ["Asia/Riyadh", "Africa/Cairo", "America/New_York", "Asia/Dubai"]) assert.equal(page({ zone }).scripts.length, 1, zone);
});

test("analytics: same-site referrers keep the path only, other sites only their origin", () => {
  const { w } = page();
  const loc = { protocol: "https:", host: "harakah.si" };
  assert.equal(w.harakahAnalytics.cleanReferrer("https://harakah.si/tool/?lang=ar#x", loc), "https://harakah.si/tool/");
  assert.equal(w.harakahAnalytics.cleanReferrer("https://github.com/harakah-si/harakah/issues/9?q=secret", loc), "https://github.com/");
  assert.equal(w.harakahAnalytics.cleanReferrer("android-app://com.x", loc), "");
  assert.equal(w.harakahAnalytics.cleanLocation({ protocol: "https:", host: "harakah.si", pathname: "/mcp/", search: "?token=abc&lang=ar" }), "https://harakah.si/mcp/?lang=ar");
});

test("analytics: the allowlist drops unknown events, unknown parameters and free text", () => {
  const { w, events } = page();
  assert.equal(w.harakahTrack("custom_thing", {}), false);
  w.harakahTrack("code_copied", { copy_target: "check", method: "button", text: "npx harakah-fix check ./secret-app", email: "a@b.co" });
  w.harakahTrack("contact_clicked", { placement: "hello@harakah.si" });
  w.harakahTrack("demo_interaction", { action: "stack_tab", option: "a b c" });
  const ev = events().filter((e) => e[0] !== "page_view");
  assert.deepEqual(ev[0], ["code_copied", { copy_target: "check", method: "button", page_type: "landing" }]);
  assert.deepEqual(ev[1], ["contact_clicked", { page_type: "landing" }], "an address is not a placement value");
  assert.deepEqual(ev[2], ["demo_interaction", { action: "stack_tab", page_type: "landing" }]);
});

test("analytics: copies report which command it was from a fixed list, never the text", () => {
  const { w, events, fire } = page({ href: "https://harakah.si/tool/" });
  const button = (code: string) => el([{ tag: "button", cls: ["copy"], attrs: { "data-copy": "" } }, { tag: "div", code }]);
  fire("click", { target: button("npx -y -p harakah-fixer harakah-fix doctor") });
  fire("click", { target: button("npm install -D harakah-fixer") });
  fire("click", { target: button("echo my-private-path") });
  const { commandOf } = w.harakahAnalytics;
  assert.equal(commandOf("npx -y -p harakah-fixer harakah-fix check ./my-remotion-app"), "check");
  assert.equal(commandOf("https://mcp.harakah.si/mcp"), "mcp_url");
  const sel = page({ href: "https://harakah.si/mcp/", selection: "https://mcp.harakah.si/mcp" });
  sel.fire("copy");
  const plain = page({ selection: "some Arabic text حركة the user selected" });
  plain.fire("copy");
  const ev = events().filter((e) => e[0] !== "page_view" && e[0] !== "documentation_viewed");
  assert.deepEqual(ev, [
    ["code_copied", { copy_target: "doctor", method: "button", page_type: "tool" }],
    ["code_copied", { copy_target: "npm_install", method: "button", page_type: "tool" }],
    ["code_copied", { copy_target: "other", method: "button", page_type: "tool" }],
  ]);
  assert.deepEqual(sel.events().filter((e) => e[0] === "mcp_url_copied"), [["mcp_url_copied", { method: "selection", page_type: "mcp" }]]);
  assert.equal(plain.events().filter((e) => e[0] !== "page_view").length, 0, "copying ordinary text sends nothing");
  for (const e of [...events(), ...sel.events(), ...plain.events()]) assert.doesNotMatch(JSON.stringify(e), /my-private-path|my-remotion-app|حركة|mcp\.harakah\.si\/mcp/);
});

test("analytics: doc pages count a view; links and controls are reported by kind and place", () => {
  const doc = page({ href: "https://harakah.si/privacy/" });
  assert.deepEqual(doc.events().filter((e) => e[0] === "documentation_viewed"), [["documentation_viewed", { doc: "privacy", page_type: "privacy" }]]);
  const { events, fire } = page();
  fire("click", { target: el([{ tag: "a", attrs: { href: "https://github.com/harakah-si/harakah" } }, { tag: "header" }]) });
  fire("click", { target: el([{ tag: "a", attrs: { href: "https://github.com/harakah-si/harakah/tree/main/fixtures/remotion" } }, { tag: "section" }]) });
  fire("click", { target: el([{ tag: "a", attrs: { href: "https://github.com/harakah-si/harakah/issues/new" } }, { tag: "footer" }]) });
  fire("click", { target: el([{ tag: "a", attrs: { href: "https://www.npmjs.com/package/harakah-fixer" } }, { tag: "footer" }]) });
  fire("click", { target: el([{ tag: "a", attrs: { href: "mailto:hello@harakah.si?subject=Hi" } }, { tag: "div", id: "pro" }]) });
  fire("click", { target: el([{ tag: "a", cls: ["btn", "p"], attrs: { href: "/tool/?lang=ar" } }, { tag: "div", cls: ["cta"] }]) });
  fire("click", { target: el([{ tag: "a", attrs: { href: "/mcp/" } }, { tag: "footer" }]) });
  fire("click", { target: el([{ tag: "button", attrs: { "data-v": "dark" } }, { tag: "div", id: "theme", cls: ["seg"] }]) });
  fire("click", { target: el([{ tag: "button", attrs: { "data-v": "remotion" } }, { tag: "div", id: "reel", cls: ["seg"] }]) });
  fire("click", { target: el([{ tag: "button", attrs: { "data-t": "GSAP" } }, { tag: "div", id: "vt-tabs" }]) });
  fire("click", { target: el([{ tag: "a", attrs: { href: "https://evil.example/?q=1" } }]) });
  assert.deepEqual(events().filter((e) => e[0] !== "page_view"), [
    ["github_clicked", { placement: "header", link_type: "repo", page_type: "landing" }],
    ["github_clicked", { placement: "body", link_type: "source", page_type: "landing" }],
    ["github_clicked", { placement: "footer", link_type: "issues", page_type: "landing" }],
    ["external_link_clicked", { placement: "footer", destination: "npm", page_type: "landing" }],
    ["contact_clicked", { placement: "pro", page_type: "landing" }],
    ["tool_cta_clicked", { placement: "hero", target: "tool_page", page_type: "landing" }],
    ["doc_link_clicked", { doc: "mcp", page_type: "landing" }],
    ["preference_changed", { setting: "theme", option: "dark", page_type: "landing" }],
    ["demo_interaction", { action: "reel_view", option: "remotion", page_type: "landing" }],
    ["demo_interaction", { action: "stack_tab", option: "gsap", page_type: "landing" }],
  ]);
});

test("analytics: the waitlist reports a sign-up once and failures by reason, never the address", () => {
  const p = page({ withWaitlist: true });
  p.msg.classList.set(["wl-msg", "err"]);
  p.form.classList.add("done");
  p.msg.classList.set(["wl-msg", "ok"]);
  p.msg.classList.set(["wl-msg", "ok"]);
  assert.deepEqual(p.events().filter((e) => e[0] !== "page_view"), [
    ["waitlist_error", { reason: "not_saved", page_type: "landing" }],
    ["generate_lead", { form_type: "waitlist", page_type: "landing" }],
  ]);
});

test("analytics: the built site tags the landing, /tool/ and doc pages once each, and not the 404", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "hz-ga-"));
  execFileSync(process.execPath, ["scripts/build-static.mjs"], { env: { PATH: process.env.PATH!, HARAKAH_SITE_OUT: out, SITE_ORIGIN: "https://harakah.si" }, encoding: "utf8" });
  assert.equal(fs.readFileSync(path.join(out, "analytics.js"), "utf8"), SRC);
  for (const f of ["index.html", "en/index.html", "tool/index.html", "privacy/index.html", "terms/index.html", "support/index.html", "mcp/index.html"]) {
    const html = fs.readFileSync(path.join(out, f), "utf8");
    assert.equal(html.split('<script defer src="/analytics.js"></script>').length - 1, 1, f);
    assert.doesNotMatch(html, /googletagmanager\.com\/gtm\.js|GTM-/, `${f}: no Tag Manager container next to gtag`);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(out, "404.html"), "utf8"), /analytics\.js/);
  fs.rmSync(out, { recursive: true, force: true });
});

test("analytics: GA's site-search parameters leave the address before gtag loads; the rest stays", () => {
  const { w } = page({ href: "https://harakah.si/tool/?lang=en&q=%D9%85&ref=x&keyword=y#k" });
  assert.deepEqual(w.history.replaced, ["/tool/?lang=en&ref=x#k"]);
  const clean = page({ href: "https://harakah.si/?lang=ar" }).w;
  assert.deepEqual(clean.history.replaced, []);
});

test("analytics: back/forward and #fragment moves are held from gtag while the address carries more than ?lang=", () => {
  let stopped = 0;
  const ev = { stopImmediatePropagation: () => { stopped++; } };
  const shared = page({ href: "https://harakah.si/?lang=ar&utm_source=x" }).w;
  shared.winListeners.popstate[0](ev);
  shared.winListeners.hashchange[0](ev);
  assert.equal(stopped, 2);
  const plain = page({ href: "https://harakah.si/?lang=ar" }).w;
  plain.winListeners.popstate[0](ev);
  plain.winListeners.hashchange[0](ev);
  assert.equal(stopped, 2);
});

test("analytics: a history change to an address with more than ?lang= skips gtag's history wrapper", () => {
  const { w } = page({ href: "https://harakah.si/tool/?lang=en" });
  const h = w.history;
  const seen: string[] = [];
  const orig = h.replaceState;                       // what gtag would save before wrapping
  h.replaceState = function (s: unknown, t: string, u: string) { seen.push(u); return orig.call(h, s, t, u); };
  h.replaceState(null, "", "?text=%D9%85");
  h.replaceState(null, "", "/tool/?lang=ar");
  assert.deepEqual(seen, ["/tool/?lang=ar"]);
  assert.deepEqual(h.replaced, ["?text=%D9%85", "/tool/?lang=ar"]);
});
