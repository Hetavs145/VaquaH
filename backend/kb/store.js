// Loads the committed knowledge index (backend/data/index.json) once per server instance.
// Static JSON import so Vercel's bundler always ships the committed index with the function.
import indexData from '../data/index.json' with { type: 'json' };
import { decodeVector } from './vectorcodec.js';
import { EMBED_MODEL } from './embed.js';

let store = null;

const tokenize = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9₹ ]+/g, ' ').split(/\s+/)
  .filter((w) => w.length > 1 && !STOP.has(w));
const STOP = new Set('the a an and or of to in on for is are was were be by with at from as it this that what which how do does can i you we our your my me us please tell about vaquah'.split(' '));

export const loadStore = () => {
  if (store) return store;
  const raw = indexData || { chunks: [], meta: {} };
  const useVectors = raw.model === EMBED_MODEL;
  const chunks = (raw.chunks || []).map((c) => ({
    ...c,
    vec: useVectors && c.v ? decodeVector(c.v, c.s) : null,
    terms: tokenize(`${c.title} ${c.text}`),
  }));
  // document frequency for keyword scoring
  const df = new Map();
  for (const c of chunks) for (const t of new Set(c.terms)) df.set(t, (df.get(t) || 0) + 1);
  store = { chunks, df, meta: raw.meta || {}, builtAt: raw.builtAt || null, model: raw.model, tokenize };
  console.log(`[kb] loaded ${chunks.length} chunks (built ${store.builtAt || 'never'}, vectors: ${useVectors})`);
  return store;
};

export const getStore = () => loadStore();
