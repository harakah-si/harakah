# Website analytics (harakah.si)

Two separate measurements, kept apart on purpose:

| What | Where | Measures |
| --- | --- | --- |
| Website engagement | Google Analytics 4, property stream `G-JKC6J9TEJW` (`site-src/analytics.js`) | Visits to harakah.si and what people do there: copy a command, open the tool page, click GitHub, join the Pro waitlist |
| Hosted tool usage | Cloudflare Analytics Engine, dataset `harakah_mcp_usage` (`mcp/`, see [MCP-USAGE.md](MCP-USAGE.md)) | Real `check_arabic` / `fix_arabic` calls at mcp.harakah.si, anonymous counts only |

A website event never means the tool ran. Copying `https://mcp.harakah.si/mcp` (`mcp_url_copied`) is interest; an MCP call in Analytics Engine is use. Cloudflare Web Analytics (cookieless page views) also stays on.

## When GA4 loads

`scripts/build-static.mjs` copies `site-src/analytics.js` to `/analytics.js` and adds one `<script defer src="/analytics.js">` to `/`, `/en/`, `/tool/`, `/mcp/`, `/privacy/`, `/terms/` and `/support/` (not the 404). The script then loads gtag.js only when all of these hold:

- the page is `https://harakah.si` (not localhost, `harakah-fix serve`, `*.pages.dev` previews or any other host), and not under `/api/`;
- the browser sends neither Global Privacy Control nor Do Not Track;
- the device time zone is known and not in Europe (the site has no consent banner).

It sets Consent Mode defaults (ads denied), turns off Google signals and ad personalization, gives GA the cleaned page fields with `gtag('set', …)` before `gtag('js')` so they apply to every hit, lets GA send its one page view, and never initialises twice. (GA sends a page view by itself even with `send_page_view: false`, and reads the browser's full address for any hit the cleaned fields are not set on; the live check on 2026-12-09 found both, so the script no longer sends a page view of its own. A set placed after `gtag('js')` still let GA's own page view carry the full address; `test/analytics-network.test.ts` runs the real tag in Chromium, catches every GA request and fails on any query, fragment or Arabic in a hit.) gtag.js is used directly; the Tag Manager container `GTM-N7RHJN67` is not loaded, so nothing is counted twice.

## What GA4 can never see

`page_location` keeps only the path and `?lang=`; `page_referrer` keeps a same-site path or another site's origin. Every event goes through an allowlist of names and parameters whose values must be short ASCII tokens. Copies are reported as which command they were (`check`, `fix`, `gate`, `doctor`, `serve`, `npm_install`, `mcp_url`, `other`), never the copied text. The waitlist reports success or failure, never the email.

## Events

| Event | Parameters | Fires when |
| --- | --- | --- |
| `page_view` | `page_location`, `page_referrer`, `page_title` | once per page, sent by GA |
| `documentation_viewed` | `doc` (tool, mcp, privacy, terms, support) | a doc page opens |
| `code_copied` | `copy_target`, `method` (button, selection) | a command is copied |
| `mcp_url_copied` | `method` | the connector URL is copied |
| `tool_cta_clicked` | `placement`, `target` | an "Install & run" / "Open the tool" button |
| `doc_link_clicked` | `doc` | a link to /tool/, /mcp/, /privacy/, /terms/ or /support/ |
| `github_clicked` | `placement`, `link_type` (repo, source, issues) | a link to the GitHub repo |
| `external_link_clicked` | `placement`, `destination` (npm, x) | npm or X links |
| `contact_clicked` | `placement` | a mailto link |
| `preference_changed` | `setting` (lang, theme, digits), `option` | the page controls |
| `demo_interaction` | `action` (reel_view, panel_view, stack_tab, fix_toggle, video_toggle), `option` | the demos |
| `generate_lead` | `form_type` (waitlist) | a waitlist sign-up is saved |
| `waitlist_error` | `reason` (invalid, not_saved) | a sign-up is refused or not saved |

Every event also carries `page_type` (landing, landing_en, tool, mcp, privacy, terms, support). Tests: `test/analytics.test.ts`.
