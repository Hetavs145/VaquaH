# System Architecture

## Overview

```
Browser (www.vaquah.in)
  React SPA ── Firebase Web SDK ──────────────► Firebase Auth / Firestore / Storage
     │                                           (catalogue reads, user profile, admin panel)
     │ HTTPS + Firebase ID token
     ▼
Express API (vaqua-h-backend.vercel.app/api)
  ├─ /api/chat      chat agent (kb/*)        ──► free LLM chain (lib/llm.js)
  ├─ /api/voice     voice agent, STT, TTS    ──► LLM chain, Groq Whisper, Edge TTS
  ├─ /api/payments  checkout + webhook       ──► Razorpay
  ├─ /api/offers    coupons
  ├─ /api/admin     admin orders, grant admin
  └─ /api/health    health checks
     │ Firebase Admin SDK (bypasses security rules)
     ▼
  Firestore (orders, appointments, checkouts, conversations, ...)

GitHub Actions (nightly) ── crawl site + read catalogue ── rebuild backend/data/index.json ── commit ── Vercel redeploys
```

The frontend reads public catalogue data (products, services, offers, reviews) directly from Firestore. Anything that involves money, AI, or server-only data goes through the backend.

## Frontend (`frontend/`)

| Area | Files |
|------|-------|
| App shell, routes, route guards | `src/App.jsx`, `src/main.jsx` |
| Auth state, admin flag | `src/context/AuthContext.jsx` (admin = Firestore `users/{uid}.role == 'admin'`) |
| Cart | `src/context/CartContext.jsx`, `src/pages/Cart.jsx`, `src/pages/Checkout.jsx` |
| Payments | `src/components/PaymentGateway.jsx`, `src/services/checkoutApi.js` |
| Booking | `src/components/BookingDialog.jsx`, `src/pages/AppointmentNew.jsx` |
| Address / service area | `src/components/AddressFields.jsx`, `src/lib/serviceAreas.js` |
| Chat | `src/components/Chatbot.jsx`, `src/services/chatClient.js` |
| Voice and Air Click | `src/components/assistant/*`, `src/context/AssistantContext.jsx`, `src/services/voiceService.js`, `src/services/voice/*` |
| Consent and analytics | `src/components/CookieConsent.jsx`, `src/lib/consent.js`, `src/lib/analytics.js`, `src/components/AnalyticsTags.jsx` |
| Legal pages | `src/components/LegalPage.jsx`, `src/pages/PrivacyPolicy.jsx`, `src/pages/CookiePolicy.jsx`, `src/pages/Terms.jsx` |
| API base | `src/services/api.js` (adds the Firebase ID token to every request) |

`frontend/vercel.json` rewrites every non-asset path to `index.html` so deep links work on reload.

## Backend (`backend/`)

| Area | Files |
|------|-------|
| Entry, CORS, JSON body (keeps raw body for webhook signatures) | `server.js` |
| Auth | `middleware/userAuth.js` (`requireUser`, `perUserLimit`), `middleware/adminAuth.js` (custom claim `role == 'admin'`) |
| Chat agent | `routes/chatbotRoutes.js`, `kb/*` |
| Voice | `routes/voiceRoutes.js`, `services/agentService.js`, `services/sttService.js`, `services/ttsService.js` |
| LLM fallback chain | `lib/llm.js` |
| Checkout | `routes/paymentRoutes.js`, `controllers/checkoutController.js`, `services/checkoutService.js`, `lib/serviceAreas.js` |
| Conversation log | `services/conversationLog.js` |
| Knowledge refresh | `scripts/*`, `content/faq.md`, `data/*`, `eval/questions.json` |
| Background jobs (per instance) | `services/healthMonitor.js` (60 s checks), `services/cleanupService.js` (daily cron) |

## Chat agent

```
Chatbot.jsx ──POST /api/chat {messages, sessionId}  (Accept: text/event-stream)
               requireUser → perUserLimit(30/min)
               kb/answer.js
                 1. fast reply for greetings/thanks (no LLM)
                    customer-care rule: requests for a person/phone/email get an "I can help here"
                    reply until the 5th such request in the chat, then phone, email and hours
                 2. LRU cache (100 entries) for repeated questions
                 3. kb/retrieve.js: keyword (IDF) ranking, optional semantic ranking, fused (RRF), top 6
                    (contact-page chunks are removed from the prompt until the customer qualifies)
                 4. kb/prompt.js: answer only from numbered sources, end with [[sources: n]] or [[unanswered]]
                 5. lib/llm.js chatStream → tokens streamed as SSE "token" events
                 6. "done" event: {message, sources, actions, unanswered}
               unanswered → Firestore chatMisses; every turn → assistantConversations
```

- **Knowledge index**: `backend/data/index.json`, loaded once per server instance (`kb/store.js`). It is a static JSON import so Vercel bundles it with the function.
- **Retrieval**: keyword search by default. Set `KB_RUNTIME_EMBEDDINGS=1` to also embed the question at runtime with `all-MiniLM-L6-v2` (`@xenova/transformers`); the index always carries int8 vectors built at build time, so no rebuild is needed to switch it on.
- **Responses**: SSE with a 15 s heartbeat. Clients that do not send `Accept: text/event-stream` get JSON. Errors are reported as `busy` (all models rate-limited) or `failed`.
- **Action chips**: links to Services, Products and Dashboard. Call/Email chips (phone and email from `meta.contact`) and Contact appear only after escalation.
- **Customer-care escalation** (`kb/intents.js`, `ESCALATE_AFTER = 5`): the business wants customers kept in the AI chat. A message asking for a person, customer care, a phone number or an email counts as a contact request. Requests 1–4 in a chat get a holding reply that offers to solve the problem and links to My orders / Book a service; the AI prompt then contains no contact details and tells the model not to share any. The 5th request gets the phone, email, hours and Call/Email/Contact actions. The Contact page and footer always show contact details.
- **Status**: `GET /api/chat/status` returns chunk count, build time and source freshness (no auth).
- **Frontend**: history per account in `localStorage` for 30 days, history panel, new chat, stop, retry, resume after reload (the question is saved before the answer arrives), source chips and action buttons. Hidden for signed-out users and on `/login` and `/register`.
- **Legacy path**: `POST /api/chat` with `{message}` (no `messages` array) still runs the older `services/ragService.js` flow. The current frontend does not use it.

## Knowledge refresh

```
.github/workflows/refresh-kb.yml  (03:00 IST daily, on push to main touching faq.md / kb / scripts / eval, or manual)
  1. scripts/fetch-catalog.js   Firestore REST (public web key) → data/catalog.json
                                products, services (seeded dummy IDs removed), offers where active && !isHidden
  2. scripts/refresh-site.js    Playwright + Chromium crawl of SITE_URL → data/website.json
                                seeds + internal links, max 60 pages, skips admin/login/cart/checkout/dashboard/...
  3. scripts/build-index.js     chunks website + catalogue + content/faq.md, embeds (int8) → data/index.json
                                --strict (nightly only): fail if a source is missing/stale (>3 days) or index shrank >30%
  4. scripts/eval.js            eval/questions.json; fail on any critical case or pass rate < EVAL_MIN_PASS_RATE
  5. commit data/*.json only if content changed (not just timestamps) → push → Vercel redeploys the backend
```

If a fetch or crawl fails, the previous snapshot is kept and the strict build reports it as stale. Hidden coupon codes never enter the index, and the eval checks that a known hidden code does not appear in answers.

## LLM fallback chain (`backend/lib/llm.js`)

- Providers in order (override with `LLM_PROVIDERS`): `groq`, `gemini`, `cloudflare`, `openrouter`. `opencode` exists but is off by default. A provider is used only if its key is set.
- Each provider has a model list (overridable). Groq and Gemini rotate across models to spread per-model quotas.
- A model that returns 429 is put on cooldown (parsed from the error, or until UTC midnight for daily limits). Retired models (404) are skipped for an hour and replacements are discovered from the provider's model list.
- If everything is cooling down and the soonest model frees up within 8 s, the call waits once.
- Cooldowns are in memory per server instance. `GET /api/voice/llm-status` shows configured providers and cooldowns (no secrets).

## Voice assistant and Air Click

```
AssistantOverlay / VoiceOrb (signed-in users only)
  mic + voice activity detection (services/voice/micVad.js)
  STT: POST /api/voice/stt (Groq whisper-large-v3-turbo); after 2 server failures, in-browser Whisper (Web Worker)
  POST /api/voice/agent {message, history, page, pageElements, formFields, dialog, today, sessionId}
       services/agentService.js → chatComplete (JSON mode) → {reply, actions[], observe}
       actions: navigate | search | scroll | back | click | fill | close  (sanitised server-side, paths whitelisted)
  speak reply first: POST /api/voice/tts (msedge-tts, en-IN-NeerjaNeural; browser speechSynthesis fallback)
  then execute actions (services/voice/pageActions.js); if observe=true, send the updated screen and continue (max 4 steps)
```

- Forms (booking, checkout, contact) are filled one question at a time. The agent clicks the Pay button, which opens Razorpay, and stops there; it never asks for card, UPI or OTP details.
- While a dialog is open, the assistant panel docks beside it so the user can see both.
- If no LLM is reachable, a keyword fallback still handles basic navigation.
- Pronunciation of brand words in speech: "VaquaH" is spoken as "Veh-kwa" (two syllables, stress on the first, as the owner says it: "vae-qua"; "Vay-kwah" came out as "vai-kwa" on the Indian English voice). Override with `VAQUAH_PRONUNCIATION` or `TTS_PRONUNCIATIONS` (JSON map) on the server; the browser fallback voice uses the same respelling (`services/voiceService.js`).
- Knowledge for voice answers comes from `services/ragService.js` (a hard-coded context plus `marketingAssets/services`), not from the chat index.
- Air Click (`components/assistant/GestureController.jsx`, `gestureMath.js`, `gestureDom.js`) loads MediaPipe Hands `@0.4.1675469240` (pinned) from jsDelivr and runs entirely in the browser; the camera frame never leaves the device.
  - Point: index fingertip, One Euro filter, central 60% of the frame mapped to the screen (mirrored).
  - Pinch to click: thumb–index distance divided by hand size, press below 0.28 / release above 0.42, 70 ms hold, 450 ms cooldown; the aim freezes at pinch start and snaps to the nearest interactive element within 24 px. Hovered targets get a cool-blue outline.
  - Two fingers up (index + middle) to scroll: speed grows with distance from the start point, with a dead zone.
  - Swipe an open hand or fist sideways: hand to the left = back, to the right = forward (1 s cooldown).
  - Pauses and releases the camera when the tab is hidden; first-time gesture guide, status chip, and clear errors for blocked/missing camera or CDN failure, each with Try again.
- Wake phrases ("VaquaH", "Hey Vane", "Start assistant", "Wake up" ... see `services/voice/wakeWord.js`) use the browser's speech recognition where available, checking its top 3 guesses. It runs only for signed-in users, while the assistant is closed, the tab is visible and the account-menu switch (stored in `localStorage` as `vaquah_wake_word`) is on, and ignores the first 1.5 s after closing so the last reply can't reopen it.
- Closing the assistant ends the session: `useVoiceRecognition` bumps a session counter and aborts that session's requests, so late replies are dropped, TTS that is still downloading never plays (`stopSpeaking` bumps a speech counter) and no queued actions run.
- All voice endpoints except `llm-status` and `voices` require sign-in and are rate-limited to 40 requests per minute per user.

## Checkout and payments

```
Checkout.jsx
  checkoutId = localStorage "vaquah_checkout_id" (stable across clicks, reloads and tabs)
  POST /api/payments/checkout/prepare {checkoutId, cart}         (auth)
       priceCart(): prices from Firestore products/services/offers; stock check; max qty 5
       service-area check for every service address and the delivery address
       reuse the checkout's Razorpay order if the amount is unchanged, else create one
       store checkouts/{checkoutId} and razorpayOrders/{razorpayOrderId}
  Razorpay Checkout (key id comes from the server response)
  POST /api/payments/checkout/verify {razorpay_order_id, payment_id, signature}
       HMAC check → finalizeOnlinePayment()
  POST /api/payments/razorpay/webhook (payment.captured / order.paid / payment.authorized)
       signature check with RAZORPAY_WEBHOOK_SECRET → finalizeOnlinePayment()
  GET  /api/payments/checkout/:id/status                          (auth; also reconciles paid-but-unconfirmed checkouts)
  POST /api/payments/checkout/cod {checkoutId, cart}              (auth; product-only COD with nothing to pay now)
```

- **Exactly once**: the order document id is the `checkoutId`, written in a Firestore transaction. Verify, retries, status checks and the webhook can race; only the first writes. Appointments get ids `{checkoutId}_{index}`.
- **Capture**: authorized payments are captured by the server.
- **Duplicate payments**: if a checkout is paid twice (two tabs paying two Razorpay orders), the extra payment is refunded automatically and recorded in `duplicatePayments`.
- **Amount mismatch**: the order is created with `status: payment_verification_pending` and `paymentVerified: false`.
- **Pricing rules**: coupons apply to products only and respect `minOrderValue`; shipping free above ₹999 (standard) or ₹150 (express); service visiting charge from the service doc (default ₹100).
- **COD**: not allowed for service-only carts. Products only: nothing online. Products plus services: 25% of (products after discount + shipping) plus all visiting charges online.
- **Service area**: `backend/lib/serviceAreas.js` (state, city and PIN prefix) mirrors `frontend/src/lib/serviceAreas.js`. The frontend also checks the PIN with the India Post API (`api.postalpincode.in`) and offers that PIN's post offices as the Area list; if that API is down, a PIN with a valid prefix is accepted.
- **Legacy endpoints**: `/api/payments/razorpay/create-order` and `/razorpay/verify` remain for old tabs only.

## Consent and analytics

- `lib/consent.js` stores `{analytics, decidedAt, version}` in `localStorage` and a first-party `vaquah_consent` cookie for one year (reset when `CONSENT_VERSION` changes).
- `CookieConsent.jsx` shows the banner until the visitor chooses. Browsers sending Global Privacy Control or Do Not Track are recorded as "rejected" without a banner. Footer "Cookie Settings" reopens the preferences.
- `lib/analytics.js` loads Microsoft Clarity only when consent is given and `VITE_CLARITY_PROJECT_ID` is set, and not when the visit starts on `/admin`. Admin screens are wrapped in `data-clarity-mask`. Withdrawing consent deletes Clarity cookies and reloads the page.
- Masked areas (`data-clarity-mask`): chat panel, voice panel, booking dialog, checkout form, dashboard, admin.
- Custom events: `product_added_to_cart`, `service_added_to_cart`, `chat_opened`, `voice_assistant_opened`, `booking_submitted`, `payment_cancelled`. Session tags: `signed_in` (yes/no), `page_type`.

## Auth and admin

- Users sign in with Firebase Auth (email/password or Google). The backend verifies the Firebase ID token on protected routes.
- Admin UI access: Firestore `users/{uid}.role == 'admin'` (set in the Firebase console; rules stop users from setting it themselves).
- Backend admin routes (`/api/admin/orders`, `/api/offers/admin`): custom claim `role: 'admin'`, granted with `POST /api/admin/users/grant-admin` and the `x-admin-secret` header (`ADMIN_BOOTSTRAP_SECRET`).
- Firestore rules accept either the claim or the user document.

## Firestore collections

| Collection | Written by | Read by | Purpose |
|------------|-----------|---------|---------|
| `users` | Owner (no role changes), admin | Owner, admin | Profile, `role` |
| `products` | Admin | Public | Catalogue |
| `services` | Admin | Public | Services, `visitingCharge` |
| `offers` | Admin | Public (rules), backend | Coupons (`code`, `discountPercent`, `minOrderValue`, `active`, `isHidden`) |
| `reviews` | Signed-in owner | Public | Ratings and reviews |
| `marketingAssets` | Admin | Public | Service text for the voice assistant's knowledge |
| `orders` (+ `timeline`) | Backend, admin | Owner, admin | Orders; doc id = `checkoutId` |
| `appointments` (+ `timeline`) | Backend, admin | Owner, admin | Service bookings; id `{checkoutId}_{n}` |
| `checkouts` | Backend | Admin | Checkout state and server pricing |
| `razorpayOrders` | Backend | Admin | Razorpay order id → checkout |
| `duplicatePayments` | Backend | Admin | Refunds of double payments |
| `assistantConversations` (+ `messages`) | Backend | Firebase console only | Chat and voice transcripts |
| `chatMisses` | Backend | Firebase console only | Questions the chat could not answer, with counts |
| `adminRequests`, `adminLogs` | Users / admin | Admin | Admin access requests and logs |
| `_health` | Backend | Backend | Health-check ping |

Composite index: `offers` on `active`, `isHidden`, `createdAt desc` (`firestore.indexes.json`).

## Security notes

- Prices, stock, coupons and service area are enforced on the server; the browser cannot create or mark orders as paid (Firestore rules deny client writes to `orders` and `appointments`).
- Chat and voice need sign-in and have per-user rate limits (in memory, per instance).
- Webhook and verify endpoints check Razorpay HMAC signatures with timing-safe comparison.
- CORS currently allows every origin (see the production checklist).
