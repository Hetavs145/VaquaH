import Groq from 'groq-sdk';

// Lazily-created Groq client so a missing key doesn't crash the server at import time.
// (Also used for server-side Whisper STT in services/sttService.js.)
let groqClient = null;
export const getGroq = () => {
  if (!process.env.GROQ_API_KEY) return null;
  if (!groqClient) groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return groqClient;
};

const list = (v, d) => (v || d).split(',').map((s) => s.trim()).filter(Boolean);

/**
 * LLM providers, tried in order. All are OpenAI-compatible chat APIs.
 *   1. OpenCode Zen  (OPENCODE_API_KEY)   — deepseek-v4.1-flash-free
 *   2. OpenRouter    (OPENROUTER_API_KEY) — free Gemma 4 models
 *   3. Groq          (GROQ_API_KEY)       — optional extra fallback
 * Free model lists change over time; override with the *_MODEL(S) env vars.
 */
const providers = () => [
  {
    name: 'opencode',
    key: process.env.OPENCODE_API_KEY,
    url: 'https://opencode.ai/zen/v1/chat/completions',
    models: list(process.env.OPENCODE_MODELS, 'deepseek-v4.1-flash-free'),
  },
  {
    name: 'openrouter',
    key: process.env.OPENROUTER_API_KEY,
    url: 'https://openrouter.ai/api/v1/chat/completions',
    // 26b-a4b (MoE, ~4B active params) is the faster one for voice; 31b is the stronger backup.
    models: list(process.env.OPENROUTER_MODELS, 'google/gemma-4-26b-a4b-it:free,google/gemma-4-31b-it:free'),
    extraHeaders: { 'HTTP-Referer': 'https://vaquah.in', 'X-Title': 'VaquaH Assistant' },
  },
  {
    name: 'groq',
    key: process.env.GROQ_API_KEY,
    url: 'https://api.groq.com/openai/v1/chat/completions',
    models: list(process.env.GROQ_MODELS, 'openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b'),
    modelsUrl: 'https://api.groq.com/openai/v1/models',
  },
];

// Providers retire free models regularly (e.g. Groq dropped llama-3.3-70b-versatile).
// When every configured model is gone, ask the provider which chat models exist now.
const discovered = new Map();
const discoverModels = async (p, tried) => {
  if (!p.modelsUrl) return [];
  if (!discovered.has(p.name)) {
    try {
      const res = await fetch(p.modelsUrl, {
        headers: { Authorization: `Bearer ${p.key}` },
        signal: AbortSignal.timeout(8000),
      });
      const data = res.ok ? await res.json() : { data: [] };
      const ids = (data.data || [])
        .filter((m) => m.active !== false)
        .map((m) => m.id)
        .filter((id) => !/whisper|tts|guard|embed|vision|audio|orpheus|prompt|allam|compound/i.test(id));
      // Prefer bigger general models first
      ids.sort((a, b) => (/70b|120b|maverick|scout|gpt-oss/i.test(b) ? 1 : 0) - (/70b|120b|maverick|scout|gpt-oss/i.test(a) ? 1 : 0));
      discovered.set(p.name, ids);
    } catch {
      discovered.set(p.name, []);
    }
  }
  return discovered.get(p.name).filter((id) => !tried.includes(id)).slice(0, 3);
};

const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 20000);

const callModel = async (p, model, messages, { json, maxTokens, temperature }) => {
  const res = await fetch(p.url, {
    method: 'POST',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${p.key}`,
      'Content-Type': 'application/json',
      ...(p.extraHeaders || {}),
    },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: maxTokens,
      temperature,
      ...(json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 400)}`);
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('empty response');
  return content;
};

/** OpenAI-style chat completion with provider/model fallback. Returns the content string. */
export const chatComplete = async (messages, opts = {}) => {
  try {
    return await chatCompleteOnce(messages, opts);
  } catch (e) {
    // Every model was rate-limited per minute (e.g. Groq's free tokens-per-minute quota).
    // Groq says when the quota frees up ("try again in 4.2s"): wait that long once, then retry.
    const waits = [...String(e.message).matchAll(/try again in (?:(\d+)m)?([\d.]+)s/gi)]
      .map((m) => (Number(m[1] || 0) * 60 + Number(m[2])) * 1000);
    const wait = waits.length ? Math.min(...waits) : 0;
    if (/HTTP 429/.test(e.message) && wait > 0 && wait <= 8000) {
      console.warn(`[LLM] all models rate-limited; retrying in ${Math.round(wait)}ms`);
      await new Promise((r) => setTimeout(r, wait + 250));
      return chatCompleteOnce(messages, opts);
    }
    throw e;
  }
};

const chatCompleteOnce = async (messages, { json = false, maxTokens = 500, temperature = 0.4 } = {}) => {
  const errors = [];
  for (const p of providers()) {
    if (!p.key) continue;
    const tried = [];
    let missingModel = false;
    const attempt = async (model) => {
      tried.push(model);
      try {
        return await callModel(p, model, messages, { json, maxTokens, temperature });
      } catch (e) {
        // "Temporarily rate-limited upstream" (OpenRouter) usually clears in a moment: retry once.
        // Per-minute/per-day quotas (Groq TPM, OpenRouter daily) won't, so move on to the next model.
        if (/HTTP 429/.test(e.message) && /temporarily/i.test(e.message)) {
          await new Promise((r) => setTimeout(r, 1200));
          try { return await callModel(p, model, messages, { json, maxTokens, temperature }); } catch { /* fall through */ }
        }
        // Strict JSON mode sometimes rejects valid answers; the caller extracts JSON itself.
        if (json && /json_validate_failed|Failed to generate JSON/i.test(e.message)) {
          try { return await callModel(p, model, messages, { json: false, maxTokens, temperature }); } catch { /* fall through */ }
        }
        if (/HTTP 404|model_not_found|does not exist|decommissioned/i.test(e.message)) missingModel = true;
        errors.push(`${p.name}/${model}: ${e.message}`);
        console.warn(`[LLM] ${p.name}/${model} failed: ${e.message}`);
        return null;
      }
    };
    for (const model of p.models) {
      const out = await attempt(model);
      if (out) return out;
    }
    if (missingModel) {
      for (const model of await discoverModels(p, tried)) {
        const out = await attempt(model);
        if (out) return out;
      }
    }
  }
  throw new Error(errors.length ? errors.join(' | ') : 'No LLM configured (set OPENCODE_API_KEY, OPENROUTER_API_KEY or GROQ_API_KEY)');
};
