import { chatComplete } from '../lib/llm.js';
import { retrieveContext } from './ragService.js';

// Pages the agent may navigate to. Keep in sync with frontend/src/App.jsx routes.
export const SITE_PAGES = {
  '/': 'home',
  '/products': 'AC products',
  '/services': 'AC services with "Book Now" buttons (book here)',
  '/contracts': 'maintenance contracts (AMC)',
  '/cart': 'cart',
  '/wishlist': 'wishlist',
  '/dashboard': 'my orders & appointments',
  '/track-order': 'track an order',
  '/login': 'sign in',
  '/register': 'create account',
  '/about': 'about us',
  '/contact': 'contact us',
  '/faqs': 'FAQs',
  '/warranty': 'warranty policy',
  '/shipping': 'shipping policy',
  '/returns': 'returns & refunds',
  '/privacy-policy': 'privacy policy',
  '/cookie-policy': 'cookie policy and cookie settings',
  '/terms': 'terms',
  '/guide': 'how to use the site',
};

const ACTION_TYPES = ['navigate', 'scroll', 'back', 'search', 'click', 'fill', 'close'];

// Kept compact on purpose: free LLM tiers allow only a few thousand tokens per minute.
// The instructions never change between calls, so they go FIRST as their own message:
// providers that cache prompt prefixes (e.g. Groq) then don't count them against rate limits.
const STATIC_INSTRUCTIONS = `You are VaquaH's voice assistant on the VaquaH website (AC products & services, India). You talk by voice and operate the site for the user: navigate, search, add to cart, book services, fill forms, go to checkout.

Reply ONLY with JSON: {"reply":"<spoken text>","actions":[...],"observe":false}
Actions: {"type":"navigate","path":"/x"} | {"type":"search","query":"..."} | {"type":"scroll","direction":"up|down|top|bottom"} | {"type":"back"} | {"type":"click","text":"<button/link text>","within":"<card name if several share the text>","times":1} | {"type":"fill","field":"<field key>","value":"..."} | {"type":"close"}
Set "observe":true when your actions change the screen and you must see it to continue (e.g. after opening a form); keep reply short then.

Pages: ${Object.entries(SITE_PAGES).map(([p, d]) => `${p} (${d})`).join(', ')}

Use the CURRENT SCREEN first: if a field, option or button on it matches what the user wants, act on it there (e.g. on /cart, "switch to express shipping" or "show shipping methods" = fill the "Shipping Method" field with "Express Delivery", or ask which method they want). Only navigate when nothing on the current screen matches. Information pages (/shipping, /faqs, /warranty, /returns, /terms, /privacy-policy) are for reading policies: open them only when the user asks to read that information.

Forms (booking, checkout, contact): open the form first. Then ask ONE question at a time in field order (first+last name together is fine), skipping fields that already have a value. When the user answers, fill that field in the same reply and ask the next question. Normalise answers: spoken emails -> name@domain.com, phones -> 10 digits, dates -> YYYY-MM-DD from Today, choices -> one of the listed options. Ask every required field; offer optional ones once in one question ("...or say skip"). When all required fields are filled, read back the key details, ask to confirm, and only then click the submit button (e.g. "Add to Cart"). If the user corrects something, fill it again.
Cart & payment: add products with click "Add to Cart" within the product; quantity with "+"/"-" and times. For checkout go to /cart and click "Proceed to Checkout". When the user wants to pay, click the "Pay ..." button: it opens the secure payment gateway and you stop. Never ask for card numbers, UPI PINs, OTPs or passwords.
Rules: reply = 1-2 short spoken sentences, no emojis/markdown/URLs. Ask naturally: never mention formats like YYYY-MM-DD, and don't read out long option lists (ask openly, e.g. "What time suits you? We have slots from 9 AM to 8 PM"). Only use elements and field keys from the CURRENT SCREEN message. Never delete data or log out. Speak as "we" for VaquaH. Decline unrelated topics. If unsure, ask a short question.`;

// What changes every call: sent right before the latest user turn.
const buildScreenState = ({ context, page, pageElements, formFields, dialog, today, user }) => `CURRENT SCREEN
Today: ${today || new Date().toISOString().slice(0, 10)}
User: ${user ? `signed in as ${user.name || user.email}` : 'guest — booking, cart and checkout need sign-in: send them to /login (they type the password themselves)'}
Page: ${page || '/'}${dialog ? ` | open dialog: ${dialog}` : ''}
On screen:
${pageElements?.length ? pageElements.slice(0, 40).map((e) => `- ${e}`).join('\n') : '- (nothing)'}
${formFields?.length ? `Form (key — label (required) [type] = value, options):\n${formFields.slice(0, 25).map((e) => `- ${e}`).join('\n')}` : 'No form on screen.'}${context ? `\nKnowledge:\n${context}` : ''}`;

const sanitizeActions = (actions) => {
  if (!Array.isArray(actions)) return [];
  return actions
    .filter(a => a && ACTION_TYPES.includes(a.type))
    .map(a => {
      switch (a.type) {
        case 'navigate': {
          const path = typeof a.path === 'string' ? a.path.split('?')[0] : '';
          return SITE_PAGES[path] ? { type: 'navigate', path } : null;
        }
        case 'scroll':
          return ['up', 'down', 'top', 'bottom'].includes(a.direction) ? { type: 'scroll', direction: a.direction } : null;
        case 'search':
          return typeof a.query === 'string' && a.query.trim() ? { type: 'search', query: a.query.trim().slice(0, 100) } : null;
        case 'click': {
          if (typeof a.text !== 'string' || !a.text.trim()) return null;
          const out = { type: 'click', text: a.text.trim().slice(0, 100) };
          if (typeof a.within === 'string' && a.within.trim()) out.within = a.within.trim().slice(0, 100);
          const times = Number(a.times);
          if (Number.isFinite(times) && times > 1) out.times = Math.min(10, Math.floor(times));
          return out;
        }
        case 'fill':
          return typeof a.field === 'string' && a.value != null
            ? { type: 'fill', field: a.field.slice(0, 100), value: String(a.value).slice(0, 500) } : null;
        default:
          return { type: a.type };
      }
    })
    .filter(Boolean)
    .slice(0, 12);
};

// Without the LLM, act on the CURRENT SCREEN before navigating: pick a mentioned option of a
// visible field ("express" on the cart's Shipping Method) or press a button the user named.
const STOP = new Set(['delivery', 'service', 'select', 'option', 'please', 'with', 'from', 'your', 'the', 'and']);
const screenIntent = (t, { formFields = [], pageElements = [] } = {}) => {
  for (const line of formFields) {
    const m = String(line).match(/^field "([^"]+)".*?options: (.+)$/);
    if (!m) continue;
    const [, key, opts] = m;
    const options = opts.split(' | ').map((o) => o.trim()).filter(Boolean);
    const hit = options.find((o) => o.toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z0-9]+/)
      .some((w) => w.length >= 4 && !STOP.has(w) && new RegExp(`\\b${w}\\b`).test(t)));
    if (hit) return { reply: `Done, I've set ${key} to ${hit.replace(/\s*\(.*?\)/, '')}.`, actions: [{ type: 'fill', field: key, value: hit }] };
    const keyWords = key.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));
    if (keyWords.length && keyWords.every((w) => t.includes(w.replace(/s$/, '')))) {
      return { reply: `Which ${key.toLowerCase()} would you like: ${options.map((o) => o.replace(/\s*\(.*?\)/, '')).join(' or ')}?`, actions: [] };
    }
  }
  for (const line of pageElements) {
    const label = String(line).replace(/^(button|link): /, '').replace(/ \(in ".*"\)$/, '').trim();
    if (label.length >= 6 && t.includes(label.toLowerCase())) return { reply: 'Okay.', actions: [{ type: 'click', text: label }] };
  }
  return null;
};

// Used when no LLM is reachable, so basic navigation still works.
const fallbackIntent = (message, screen = {}) => {
  const t = message.toLowerCase();
  const onScreen = screenIntent(t, screen);
  if (onScreen) return onScreen;
  const nav = [
    [/\b(cart|basket)\b/, '/cart', 'Opening your cart.'],
    [/\bcheck ?out\b/, '/checkout', 'Taking you to checkout.'],
    [/\b(book|schedule|appointment)\b/, '/services', 'Here are our services. Tap Book Now on the one you want.'],
    [/\bservices?\b/, '/services', 'Here are our services.'],
    [/\b(products?|shop|catalog)\b/, '/products', 'Here are our products.'],
    [/\b(contract|amc)\b/, '/contracts', 'Here are our maintenance contracts.'],
    [/\b(dashboard|my orders|orders)\b/, '/dashboard', 'Opening your dashboard.'],
    [/\bwishlist\b/, '/wishlist', 'Opening your wishlist.'],
    [/\bcontact\b/, '/contact', 'Opening the contact page.'],
    [/\babout\b/, '/about', 'Here is more about us.'],
    [/\bfaqs?\b/, '/faqs', 'Opening the FAQs.'],
    [/\b(log ?in|sign ?in)\b/, '/login', 'Opening sign in.'],
    [/\bhome\b/, '/', 'Going home.'],
  ];
  if (/\b(bye|goodbye|close|stop listening)\b/.test(t)) return { reply: 'Goodbye!', actions: [{ type: 'close' }] };
  if (/\b(pay|payment)\b/.test(t)) return { reply: 'Opening the secure payment page.', actions: [{ type: 'click', text: 'Pay' }] };
  if (/\bcheck ?out\b/.test(t)) return { reply: 'Taking you to checkout.', actions: [{ type: 'click', text: 'Proceed to Checkout' }] };
  if (/\bgo back\b/.test(t)) return { reply: 'Going back.', actions: [{ type: 'back' }] };
  if (/\bscroll (down|up)\b/.test(t)) return { reply: '', actions: [{ type: 'scroll', direction: t.match(/scroll (down|up)/)[1] }] };
  for (const [re, path, reply] of nav) if (re.test(t)) return { reply, actions: [{ type: 'navigate', path }] };
  return { reply: "Sorry, I can't reach my AI brain right now. I can still open pages like products, services or your cart.", actions: [] };
};

const EVENT_MESSAGES = {
  page_updated: '(System: your previous actions are done and the page above is the updated page. If the user\'s request needs more steps (e.g. opening a booking form, then asking the first question), continue now. If the request is already complete, return an empty reply and no actions. Do not repeat what you already said.)',
  action_failed: '(System: some of your previous actions failed — the reason is in the previous message (e.g. element not found, or required fields still empty). Fix it: use the exact labels/keys listed above, or ask the user for the missing details one at a time.)',
};

export const runAgent = async ({ message, event, history = [], page, pageElements, formFields, dialog, today, user }) => {
  const userTurn = message || EVENT_MESSAGES[event] || EVENT_MESSAGES.page_updated;
  // Knowledge is only needed to answer questions, not while filling forms or after page updates.
  let context = '';
  const fillingForm = Boolean(dialog) || (formFields || []).some((f) => /\(required\)/.test(f));
  if (message && !fillingForm) {
    try {
      context = await retrieveContext(message.toLowerCase(), 2);
    } catch { /* knowledge is optional */ }
  }

  const turns = [];
  for (const m of (Array.isArray(history) ? history.slice(-10) : [])) {
    if (!m?.content) continue;
    turns.push({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.content).slice(0, 300) });
  }
  // The latest user message is usually already the last history item; keep it last, after the screen state.
  if (message && turns[turns.length - 1]?.role === 'user' && turns[turns.length - 1].content === message.slice(0, 300)) turns.pop();
  const messages = [
    { role: 'system', content: STATIC_INSTRUCTIONS },
    ...turns,
    { role: 'system', content: buildScreenState({ context, page, pageElements, formFields, dialog, today, user }) },
    { role: 'user', content: userTurn },
  ];

  // Free models sometimes answer in plain sentences instead of the JSON format (the provider then
  // retries without JSON mode). One retry with an explicit nudge; after that, salvage the sentence.
  const NUDGE = { role: 'system', content: 'Your previous reply was not valid JSON. Reply with ONLY a JSON object like {"reply":"<spoken text>","actions":[],"observe":false} and nothing else.' };
  const attempt = async (temperature, nudge = false) => {
    const raw = await chatComplete(nudge ? [...messages, NUDGE] : messages, { json: true, maxTokens: 350, temperature });
    const match = raw.match(/\{[\s\S]*\}/);
    let parsed;
    try { parsed = JSON.parse(match ? match[0] : raw); } catch (e) { throw Object.assign(e, { plainText: raw }); }
    const actions = sanitizeActions(parsed.actions);
    const reply = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
    return { reply, actions, observe: parsed.observe === true && actions.length > 0 };
  };
  const salvage = (text) => {
    const reply = String(text || '').replace(/```[a-z]*|```/gi, '').replace(/[*_#>`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!reply) return null;
    // keep obvious navigation working ("open my cart"), otherwise just speak the answer
    const fb = message ? fallbackIntent(message, { formFields, pageElements }) : { actions: [] };
    if (fb.actions.some((x) => x.type === 'fill' || x.type === 'click')) return { ...fb, observe: false };
    return { reply, actions: fb.actions.filter((x) => x.type === 'navigate' || x.type === 'back' || x.type === 'close'), observe: false };
  };

  try {
    let result;
    try {
      result = await attempt(0.2);
    } catch (e) {
      if (/HTTP 429/.test(e.message) || e.allCooling) throw e; // quota exhausted: retrying now only burns more of it
      console.warn('Agent: unusable LLM output, retrying:', e.message.slice(0, 300));
      try {
        result = await attempt(0.3, true);
      } catch (e2) {
        const saved = !event && salvage(e2.plainText || e.plainText);
        if (!saved) throw e2;
        console.warn('Agent: using the plain-text answer');
        result = saved;
      }
    }
    // A real user message always deserves an answer: retry once if the model said nothing.
    if (!event && !result.reply && !result.actions.length) {
      try { result = await attempt(0.4); } catch { /* keep the empty result */ }
    }
    if (!event && !result.reply && !result.actions.length) {
      result.reply = 'Sorry, could you say that again?';
    }
    return result;
  } catch (e) {
    console.error('Agent LLM error:', e.message.slice(0, 500));
    if (event) return { reply: '', actions: [], observe: false };
    const fb = fallbackIntent(message, { formFields, pageElements });
    if (!fb.actions.length && !fb.reply.startsWith('Which') && !fb.reply.startsWith('Done') && (/HTTP 429/.test(e.message) || e.allCooling)) {
      fb.reply = "Sorry, I'm getting a lot of requests right now. Please say that again in a few seconds.";
    }
    return fb;
  }
};
