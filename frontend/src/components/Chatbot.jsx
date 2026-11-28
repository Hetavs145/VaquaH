import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  MessageCircle, X, Send, Plus, History, Trash2, Square, RotateCcw, Bot, Globe, Package,
  Wrench, Tag, Phone, Mail, HelpCircle, ArrowRight, WifiOff, ChevronLeft,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useAuth } from '@/context/AuthContext';
import { useAssistant } from '@/context/AssistantContext';
import { streamChat, fetchKnowledgeStatus } from '@/services/chatClient';
import { trackEvent } from '@/lib/analytics';

const BOT_AVATAR = '/bot-avatar.png';
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 40;
const HISTORY_TURNS = 12; // messages sent as context (server caps at 24)
const TIMEOUT_MS = 75000;
const SUGGESTIONS = [
  'How much does AC gas refilling cost?',
  'Do you have any discount coupons?',
  'What is your return policy?',
  'Which split ACs do you sell?',
];

// ---------- per-account history (localStorage, 30 days) ----------
const keys = (uid) => ({ sessions: `vaquah_chat_sessions_${uid}`, active: `vaquah_chat_active_${uid}` });
const newId = () => `chat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const prune = (list) => (Array.isArray(list) ? list : [])
  .filter((s) => s && Array.isArray(s.messages) && Date.now() - (s.updatedAt || 0) < RETENTION_MS)
  .sort((a, b) => b.updatedAt - a.updatedAt)
  .slice(0, MAX_SESSIONS);
const loadSessions = (uid) => {
  try { return prune(JSON.parse(localStorage.getItem(keys(uid).sessions) || '[]')); } catch { return []; }
};
const saveSessions = (uid, list) => {
  try { localStorage.setItem(keys(uid).sessions, JSON.stringify(list)); } catch { /* quota / private mode */ }
};
const loadActive = (uid) => { try { return localStorage.getItem(keys(uid).active); } catch { return null; } };
const saveActive = (uid, id) => { try { localStorage.setItem(keys(uid).active, id); } catch { /* ignore */ } };
const titleOf = (messages) => (messages.find((m) => m.role === 'user')?.content || 'New chat').slice(0, 60);

const relTime = (t) => {
  const d = Date.now() - t;
  if (d < 60e3) return 'Just now';
  if (d < 3600e3) return `${Math.floor(d / 60e3)}m ago`;
  if (d < 86400e3) return `${Math.floor(d / 3600e3)}h ago`;
  if (d < 2 * 86400e3) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const SOURCE_ICON = { product: Package, service: Wrench, offer: Tag, contact: Phone, faq: HelpCircle, page: Globe };
const ACTION_ICON = { phone: Phone, email: Mail, link: ArrowRight };

const Chatbot = () => {
  const { user } = useAuth();
  const { isAssistantOpen } = useAssistant() || {};
  const location = useLocation();
  const navigate = useNavigate();
  const uid = user?.uid;

  const [isOpen, setIsOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false); // waiting for / streaming a reply
  const [draft, setDraft] = useState(null); // text streaming in
  const [showHistory, setShowHistory] = useState(false);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  const [kbDate, setKbDate] = useState(null);

  const abortRef = useRef(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const sessionRef = useRef(null);
  sessionRef.current = sessionId;

  // ---- load this account's history (and drop the old shared key from the previous widget) ----
  useEffect(() => {
    abortRef.current?.abort();
    setBusy(false);
    setDraft(null);
    setShowHistory(false);
    if (!uid) { setSessions([]); setMessages([]); setSessionId(null); return; }
    try { localStorage.removeItem('chatHistory'); } catch { /* ignore */ }
    const list = loadSessions(uid);
    saveSessions(uid, list);
    const activeId = loadActive(uid);
    const active = list.find((s) => s.id === activeId);
    setSessions(list);
    setSessionId(active ? active.id : newId());
    setMessages(active ? active.messages : []);
  }, [uid]);

  // ---- keep tabs in sync ----
  useEffect(() => {
    if (!uid) return undefined;
    const onStorage = (e) => {
      if (e.key !== keys(uid).sessions) return;
      const list = loadSessions(uid);
      setSessions(list);
      if (!abortRef.current) {
        const cur = list.find((s) => s.id === sessionRef.current);
        if (cur) setMessages(cur.messages);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [uid]);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!isOpen || kbDate) return;
    fetchKnowledgeStatus().then((s) => s?.builtAt && setKbDate(s.builtAt));
  }, [isOpen, kbDate]);

  useEffect(() => {
    if (!showHistory && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, draft, busy, isOpen, showHistory]);

  useEffect(() => { if (isOpen && !showHistory) setTimeout(() => inputRef.current?.focus(), 50); }, [isOpen, showHistory, sessionId]);

  const persist = useCallback((id, msgs) => {
    if (!uid) return;
    setSessions((prev) => {
      const rest = prev.filter((s) => s.id !== id);
      const next = msgs.length
        ? prune([{ id, title: titleOf(msgs), updatedAt: Date.now(), messages: msgs }, ...rest])
        : rest;
      saveSessions(uid, next);
      return next;
    });
    saveActive(uid, id);
  }, [uid]);

  // ---- send / retry ----
  const run = useCallback(async (baseMessages) => {
    const id = sessionRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    const timer = setTimeout(() => controller.abort('timeout'), TIMEOUT_MS);
    setBusy(true);
    setDraft(null);
    let streamed = '';
    const context = baseMessages.filter((m) => !m.error && m.content).slice(-HISTORY_TURNS)
      .map((m) => ({ role: m.role, content: m.content }));
    let reply;
    try {
      const data = await streamChat({
        messages: context, sessionId: id, userName: user?.name, signal: controller.signal,
        onToken: (t) => { streamed += t; setDraft(streamed); },
      });
      reply = { id: newId(), role: 'assistant', content: data.message, sources: data.sources || [], actions: data.actions || [], ts: Date.now() };
    } catch (e) {
      const timedOut = controller.signal.reason === 'timeout';
      if (e.kind === 'aborted' && !timedOut) {
        // stopped by the user, a new chat or a session switch: keep whatever arrived
        const partial = e.partial || streamed;
        reply = partial ? { id: newId(), role: 'assistant', content: partial, stopped: true, ts: Date.now() } : null;
      } else {
        const partial = e.partial || streamed;
        reply = {
          id: newId(), role: 'assistant', ts: Date.now(),
          content: partial || '',
          error: { kind: timedOut ? 'timeout' : e.kind, text: timedOut ? 'That took too long. Please try again.' : e.message },
        };
      }
    } finally {
      clearTimeout(timer);
      if (abortRef.current === controller) abortRef.current = null;
    }
    // the user may have switched chats while this was running: save it to the chat it belongs to
    const finalMessages = reply ? [...baseMessages, reply] : baseMessages;
    persist(id, finalMessages);
    if (sessionRef.current === id) {
      setMessages(finalMessages);
      setBusy(false);
      setDraft(null);
    }
  }, [persist, user?.name]);

  const send = (text) => {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    if (q.length > 1000) return;
    const next = [...messages.filter((m) => !m.error), { id: newId(), role: 'user', content: q, ts: Date.now() }];
    setMessages(next);
    setInput('');
    setShowHistory(false);
    persist(sessionRef.current, next); // saved before the reply, so a reload can retry it
    run(next);
  };

  // retry the last question (after an error, or after a reload interrupted the answer)
  const retry = () => {
    if (busy) return;
    const base = messages.filter((m) => !m.error);
    if (base[base.length - 1]?.role !== 'user') return;
    setMessages(base);
    run(base);
  };

  const stop = () => abortRef.current?.abort();

  const newChat = () => {
    abortRef.current?.abort();
    const id = newId();
    setSessionId(id);
    sessionRef.current = id;
    setMessages([]);
    setBusy(false);
    setDraft(null);
    setShowHistory(false);
    setInput('');
    if (uid) saveActive(uid, id);
  };

  const openSession = (s) => {
    abortRef.current?.abort();
    setSessionId(s.id);
    sessionRef.current = s.id;
    setMessages(s.messages);
    setBusy(false);
    setDraft(null);
    setShowHistory(false);
    if (uid) saveActive(uid, s.id);
  };

  const deleteSession = (id) => {
    setSessions((prev) => { const next = prev.filter((s) => s.id !== id); saveSessions(uid, next); return next; });
    if (id === sessionId) newChat();
  };

  const clearAll = () => {
    if (!window.confirm('Delete all your VaquaH chats from the last 30 days?')) return;
    saveSessions(uid, []);
    setSessions([]);
    newChat();
  };

  const go = (url) => {
    if (!url) return;
    if (url.startsWith('/')) {
      navigate(url);
      if (window.innerWidth < 640) setIsOpen(false);
    } else if (/^(tel|mailto):/.test(url)) window.location.href = url;
    else window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (['/login', '/register'].includes(location.pathname)) return null;
  if (!user) return null; // signed-in users only

  const last = messages[messages.length - 1];
  const interrupted = !busy && last?.role === 'user'; // e.g. the page reloaded mid-answer
  const firstName = (user.name || '').split(' ')[0];

  return (
    <>
      {!isOpen && !isAssistantOpen && (
        <button
          type="button"
          onClick={() => { setIsOpen(true); trackEvent('chat_opened'); }}
          className="fixed bottom-24 right-6 sm:right-8 z-[100] w-16 h-16 rounded-full shadow-xl overflow-hidden border-2 border-white hover:scale-110 transition-transform duration-300 animate-in fade-in zoom-in"
          aria-label="Open chat"
        >
          <Avatar className="w-full h-full">
            <AvatarImage src={BOT_AVATAR} className="object-cover" />
            <AvatarFallback className="bg-vaquah-blue text-white"><MessageCircle className="w-8 h-8" /></AvatarFallback>
          </Avatar>
          {busy && <span className="absolute top-1 right-1 w-3 h-3 rounded-full bg-cyan-400 ring-2 ring-white animate-pulse" />}
        </button>
      )}

      {isOpen && (
        <section
          role="dialog"
          aria-label="VaquaH chat"
          data-clarity-mask="true"
          className="fixed z-[100] inset-x-3 bottom-3 top-20 sm:inset-auto sm:bottom-24 sm:right-8 sm:w-[390px] sm:h-[min(600px,calc(100vh-8rem))] flex flex-col rounded-2xl overflow-hidden bg-white shadow-2xl border border-sky-100 animate-in slide-in-from-bottom-6 fade-in duration-300"
        >
          {/* header */}
          <header className="relative px-4 py-3 text-white bg-gradient-to-br from-sky-600 via-vaquah-blue to-cyan-500 flex items-center gap-3">
            {showHistory ? (
              <button type="button" onClick={() => setShowHistory(false)} className="p-1.5 -ml-1 rounded-lg hover:bg-white/15" aria-label="Back to chat">
                <ChevronLeft className="w-5 h-5" />
              </button>
            ) : (
              <Avatar className="w-10 h-10 border-2 border-white/30">
                <AvatarImage src={BOT_AVATAR} />
                <AvatarFallback className="bg-white/10 text-white"><Bot className="w-5 h-5" /></AvatarFallback>
              </Avatar>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold leading-tight">{showHistory ? 'Your chats' : 'VaquaH Assistant'}</h2>
              <p className="text-[11px] text-white/80 truncate flex items-center gap-1">
                {!online ? <><WifiOff className="w-3 h-3" /> Offline</>
                  : busy ? 'Typing…'
                  : showHistory ? 'Kept on this device for 30 days'
                  : kbDate ? `Knows the site as of ${new Date(kbDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                  : 'Answers from vaquah.in'}
              </p>
            </div>
            {!showHistory && (
              <button type="button" onClick={() => setShowHistory(true)} className="p-2 rounded-lg hover:bg-white/15" aria-label="Chat history" title="Chat history">
                <History className="w-4 h-4" />
              </button>
            )}
            <button type="button" onClick={newChat} className="p-2 rounded-lg hover:bg-white/15" aria-label="New chat" title="New chat">
              <Plus className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => setIsOpen(false)} className="p-2 -mr-1 rounded-lg hover:bg-white/15" aria-label="Close chat" title="Close">
              <X className="w-5 h-5" />
            </button>
          </header>

          {showHistory ? (
            <div className="flex-1 overflow-y-auto bg-slate-50 p-3">
              {sessions.length === 0 ? (
                <p className="text-sm text-slate-500 text-center mt-10">No saved chats yet.</p>
              ) : (
                <>
                  <ul className="space-y-1.5">
                    {sessions.map((s) => (
                      <li key={s.id} className={`group flex items-center gap-2 rounded-xl border bg-white px-3 py-2.5 ${s.id === sessionId ? 'border-sky-300 ring-1 ring-sky-200' : 'border-slate-200 hover:border-sky-200'}`}>
                        <button type="button" onClick={() => openSession(s)} className="min-w-0 flex-1 text-left">
                          <p className="text-sm text-slate-800 truncate">{s.title}</p>
                          <p className="text-[11px] text-slate-400">{relTime(s.updatedAt)} · {s.messages.length} messages</p>
                        </button>
                        <button type="button" onClick={() => deleteSession(s.id)} className="p-1.5 rounded-md text-slate-400 hover:text-red-500 hover:bg-red-50" aria-label={`Delete chat ${s.title}`}>
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <button type="button" onClick={clearAll} className="mt-4 w-full text-xs text-slate-500 hover:text-red-600 py-2">Clear all chats</button>
                </>
              )}
            </div>
          ) : (
            <div ref={scrollRef} className="flex-1 overflow-y-auto bg-slate-50 px-3 py-4 space-y-3" aria-live="polite">
              {messages.length === 0 && (
                <div className="px-1 pt-2">
                  <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
                    <p className="text-slate-800 font-medium">Hi{firstName ? ` ${firstName}` : ''}! I'm the VaquaH assistant.</p>
                    <p className="text-sm text-slate-500 mt-1">Ask me about AC services, prices, products, offers, delivery or returns. I answer from the VaquaH website and show where each answer came from.</p>
                  </div>
                  <p className="text-[11px] uppercase tracking-wide text-slate-400 mt-5 mb-2 px-1">Try asking</p>
                  <div className="flex flex-col gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button key={s} type="button" onClick={() => send(s)} disabled={busy}
                        className="text-left text-sm rounded-xl border border-sky-100 bg-white px-3 py-2 text-sky-800 hover:border-sky-300 hover:bg-sky-50 transition-colors">
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m) => (m.role === 'user' ? (
                <div key={m.id} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-vaquah-blue text-white px-3.5 py-2 text-sm shadow-sm">{m.content}</p>
                </div>
              ) : (
                <div key={m.id} className="flex justify-start">
                  <div className={`max-w-[88%] rounded-2xl rounded-bl-md border px-3.5 py-2.5 text-sm shadow-sm ${m.error ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}>
                    {m.content && <p className="whitespace-pre-wrap break-words text-slate-800">{m.content}</p>}
                    {m.stopped && <p className="text-[11px] text-slate-400 mt-1">Stopped</p>}
                    {m.error && (
                      <div className={m.content ? 'mt-2 pt-2 border-t border-amber-200' : ''}>
                        <p className="text-amber-800">{m.content ? 'The connection dropped before I finished.' : m.error.text}</p>
                        {m.error.kind !== 'auth' && m.error.kind !== 'bad' && m === last && (
                          <button type="button" onClick={retry} className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-amber-900 rounded-lg border border-amber-300 bg-white px-2.5 py-1 hover:bg-amber-100">
                            <RotateCcw className="w-3.5 h-3.5" /> Try again
                          </button>
                        )}
                      </div>
                    )}
                    {m.sources?.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                        <span className="sr-only">Sources:</span>
                        {m.sources.map((s) => {
                          const Icon = SOURCE_ICON[s.type] || Globe;
                          return (
                            <button key={`${s.url}-${s.label}`} type="button" onClick={() => go(s.url)} title={s.url}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600 hover:border-sky-300 hover:text-sky-700">
                              <Icon className="w-3 h-3" aria-hidden="true" /> <span className="max-w-[160px] truncate">{s.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {m.actions?.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.actions.map((a) => {
                          const Icon = ACTION_ICON[a.type] || ArrowRight;
                          return (
                            <button key={a.url} type="button" onClick={() => go(a.url)}
                              className="inline-flex items-center gap-1.5 rounded-full bg-sky-600 px-3 py-1 text-xs font-medium text-white hover:bg-sky-700">
                              <Icon className="w-3.5 h-3.5" aria-hidden="true" /> {a.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )))}

              {busy && (
                <div className="flex justify-start">
                  <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3.5 py-2.5 text-sm shadow-sm">
                    {draft ? (
                      <p className="whitespace-pre-wrap break-words text-slate-800">{draft}<span className="inline-block w-1.5 h-4 -mb-0.5 ml-0.5 bg-sky-500 animate-pulse" /></p>
                    ) : (
                      <span className="flex gap-1 py-1" aria-label="Thinking">
                        {[0, 150, 300].map((d) => <span key={d} className="w-2 h-2 rounded-full bg-sky-400 animate-bounce" style={{ animationDelay: `${d}ms` }} />)}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {interrupted && (
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-600 shadow-sm">
                    This question didn't get an answer.
                    <button type="button" onClick={retry} className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline">
                      <RotateCcw className="w-3.5 h-3.5" /> Ask again
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {!showHistory && (
            <form onSubmit={(e) => { e.preventDefault(); send(); }} className="border-t border-slate-200 bg-white p-2.5">
              <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 focus-within:border-sky-300 focus-within:ring-2 focus-within:ring-sky-100">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  maxLength={1000}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
                  placeholder={online ? 'Ask about services, prices, offers…' : 'You are offline'}
                  className="flex-1 resize-none bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none max-h-28 py-1.5 px-1"
                  aria-label="Message"
                />
                {busy ? (
                  <button type="button" onClick={stop} className="shrink-0 w-9 h-9 grid place-items-center rounded-lg bg-slate-700 text-white hover:bg-slate-800" aria-label="Stop answering" title="Stop">
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                ) : (
                  <button type="submit" disabled={!input.trim() || !online} className="shrink-0 w-9 h-9 grid place-items-center rounded-lg bg-vaquah-blue text-white hover:bg-sky-700 disabled:opacity-40" aria-label="Send">
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-400 text-center mt-1.5">Answers can be wrong. Check prices on the product or service page before paying.</p>
            </form>
          )}
        </section>
      )}
    </>
  );
};

export default Chatbot;
