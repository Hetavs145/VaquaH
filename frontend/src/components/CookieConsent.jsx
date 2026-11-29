import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cookie, X } from 'lucide-react';
import { getConsent, setConsent, browserOptedOut, OPEN_SETTINGS_EVENT } from '@/lib/consent';
import { analyticsConfigured } from '@/lib/analytics';

/**
 * Cookie banner + preferences. Nothing optional runs until the visitor chooses.
 * Visitors whose browser sends Global Privacy Control / Do Not Track are treated as "rejected"
 * without a banner; they can still opt in from Footer -> Cookie Settings.
 */
const CookieConsent = () => {
  const [banner, setBanner] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const firstButton = useRef(null);

  useEffect(() => {
    const c = getConsent();
    if (!c) {
      if (browserOptedOut()) setConsent({ analytics: false });
      else if (analyticsConfigured()) setBanner(true); // nothing optional runs until analytics is set up
    }
    const open = () => { setAnalytics(!!getConsent()?.analytics); setPrefsOpen(true); };
    window.addEventListener(OPEN_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open);
  }, []);

  useEffect(() => {
    if (!prefsOpen) return undefined;
    setTimeout(() => firstButton.current?.focus(), 30);
    const onKey = (e) => { if (e.key === 'Escape') setPrefsOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prefsOpen]);

  const decide = (value) => { setConsent({ analytics: value }); setBanner(false); setPrefsOpen(false); };

  return (
    <>
      {banner && !prefsOpen && (
        <div
          role="region"
          aria-label="Cookie consent"
          className="fixed z-[120] inset-x-3 bottom-3 sm:inset-x-auto sm:left-5 sm:bottom-5 sm:max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl animate-in slide-in-from-bottom-4 fade-in duration-300"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cool-tint text-cool-dark"><Cookie className="h-5 w-5" aria-hidden="true" /></span>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">Help us improve VaquaH</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                We use essential storage to keep you signed in and remember your cart. With your permission, we also use
                Microsoft Clarity to see how pages are used (clicks, scrolling, heatmaps) so we can fix confusing parts.
                Personal details you type are hidden. <Link to="/cookie-policy" className="font-medium text-cool-dark underline underline-offset-2">Cookie Policy</Link>
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <button type="button" onClick={() => { setAnalytics(false); setPrefsOpen(true); }} className="col-span-2 sm:col-span-1 sm:mr-auto rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Preferences</button>
            <button type="button" onClick={() => decide(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Reject</button>
            <button type="button" onClick={() => decide(true)} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink/85">Accept</button>
          </div>
        </div>
      )}

      {prefsOpen && (
        <div className="fixed inset-0 z-[130] grid place-items-center bg-slate-900/50 p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) setPrefsOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="cookie-prefs-title" className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 id="cookie-prefs-title" className="text-lg font-semibold text-slate-900">Cookie preferences</h2>
              <button type="button" ref={firstButton} onClick={() => setPrefsOpen(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Close"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 px-5 py-4">
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium text-slate-900">Strictly necessary</p>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">Always on</span>
                </div>
                <p className="mt-1.5 text-sm text-slate-600">Sign-in, cart and wishlist, checkout and payment (Razorpay), your saved chat history on this device, and this choice. The site can't work without these.</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="consent-analytics" className="font-medium text-slate-900">Analytics</label>
                  <button
                    id="consent-analytics"
                    type="button"
                    role="switch"
                    aria-checked={analytics}
                    onClick={() => setAnalytics((v) => !v)}
                    className={`relative inline-block h-6 w-11 shrink-0 rounded-full p-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cool focus-visible:ring-offset-2 ${analytics ? 'bg-cool' : 'bg-slate-300'}`}
                  >
                    <span aria-hidden="true" className={`absolute left-0.5 top-0.5 block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${analytics ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>
                <p className="mt-1.5 text-sm text-slate-600">
                  Microsoft Clarity records how pages are used (clicks, taps, scrolling, mouse movement) to build heatmaps and
                  anonymous session replays. Text you type, addresses, chats and admin pages are masked. Never used for ads.
                  {!analyticsConfigured() && ' (Not active on this site yet.)'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-4">
              <Link to="/cookie-policy" onClick={() => setPrefsOpen(false)} className="text-sm font-medium text-cool-dark underline underline-offset-2">Read the Cookie Policy</Link>
              <div className="flex gap-2">
                <button type="button" onClick={() => decide(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Reject all</button>
                <button type="button" onClick={() => decide(analytics)} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink/85">Save choices</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default CookieConsent;
