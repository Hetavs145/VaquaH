import { Router } from 'express';
import { retrieveContext, generateResponse } from '../services/ragService.js';
import { logTurn } from '../services/conversationLog.js';
import { requireUser, perUserLimit } from '../middleware/userAuth.js';
import { answer, MAX_HISTORY, MAX_MESSAGE } from '../kb/answer.js';
import { wantsStream, openStream } from '../kb/respond.js';
import { getStore } from '../kb/store.js';

const router = Router();

// Intent Regex Patterns
const GREETING_REGEX = /^(hi|hello|hey|hillo|helo|hola|holla|holllla|hiya|yo|greetings|good morning|good afternoon|good evening)/i;
const BYE_REGEX = /^(ok\s*)?(bye+|byy+|goodbye|tata|cya|see\s*you|exit|quit|end(\s*chat)?|no\s*thanks|i'?m\s*done|stop|finish|leave)/i;
const CONNECT_REGEX = /^(connect|contact|human|support|agent|help me human)/i;

const GREETING_RESPONSES = [
    "Hello! 👋 Welcome to VaquaH. How can I assist you today?",
    "Hi there! 🌟 I'm VaquaH. What can I do for you?",
    "Greetings! ❄️ Ready to help you with all things AC. Ask away!"
];

// GET /api/chat/status — knowledge freshness (no auth; no secrets)
router.get('/status', (_req, res) => {
  const s = getStore();
  res.json({ chunks: s.chunks.length, builtAt: s.builtAt, sources: s.meta.sources || {} });
});

// New agent: { messages: [{role, content}] } -> SSE (Accept: text/event-stream) or JSON
const agentHandler = async (req, res) => {
  const { messages, sessionId } = req.body || {};
  if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ message: 'messages are required' });
  if (messages.length > MAX_HISTORY * 2) return res.status(400).json({ message: 'Conversation too long — please start a new chat.' });
  if (messages.some((m) => typeof m?.content !== 'string' || m.content.length > MAX_MESSAGE)) {
    return res.status(400).json({ message: `Messages must be under ${MAX_MESSAGE} characters.` });
  }
  const user = { id: req.user.uid, email: req.user.email || null, name: req.body?.user?.name || req.user.name || null };
  const question = String(messages[messages.length - 1]?.content || '');
  const log = (result) => logTurn({ sessionId, channel: 'chat', user, messages: [
    { role: 'user', content: question },
    { role: 'assistant', content: result.message, actions: result.actions },
  ] });

  if (wantsStream(req)) {
    const stream = openStream(res);
    let streamed = '';
    try {
      const result = await answer({ messages, user, onToken: (t) => { streamed += t; stream.send('token', { t }); } });
      stream.send('done', result);
      log(result);
    } catch (e) {
      console.error('[chat] agent error:', e.message);
      stream.send('error', {
        error: e.status === 400 ? e.message : (/429|cooling|No LLM/i.test(e.message) || e.allCooling ? 'busy' : 'failed'),
        partial: e.partial ? streamed : '',
      });
    } finally {
      stream.end();
    }
    return undefined;
  }
  try {
    const result = await answer({ messages, user });
    log(result);
    return res.json(result);
  } catch (e) {
    console.error('[chat] agent error:', e.message);
    const busy = /429|No LLM/i.test(e.message) || e.allCooling;
    return res.status(e.status || (busy ? 503 : 502)).json({ message: e.status === 400 ? e.message : (busy ? 'busy' : 'failed') });
  }
};

// The chat assistant is for signed-in users only (also protects the free AI quotas)
router.post('/', requireUser, perUserLimit({ max: 30, name: 'chat messages' }), async (req, res, next) => {
    if (Array.isArray(req.body?.messages)) return agentHandler(req, res, next);
    // Log every reply sent from this route to Firestore (non-blocking)
    const originalJson = res.json.bind(res);
    res.json = (body) => {
        const { message, sessionId } = req.body || {};
        const user = { id: req.user.uid, email: req.user.email || null, name: req.body?.user?.name || req.user.name || null };
        if (message && body?.response) {
            logTurn({
                sessionId,
                channel: 'chat',
                user,
                messages: [
                    { role: 'user', content: message },
                    { role: 'assistant', content: body.response },
                ],
            });
        }
        return originalJson(body);
    };

    try {
        const { message, history, user } = req.body;

        if (!message) return res.status(400).json({ message: 'Message is required' });

        const cleanMessage = message.trim().toLowerCase();

        // 1. Check for Greetings (Fast Path)
        if (GREETING_REGEX.test(cleanMessage)) {
            const response = GREETING_RESPONSES[Math.floor(Math.random() * GREETING_RESPONSES.length)];
            return res.json({
                response,
                type: 'text'
            });
        }

        // 2. Check for Bye (Fast Path)
        if (BYE_REGEX.test(cleanMessage)) {
            return res.json({
                response: "Is there anything else I could help you with? 😊",
                type: 'options',
                options: [
                    { label: 'End Chat', action: 'end_chat' },
                    { label: 'Start New Conversation', action: 'new_chat' }
                ]
            });
        }

        // 3. Check for Connect/Human (Fast Path)
        if (CONNECT_REGEX.test(cleanMessage)) {
            return res.json({
                response: "Sure, I can connect you with a human assistant. 🤝 Choose an option below:",
                type: 'options',
                options: [
                    { label: 'Call Us 📞', action: 'link', url: 'tel:+919999999999' },
                    { label: 'Email Us 📧', action: 'link', url: 'mailto:contact@vaquah.in' }
                ]
            });
        }

        // 4. RAG / LLM Generation (Slow Path)
        // Retrieve context (async vector search)
        const context = await retrieveContext(cleanMessage);

        // Generate response
        const aiResponse = await generateResponse(message, context, history || [], user);

        // Check if AI suggests connecting
        if (aiResponse.toLowerCase().includes('connect') && (aiResponse.toLowerCase().includes('human') || aiResponse.toLowerCase().includes('assistant') || aiResponse.toLowerCase().includes('representative'))) {
            return res.json({
                response: aiResponse,
                type: 'options',
                options: [
                    { label: 'Call Us 📞', action: 'link', url: 'tel:+919999999999' },
                    { label: 'Email Us 📧', action: 'link', url: 'mailto:contact@vaquah.in' }
                ]
            });
        }

        return res.json({
            response: aiResponse,
            type: 'text'
        });

    } catch (error) {
        console.error('Chatbot error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
});

export default router;
