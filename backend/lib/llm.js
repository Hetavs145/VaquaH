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
 * FREE LLM fallback chain. Every provider is an OpenAI-compatible chat API and is
 * used only if its key is set. Order (override with LLM_PROVIDERS, comma-separated):
 *
 *   groq        GROQ_API_KEY                         fast; ~8K tokens/min & 200K tokens/day per model
 *   gemini      GEMINI_API_KEY (Google AI Studio)    biggest free pool (Flash-Lite / Gemma)
 *   cloudflare  CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN   10K neurons/day free
 *   openrouter  OPENROUTER_API_KEY                   ":free" models, 50 requests/day
 *   opencode    OPENCODE_API_KEY                     off by default: its free models only work inside the OpenCode app
 *
 * Model lists can be overridden with GROQ_MODELS, GEMINI_MODELS, CLOUDFLARE_MODELS,
 * OPENROUTER_MODELS, OPENCODE_MODELS. When a provider retires a model, current ones are
 * discovered automatically (see discoverModels).
 */
const PROVIDERS = {
  groq: () => ({
    key: process.env.GROQ_API_KEY,
    url: 'https://api.groq.com/openai/v1/chat/completions',
    modelsUrl: 'https://api.groq.com/openai/v1/models',
    models: list(process.env.GROQ_MODELS, 'openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b'),
    rotate: true, // separate per-model quotas: spread load across them
    discoverFilter: (id) => !/whisper|tts|guard|embed|vision|audio|orpheus|prompt|allam|compound/i.test(id),
  }),
  gemini: () => ({
    key: process.env.GEMINI_API_KEY,
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/models',
    models: list(process.env.GEMINI_MODELS, 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemma-4-26b-a4b-it'),
    rotate: true,
    discoverFilter: (id) => /flash-lite|gemma/i.test(id) && !/tts|image|audio|live|embed/i.test(id),
  }),
  cloudflare: () => ({
    key: process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID ? process.env.CLOUDFLARE_API_TOKEN : '',
    url: `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions`,
    models: list(process.env.CLOUDFLARE_MODELS, '@cf/meta/llama-3.3-70b-instruct-fp8-fast,@cf/google/gemma-4-26b-a4b-it,@cf/openai/gpt-oss-120b,@cf/meta/llama-3.1-8b-instruct-fast'),
  }),
  openrouter: () => ({
    key: process.env.OPENROUTER_API_KEY,
    url: 'https://openrouter.ai/api/v1/chat/completions',
    models: list(process.env.OPENROUTER_MODELS, 'google/gemma-4-26b-a4b-it:free,nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free'),
    extraHeaders: { 'HTTP-Referer': 'https://vaquah.in', 'X-Title': 'VaquaH Assistant' },
  }),
  opencode: () => ({
    key: process.env.OPENCODE_API_KEY,
    url: 'https://opencode.ai/zen/v1/chat/completions',
    models: list(process.env.OPENCODE_MODELS, 'deepseek-v4.1-flash-free'),
  }),
};

const providerOrder = () => list(process.env.LLM_PROVIDERS, 'groq,gemini,cloudflare,openrouter')
  .filter((n) => PROVIDERS[n])
  .map((name) => ({ name, ...PROVIDERS[name]() }))
  .filter((p) => p.key);

// ---------------------------------------------------------------------------
// Cooldowns: remember models that are out of quota so we skip them instantly
// (instead of spending time — and quota — retrying them on every request).
// Lives in memory per server instance, which is enough on Vercel's warm functions.
// ---------------------------------------------------------------------------
const cooldownUntil = new Map(); // "provider/model" -> epoch ms

const parseRetryMs = (msg) => {
  const m = /try again in (?:(\d+)h)?(?:(\d+)m)?([\d.]+)?s?/i.exec(msg);
  if (m && (m[1] || m[2] || m[3])) return ((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000;
  return 0;
};

const msUntilUtcMidnight = () => {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime();
};

const coolDown = (key, msg) => {
  let ms = parseRetryMs(msg);
  if (!ms) {
    if (/per[- ]day|daily|RPD|TPD|tokens per day|requests per day|free-models-per-day|FreeUsageLimit|quota/i.test(msg)) ms = Math.min(msUntilUtcMidnight(), 6 * 3600e3);
    else if (/temporarily/i.test(msg)) ms = 15e3;
    else ms = 30e3;
  }
  cooldownUntil.set(key, Date.now() + ms + 250);
  return ms;
};

const isCooling = (key) => (cooldownUntil.get(key) || 0) > Date.now();

/** Status for /api/health-style debugging. */
export const llmStatus = () => ({
  providers: providerOrder().map((p) => ({
    name: p.name,
    models: p.models.map((m) => ({ model: m, coolingForMs: Math.max(0, (cooldownUntil.get(`${p.name}/${m}`) || 0) - Date.now()) })),
  })),
});

// ---------------------------------------------------------------------------
// Model discovery for retired models
// ---------------------------------------------------------------------------
const discovered = new Map();
const discoverModels = async (p, tried) => {
  if (!p.modelsUrl) return [];
  if (!discovered.has(p.name)) {
    try {
      const res = await fetch(p.modelsUrl, { headers: { Authorization: `Bearer ${p.key}` }, signal: AbortSignal.timeout(8000) });
      const data = res.ok ? await res.json() : { data: [] };
      const ids = (data.data || [])
        .filter((m) => m.active !== false)
        .map((m) => String(m.id).replace(/^models\//, ''))
        .filter((id) => (p.discoverFilter ? p.discoverFilter(id) : true));
      ids.sort((a, b) => (/70b|120b|31b|27b|flash-lite/i.test(b) ? 1 : 0) - (/70b|120b|31b|27b|flash-lite/i.test(a) ? 1 : 0));
      discovered.set(p.name, ids);
    } catch {
      discovered.set(p.name, []);
    }
  }
  return discovered.get(p.name).filter((id) => !tried.includes(id)).slice(0, 3);
};

// ---------------------------------------------------------------------------
// Calls
// ---------------------------------------------------------------------------
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 20000);
let rotation = 0;

const callModel = async (p, model, messages, { json, maxTokens, temperature }) => {
  const body = { model, messages, max_tokens: maxTokens, temperature };
  if (json) body.response_format = { type: 'json_object' };
  if (/gpt-oss/.test(model)) body.reasoning_effort = 'low'; // fewer hidden reasoning tokens = less quota, faster
  const res = await fetch(p.url, {
    method: 'POST',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json', ...(p.extraHeaders || {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 400)}`);
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content ?? data.result?.response;
  if (!content) throw new Error('empty response');
  return typeof content === 'string' ? content : JSON.stringify(content);
};

const chatCompleteOnce = async (messages, { json = false, maxTokens = 500, temperature = 0.4 } = {}) => {
  const errors = [];
  for (const p of providerOrder()) {
    let models = p.models;
    if (p.rotate && models.length > 1) {
      const r = rotation++ % models.length;
      models = [...models.slice(r), ...models.slice(0, r)];
    }
    const tried = [];
    let missingModel = false;

    const attempt = async (model) => {
      const key = `${p.name}/${model}`;
      tried.push(model);
      if (isCooling(key)) return null;
      const opts = { json, maxTokens, temperature };
      try {
        return await callModel(p, model, messages, opts);
      } catch (e) {
        let err = e;
        // Some models reject strict JSON mode (or the parameter): retry plainly; the caller extracts JSON.
        if (json && /HTTP 400/.test(e.message) && /json|response_format|reasoning_effort/i.test(e.message)) {
          try { return await callModel(p, model, messages, { ...opts, json: false }); } catch (e2) { err = e2; }
        }
        if (/HTTP 429/.test(err.message)) {
          const ms = coolDown(key, err.message);
          console.warn(`[LLM] ${key} rate-limited; cooling down ${Math.round(ms / 1000)}s`);
        } else if (/HTTP 404|model_not_found|does not exist|decommissioned|not found/i.test(err.message)) {
          missingModel = true;
          cooldownUntil.set(key, Date.now() + 3600e3);
        } else if (/HTTP 5\d\d|timeout|aborted/i.test(err.message)) {
          cooldownUntil.set(key, Date.now() + 10e3);
        }
        errors.push(`${key}: ${err.message.slice(0, 300)}`);
        if (!/HTTP 429/.test(err.message)) console.warn(`[LLM] ${key} failed: ${err.message.slice(0, 200)}`);
        return null;
      }
    };

    for (const model of models) {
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
  const err = new Error(errors.length ? errors.join(' | ') : 'No LLM available (all cooling down or no keys: set GROQ_API_KEY, GEMINI_API_KEY, CLOUDFLARE_* or OPENROUTER_API_KEY)');
  err.allCooling = errors.length === 0;
  throw err;
};

/** OpenAI-style chat completion with free-provider fallback. Returns the content string. */
export const chatComplete = async (messages, opts = {}) => {
  try {
    return await chatCompleteOnce(messages, opts);
  } catch (e) {
    // Everything is briefly rate-limited: if the soonest model frees up within 8s, wait once.
    const soonest = Math.min(...[...cooldownUntil.values()].filter((t) => t > Date.now()), Infinity) - Date.now();
    if (Number.isFinite(soonest) && soonest > 0 && soonest <= 8000) {
      console.warn(`[LLM] all models busy; retrying in ${Math.round(soonest)}ms`);
      await new Promise((r) => setTimeout(r, soonest + 100));
      return chatCompleteOnce(messages, opts);
    }
    throw e;
  }
};

// ---------------------------------------------------------------------------
// Streaming (OpenAI-compatible SSE). Falls through providers/models until the
// first token arrives; after that an error ends the reply (partial = true).
// ---------------------------------------------------------------------------
const streamModel = async (p, model, messages, { maxTokens, temperature, onToken }) => {
  const body = { model, messages, max_tokens: maxTokens, temperature, stream: true };
  if (/gpt-oss/.test(model)) body.reasoning_effort = 'low';
  const res = await fetch(p.url, {
    method: 'POST',
    signal: AbortSignal.timeout(Math.max(TIMEOUT_MS, 45000)),
    headers: { Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json', Accept: 'text/event-stream', ...(p.extraHeaders || {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 400)}`);
  const ctype = res.headers.get('content-type') || '';
  if (!ctype.includes('event-stream')) {
    // provider ignored stream:true -> plain JSON
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content ?? data.result?.response;
    if (!content) throw new Error('empty response');
    onToken(content);
    return content;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      try {
        const j = JSON.parse(payload);
        const t = j.choices?.[0]?.delta?.content ?? j.response ?? '';
        if (t) { full += t; onToken(t); }
      } catch { /* keep-alive / partial line */ }
    }
  }
  if (!full) throw new Error('empty response');
  return full;
};

export const chatStream = async (messages, { onToken, maxTokens = 450, temperature = 0.4 } = {}) => {
  const errors = [];
  let emitted = false;
  const emit = (t) => { emitted = true; onToken(t); };
  for (const p of providerOrder()) {
    let models = p.models;
    if (p.rotate && models.length > 1) {
      const r = rotation++ % models.length;
      models = [...models.slice(r), ...models.slice(0, r)];
    }
    for (const model of models) {
      const key = `${p.name}/${model}`;
      if (isCooling(key)) continue;
      try {
        return await streamModel(p, model, messages, { maxTokens, temperature, onToken: emit });
      } catch (e) {
        if (emitted) { const err = new Error(`stream interrupted: ${e.message}`); err.partial = true; throw err; }
        if (/HTTP 429/.test(e.message)) coolDown(key, e.message);
        else if (/HTTP 404|model_not_found|does not exist|decommissioned/i.test(e.message)) cooldownUntil.set(key, Date.now() + 3600e3);
        else if (/HTTP 5\d\d|timeout|aborted/i.test(e.message)) cooldownUntil.set(key, Date.now() + 10e3);
        errors.push(`${key}: ${e.message.slice(0, 200)}`);
      }
    }
  }
  const err = new Error(errors.length ? errors.join(' | ') : 'No LLM available');
  err.allCooling = !errors.length;
  throw err;
};
