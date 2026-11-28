// Query embeddings at runtime (all-MiniLM-L6-v2, 384 dims, free, no API key) using the
// @xenova/transformers package the backend already ships. Optional: if the model can't load
// (cold start, read-only disk, missing native runtime) retrieval falls back to keyword search.
// The nightly index build embeds with the same model in scripts/embed-build.js.
export const EMBED_MODEL = 'Xenova/all-MiniLM-L6-v2';

let embedderPromise = null;
const getEmbedder = () => {
  if (!embedderPromise) {
    embedderPromise = (async () => {
      const { pipeline, env } = await import('@xenova/transformers');
      if (process.env.VERCEL || process.env.HF_CACHE_DIR) env.cacheDir = process.env.HF_CACHE_DIR || '/tmp/hf-cache';
      return pipeline('feature-extraction', EMBED_MODEL, { quantized: true });
    })().catch((e) => { embedderPromise = null; throw e; });
  }
  return embedderPromise;
};

export const embed = async (text) => {
  const model = await getEmbedder();
  const out = await model(String(text).slice(0, 2000), { pooling: 'mean', normalize: true });
  return Array.from(out.data);
};

export const embedWithTimeout = (text, ms = 4000) => Promise.race([
  embed(text),
  new Promise((_, reject) => setTimeout(() => reject(new Error('embedding timeout')), ms)),
]);

// Warm the model in the background so the first questions aren't keyword-only.
export const warmEmbedder = () => { getEmbedder().catch((e) => console.warn('[kb] embeddings unavailable, keyword search only:', e.message)); };
