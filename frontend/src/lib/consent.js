// Cookie / tracking consent. Only "necessary" storage is used until the visitor opts in.
// The choice is stored in localStorage and in a first-party cookie, and expires after a year
// (or when CONSENT_VERSION changes because we added a new kind of tracking).
export const CONSENT_VERSION = 1;
const KEY = 'vaquah_consent';
const COOKIE = 'vaquah_consent';
const MAX_AGE_DAYS = 365;
export const CONSENT_EVENT = 'vaquah:consent-changed';
export const OPEN_SETTINGS_EVENT = 'vaquah:open-cookie-settings';

const readCookie = () => {
  try {
    const m = document.cookie.match(/(?:^|;\s*)vaquah_consent=([^;]+)/);
    return m ? JSON.parse(decodeURIComponent(m[1])) : null;
  } catch { return null; }
};

/** @returns {{analytics: boolean, decidedAt: number, version: number} | null} null = not decided yet */
export const getConsent = () => {
  let c = null;
  try { c = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* blocked storage */ }
  if (!c) c = readCookie();
  if (!c || c.version !== CONSENT_VERSION) return null;
  if (Date.now() - (c.decidedAt || 0) > MAX_AGE_DAYS * 86400e3) return null;
  return { analytics: !!c.analytics, decidedAt: c.decidedAt, version: c.version };
};

export const setConsent = ({ analytics }) => {
  const c = { analytics: !!analytics, decidedAt: Date.now(), version: CONSENT_VERSION };
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* ignore */ }
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify(c))}; Max-Age=${MAX_AGE_DAYS * 86400}; Path=/; SameSite=Lax${secure}`;
  } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: c }));
  return c;
};

/** Browser-level "do not track me" signals (Global Privacy Control / Do Not Track). */
export const browserOptedOut = () => {
  try { return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1'; } catch { return false; }
};

export const openCookieSettings = () => window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
