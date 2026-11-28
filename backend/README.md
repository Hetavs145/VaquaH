# VaquaH Backend

Express API for VaquaH, deployed on Vercel as `vaqua-h-backend` (https://vaqua-h-backend.vercel.app/api).

```bash
npm install          # from the repo root (npm workspaces)
npm run dev          # nodemon server.js, http://localhost:5001
npm start            # node server.js
```

Environment variables are listed in [../DEPLOYMENT.md](../DEPLOYMENT.md). Architecture and data flows are in [../SYSTEM_ARCHITECTURE.md](../SYSTEM_ARCHITECTURE.md).

## Layout

| Path | Contents |
|------|----------|
| `server.js` | App setup, CORS, route mounting |
| `routes/`, `controllers/` | HTTP handlers |
| `services/checkoutService.js` | Server-side pricing, idempotent Razorpay checkout, COD, refunds of duplicates |
| `services/agentService.js` | Voice agent (reply + site actions) |
| `services/sttService.js`, `services/ttsService.js` | Groq Whisper STT, Edge TTS |
| `services/conversationLog.js` | Writes chat/voice turns to `assistantConversations` |
| `kb/` | Chat agent: index loading, retrieval, prompt, SSE, citations, intents |
| `lib/llm.js` | Free LLM fallback chain (Groq, Gemini, Cloudflare, OpenRouter) |
| `lib/serviceAreas.js` | Allowed states/cities/PIN prefixes (mirror of the frontend file) |
| `middleware/` | Firebase token check, per-user rate limit, admin claim check |
| `scripts/` | Knowledge refresh: `fetch-catalog.js`, `refresh-site.js`, `build-index.js`, `eval.js` |
| `content/faq.md` | Hand-written chat answers |
| `data/` | Generated knowledge files (committed; rebuilt nightly) |
| `eval/questions.json` | Chat regression cases |

## Endpoints

| Method and path | Auth | Purpose |
|-----------------|------|---------|
| `GET /health`, `GET /api/health` | - | Liveness |
| `GET /api/health/status`, `/detailed`, `/history` | - | Health monitor data |
| `POST /api/chat` | User | Chat agent. Body `{messages, sessionId}`. SSE when `Accept: text/event-stream`, else JSON |
| `GET /api/chat/status` | - | Knowledge index size and freshness |
| `POST /api/voice/agent` | User | Voice agent: `{reply, actions, observe}` |
| `POST /api/voice/stt` | User | Multipart `audio` → `{transcript}` |
| `POST /api/voice/tts` | User | `{text}` → MP3 |
| `GET /api/voice/llm-status`, `GET /api/voice/voices` | - | LLM provider status, TTS voices |
| `POST /api/payments/checkout/prepare` | User | Price cart, create/reuse Razorpay order |
| `POST /api/payments/checkout/verify` | Signature | Confirm a Razorpay payment and create the order once |
| `POST /api/payments/checkout/cod` | User | Product-only Cash on Delivery order |
| `GET /api/payments/checkout/:checkoutId/status` | User | Checkout status (reconciles paid-but-unconfirmed) |
| `POST /api/payments/razorpay/webhook` | Signature | Razorpay webhook |
| `GET /api/offers`, `POST /api/offers/validate` | - | Public offers, coupon validation |
| `GET/POST /api/offers/admin`, `PUT/DELETE /api/offers/admin/:id` | Admin claim | Manage offers |
| `GET /api/admin/orders`, `GET /:id`, `POST /:id/status` | Admin claim | Admin order API |
| `POST /api/admin/users/grant-admin` | `x-admin-secret` | Set the admin custom claim |

"User" means a Firebase ID token in `Authorization: Bearer <token>`. Chat allows 30 and voice 40 requests per minute per user.
