// Build-time embedder (nightly CI only — never imported by the server, so it isn't bundled).
// Same model as the runtime (kb/embed.js), via the maintained @huggingface/transformers package.
import { pipeline } from '@huggingface/transformers';
import { EMBED_MODEL } from '../kb/embed.js';

let p = null;
export const embedForIndex = async (text) => {
  if (!p) p = pipeline('feature-extraction', EMBED_MODEL, { dtype: 'q8' });
  const out = await (await p)(String(text).slice(0, 2000), { pooling: 'mean', normalize: true });
  return Array.from(out.data);
};
export { EMBED_MODEL };
