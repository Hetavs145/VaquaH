// Client for the VaquaH chat agent: POST /api/chat with { messages }, streamed over SSE.
// Falls back to a plain JSON response if the stream isn't available (e.g. a proxy buffers it).
import api from './api';
import { auth } from '@/lib/firebase';

const baseURL = () => api.defaults.baseURL.replace(/\/$/, '');

export class ChatError extends Error {
  constructor(kind, message, partial = '') {
    super(message);
    this.kind = kind; // 'busy' | 'failed' | 'auth' | 'rate' | 'offline' | 'aborted' | 'bad'
    this.partial = partial;
  }
}

const messageFor = (kind, fallback) => ({
  busy: "I'm getting a lot of questions right now. Please try again in a few seconds.",
  rate: 'You are sending messages a little fast. Please wait a moment and try again.',
  auth: 'Your session has expired. Please sign in again.',
  offline: "You're offline. Check your connection and try again.",
  failed: "Sorry, I couldn't answer that just now. Please try again.",
}[kind] || fallback || 'Something went wrong. Please try again.');

/**
 * @returns {Promise<{message, sources, actions, unanswered}>}
 */
export const streamChat = async ({ messages, sessionId, userName, signal, onToken = () => {} }) => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ChatError('offline', messageFor('offline'));
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) throw new ChatError('auth', messageFor('auth'));

  let res;
  try {
    res = await fetch(`${baseURL()}/chat`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messages, sessionId, user: { name: userName } }),
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw new ChatError('aborted', 'Stopped');
    throw new ChatError(navigator.onLine === false ? 'offline' : 'failed', messageFor(navigator.onLine === false ? 'offline' : 'failed'));
  }

  if (!res.ok) {
    let msg = '';
    try { msg = (await res.json()).message || ''; } catch { /* not json */ }
    const kind = res.status === 401 ? 'auth' : res.status === 429 ? 'rate' : res.status === 503 || msg === 'busy' ? 'busy' : res.status === 400 ? 'bad' : 'failed';
    throw new ChatError(kind, kind === 'bad' ? msg : messageFor(kind, msg));
  }

  // JSON fallback
  if (!(res.headers.get('content-type') || '').includes('text/event-stream')) {
    const data = await res.json();
    onToken(data.message || '');
    return data;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let partial = '';
  let done = null;
  try {
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      buf += decoder.decode(value, { stream: true });
      let sep;
      while ((sep = buf.indexOf('\n\n')) !== -1) {
        const frame = buf.slice(0, sep);
        buf = buf.slice(sep + 2);
        const event = (frame.match(/^event: (.+)$/m) || [])[1];
        const dataLine = (frame.match(/^data: (.+)$/m) || [])[1];
        if (!event || !dataLine) continue; // heartbeat
        const data = JSON.parse(dataLine);
        if (event === 'token') { partial += data.t; onToken(data.t); }
        else if (event === 'done') done = data;
        else if (event === 'error') {
          const kind = data.error === 'busy' ? 'busy' : 'failed';
          throw new ChatError(kind, messageFor(kind, data.error), data.partial || partial);
        }
      }
    }
  } catch (e) {
    if (e instanceof ChatError) throw e;
    if (e?.name === 'AbortError') throw new ChatError('aborted', 'Stopped', partial);
    throw new ChatError('failed', messageFor('failed'), partial);
  }
  if (!done) throw new ChatError('failed', messageFor('failed'), partial);
  return done;
};

export const fetchKnowledgeStatus = async () => {
  try { const { data } = await api.get('/chat/status', { timeout: 8000 }); return data; } catch { return null; }
};
