// Regression gate for the chat agent (run by the nightly knowledge refresh).
//  - Retrieval checks always run (no AI key needed): the right page must be in the top results.
//  - Answer checks run when an LLM key is available (GROQ_API_KEY / CLOUDFLARE_* / OPENROUTER_API_KEY):
//    required facts present, forbidden strings (e.g. hidden coupons) absent.
// Fails (exit 1) if any critical case fails or the pass rate is below EVAL_MIN_PASS_RATE (default 0.8).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { retrieve } from '../kb/retrieve.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { global: G = {}, cases } = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'questions.json'), 'utf8'));
const MIN = Number(process.env.EVAL_MIN_PASS_RATE || 0.8);
const haveLLM = !!(process.env.GROQ_API_KEY || process.env.OPENROUTER_API_KEY || (process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID) || process.env.GEMINI_API_KEY);
const rx = (s) => new RegExp(s, 'i');

let passed = 0;
let total = 0;
let criticalFail = false;
let answer = null;
if (haveLLM) ({ answer } = await import('../kb/answer.js'));

for (const c of cases) {
  const problems = [];
  if (c.retrieval) {
    const top = await retrieve(c.q);
    const okUrl = !c.retrieval.anyUrl || top.some((t) => c.retrieval.anyUrl.some((u) => rx(u).test(t.url || '')));
    const okTitle = !c.retrieval.anyTitle || top.some((t) => c.retrieval.anyTitle.some((u) => rx(u).test(t.title || '')));
    if (!okUrl || !okTitle) problems.push(`retrieval: got ${top.slice(0, 3).map((t) => t.url).join(', ')}`);
  }
  if (c.answer && haveLLM) {
    try {
      const r = await answer({ messages: [{ role: 'user', content: c.q }], user: { name: 'Eval' } });
      const text = r.message;
      for (const m of c.answer.mustInclude || []) if (!rx(m).test(text)) problems.push(`missing /${m}/`);
      for (const m of [...(c.answer.mustNotInclude || []), ...(G.mustNotInclude || [])]) if (text.includes(m)) problems.push(`contains "${m}"`);
      if (c.answer.unanswered !== undefined && r.unanswered !== c.answer.unanswered) problems.push(`unanswered=${r.unanswered}`);
      if (c.answer.hasSources && !r.sources.length) problems.push('no sources');
    } catch (e) {
      if (/429|busy|No LLM/i.test(e.message)) { console.log(`SKIP  ${c.id} (models busy)`); continue; }
      problems.push(`error: ${e.message.slice(0, 120)}`);
    }
  }
  total++;
  if (problems.length) {
    console.log(`FAIL  ${c.id}${c.critical ? ' (critical)' : ''}: ${problems.join('; ')}`);
    if (c.critical) criticalFail = true;
  } else { passed++; console.log(`PASS  ${c.id}`); }
}

const rate = total ? passed / total : 1;
console.log(`\n${passed}/${total} passed (${Math.round(rate * 100)}%)${haveLLM ? '' : ' — retrieval only (no LLM key)'}`);
if (criticalFail || rate < MIN) { console.error('EVAL FAILED: the new knowledge base will not be published.'); process.exit(1); }
process.exit(0);
