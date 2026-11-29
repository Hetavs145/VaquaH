# Deployment

Production runs on two Vercel projects connected to this GitHub repository. Pushing to `main` deploys both.

| Vercel project | Root directory | Framework | Production URL |
|----------------|----------------|-----------|----------------|
| `vaqua-h-frontend` | `frontend` | Vite (`npm run build`, output `dist`) | https://www.vaquah.in |
| `vaqua-h-backend` | `backend` | Node (Express, entry `server.js`) | https://vaqua-h-backend.vercel.app (API under `/api`) |

Firebase project: `vaquah-react` (Auth, Firestore, Storage).

Notes:
- `VITE_*` variables are baked into the frontend at build time. Redeploy the frontend after changing one.
- Backend variables apply on the next deployment (Vercel → Deployments → Redeploy, or push a commit).
- Both projects have Vercel Deployment Protection on preview URLs. Point webhooks and `VITE_API_BASE_URL` at production domains, not preview URLs.
- The frontend's Firebase variables are currently set for Production only, so preview builds show "App configuration missing". Add them to Preview too if you need working previews.

## Backend environment variables (`vaqua-h-backend`)

"Set" shows what is configured in Vercel Production as of 28 Nov 2026.

### Core

| Variable | Required | Set | What it does |
|----------|----------|-----|--------------|
| `FIREBASE_PROJECT_ID` | Yes | Yes | Firebase project for the Admin SDK (`vaquah-react`). |
| `FIREBASE_CLIENT_EMAIL` | Yes | Yes | Service account email. |
| `FIREBASE_PRIVATE_KEY` | Yes | Yes | Service account private key. Escaped `\n` is converted to newlines. Locally you can instead use `GOOGLE_APPLICATION_CREDENTIALS`. |
| `RAZORPAY_KEY_ID` | Yes | Yes | Razorpay key id. The frontend receives it from the server, so it always matches the secret. |
| `RAZORPAY_KEY_SECRET` | Yes | Yes | Razorpay secret: creates orders, verifies signatures, captures and refunds. |
| `RAZORPAY_WEBHOOK_SECRET` | Yes | Yes | Secret of the Razorpay webhook. Without it the webhook returns 503 and orders rely only on the browser's verify call. |

### AI (set at least one LLM provider; Groq is strongly recommended)

| Variable | Required | Set | What it does |
|----------|----------|-----|--------------|
| `GROQ_API_KEY` | Recommended | Yes | First LLM provider, and the only server speech-to-text (Whisper). Without it voice falls back to in-browser Whisper. |
| `GEMINI_API_KEY` | Optional | No | Google AI Studio key. Second provider; the largest free pool. |
| `CLOUDFLARE_ACCOUNT_ID` | Optional | Yes | Cloudflare Workers AI account (needs the token below). |
| `CLOUDFLARE_API_TOKEN` | Optional | Yes | Token with Workers AI permission. |
| `OPENROUTER_API_KEY` | Optional | Yes | OpenRouter `:free` models; last fallback. |
| `OPENCODE_API_KEY` | Optional | No | OpenCode provider; only used if added to `LLM_PROVIDERS`. |
| `LLM_PROVIDERS` | Optional | No | Provider order, default `groq,gemini,cloudflare,openrouter`. |
| `GROQ_MODELS`, `GEMINI_MODELS`, `CLOUDFLARE_MODELS`, `OPENROUTER_MODELS`, `OPENCODE_MODELS` | Optional | No | Comma-separated model lists overriding the defaults in `backend/lib/llm.js`. |
| `LLM_TIMEOUT_MS` | Optional | No | Per-request timeout, default 20000 (streaming uses at least 45000). |
| `GROQ_STT_MODEL` | Optional | No | Whisper model, default `whisper-large-v3-turbo`. |
| `KB_RUNTIME_EMBEDDINGS` | Optional | No | Any value turns on semantic search at runtime (adds cold-start time). Default: keyword retrieval only. |
| `HF_CACHE_DIR` | Optional | No | Model cache directory for runtime embeddings (default `/tmp/hf-cache` on Vercel). |
| `VAQUAH_PRONUNCIATION` | Optional | No | How "VaquaH" is spoken by TTS. Default `Veh-kwa` (the owner's "vae-qua"); only set it to change that. Text on screen is unchanged. |
| `TTS_PRONUNCIATIONS` | Optional | No | JSON map of word → spoken form, e.g. `{"AMC":"A M C"}`. Overrides the above. |

### Other

| Variable | Required | Set | What it does |
|----------|----------|-----|--------------|
| `ADMIN_BOOTSTRAP_SECRET` | Optional | No | Enables `POST /api/admin/users/grant-admin` (header `x-admin-secret`) to set the `role: admin` custom claim. Leave unset when not in use. |
| `PORT` | Optional | No | Local port, default 5001. Not needed on Vercel. |

`VERCEL` is set by Vercel automatically.

## Frontend environment variables (`vaqua-h-frontend`)

| Variable | Required | Set | What it does |
|----------|----------|-----|--------------|
| `VITE_FIREBASE_API_KEY` | Yes | Yes | Firebase web config. The app shows a configuration error if any required Firebase variable is missing. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Yes | Yes | Firebase web config. |
| `VITE_FIREBASE_PROJECT_ID` | Yes | Yes | Firebase web config. |
| `VITE_FIREBASE_STORAGE_BUCKET` | Yes | Yes | Firebase web config. |
| `VITE_FIREBASE_APP_ID` | Yes | Yes | Firebase web config. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Recommended | Yes | Firebase web config. |
| `VITE_FIREBASE_MEASUREMENT_ID` | Optional | Yes | Firebase web config. |
| `VITE_API_BASE_URL` | Yes | Yes | Backend base URL including `/api`, e.g. `https://vaqua-h-backend.vercel.app/api`. If unset, the app uses `http://localhost:5001/api` on localhost and `/api` elsewhere, which does not exist on the frontend project. |
| `VITE_RAZORPAY_KEY_ID` | Optional | Yes | Only used to show the "test mode" note before the server answers. The real key comes from the backend. |
| `VITE_CLARITY_PROJECT_ID` | Optional | No | Microsoft Clarity project id. Unset = no analytics. |

## GitHub Actions: knowledge refresh

Workflow: `.github/workflows/refresh-kb.yml`. Configure under GitHub → Settings → Secrets and variables → Actions.

| Name | Type | Required | What it does |
|------|------|----------|--------------|
| `FIREBASE_WEB_API_KEY` | Secret | Yes | Public web API key (same value as `VITE_FIREBASE_API_KEY`), used to read the catalogue through Firestore REST. |
| `GROQ_API_KEY` | Secret | Optional | Enables answer checks in the eval. Without any LLM key the eval checks retrieval only. |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | Optional | Answer checks via Cloudflare (with the token). |
| `CLOUDFLARE_API_TOKEN` | Secret | Optional | As above. |
| `OPENROUTER_API_KEY` | Secret | Optional | Answer checks via OpenRouter. |
| `FIREBASE_PROJECT_ID` | Variable | Optional | Default `vaquah-react`. |
| `SITE_URL` | Variable | Optional | Site to crawl, default `https://www.vaquah.in`. |
| `EVAL_MIN_PASS_RATE` | Variable | Optional | Minimum eval pass rate, default `0.8`. |

The workflow needs `contents: write` (already declared) so it can push the refreshed `backend/data/*.json` to `main`. That push triggers a backend redeploy.

## Firebase

Rules and indexes live in the repo root. `.firebaserc` points at `vaquah-react`.

```bash
npm install -g firebase-tools
firebase login
firebase deploy --only firestore:rules,firestore:indexes   # Firestore
firebase deploy --only storage                             # Storage rules
```

Deploy rules whenever `firestore.rules`, `firestore.indexes.json` or `storage.rules` change. Vercel does not deploy them.

Service account for the backend: Firebase console → Project settings → Service accounts → Generate new private key. Copy `project_id`, `client_email` and `private_key` into the three `FIREBASE_*` variables.

Making someone an admin:
1. Admin UI: set `role: "admin"` on their `users/{uid}` document in the Firestore console.
2. Backend admin API (optional): set `ADMIN_BOOTSTRAP_SECRET`, then
   `curl -X POST https://vaqua-h-backend.vercel.app/api/admin/users/grant-admin -H "x-admin-secret: <secret>" -H "Content-Type: application/json" -d '{"email":"<user email>"}'`.
   The user must sign out and in again. Unset the secret afterwards.

## Razorpay webhook

Do this once in test mode and again in live mode (each mode has its own webhooks and secret).

1. Razorpay Dashboard → Account & Settings → Webhooks → Add New Webhook.
2. URL: `https://vaqua-h-backend.vercel.app/api/payments/razorpay/webhook`.
3. Secret: generate a long random string and save it as `RAZORPAY_WEBHOOK_SECRET` on the backend.
4. Events: `payment.captured` and `order.paid` (`payment.authorized` is also handled).
5. Redeploy the backend, then make a test payment and check the webhook's delivery log in Razorpay shows 200.

## Microsoft Clarity

1. Create a project at https://clarity.microsoft.com for `www.vaquah.in`.
2. Copy the project id (Settings → Overview, or the id in the tracking code URL) into `VITE_CLARITY_PROJECT_ID` on `vaqua-h-frontend`, then redeploy.
3. In Clarity → Settings → Masking, choose **Strict**. The site also marks sensitive areas with `data-clarity-mask`.
4. Do not add Clarity's tracking script to `index.html`. The app loads it only after consent.
5. Check: accept analytics in the cookie banner, browse a few pages, and confirm the session appears in Clarity after a few minutes.

## Vercel deploy limit (free plan)

The Hobby plan allows **100 deployments per rolling 24 hours for the whole team** (both VaquaH projects plus any other project in the team, previews included). Past that, merges to `main` are not deployed and the API answers `api-deployments-free-per-day`; the next deploy is possible once enough of the last day's deployments are more than 24 hours old (redeploy `main` from the dashboard then).

To stay under it:
- `frontend/vercel.json` and `backend/vercel.json` turn off automatic deployments for `claude/**` branches (`git.deploymentEnabled`). Those are working branches; changes are tested locally and go live when merged to `main`. Other branches still get previews.
- Both projects have **"Skip deployments when there are no changes to the root directory or its dependencies"** on (Settings → Build and Deployment → Root Directory). A commit that only touches `backend/` doesn't rebuild the frontend and vice versa. This relies on the root `package.json` workspaces (`frontend`, `backend`); neither app reads files outside its own folder.
- The knowledge-refresh workflow commits to `main` only when the index changed, which now redeploys just the backend.

## Verify a deployment

```bash
curl https://vaqua-h-backend.vercel.app/health
curl https://vaqua-h-backend.vercel.app/api/chat/status        # chunk count and knowledge freshness
curl https://vaqua-h-backend.vercel.app/api/voice/llm-status   # configured LLM providers
```

Then on https://www.vaquah.in: sign in, open the chat and ask a question, add a product to the cart and reach the Razorpay screen.

## Render (second backend host)

A Render web service named **VaquaH-Backend** (`srv-d4sup7h5pdvs73e5useg`, free plan, Singapore) is configured in the Render dashboard, not in the repo. It auto-deploys `main` with root directory empty (the repo root), build command `npm install` and start command `npm start`.

- **Why every deploy fails ("Deploy failed for VaquaH-Backend" emails):** the build succeeds, but the repo-root `package.json` is the workspace file and has no `start` script, so `npm start` exits with `Missing script: "start"`. Checked in the Render deploy logs on 29 Nov 2026; every deploy since at least 28 Nov is `update_failed`. (The earlier note blaming `backend/package-lock.json` was wrong: Render never runs `npm ci` there.)
- **Decision (29 Nov 2026): suspend it, don't fix it.** The live site only calls `https://vaqua-h-backend.vercel.app/api`, the Razorpay webhook points at Vercel, and nothing in the repo or the production bundle uses `vaquah-backend.onrender.com`. A second copy of the backend would also run the scheduled jobs (order cleanup, health monitor) against the same Firestore. Suspend it in the Render dashboard (service → Settings → Suspend) or turn off Auto-Deploy to stop the emails.
- If it is ever needed again: set Root Directory to `backend`, build `npm ci`, start `npm start`, give it the same environment variables as Vercel, and add its URL to `CORS_ORIGINS` only if the frontend should call it.
- After changing backend dependencies, regenerate the backend lock file **outside the workspace** so the root lock isn't touched: copy `backend/` to a temp folder, run `npm install --package-lock-only` there, then copy `package-lock.json` back. Check with `npm ci` in the temp copy.

## Legacy self-hosting files

`docker-compose.yml`, `docker.env.example`, `infra/` (Dockerfiles, Nginx, Kubernetes, Python autoscaler), `public_html/` (PHP Razorpay endpoints), `functions/` and `backend/functions/` are from earlier versions. They are not used by the current production deployment and are not kept in sync with the code.
