import React from 'react';
import { Link } from 'react-router-dom';
import LegalPage, { List } from '@/components/LegalPage';
import { openCookieSettings } from '@/lib/consent';

const Table = ({ rows }) => (
  <div className="overflow-x-auto rounded-lg border border-slate-200">
    <table className="w-full min-w-[560px] text-left text-sm">
      <thead className="bg-slate-50 text-slate-600">
        <tr><th className="px-3 py-2 font-medium">Name</th><th className="px-3 py-2 font-medium">Set by</th><th className="px-3 py-2 font-medium">Purpose</th><th className="px-3 py-2 font-medium">Kept for</th></tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r) => (
          <tr key={r[0]}>{r.map((c, i) => <td key={i} className={`px-3 py-2 align-top ${i === 0 ? 'font-mono text-xs text-slate-800' : ''}`}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  </div>
);

const sections = [
  {
    id: 'what-are-cookies',
    title: 'What cookies are',
    body: <p>Cookies are small files a website stores in your browser. Sites also use similar browser storage (local storage and IndexedDB). In this policy, "cookies" means all of these.</p>,
  },
  {
    id: 'necessary',
    title: 'Strictly necessary (always on)',
    body: (
      <>
        <p>These make the site work, so they don't need your consent. You can block them in your browser, but sign-in, the cart and checkout will then stop working.</p>
        <Table rows={[
          ['firebase:authUser…', 'VaquaH (Google Firebase)', 'Keeps you signed in', 'Until you sign out'],
          ['cartItems, wishlist, cartDiscount, shippingAddress', 'VaquaH', 'Your cart, wishlist, coupon and address during checkout', 'Until the order is placed or you clear them'],
          ['vaquah_checkout_id', 'VaquaH', 'Stops the same order being charged or placed twice', 'Until the order completes'],
          ['vaquah_chat_sessions_…', 'VaquaH', 'Your AI chat history on this device', '30 days'],
          ['vaquah_consent', 'VaquaH', 'Remembers your cookie choice', '12 months'],
          ['Razorpay cookies', 'Razorpay', 'Fraud checks and the payment window, only while you pay', 'Set by Razorpay'],
        ]} />
      </>
    ),
  },
  {
    id: 'analytics',
    title: 'Analytics (only with your consent)',
    body: (
      <>
        <p>If you choose Accept, we load <strong>Microsoft Clarity</strong>. It records how pages are used (clicks, taps, scrolling and mouse movement) to produce heatmaps and session replays, and flags problems like "rage clicks" on buttons that don't respond. We use this only to improve the design of the site.</p>
        <List items={[
          'Text you type, addresses, chats, your dashboard and admin pages are masked before anything leaves your browser.',
          'We tag sessions only as "signed in" or "guest" and by page type. We never send your name, email or account id.',
          'Not used for advertising, and ad storage is always switched off.',
        ]} />
        <Table rows={[
          ['_clck', 'Microsoft Clarity', 'Remembers an anonymous Clarity user id', '1 year'],
          ['_clsk', 'Microsoft Clarity', 'Groups page views into one session', '1 day'],
          ['CLID, MUID, ANONCHK, MR, SM', 'Microsoft (clarity.ms)', 'Identify the browser across Clarity sessions and check cookie support', 'Up to 1 year'],
        ]} />
      </>
    ),
  },
  {
    id: 'your-choices',
    title: 'Your choices',
    body: (
      <>
        <p>You can accept or reject analytics in the banner, and change your mind at any time: <button type="button" onClick={openCookieSettings} className="font-medium text-cool-dark underline underline-offset-2">open cookie settings</button> (also linked in the footer). Turning analytics off deletes the Clarity cookies on this site and reloads the page.</p>
        <p>If your browser sends a Global Privacy Control or Do Not Track signal, we treat it as "reject" and don't show the banner.</p>
      </>
    ),
  },
  {
    id: 'more',
    title: 'More information',
    body: <p>See our <Link to="/privacy-policy" className="font-medium text-cool-dark underline underline-offset-2">Privacy Policy</Link> for how we handle personal data, or email <a href="mailto:contact@vaquah.in" className="font-medium text-cool-dark underline underline-offset-2">contact@vaquah.in</a>.</p>,
  },
];

const CookiePolicy = () => (
  <LegalPage
    path="/cookie-policy"
    title="Cookie Policy"
    updated="28 November 2026"
    summary="We only use the cookies the site needs to work. Analytics that help us improve the design run only if you say yes, and you can change that at any time."
    sections={sections}
  />
);

export default CookiePolicy;
