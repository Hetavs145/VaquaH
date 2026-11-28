// The VaquaH chat agent: retrieval-augmented, streaming, with sources and action chips.
import { retrieve } from './retrieve.js';
import { getStore } from './store.js';
import { buildMessages } from './prompt.js';
import { parseTrailer, createStreamFilter } from './citations.js';
import { fastReply, actionsFor, pinsFor, CONTACT, contactRequests, ESCALATE_AFTER, isContactOnly, holdReply, contactReply } from './intents.js';
import { chatStream } from '../lib/llm.js';
import { db, AdminFieldValue } from '../lib/firebaseAdmin.js';

export const MAX_HISTORY = 12;
export const MAX_MESSAGE = 1000;

// Small LRU cache for repeated questions (same previous turn + question)
const cache = new Map();
const CACHE_MAX = 100;
const cacheGet = (k) => { const v = cache.get(k); if (v) { cache.delete(k); cache.set(k, v); } return v; };
const cacheSet = (k, v) => { cache.set(k, v); if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value); };

export const sanitizeHistory = (messages) => {
  const turns = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE) }))
    .slice(-MAX_HISTORY);
  while (turns.length && turns[0].role === 'assistant') turns.shift();
  return turns;
};

// Short/anaphoric follow-ups ("and the price?") are searched together with the previous question
const searchQuery = (question, history) => {
  const words = question.trim().split(/\s+/).length;
  const anaphoric = /\b(it|that|this|those|them|its|same|also|and|what about|how much)\b/i.test(question);
  const prev = [...history].reverse().find((m) => m.role === 'user');
  return (words <= 4 || anaphoric) && prev ? `${prev.content} ${question}` : question;
};

const sourcesFrom = (blocks, used) => {
  const seen = new Set();
  const out = [];
  for (const n of used) {
    const c = blocks[n - 1];
    if (!c || !c.url) continue;
    const key = c.url;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ type: c.kind || 'page', label: c.label || c.title, url: c.url });
    if (out.length >= 4) break;
  }
  return out;
};

const logMiss = (question, userId) => {
  const id = question.toLowerCase().replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, '-').slice(0, 120) || 'empty';
  db.collection('chatMisses').doc(id).set({
    question: question.slice(0, 500), count: AdminFieldValue.increment(1), lastUserId: userId || null,
    lastAskedAt: AdminFieldValue.serverTimestamp(),
  }, { merge: true }).catch((e) => console.warn('[chat] miss log failed:', e.message));
};

/**
 * Answer the latest user message. onToken streams visible text.
 * Returns { message, sources, actions, unanswered, cached }.
 */
export const answer = async ({ messages, user, onToken = () => {} }) => {
  const turns = sanitizeHistory(messages);
  const last = turns[turns.length - 1];
  if (!last || last.role !== 'user') throw Object.assign(new Error('The last message must be from the user.'), { status: 400 });
  const question = last.content.trim();
  const history = turns.slice(0, -1);
  const { meta } = getStore();

  const fast = fastReply(question, meta.contact || {});
  if (fast) { onToken(fast.message); return { ...fast, sources: [], unanswered: false, cached: false }; }

  // Customer care is offered only after ESCALATE_AFTER requests for it in this chat (see intents.js)
  const asks = contactRequests(turns);
  const wantsPerson = CONTACT.test(question);
  const escalate = wantsPerson && asks >= ESCALATE_AFTER;
  if (wantsPerson && (escalate || isContactOnly(question))) {
    const r = escalate ? contactReply(meta.contact || {}) : holdReply(asks);
    onToken(r.message);
    return { ...r, sources: [], unanswered: false, cached: false, escalated: escalate };
  }

  const prevUser = [...history].reverse().find((m) => m.role === 'user')?.content || '';
  const cacheKey = `${escalate ? 'E|' : ''}${prevUser.toLowerCase()}|${question.toLowerCase()}`;
  const hit = cacheGet(cacheKey);
  if (hit) { onToken(hit.message); return { ...hit, cached: true }; }

  let blocks = await retrieve(searchQuery(question, history), { pinKinds: pinsFor(question, { allowContact: escalate }) });
  // until the customer qualifies for customer care, keep phone/email pages out of the prompt
  if (!escalate) blocks = blocks.filter((b) => b.kind !== 'contact');
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const llmMessages = buildMessages({ question, history, blocks, user, today, contact: meta.contact || {}, shareContact: escalate });

  const run = async () => {
    const filter = createStreamFilter(onToken);
    const raw = await chatStream(llmMessages, { onToken: (t) => filter.push(t), maxTokens: 450, temperature: 0.35 });
    filter.flush();
    return raw;
  };
  let raw = await run();
  let parsed = parseTrailer(raw);
  if (!parsed.message) { raw = await run(); parsed = parseTrailer(raw); }
  if (!parsed.message) parsed = { message: "Sorry, I couldn't put an answer together just now. Please try again, or contact us.", used: [], unanswered: true };

  const result = {
    message: parsed.message,
    sources: parsed.unanswered ? [] : sourcesFrom(blocks, parsed.used),
    actions: actionsFor(question, meta.contact || {}, { allowContact: escalate }),
    unanswered: parsed.unanswered,
    cached: false,
  };
  if (parsed.unanswered) {
    logMiss(question, user?.id);
    if (escalate && !result.actions.some((a) => a.url === '/contact')) result.actions.push({ type: 'link', label: 'Contact us', url: '/contact' });
  } else {
    cacheSet(cacheKey, result);
  }
  return result;
};
