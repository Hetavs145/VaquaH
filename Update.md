# Changelog

Newest first. Dates are when the change reached `main` (or the working tree, for unreleased changes).

## Unreleased (29 Nov 2026)

**Brand and design**
- Calm Home redesign: warm paper, ink and Cool (#0A7EA8) colours, Newsreader headlines with Inter text, ink pill buttons; new navbar, footer, home page, shared page header, restyled legal, services and dashboard pages.
- Louvre logo kit and Vane assistant kit (`brand/vaquah-logo-kit/`), installed as favicons, app icons, manifest, social image, and the chat/voice assistant icon.
- Reviews show only real written reviews, each once.

**Assistant**
- Chat keeps customers in the AI conversation; customer-care phone and email appear only after 5 requests for a person in the same chat (`ESCALATE_AFTER`). The chat never mentions "sources" and no longer shows the knowledge date.
- "VaquaH" is spoken as "Veh-kwa" ("vae-qua") by the server and browser voices. "Vay-kwah" was read as "vai-kwa" by the Indian English voice (checked by measuring the vowel).
- Wake phrases: many more ways to open the voice assistant hands-free ("Hey VaquaH", "Hey Vane", "Start/Open (voice) assistant", "Wake up", "Assistant chalu karo") and common mishearings of the brand (vakwa, va qua, aqua ...), checking the recogniser's top 3 guesses (`services/voice/wakeWord.js`). Listening pauses while the tab is hidden and can be switched off from the account menu.
- Fewer Vercel deploys: no automatic deploys for `claude/**` working branches, and each project skips builds when its folder didn't change (DEPLOYMENT.md, "Vercel deploy limit").
- Every page opens scrolled to the top: links, the voice assistant, Air Click, back/forward and reload (`components/ScrollToTop.jsx`; `#anchor` links still jump to their section).
- Wake phrase + request in one breath ("Hey VaquaH, open my cart") opens the assistant and answers the request straight away, the same as asking after clicking the mic; a wake phrase alone greets and waits. If the browser still blocks audio (no tap since the page loaded) the assistant asks for one tap instead of hanging.
- Air Click swipe direction: moving the hand to the left goes back, to the right goes forward (was the other way round).
- Air Click swipe (back/forward) is more forgiving: one or two blurred frames no longer cancel it, three extended fingers count as an open hand, a swipe that carries the hand out of view still counts, and it says so when there is no page to go back or forward to.
- Voice & Air Click guide rewritten in the Calm Home style and generated from the same wake-phrase and gesture lists the app uses.
- Closing the voice assistant (red cross, Escape) now ends it completely: pending replies are dropped, speech that is still downloading never plays, and no further actions run.
- Air Click rewritten: smoothed cursor, reliable pinch click with snapping and hover outline, two-finger scroll, robust swipe, pinned MediaPipe, gesture guide and error states.

**Deploys**
- Regenerated `backend/package-lock.json`, which was out of sync with `backend/package.json`.
- Render (VaquaH-Backend) deploys fail because the service runs `npm start` at the repo root, which has no `start` script. The service is unused; decision is to suspend it (DEPLOYMENT.md, "Render").

## 28 Nov 2026

**Privacy and analytics**
- Cookie consent banner and preferences (`CookieConsent.jsx`, `lib/consent.js`). Global Privacy Control / Do Not Track count as "reject". Footer has Cookie Policy and Cookie Settings links.
- Microsoft Clarity analytics (`lib/analytics.js`, `AnalyticsTags.jsx`), loaded only after consent and only when `VITE_CLARITY_PROJECT_ID` is set. Chat, voice, booking, checkout, dashboard and admin screens are masked. Custom events: `product_added_to_cart`, `service_added_to_cart`, `chat_opened`, `voice_assistant_opened`, `booking_submitted`, `payment_cancelled`.
- New `/cookie-policy` page; `/privacy-policy` rewritten for the DPDP Act. Both use the new `LegalPage` layout.

**Service area**
- Address forms in booking and checkout use State/City dropdowns (Gujarat → Vadodara), verify the PIN with the India Post API and offer that PIN's localities as the Area list (`AddressFields.jsx`, `lib/serviceAreas.js`).
- The checkout rejects service and delivery addresses outside the service area (`backend/lib/serviceAreas.js`).

**Footer**
- Removed the "Certified By" badges. Copyright is now © 2025–2027.

## 29 Nov 2026

**Chat agent** (#13)
- Answers from a knowledge index rebuilt nightly by GitHub Actions from the live site (Playwright crawl), the Firestore catalogue (public offers only) and `backend/content/faq.md`, with a regression eval that blocks bad builds.
- Streaming answers (SSE) with source chips and action buttons; JSON fallback.
- Per-account chat history on the device for 30 days, history panel, new chat, stop, retry and resume after reload.
- Unanswered questions logged to Firestore `chatMisses`.

**Voice assistant** (#12)
- Speaks before it acts, docks beside open dialogs, signed-in users only. Gesture mode renamed Air Click.

**Payments** (#10, #11)
- Server-authoritative pricing and exactly-once checkout: one Razorpay order per checkout, order id = checkout id, Razorpay webhook, automatic refund of duplicate payments, status reconciliation.
- Cash on Delivery advance (25%) only when the cart includes a service.
- Fixes for checkout, cart and security issues found in a flow review; Razorpay window no longer freezes the page.

**AI and voice** (#1 to #9)
- Free LLM fallback chain (Groq, Gemini, Cloudflare Workers AI, OpenRouter) with per-model cooldowns and automatic discovery of replacement models.
- Voice agent can fill forms one question at a time, book services and go to checkout; asks questions naturally.
- Server Whisper (Groq) first, in-browser Whisper as fallback; new voice orb.
- Coupon fixes.
- Vercel SPA rewrite so every route works on reload.

## 25 Nov 2026

- Free live voice agent: in-browser Whisper STT, AI site actions, conversation logging to Firestore.
- The app shows a configuration error instead of a blank page when Firebase variables are missing.

## v3.0.0 (28 Mar 2026)

- Groq-based RAG chatbot with local embeddings (replaced Google Generative AI).
- Server TTS (Edge TTS) and STT (Groq Whisper); `/api/voice/*` endpoints.
- Health monitor (`/api/health/*`).
- Docker, Docker Compose, Kubernetes manifests and a LangGraph autoscaler agent under `infra/` (no longer used in production).
- Fixes: chatbot API URL, duplicate cart storage, admin route guard, Suspense fallback, Firebase config validation, auth token refresh.

## v2.0.2 (23 Feb 2026)

- Faster local startup by excluding MediaPipe from Vite pre-bundling.
- Fixed backend dependency issues, MediaPipe "Hands is not a constructor" (loaded from CDN), and the Tailwind ESM config crash.

## v2.0.1 (16 Feb 2026)

- Voice navigation with the "VaquaH" wake word and webcam gesture navigation (virtual cursor, pinch to click, fist swipe, finger-count scroll).
- Shared `ServiceListing` component for Services and booking pages; lazy-loaded MediaPipe.

## v1.3.1 (1 Jan 2026)

- Hero banner links product slides to the catalogue.
- Fixed a Products page crash on empty filters; review stars hidden until an order is delivered or a service completed.

## v1.3.0 (25 Dec 2025)

- Service detail pages (`/services/:id`) with booking and reviews; shared `ReviewCard`.
- Cart links services to their detail page.
- Fixed service rating aggregation and a product detail crash.

## v1.2.0 and earlier (Nov to Dec 2025)

- Booking system, dashboard with order and appointment history, cart and checkout, shipping rules, proprietary license.
