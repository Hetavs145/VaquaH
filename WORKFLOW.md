# Development Workflow

## Branches and releases

- `main` is production. Every push to `main` deploys both Vercel projects.
- Work on a feature branch, open a pull request into `main`, and merge when it is reviewed.
- A GitHub Action commits refreshed knowledge (`chore: refresh chat knowledge base`) to `main` most nights. Pull before you push to avoid conflicts in `backend/data/`.
- Add a dated entry to [Update.md](Update.md) for user-visible changes.
- Changes to `firestore.rules`, `firestore.indexes.json` or `storage.rules` must be deployed with the Firebase CLI (see [DEPLOYMENT.md](DEPLOYMENT.md#firebase)).

## Run locally

Requires Node.js 20+.

```bash
git clone https://github.com/Hetavs145/VaquaH.git
cd VaquaH
npm install            # npm workspaces: installs frontend and backend too
```

Create `backend/.env`:

```bash
FIREBASE_PROJECT_ID=vaquah-react
FIREBASE_CLIENT_EMAIL=...
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
GROQ_API_KEY=...       # plus any other LLM keys you have
```

Create `frontend/.env`:

```bash
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=vaquah-react
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
# VITE_API_BASE_URL is optional locally: it defaults to http://localhost:5001/api
```

The full variable list is in [DEPLOYMENT.md](DEPLOYMENT.md). Never commit `.env` files.

Start both servers:

```bash
npm run dev                # backend http://localhost:5001 (nodemon), frontend http://localhost:8080 (Vite)
npm run dev:backend        # backend only
npm run dev:frontend       # frontend only
```

Other commands:

```bash
npm run build              # production build of the frontend (frontend/dist)
npm run lint               # ESLint on the frontend
```

Local development uses the real `vaquah-react` Firebase project and whatever Razorpay keys you put in `backend/.env`. Use Razorpay test keys locally. The webhook does not reach localhost; orders are completed by the browser's verify call or the status check.

Quick checks:

```bash
curl http://localhost:5001/health
curl http://localhost:5001/api/chat/status
curl http://localhost:5001/api/voice/llm-status
```

Chat and voice need a signed-in user, so test them in the browser.

## Edit the chat FAQ

The chat already knows everything on the live site and in the catalogue. Use `backend/content/faq.md` for questions the site does not answer.

1. Check Firestore → `chatMisses` for questions customers asked that the chat could not answer (`count` shows how often).
2. Add an entry to `backend/content/faq.md`:
   ```markdown
   ## Do you service central air conditioning?
   No, we currently service split and window ACs only.
   ```
   Each `## ` heading is the question; the text below it is the answer. Content inside `<!-- -->` is ignored.
3. Open a pull request. When it is merged to `main`, the knowledge refresh workflow runs, rebuilds the index, runs the eval and commits the result. The backend redeploys about a minute later.

Changing site copy (for example a policy page) needs no FAQ edit: once the frontend is deployed, the next nightly crawl picks it up. Run the workflow manually to pick it up sooner.

## Run the knowledge refresh manually

**On GitHub:** Actions → "Refresh chat knowledge base" → Run workflow (branch `main`). Manual runs are not strict, so a stale source does not fail the run.

**Locally** (from the repo root):

```bash
# 1. Catalogue from Firestore (public web API key)
FIREBASE_WEB_API_KEY=<web api key> node backend/scripts/fetch-catalog.js

# 2. Crawl the live site (needs Playwright + Chromium once)
npm install --no-save playwright@1.63.0
npx playwright install chromium
node backend/scripts/refresh-site.js                 # SITE_URL=http://localhost:8080 to crawl a local build

# 3. Build the index (downloads the embedding model on first run)
node backend/scripts/build-index.js                  # add --strict to fail on stale/missing sources

# 4. Eval (see below), then commit backend/data/*.json
node backend/scripts/eval.js
```

If step 1 or 2 fails, the script keeps the previous snapshot and exits successfully; check its output.

## Run the eval

```bash
node backend/scripts/eval.js
```

- Retrieval checks always run: the expected page must be among the top results.
- Answer checks run when an LLM key is in the environment (`GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, or `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN`). They look for required facts and make sure forbidden text (for example a hidden coupon code, markdown or URLs) is absent. Cases are skipped if every model is rate-limited.
- The run fails if any `critical` case fails or the pass rate is below `EVAL_MIN_PASS_RATE` (default `0.8`).

Add cases to `backend/eval/questions.json`:

```json
{ "id": "warranty", "q": "Do your services come with a warranty?",
  "retrieval": { "anyUrl": ["^/warranty"] },
  "answer": { "mustInclude": ["30"], "hasSources": true } }
```

Fields: `retrieval.anyUrl` / `anyTitle` (regex lists), `answer.mustInclude` (regex), `answer.mustNotInclude` (plain text), `answer.unanswered`, `answer.hasSources`, `critical`. The eval contains real prices and coupon codes; update it when those change in Firestore, or the nightly run will fail and stop publishing.

## Change the service area

Edit both `frontend/src/lib/serviceAreas.js` and `backend/lib/serviceAreas.js` (they must match). See [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md#service-area).

## Rebuild the brand kit

Everything in `brand/vaquah-logo-kit/` is generated; edit `build.py`, not the outputs.

```bash
cd brand/vaquah-logo-kit && pip install shapely fonttools uharfbuzz pillow && python3 build.py
```

It downloads the fonts into a git-ignored `fonts/` folder and renders PNGs and the PDF with Playwright. Copy changed web icons into `frontend/public/` (and `frontend/public/brand/`) and bump the `?v=` query in `frontend/index.html`.

## Change the customer-care rule

`ESCALATE_AFTER` in `backend/kb/intents.js` sets how many requests for a person the chat waits for before showing the phone and email (currently 5). The holding replies are the `HOLD` list in the same file. Update `backend/eval/questions.json` if you change the behaviour.
