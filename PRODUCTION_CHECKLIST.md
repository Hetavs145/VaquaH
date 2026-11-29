# Production Checklist

Things that must change before VaquaH takes real customers and real money. Each item says where and what to do. After changing any site text, run the knowledge refresh (see [WORKFLOW.md](WORKFLOW.md#run-the-knowledge-refresh-manually)) so the chat stops repeating the old text.

## Contact details

The phone number **+91 99999 99999 / 9999999999 is a placeholder**. It appears in:

- [ ] `frontend/src/components/Footer.jsx`: number and the "(This number is not an actual number please do not call)" note. Also check the hours (Mon-Sat 10AM - 7PM IST).
- [ ] `frontend/src/pages/Contact.jsx`: number and the same "not an actual number" note.
- [ ] `frontend/src/pages/PrivacyPolicy.jsx`: `CONTACT_PHONE` constant (used in the grievance section).
- [ ] `frontend/src/pages/Terms.jsx`: contact block (phone and hours).
- [ ] `frontend/src/pages/Dashboard.jsx`: `tel:+919999999999` on the order "Contact" button.
- [ ] `backend/services/ragService.js`: knowledge used by the voice assistant (phone, and hours "Mon-Sat, 9 AM - 6 PM", which differ from the footer).
- [ ] `backend/routes/chatbotRoutes.js`: "Call Us" links in the legacy chat path.
- [ ] `backend/data/website.json` and `backend/data/index.json`: generated from the live site. The chat's "Call" button uses the phone found here. Fix the pages above, deploy, then rerun the knowledge refresh; do not edit these files by hand.
- [ ] `frontend/src/components/BookingDialog.jsx`: `99999 99999` is only an input placeholder hint; change it if it could confuse customers.

Other contact items:

- [ ] Confirm `contact@vaquah.in` is a monitored mailbox. It is hard-coded in Footer, Contact, PrivacyPolicy, Terms, Returns, Contracts, AppointmentNew, `backend/services/ragService.js` and `backend/routes/chatbotRoutes.js`.
- [ ] Confirm the address "Vadodara Gujarat - 390023" (Footer, Contact, Terms, PrivacyPolicy).
- [ ] `frontend/src/components/Footer.jsx`: the Instagram link points to a personal account. Replace it with the business account or remove it.

## Service area

The site serves **Vadodara only** (state Gujarat, PIN prefixes 390 and 391).

- [ ] Confirm this is the intended launch area.
- [ ] To add a city, add it to **both** files with the same name and PIN prefixes:
  - `frontend/src/lib/serviceAreas.js`: `{ name, district, pinPrefixes }` under its state (`district` must match India Post's district name for the PIN check message).
  - `backend/lib/serviceAreas.js`: `{ name, pinPrefixes }` under the same state.
  - A new state is a new `{ state, cities: [...] }` entry in both.
- [x] Shipping page now says Vadodara-only delivery, and the voice assistant's facts (`backend/services/ragService.js`, `sttService.js`) say Vadodara instead of Mumbai. When the area grows, update `frontend/src/pages/FAQs.jsx`, `Shipping.jsx` and the Privacy Policy too.
- [ ] `backend/services/ragService.js` facts can be overridden by Firestore `marketingAssets/services`; check that document doesn't still say Mumbai.

## Payments (Razorpay)

- [ ] Complete Razorpay KYC and activate live mode.
- [ ] Vercel `vaqua-h-backend`: replace `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` with live keys (`rzp_live_...`).
- [ ] Create a live-mode webhook (see [DEPLOYMENT.md](DEPLOYMENT.md#razorpay-webhook)) and set its secret as `RAZORPAY_WEBHOOK_SECRET`.
- [ ] Vercel `vaqua-h-frontend`: set `VITE_RAZORPAY_KEY_ID` to the live key id (or remove it) so the "test mode" note is not shown, then redeploy.
- [ ] Make one real low-value payment and one refund end to end; confirm the order appears in the dashboard and the webhook log shows 200.
- [ ] **Rotate the Razorpay test key secret.** `public_html/` (PHP endpoints with a hard-coded test key id and secret) has been deleted, but the secret is still in git history: regenerate the test keys in the Razorpay dashboard and update `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` on Vercel.
- [x] Removed the unauthenticated legacy endpoints `POST /api/payments/razorpay/create-order` and `/razorpay/verify` (the frontend uses the signed-in `/api/payments/checkout/*` flow).

## Legal and compliance

- [ ] Have a lawyer review the Privacy Policy (`frontend/src/pages/PrivacyPolicy.jsx`), Cookie Policy (`frontend/src/pages/CookiePolicy.jsx`) and Terms (`frontend/src/pages/Terms.jsx`, still dated "January 2025").
- [ ] Name a real Grievance Officer (name, email, phone) in the Privacy Policy's "Contact and grievances" section, as required by the DPDP Act 2023 and IT Rules.
- [ ] Make data retention match the policy. The policy says orders are kept for up to 8 years and assistant conversations while the account is active (deleted on request), but:
  - Fixed: `backend/services/cleanupService.js` now keeps orders and appointments for 8 years (it used to delete orders after 365 days) and compares appointments by `createdAt`, not the date string.
  - Nothing deletes `assistantConversations` or `chatMisses` when a user closes their account or asks for deletion. Add a deletion path (and, ideally, a scheduled cleanup with a stated retention period).
- [x] Marketing claims aligned: home page now says "30-Day Service Warranty" and "Support Mon–Sat" (was "5 Year Warranty" / "24/7 Support"); Services page says 30-day warranty (was 90) and "Trained Technicians" (was "Certified"). Re-check any new claims before launch.
- [ ] Add GSTIN and legal entity name where required (invoices, Terms, footer).

## Analytics (Microsoft Clarity)

- [ ] Create the Clarity project and set `VITE_CLARITY_PROJECT_ID` on `vaqua-h-frontend`, then redeploy ([steps](DEPLOYMENT.md#microsoft-clarity)).
- [ ] In Clarity → Settings → Masking, choose **Strict**.
- [ ] Clarity only skips loading when the visit starts on `/admin`; if an admin navigates there from another page, recording continues with the admin area masked. Admins who want no recording should reject analytics in Cookie Settings.

## Chat knowledge refresh (GitHub Actions)

- [ ] Add secret `FIREBASE_WEB_API_KEY` (required) under GitHub → Settings → Secrets and variables → Actions.
- [ ] Add optional secrets `GROQ_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `OPENROUTER_API_KEY` so the eval also checks answers, not just retrieval.
- [ ] Check variables `FIREBASE_PROJECT_ID` (default `vaquah-react`), `SITE_URL` (default `https://www.vaquah.in`), `EVAL_MIN_PASS_RATE` (default `0.8`).
- [ ] Run the workflow once manually and confirm it passes.
- [ ] Update `backend/eval/questions.json` when prices or coupon codes change (it expects specific values, e.g. gas refilling ₹2,500, coupon `SAVE20`, and that `SAVE50` stays hidden).

## AI capacity

- [ ] Everything runs on free tiers (Groq, Cloudflare Workers AI, OpenRouter; Gemini is supported but `GEMINI_API_KEY` is not set on Vercel). Free limits are small (for example OpenRouter about 50 requests/day, Cloudflare 10K neurons/day). Add `GEMINI_API_KEY` now, and plan a paid fallback (any OpenAI-compatible provider can be added in `backend/lib/llm.js`) if traffic grows.
- [ ] Rate limits and LLM cooldowns are kept in memory per Vercel instance, so they are approximate. Watch `GET /api/voice/llm-status` and the Vercel logs for "busy" errors.

## Security and configuration

- [x] CORS now allows only www.vaquah.in, vaquah.in, the frontend's Vercel preview URLs, localhost, and anything listed in the `CORS_ORIGINS` env var (comma-separated).
- [x] Hidden coupons are no longer publicly readable: `firestore.rules` allows reading an offer only if `isHidden == false` (admins can read all). Hidden codes are checked only by `/api/offers/validate`, now limited to 10 attempts per minute per IP. Re-deploy rules after editing: `firebase deploy --only firestore:rules`.
- [ ] `storage.rules` let any signed-in user upload to or delete files in `products/`, `services/` and `uploads/`. Restrict writes to admins.
- [ ] `GET /api/health/detailed` and `/history` are public and expose system metrics. Protect or remove them.
- [ ] `backend/debug-env.js` prints the whole `.env` file, secrets included. Delete it.
- [ ] Remove `ADMIN_BOOTSTRAP_SECRET` from the backend when you are not granting admins.
- [ ] Review who has `role: admin` in Firestore `users` and the admin custom claim.
- [ ] Add the Firebase variables to the frontend's Preview environment, or accept that preview deployments do not work.

## Test data and leftovers

- [ ] Seeded dummy services `service_ac_install`, `service_ac_maintenance`, `service_ac_repair` are hidden in code (`frontend/src/services/marketingService.js`, `backend/scripts/fetch-catalog.js`). Delete them from Firestore `services`.
- [ ] Check Firestore for test products, offers, orders, appointments and reviews created during development, and delete them.
- [ ] Remove unused test/helper code: `frontend/src/utils/testImageHandling.js`, and review `/admin/setup` (`frontend/src/pages/admin/SetupAdmin.jsx`, open to any signed-in user).
- [ ] Remove legacy files not used in production: `public_html/`, `functions/`, `backend/functions/`, `infra/`, `docker-compose.yml`, `docker.env.example`, `.env.template` (mentions MongoDB and port 5000), and the empty root files `vite` and `vaquah-cooling-service@0.0.0`.
- [ ] Footer "Track Your Order" links to `/dashboard`; a `/track-order` page exists. Pick one.
- [ ] Add `/cookie-policy` to `SITE_PAGES` in `backend/services/agentService.js` so the voice assistant can open it.

## Hosting

- [ ] **Suspend the Render service VaquaH-Backend** (Render dashboard → service → Settings → Suspend). The site doesn't use it, and every deploy fails anyway (`npm start` at the repo root has no `start` script). See DEPLOYMENT.md, "Render".
- [x] Razorpay webhook points at the Vercel backend, `https://vaqua-h-backend.vercel.app/api/payments/razorpay/webhook` (confirmed by the owner, 29 Nov 2026).
- [ ] After regenerating Razorpay keys: update `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` (and `RAZORPAY_WEBHOOK_SECRET` if the webhook secret changed) on vaqua-h-backend and `VITE_RAZORPAY_KEY_ID` on vaqua-h-frontend, then redeploy both. Test keys start `rzp_test_`, live keys `rzp_live_`; frontend and backend must use the same pair.
- [ ] Review the customer-care rule (`ESCALATE_AFTER = 5` in `backend/kb/intents.js`) against consumer-protection expectations before launch; the Contact page and footer must keep showing a working phone and email.

