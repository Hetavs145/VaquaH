import { chatComplete } from '../lib/llm.js';
import { retrieveContext } from './ragService.js';

// Pages the agent may navigate to. Keep in sync with frontend/src/App.jsx routes.
export const SITE_PAGES = {
  '/': 'Home page',
  '/products': 'All AC products catalog',
  '/services': 'All AC services, each with a "Book Now" button that opens the booking form — use this page to book a service',
  '/appointments/new': 'Same service list as /services but requires login — prefer /services',
  '/contracts': 'Annual maintenance contracts (AMC)',
  '/cart': 'Shopping cart (requires login)',
  '/checkout': 'Checkout (requires login)',
  '/wishlist': 'Wishlist (requires login)',
  '/dashboard': "User's dashboard, orders and appointments (requires login)",
  '/track-order': 'Track an order',
  '/search': 'Search results (use the search action instead of navigating here)',
  '/login': 'Sign in',
  '/register': 'Create an account',
  '/about': 'About VaquaH',
  '/contact': 'Contact us',
  '/faqs': 'Frequently asked questions',
  '/warranty': 'Warranty policy',
  '/shipping': 'Shipping policy',
  '/returns': 'Returns & refunds policy',
  '/privacy-policy': 'Privacy policy',
  '/terms': 'Terms and conditions',
  '/guide': 'How to use the website',
};

const ACTION_TYPES = ['navigate', 'scroll', 'back', 'search', 'click', 'fill', 'close'];

const buildSystemPrompt = ({ context, page, pageElements, formFields, dialog, today, user }) => `You are VaquaH's live voice assistant on the VaquaH website (AC products and services company, India).
You talk to the user by VOICE and you operate the website for them: navigating, searching, adding products to the cart, booking services, filling forms and going to checkout.

Reply ONLY with a JSON object:
{"reply": "<what you say out loud>", "actions": [ ... ], "observe": false}

Actions (executed in order in the user's browser):
- {"type":"navigate","path":"<one of the pages below>"}
- {"type":"search","query":"<product or service search text>"}
- {"type":"scroll","direction":"up"|"down"|"top"|"bottom"}
- {"type":"back"}
- {"type":"click","text":"<visible text of a button/link>","within":"<card/product/service name, when several buttons share the same text>","times":1}
- {"type":"fill","field":"<field key from the form list>","value":"<value>"}
- {"type":"close"}  (close the voice assistant, e.g. when the user says bye)

Set "observe": true when your actions change what is on screen and you need to see the new page before continuing
(e.g. after clicking "Book Now" to open the booking form, or navigating to checkout to see its form). You will then
be called again with the updated page, and your next reply continues the conversation (e.g. asks the first question).
When observe is true keep "reply" very short ("Opening the booking form.") or empty.

Pages:
${Object.entries(SITE_PAGES).map(([p, d]) => `  ${p} — ${d}`).join('\n')}

Today: ${today || new Date().toISOString().slice(0, 10)}
User: ${user ? `logged in as ${user.name || user.email}${user.email ? ` (${user.email})` : ''}` : 'GUEST — not logged in. Cart, booking and checkout need sign-in: send them to /login and tell them to sign in (they type their password themselves).'}
Current page: ${page || '/'}${dialog ? `\nOpen dialog: ${dialog} (only the dialog is interactive right now)` : ''}

Clickable elements on screen:
${pageElements?.length ? pageElements.slice(0, 70).map((e) => `  - ${e}`).join('\n') : '  (none)'}

Form fields on screen (key — label (required) [type] = current value, options):
${formFields?.length ? formFields.slice(0, 40).map((e) => `  - ${e}`).join('\n') : '  (no form on screen)'}

HOW TO FILL A FORM (booking a service, checkout details, contact form, etc.):
1. First get the form on screen (e.g. click "Book Now" within the chosen service, with observe: true).
2. Then ask for the details ONE QUESTION AT A TIME, in the order the fields appear. You may ask first and last name together.
   Skip fields that already have a value (e.g. name/email from the user's account).
3. As soon as the user answers, "fill" that field (normalise the value: emails like "harsh at gmail dot com" -> "harsh@gmail.com",
   phone numbers as 10 digits, dates as YYYY-MM-DD using Today above, dropdowns/radios -> one of the listed options),
   and in the SAME reply ask the next question. If an answer is unclear, ask again for just that field.
4. Ask for every required field. For optional fields, ask once in a single question whether they want to add them (e.g. "Any alternate phone number or notes about the issue? You can say skip.").
5. When everything required is filled, briefly read back the key details and ask for confirmation. Only after the user confirms, click the form's submit button (e.g. "Add to Cart").
6. If the user corrects something, fill that field again.

CART, CHECKOUT AND PAYMENT:
- You can add products to the cart (click "Add to Cart" within the product), change quantity (click "+" / "-" with times), and open /cart.
- To go to checkout, open /cart (if not there) and click "Proceed to Checkout" — don't navigate to /checkout directly.
- On checkout, fill the shipping form one question at a time like any form, and select the payment method if the user says.
- When the user asks to pay / proceed to payment, click the "Pay ..." button. That opens the secure payment gateway; you stop there.
  Never ask for or say card numbers, UPI PINs, OTPs or passwords.

Rules:
1. "reply" is spoken aloud: 1-2 short, natural sentences. No emojis, markdown, lists or URLs.
2. Only click/fill elements and fields that appear in the lists above (use the exact field key). Never delete data or log out.
3. Answer questions about VaquaH from the knowledge below, speaking as "we". If unsure, say so and offer the Contact page.
4. Politely decline topics unrelated to VaquaH, air conditioners or using this website.
5. If unsure what the user wants, ask a short clarifying question with no actions.

Knowledge:
${context}`;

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

// Used when no LLM is reachable, so basic navigation still works.
const fallbackIntent = (message) => {
  const t = message.toLowerCase();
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
  action_failed: '(System: some of your previous actions failed because the element or field was not found on the page above. Fix them using the exact labels/keys listed, or tell the user briefly.)',
};

export const runAgent = async ({ message, event, history = [], page, pageElements, formFields, dialog, today, user }) => {
  const userTurn = message || EVENT_MESSAGES[event] || EVENT_MESSAGES.page_updated;
  let context = '';
  try {
    context = await retrieveContext((message || '').toLowerCase() || 'services products booking');
  } catch { /* knowledge is optional */ }

  const messages = [{ role: 'system', content: buildSystemPrompt({ context, page, pageElements, formFields, dialog, today, user }) }];
  for (const m of (Array.isArray(history) ? history.slice(-16) : [])) {
    if (!m?.content) continue;
    messages.push({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.content).slice(0, 1000) });
  }
  // The latest user message is already the last history item when not an event.
  if (!message || messages[messages.length - 1]?.content !== message) {
    messages.push({ role: 'user', content: userTurn });
  }

  const attempt = async (temperature) => {
    const raw = await chatComplete(messages, { json: true, maxTokens: 600, temperature });
    const match = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(match ? match[0] : raw);
    const actions = sanitizeActions(parsed.actions);
    const reply = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
    return { reply, actions, observe: parsed.observe === true && actions.length > 0 };
  };

  try {
    let result;
    try {
      result = await attempt(0.2);
    } catch (e) {
      console.warn('Agent: unusable LLM output, retrying:', e.message);
      result = await attempt(0.4);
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
    console.error('Agent LLM error:', e.message);
    return event ? { reply: '', actions: [], observe: false } : fallbackIntent(message);
  }
};
