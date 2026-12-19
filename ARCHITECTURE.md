# Meteor Architecture

Permanent technical reference for Meteor. Update this file in the same commit whenever a route, binding, secret, data table, workflow, or rule below changes. `tests/architecture-doc.test.js` fails when the code and this file drift apart.

Never write secret values, tokens, or personal endpoints in this file.

## 1. System overview

Meteor is one Cloudflare Worker named `meteor` (`wrangler.jsonc`, entry `worker/index.js`) that serves two things:

- **Static site.** Every file in the repo root is uploaded as an asset through the `ASSETS` binding, except the paths listed in `.assetsignore`. Pages are plain HTML, CSS, and ES modules with no build step, except the math cards (`npm run build:math`).
- **API.** Requests under `/api/*` run the worker first (`run_worker_first`). Everything else is served from assets with `html_handling: auto-trailing-slash` and `not_found_handling: 404-page`.

Production site: `https://meteor.fqh.workers.dev`. It is the only site with a working API.

GitHub Pages is turned off for this repo, so `https://meteor-chat.github.io` returns 404. Do not turn it back on: it can only serve a static copy without the worker, where chat, Meet, Drop, and billing do not work.

## 2. Repository map

| Path | Purpose |
| --- | --- |
| `index.html`, `*.html` | Feature pages. Most features also ship `<name>/index.html` so `/name/` works. Each pair must keep the same content |
| `src/<feature>/` | Browser modules per feature: `agent`, `ai`, `chat`, `control`, `core`, `dl`, `doc`, `drop`, `lab`, `math`, `meet`, `plot`, `pro`, `record`, `scan`, `studio`, `sudoku`, `tablesync`, `think` |
| `src/core/catalog.js` | Single source for the Tools, Learn, Explore, and Think hubs and the All Features page |
| `styles/` | One stylesheet per feature |
| `worker/` | Cloudflare Worker code. Never served as an asset |
| `bridge/` | npm package `meteor-control-bridge`: local Node helper that turns Control commands from the phone into mouse, keyboard, media, and clipboard input. Never served as an asset, see section 7 for releases |
| `agent-bridge/` | npm package `meteor-agent-bridge`: local Node helper for `/agent` providing root-jailed workspace access and live terminal execution over `127.0.0.1:47891` with session token auth. Never served as an asset |
| `migrations/` | D1 schema migrations |
| `tests/` | Vitest suites. `tests/helpers/` holds shared mocks |
| `scripts/` | Build and sync scripts (math cards, Artificial Analysis snapshot) |
| `evals/` | Live eval suite for Meteor Agent (`npm run eval:agent`): repo fixtures, tasks, deterministic checks, and a runner that calls the local worker code with keys from `.dev.vars`. Never run by `npm test` or CI, never served as an asset, results go to the git-ignored `evals/results/`. See `evals/README.md` |
| `proofs/` | Lean proofs and the Meet security audit |
| `vendor/`, `fonts/`, `assets/` | Third party libraries, fonts, images, and data snapshots |
| `.github/workflows/` | CI and scheduled jobs, see section 7 |

About 6,400 files under `node_modules/` were committed in October 2026 even though `.gitignore` lists the folder. CI reinstalls them with `npm ci`, and `.assetsignore` keeps them out of the deploy. Removing them from git is open debt.

## 3. API routes

| Route | Handler | Origin check | Notes |
| --- | --- | --- | --- |
| `/api/chat` | `worker/chat-proxy.js` | Yes | Streams chat completions and `agent` tool-calling turns. Pro users get the `pro` route |
| `/api/meet/ice` | `handleIceRequest` in `worker/meet-room-core.js` | Yes, in `worker/index.js` | STUN list plus optional TURN (including Cloudflare Realtime TURN) |
| `/api/meet/sfu/sessions/new`, `/api/meet/sfu/sessions/{id}/tracks/new`, `/api/meet/sfu/sessions/{id}/renegotiate`, `/api/meet/sfu/sessions/{id}/tracks/close` | `handleMeetSfuRequest` in `worker/meet-sfu-route.js` | Yes | Proxies Cloudflare Realtime SFU calls for Meet |
| `/api/drop/ice` | same | Yes | |
| `/api/tablesync/ice` | same | Yes | |
| `/api/control/ice` | same | Yes | |
| `/api/meet/room/{code}` | `MeetRoom` Durable Object named `{code}` | Yes | WebSocket signaling |
| `/api/drop/nearby` | `MeetRoom` named `DROP-LAN:{hash of client IP}` | Yes | `worker/drop-route.js` |
| `/api/drop/room/{code}` | `MeetRoom` named `DROP-ROOM:{code}` | Yes | |
| `/api/tablesync/room/{code}` | `MeetRoom` named `TABLESYNC-ROOM:{code}` | Yes | `worker/tablesync-route.js` |
| `/api/control/room/{code}` | `MeetRoom` named `CONTROL-ROOM:{code}` | Yes | `worker/control-route.js`. The laptop locks the room with a random PIN that travels only inside the QR link |
| `/api/dl/health`, `/api/dl/info`, `/api/dl/download` | `worker/dl-route.js` | Yes | Media Downloader. Forwards to the external yt-dlp backend at `YTDLP_BACKEND_URL` |
| `/api/billing/webhook` | `worker/billing-route.js` | No, Midtrans calls it | POST only. Midtrans signature check |
| `/api/billing/checkout`, `/api/billing/order-status`, `/api/billing/activate`, `/api/billing/me` | `worker/billing-route.js` | Yes | |
| Any other `/api/*` | `worker/index.js` | | 404 JSON |

`isAllowedOrigin` lives in `worker/proxy-http.js`. It allows the same origin, localhost to localhost, origins in `ALLOWED_ORIGINS`, and requests with no `Origin` but `Sec-Fetch-Site: same-origin`. It blocks cross site browsers only. A script can forge `Origin`, so it is not authentication.

Room codes never contain `:`, so Meet rooms cannot collide with the prefixed Drop, TableSync, and Control rooms that share the same Durable Object class.

## 4. Bindings, secrets, and data

### Bindings (`wrangler.jsonc`)

| Binding | Type | Use |
| --- | --- | --- |
| `AI` | Cloudflare Workers AI | Last-resort serverless edge fallback when external free providers fail or hit rate limits |
| `ASSETS` | Static assets | The site |
| `DB` | D1 database `meteor-db` | Billing: `payments`, `licenses`, `usage_daily` |
| `MEET_ROOMS` | Durable Object class `MeetRoom` (SQLite) | Meet, Drop, TableSync, and Control rooms |

### Secrets and variables

Set with `npx.cmd wrangler secret put NAME`. Local values go in `.dev.vars` (see `.dev.vars.example`), which is never committed or served.

| Name | Required | Use |
| --- | --- | --- |
| `GROQ_API_KEYS` | No | Comma separated Groq keys for primary fast Free Tier (`GROQ_API_KEY` is the single key form) |
| `OPENROUTER_API_KEYS` | No (or `AI` binding / other free keys) | Comma separated keys for the OpenRouter pool and the `pro` route. `OPENROUTER_API_KEY` is the single key form |
| `GEMINI_API_KEYS` | No | Google AI Studio fallback (Gemma 4 / Gemini 2.5). `GEMINI_API_KEY` is the single key form |
| `ZAI_API_KEYS` | No | Z.ai GLM Flash fallback (`ZAI_API_KEY` is the single key form) |
| `ALLOWED_ORIGINS` | No | Extra origins allowed by `isAllowedOrigin` |
| `MIDTRANS_SERVER_KEY` | For billing | Snap checkout and webhook signature |
| `MIDTRANS_IS_PRODUCTION` | For billing | `true` uses the production Snap endpoint |
| `PRO_SESSION_SECRET` | For billing | Signs the `meteor_pro` cookie |
| `TURN_URL`, `TURN_STATIC_SECRET` | No | Own coturn server. Mints 300 second credentials |
| `TURN_USERNAME`, `TURN_CREDENTIAL` | No | Fixed TURN account. Testing only |
| `METERED_TURN_URL` | No | Metered.ca credential endpoint |
| `TURN_ICE_SERVERS` | No | Raw JSON list of ICE servers |
| `YTDLP_BACKEND_URL` | For `/dl` | Base URL of the yt-dlp media backend |
| `YTDLP_BACKEND_SECRET` | For `/dl` | Shared secret sent to the yt-dlp backend |
| `CF_SFU_APP_ID` | For Meet SFU | Cloudflare Realtime Calls app ID used by `/api/meet/sfu/*` |
| `CF_SFU_APP_TOKEN` | For Meet SFU | Cloudflare Realtime Calls API token for SFU session and track calls |
| `CF_TURN_TOKEN_ID` | No | Cloudflare Realtime TURN token ID. Generates 86400 second ICE credentials |
| `CF_TURN_API_TOKEN` | No | Cloudflare Realtime TURN API token paired with `CF_TURN_TOKEN_ID` |
| `MEET_ALERT_WEBHOOK` | No | Discord webhook URL. A cron every 30 minutes (`worker/meet-health.js`) posts here when the TURN relay goes down or recovers. State lives in the D1 table `meet_health` |

### Data

- D1 schema: `migrations/0001_billing.sql`. Apply new migrations by hand with `npx.cmd wrangler d1 migrations apply meteor-db --remote` before deploying code that needs them.
- `MeetRoom` stores only room access state (`ctx.storage` key `room`: access mode, salted PIN hash, host key, recent PIN failures, admitted session ids). Chat, signaling, and media are never stored. Media is peer to peer.
- The browser keeps only small preferences in `localStorage`: theme, recent command palette entries, Meet and Drop display names, TableSync identity, Sudoku stats, Think cognitive immunity profile (`meteor_think_profile_v1`), and layout sizes. Chat history is not persisted. There are no user accounts.

## 5. Regression invariants

Breaking any of these has caused or would cause a real incident. Each row names the test that guards it.

| # | Rule | Why | Guarded by |
| --- | --- | --- | --- |
| 1 | The Midtrans webhook answers `200` for an empty body or an `order_id` starting with `payment_notif_test_` before it checks the signature | The Midtrans dashboard Test button sends an unsigned ping and marks the URL broken on any non 2xx answer | `tests/billing.test.js` |
| 2 | Real Midtrans notifications with a bad signature get `403` and never touch D1 | Otherwise anyone could issue Pro licenses | `tests/billing.test.js` |
| 3 | No model id, vendor name, or `:free` pool hint reaches any served file, chat response, or error | Product rule. The model list changes often and users only see Meteor | `tests/no-model-leak.test.js`, `tests/worker-sse-scrub.test.js`, `tests/worker-chat-errors.test.js` |
| 4 | Pro models live in their own tier, are aliased like free models, and are used only by the `pro` route | Free users must never consume paid quota | `tests/worker-model-pool.test.js` |
| 5 | Every `/api/*/ice` route calls `isAllowedOrigin` | TURN credentials must not be readable by other websites | `tests/meet-security.test.js` |
| 6 | Peer text in Meet (names, chat, knocks) is set with `textContent` or `appendSafeLinkedText`, never `innerHTML` | Stored XSS between meeting participants | `tests/meet-security.test.js`, `tests/meet-access-ui.test.js` |
| 7 | Broadcasts carry only public peer fields. The private `sid` is never sent to other peers | A leaked `sid` lets a peer evict its owner through the reconnect dedupe | `tests/meet-security.test.js` |
| 8 | The room PIN is stored only as a salted hash and never appears in any message | PINs would leak to every participant | `tests/meet-access.test.js` |
| 9 | Pending sockets in PIN or approval rooms receive no broadcast and cannot relay signaling | A locked room must stay closed until admitted | `tests/meet-access.test.js`, `tests/meet-waiting-room.test.js` |
| 10 | Connect and message rate limits stay in place, and join codes shorter than 6 characters are refused | Room enumeration and flooding | `tests/meet-security.test.js` |
| 11 | `.assetsignore` keeps `worker`, `tests`, `bridge`, `agent-bridge`, `.dev.vars`, and this file out of the deploy | Server code and secrets must never be served | `tests/worker-chat-errors.test.js`, `tests/architecture-doc.test.js` |
| 12 | Every `x.html` that has an `x/index.html` copy keeps the same content, ignoring line endings | `/x` and `/x/` are served from different files | `tests/architecture-doc.test.js` |
| 13 | Code files have zero comments and zero em dashes, CSS font weight stays at 600 or below, and files stay at 1000 lines or fewer | Repository style rules | Feature suites such as `tests/meet-app.test.js`, `tests/meteor-ui-shell.test.js`, `tests/doc-app.test.js` |
| 14 | The Control bridge listens only on `127.0.0.1`, refuses any `Origin` outside its allowlist and any non loopback `Host`, and accepts only validated commands from a fixed key and media list. The laptop forwards commands only from the paired phone | Any website open in the browser could otherwise move the mouse and type on the user's computer | `tests/control-bridge.test.js`, `tests/control-app.test.js` |

## 6. Working rules

- Run `npm run verify` (`npm run lint` and `npm run test:run`) before every push. Both must pass with zero errors.
- Keep the local pre-push hook active (`npm run hooks:install`, configured automatically by `npm install` via `.githooks/pre-push`) so broken commits cannot be pushed.
- Push after each finished task. Stage files by name, never `git add .`, and run `git pull --rebase --autostash origin main` first.
- Several sessions may edit this repo at the same time. Never commit or deploy files you did not change.
- Commit messages and identifiers are in English.

## 7. CI and deploy

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `.github/workflows/ci.yml` | Every push, pull request, and manual run | `npm ci`, `npm run lint`, and `npm run test:run` on Node 24. On `main`, a green run deploys with Wrangler 4.171.0 and runs a production smoke test |
| `.github/workflows/sync-aa.yml` | Daily at 00:15 UTC and manual | Refreshes `assets/data/aa-snapshot.json`, commits it, and dispatches `ci.yml` so the snapshot is deployed |

Deploy rules:

- Production deploys only through CI from a green `main`. The deploy job skips itself when a newer commit has reached `main`, and deploys never run in parallel.
- CI needs the GitHub Actions secrets `CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers", Meteor account only) and `CLOUDFLARE_ACCOUNT_ID`.
- The smoke test checks `/`, the ICE origin gate, and both Midtrans webhook cases. When it fails, roll back with `npx.cmd wrangler rollback`.
- Worker secrets are still set by hand with `wrangler secret put`, and D1 migrations are still applied by hand.
- The `meteor-control-bridge` npm package is published by hand from `bridge/` (`npm publish`, owner `faqiih`, 2FA by security key). Publish it before deploying a site change that needs a new bridge version, because the Control page shows `npx meteor-control-bridge@1`. Steps and the release checklist are in `bridge/README.md` and `bridge/QA-CHECKLIST.md`.
- Emergency manual deploy: only from a clean worktree of `origin/main` (`git worktree add --detach $env:TEMP\meteor-deploy-wt origin/main`, then `npx.cmd wrangler deploy` inside it), never from a working copy with uncommitted changes.
