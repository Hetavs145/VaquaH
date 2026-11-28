// UX analytics with Microsoft Clarity (free): click / scroll / area heatmaps, session replays,
// rage-click and dead-click detection. Loaded ONLY after the visitor accepts analytics cookies,
// never on admin pages, and with personal details masked (see data-clarity-mask in the UI).
//
// Set VITE_CLARITY_PROJECT_ID in the frontend's environment (clarity.microsoft.com -> project -> Settings).
import { getConsent, CONSENT_EVENT } from './consent';

const PROJECT_ID = import.meta.env.VITE_CLARITY_PROJECT_ID;
let loaded = false;

const isAdminPath = () => /^\/admin(\/|$)/.test(window.location.pathname);

const clarity = (...args) => {
  if (typeof window.clarity === 'function') window.clarity(...args);
};

const load = () => {
  if (loaded || !PROJECT_ID || isAdminPath()) return;
  loaded = true;
  // Official Clarity loader (queues calls until the script arrives)
  window.clarity = window.clarity || function clarityQueue(...args) { (window.clarity.q = window.clarity.q || []).push(args); };
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.clarity.ms/tag/${encodeURIComponent(PROJECT_ID)}`;
  document.head.appendChild(s);
  clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
};

const deleteClarityCookies = () => {
  const host = window.location.hostname;
  const domains = ['', host, `.${host}`, `.${host.replace(/^www\./, '')}`];
  for (const name of ['_clck', '_clsk', 'CLID', 'ANONCHK', 'MR', 'MUID', 'SM']) {
    for (const d of domains) document.cookie = `${name}=; Max-Age=0; Path=/${d ? `; Domain=${d}` : ''}`;
  }
};

const revoke = () => {
  clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' });
  clarity('consent', false);
  deleteClarityCookies();
  // The script can't be unloaded from a running page: reload so nothing keeps recording.
  if (loaded) window.location.reload();
};

/** Call once at startup. Loads Clarity now if allowed, and reacts to later consent changes. */
export const initAnalytics = () => {
  if (typeof window === 'undefined') return;
  if (getConsent()?.analytics) load();
  window.addEventListener(CONSENT_EVENT, (e) => (e.detail?.analytics ? load() : revoke()));
};

/** Named moments for funnels and filters in Clarity (no personal data). */
export const trackEvent = (name) => { if (loaded) clarity('event', name); };

/** Session tags for filtering recordings (no personal data: e.g. signed_in = yes). */
export const setAnalyticsTag = (key, value) => { if (loaded) clarity('set', key, String(value)); };

export const analyticsConfigured = () => !!PROJECT_ID;
