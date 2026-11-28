// Fast paths and pins for the VaquaH chat (no LLM call for greetings / thanks / bye).
export const GREETING = /^(hi+|hello+|hey+|hiya|yo|namaste|good (morning|afternoon|evening))[!. ]*$/i;
export const THANKS = /^(thanks?|thank you|thx|ty|great|cool|ok(ay)?|awesome)[!. ]*$/i;
export const CONTACT = /\b(contact|call|phone|number|email|mail|whats ?app|human|agent|support|customer care|reach|talk to)\b/i;
export const BOOK = /\b(book|booking|schedule|appointment|technician|visit(ing)?|repair|install(ation)?|services?|gas|refill(ing)?|jet|foam|clean(ing)?|maintenance|amc|contract)\b/i;
export const BUY = /\b(buy|purchase|products?|split ac|window ac|inverter|ton|daikin|lg|voltas|samsung|add to cart|in stock)\b/i;
export const TRACK = /\b(track|status|where is my|delivery date|my order)\b/i;

export const fastReply = (q) => {
  const t = q.trim();
  if (GREETING.test(t)) return { message: 'Hi! I can help with our AC services, products, prices, bookings and policies. What would you like to know?', actions: SUGGESTED_ACTIONS };
  if (THANKS.test(t)) return { message: "You're welcome! Anything else I can help with?", actions: [] };
  return null;
};

export const SUGGESTED_ACTIONS = [
  { type: 'link', label: 'Book a service', url: '/services' },
  { type: 'link', label: 'Browse products', url: '/products' },
];

/** Action chips that fit the question (shown under the answer). */
export const actionsFor = (q, contact = {}) => {
  const out = [];
  if (BOOK.test(q)) out.push({ type: 'link', label: 'Book a service', url: '/services' });
  if (BUY.test(q)) out.push({ type: 'link', label: 'Browse products', url: '/products' });
  if (TRACK.test(q)) out.push({ type: 'link', label: 'My orders', url: '/dashboard' });
  if (CONTACT.test(q)) {
    if (contact.phone) out.push({ type: 'phone', label: `Call ${contact.phone}`, url: `tel:${contact.phone.replace(/[^\d+]/g, '')}` });
    if (contact.email) out.push({ type: 'email', label: 'Email us', url: `mailto:${contact.email}` });
    out.push({ type: 'link', label: 'Contact page', url: '/contact' });
  }
  return out.slice(0, 3);
};

export const pinsFor = (q) => (CONTACT.test(q) ? ['contact'] : []);
