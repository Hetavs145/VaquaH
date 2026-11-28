// Hybrid retrieval: semantic (local embeddings) + keyword (IDF), fused with Reciprocal Rank Fusion.
import { getStore } from './store.js';
import { embedWithTimeout } from './embed.js';

const RRF_K = 20;
const TOP_K = 6;

const keywordRank = (store, query) => {
  const q = [...new Set(store.tokenize(query))];
  if (!q.length) return [];
  const N = store.chunks.length || 1;
  const scored = [];
  for (const c of store.chunks) {
    let score = 0;
    for (const t of q) {
      if (!c.terms.includes(t)) continue;
      const idf = Math.log(1 + N / (store.df.get(t) || 1));
      score += idf * idf;
      if (c.title.toLowerCase().includes(t)) score += idf; // title matches weigh more
    }
    if (score > 0) scored.push({ c, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 30);
};

// Semantic search is opt-in on the server (KB_RUNTIME_EMBEDDINGS=1): loading the ONNX runtime on
// Vercel adds cold-start time and depends on the deployed native binaries. Keyword search alone
// passes the eval; the index always carries vectors so this can be switched on without a rebuild.
const semanticRank = async (store, query) => {
  if (!process.env.KB_RUNTIME_EMBEDDINGS) return [];
  if (!store.chunks.some((c) => c.vec)) return [];
  let q;
  try { q = await embedWithTimeout(query, 4000); } catch { return []; }
  const scored = [];
  for (const c of store.chunks) {
    if (!c.vec) continue;
    let dot = 0;
    for (let i = 0; i < q.length; i++) dot += q[i] * c.vec[i];
    scored.push({ c, score: dot });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 30);
};

// Customer shorthand -> words the site uses
const SYNONYMS = [
  [/\bamc\b/i, 'annual maintenance contract'],
  [/\bgas\b/i, 'gas refilling refrigerant'],
  [/\bcod\b/i, 'cash on delivery'],
  [/\b(coupon|promo|discount) ?code\b|\bcoupons?\b/i, 'offers coupon code discount'],
  [/\brefund\b/i, 'returns refunds'],
  [/\b(area|city|location|locations|serviceable)\b/i, 'serve area'],
  [/\bdeliver(y|ies)?\b/i, 'shipping delivery'],
];
const expand = (q) => SYNONYMS.reduce((acc, [re, extra]) => (re.test(q) ? `${acc} ${extra}` : acc), q);

/** Returns the most relevant chunks for a question (plus pinned chunks for some intents). */
export const retrieve = async (query, { pinKinds = [] } = {}) => {
  const store = getStore();
  if (!store.chunks.length) return [];
  const q = expand(query);
  const [sem, kw] = await Promise.all([semanticRank(store, q), Promise.resolve(keywordRank(store, q))]);
  const fused = new Map();
  const add = (list, weight = 1) => list.forEach(({ c }, rank) => {
    fused.set(c.id, { c, score: (fused.get(c.id)?.score || 0) + weight / (RRF_K + rank + 1) });
  });
  add(sem, 1);
  add(kw, 1);
  let ranked = [...fused.values()].sort((a, b) => b.score - a.score).map((x) => x.c);
  // pinned chunks (e.g. contact details for "how do I reach you")
  const pins = store.chunks.filter((c) => pinKinds.includes(c.kind)).slice(0, 3);
  ranked = [...pins, ...ranked.filter((c) => !pins.includes(c))];
  return ranked.slice(0, TOP_K);
};
