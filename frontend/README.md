# VaquaH Frontend

React + Vite app for https://www.vaquah.in, deployed on Vercel as `vaqua-h-frontend`.

```bash
npm install          # from the repo root (npm workspaces)
npm run dev          # http://localhost:8080
npm run build        # dist/
npm run preview
npm run lint
```

Environment variables (`frontend/.env` locally, Vercel project settings in production) are listed in [../DEPLOYMENT.md](../DEPLOYMENT.md#frontend-environment-variables-vaqua-h-frontend). They are read at build time. Without the required Firebase variables the app shows a configuration error instead of rendering.

## Layout

| Path | Contents |
|------|----------|
| `src/App.jsx` | Routes, `ProtectedRoute`, `AdminRoute` |
| `src/pages/` | Pages; `admin/` for the admin panel |
| `src/components/` | UI, `Chatbot`, `CookieConsent`, `AddressFields`, `BookingDialog`, `PaymentGateway`, `LegalPage` |
| `src/components/assistant/` | Voice assistant overlay, voice orb, Air Click gesture controller |
| `src/context/` | Auth, cart, assistant state |
| `src/services/` | `api.js` (adds the Firebase ID token), `chatClient.js`, `checkoutApi.js`, `voiceService.js`, `voice/`, Firestore services |
| `src/lib/` | `firebase.js`, `consent.js`, `analytics.js` (Clarity), `serviceAreas.js` |
| `vercel.json` | SPA rewrite so every route works on reload |

Architecture: [../SYSTEM_ARCHITECTURE.md](../SYSTEM_ARCHITECTURE.md).
