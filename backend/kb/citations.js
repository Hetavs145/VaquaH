// Trailer parsing + a stream filter that hides the trailer (and stray markdown) from the user.
const TRAILER = /\[\[\s*(sources\s*:\s*[^\]]*|unanswered)\s*\]\]/i;

export const parseTrailer = (text) => {
  const m = String(text).match(TRAILER);
  let used = [];
  let unanswered = false;
  if (m) {
    if (/unanswered/i.test(m[1])) unanswered = true;
    else used = (m[1].match(/\d+/g) || []).map(Number);
  }
  const message = cleanReply(String(text).replace(/\[\[[\s\S]*$/, ''));
  if (!unanswered && /\b(i (don't|do not) (have|know)|not (sure|available in)|no information|couldn't find)\b/i.test(message) && !used.length) unanswered = true;
  return { message, used, unanswered };
};

export const cleanReply = (t) => String(t)
  .replace(/<think>[\s\S]*?<\/think>/gi, '')
  .replace(/\*\*|__|`/g, '')
  .replace(/^#+\s*/gm, '')
  .replace(/\[(\d+(,\s*\d+)*)\]/g, '')
  .replace(/https?:\/\/\S+/g, '')
  .replace(/[ \t]+\n/g, '\n')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

/** Wraps onToken so the user never sees "[[sources ...]]" or <think> blocks while streaming. */
export const createStreamFilter = (onToken) => {
  let buf = '';
  let stopped = false;
  let inThink = false;
  return {
    push(t) {
      if (stopped) return;
      buf += t;
      if (inThink) {
        const end = buf.indexOf('</think>');
        if (end === -1) return;
        buf = buf.slice(end + 8);
        inThink = false;
      }
      const think = buf.indexOf('<think>');
      if (think !== -1) { const before = buf.slice(0, think); buf = buf.slice(think + 7); inThink = true; if (before) onToken(before.replace(/\*\*|`/g, '')); return; }
      const cut = buf.indexOf('[[');
      if (cut !== -1) { const before = buf.slice(0, cut); if (before) onToken(before.replace(/\*\*|`/g, '')); stopped = true; buf = ''; return; }
      // hold back a possible start of "[[" or "<think>"
      const safe = buf.length - 7;
      if (safe > 0) { onToken(buf.slice(0, safe).replace(/\*\*|`/g, '')); buf = buf.slice(safe); }
    },
    flush() { if (!stopped && !inThink && buf) onToken(buf.replace(/\*\*|`/g, '')); buf = ''; },
  };
};
