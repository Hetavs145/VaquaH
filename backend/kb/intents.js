// Fast paths and pins for the VaquaH chat (no LLM call for greetings / thanks / bye).
export const GREETING = /^(hi+|hello+|hey+|hiya|yo|namaste|good (morning|afternoon|evening))[!. ]*$/i;
export const THANKS = /^(thanks?|thank you|thx|ty|great|cool|ok(ay)?|awesome)[!. ]*$/i;
export const CONTACT = /\b(contact|connect|call( me| back)?|phone|number|e-?mail|mail|whats ?app|human|person|agent|executive|representative|support|helpline|customer (care|service|support)|complain(t)?|reach|talk to|speak (to|with))\b/i;
// "customer service" / "service centre" are about contacting us, not booking a service
const NOT_A_SERVICE = /\b(customer (care|service|support)|service (cent(er|re)|team|desk))\b/gi;
export const HOURS = 'Monday to Saturday, 10 AM to 7 PM';
// A request that is only about getting in touch ("connect me to customer service", "your number?")
const CONTACT_ONLY = /^(please\s+)?(can|could|how (can|do))?\s*(i|you|we)?\s*(please\s+)?(connect|contact|call|reach|talk|speak|get in touch|give|share|what('?s| is))?\b.{0,40}\b(customer (care|service|support)|support|helpline|contact( details| number| info)?|phone( number)?|number|e-?mail|whats ?app|human|agent|executive|someone|team)\b[?.! ]*$/i;
export const BOOK = /\b(book|booking|schedule|appointment|technician|visit(ing)?|repair|install(ation)?|services?|gas|refill(ing)?|jet|foam|clean(ing)?|maintenance|amc|contract|leak(ing|s)?|not cooling|noise|noisy|broken|not working)\b/i;
export const BUY = /\b(buy|purchase|products?|split ac|window ac|inverter|ton|daikin|lg|voltas|samsung|add to cart|in stock)\b/i;
export const TRACK = /\b(track|status|where is my|delivery date|my order)\b/i;

export const contactReply = (contact = {}) => {
  const ways = [contact.phone && `call ${contact.phone}`, contact.email && `email ${contact.email}`].filter(Boolean).join(' or ');
  return {
    message: `${ways ? `You can ${ways}` : 'You can reach our team from the Contact page'}, ${HOURS}. You can also send us a message from the Contact page and we'll get back to you.`,
    actions: actionsFor('contact', contact),
  };
};

export const fastReply = (q, contact = {}) => {
  const t = q.trim();
  if (t.split(/\s+/).length <= 10 && CONTACT_ONLY.test(t)) return contactReply(contact);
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
  const topic = q.replace(NOT_A_SERVICE, ' ');
  if (BOOK.test(topic)) out.push({ type: 'link', label: 'Book a service', url: '/services' });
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
