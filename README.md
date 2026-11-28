# VaquaH

E-commerce site for air conditioners and AC services (installation, repair, gas refilling, jet/foam service, maintenance contracts) in Vadodara, Gujarat.

- Live site: https://www.vaquah.in (Vercel project `vaqua-h-frontend`)
- API: https://vaqua-h-backend.vercel.app/api (Vercel project `vaqua-h-backend`)
- Firebase project: `vaquah-react` (Auth, Firestore, Storage)

## Features

**Shop and book**
- Product catalogue, search, wishlist, cart with coupon codes.
- Service booking: the visiting charge is paid online at booking; bookings go through the same cart and checkout as products.
- Shipping: standard is free above ₹999 (after discount), otherwise ₹50; express is ₹150.
- Payments with Razorpay. Prices are computed on the server, and each checkout can be paid and placed only once.
- Cash on Delivery for products. If the cart also has a service, 25% of the product amount plus the visiting charges is paid online as an advance.
- Service area: Vadodara only. Address forms offer State/City dropdowns, check the PIN code with India Post and list that PIN's localities. The server rejects addresses outside the service area.
- Dashboard with orders and appointments; admin panel for products, services, offers, stock, orders, appointments and users.

**AI assistant** (signed-in users only)
- Chat: answers from a knowledge index built nightly from the live site, the Firestore catalogue and a hand-written FAQ. Streams the answer, shows source links and action buttons, keeps 30 days of chat history per account on the device.
- Voice assistant: speech-to-text with Whisper, spoken replies, and site actions (navigate, search, add to cart, fill booking/checkout forms one question at a time, stop at the payment step).
- Air Click: hand-gesture control through the webcam (virtual cursor, pinch to click, fist swipe to go back/forward).
- Runs on free LLM tiers with automatic fallback: Groq, then Gemini, then Cloudflare Workers AI, then OpenRouter.

**Privacy**
- Cookie banner and preferences. Microsoft Clarity analytics load only after the visitor accepts; personal data on chat, voice, booking, checkout, dashboard and admin screens is masked.
- Privacy Policy, Cookie Policy and Terms pages.

## Tech stack

| Part | Technology |
|------|-----------|
| Frontend | React 18, Vite 6, Tailwind CSS, shadcn/ui (Radix), React Router 6, TanStack Query, Firebase Web SDK |
| Backend | Node.js, Express 4, Firebase Admin SDK, Razorpay SDK, msedge-tts, Groq SDK (Whisper) |
| Data | Firestore, Firebase Auth, Firebase Storage |
| AI | OpenAI-compatible free LLM APIs (Groq, Gemini, Cloudflare, OpenRouter); `all-MiniLM-L6-v2` embeddings; MediaPipe Hands (gestures); in-browser Whisper fallback |
| Hosting | Vercel (two projects), GitHub Actions (nightly knowledge refresh) |

## Repository layout

```
frontend/          React app (Vercel project vaqua-h-frontend)
  src/components/    UI, Chatbot, CookieConsent, AddressFields, assistant/ (voice + gestures)
  src/pages/         Routes, including admin/
  src/services/      API clients (api, chatClient, checkoutApi), voice/, Firestore services
  src/lib/           firebase, consent, analytics, serviceAreas
backend/           Express API (Vercel project vaqua-h-backend)
  server.js          Entry point, route mounting
  routes/            chat, voice, payments, offers, admin, health
  services/          checkoutService, agentService (voice), tts/stt, conversation log
  kb/                Chat agent: retrieval, prompt, streaming, intents
  lib/               llm.js (LLM fallback chain), firebaseAdmin, serviceAreas
  scripts/           Knowledge refresh: fetch-catalog, refresh-site, build-index, eval
  content/faq.md     Hand-written chat answers
  data/              Generated knowledge (index.json, website.json, catalog.json)
  eval/              Chat regression questions
.github/workflows/ refresh-kb.yml (nightly knowledge refresh)
firestore.rules, firestore.indexes.json, storage.rules, firebase.json
infra/, docker-compose.yml, public_html/, functions/   Legacy, not used in production
```

## Quick start

Requires Node.js 20+ (CI uses 22, Vercel uses 24).

```bash
npm install                  # installs root, frontend and backend (npm workspaces)
# create backend/.env and frontend/.env (see DEPLOYMENT.md for the variables)
npm run dev                  # backend on http://localhost:5001, frontend on http://localhost:8080
```

Details: [WORKFLOW.md](WORKFLOW.md).

## Documentation

| File | Contents |
|------|----------|
| [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md) | Components, data flows, Firestore collections |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Vercel projects, environment variables, GitHub Actions, Firebase, Razorpay, Clarity |
| [WORKFLOW.md](WORKFLOW.md) | Local development, branches, FAQ edits, knowledge refresh, eval |
| [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md) | What must change before a real launch |
| [Update.md](Update.md) | Changelog |
| [backend/README.md](backend/README.md), [frontend/README.md](frontend/README.md) | Package notes |

## License

Proprietary. All rights reserved. See [LICENSE](LICENSE).
