import { Router } from 'express';
import multer from 'multer';
import { synthesizeSpeech, listVoices } from '../services/ttsService.js';
import { transcribeAudio } from '../services/sttService.js';
import { runAgent } from '../services/agentService.js';
import { logTurn } from '../services/conversationLog.js';
import { llmStatus } from '../lib/llm.js';
import { requireUser, perUserLimit } from '../middleware/userAuth.js';

// Voice features are for signed-in users only (also protects the free AI quotas)
const signedIn = [requireUser, perUserLimit({ max: 40, name: 'voice requests' })];

const router = Router();

// Multer for audio upload (kept in memory, 10MB limit)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('audio/')) return cb(null, true);
    cb(new Error('Only audio files are accepted'));
  },
});

// POST /api/voice/tts — Text-to-Speech
router.post('/tts', ...signedIn, async (req, res) => {
  try {
    const { text, voice } = req.body;
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ message: 'text is required' });
    }
    if (text.length > 2000) {
      return res.status(400).json({ message: 'text must be under 2000 characters' });
    }

    const audioBuffer = await synthesizeSpeech(text, voice);
    res.set({
      'Content-Type': 'audio/mpeg',
      'Content-Length': audioBuffer.length,
    });
    res.send(audioBuffer);
  } catch (error) {
    console.error('TTS route error:', error.message);
    res.status(500).json({ message: 'TTS failed' });
  }
});

// POST /api/voice/stt — Speech-to-Text
router.post('/stt', ...signedIn, upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'audio file is required' });
    }
    const transcript = await transcribeAudio(req.file.buffer, req.file.mimetype);
    res.json({ transcript });
  } catch (error) {
    console.error('STT route error:', error.message);
    res.status(500).json({ message: 'STT failed' });
  }
});

// POST /api/voice/agent — Voice agent: answers + returns website actions to execute
router.post('/agent', ...signedIn, async (req, res) => {
  try {
    const { message, event, history, page, pageElements, formFields, dialog, today, sessionId } = req.body || {};
    // Identity comes from the verified Firebase token, not from the request body
    const user = { id: req.user.uid, email: req.user.email || null, name: req.body?.user?.name || req.user.name || null };
    const hasMessage = typeof message === 'string' && message.trim();
    if (!hasMessage && !['page_updated', 'action_failed'].includes(event)) {
      return res.status(400).json({ message: 'message is required' });
    }
    if (hasMessage && message.length > 2000) {
      return res.status(400).json({ message: 'message must be under 2000 characters' });
    }
    const strList = (v, n, len) => (Array.isArray(v) ? v.filter((e) => typeof e === 'string').slice(0, n).map((e) => e.slice(0, len)) : []);

    const result = await runAgent({
      message: hasMessage ? message.trim() : '',
      event: hasMessage ? undefined : event,
      history,
      page: typeof page === 'string' ? page.slice(0, 200) : '/',
      pageElements: strList(pageElements, 80, 140),
      formFields: strList(formFields, 40, 300),
      dialog: typeof dialog === 'string' ? dialog.slice(0, 80) : null,
      today: typeof today === 'string' ? today.slice(0, 40) : undefined,
      user,
    });

    // Log asynchronously; don't make the user wait on Firestore
    const turn = [];
    if (hasMessage) turn.push({ role: 'user', content: message.trim() });
    if (result.reply || result.actions.length) turn.push({ role: 'assistant', content: result.reply, actions: result.actions });
    logTurn({ sessionId, channel: 'voice', user, page, messages: turn });

    res.json(result);
  } catch (error) {
    console.error('Agent route error:', error.message);
    res.status(500).json({ message: 'Agent failed' });
  }
});

// GET /api/voice/llm-status — which free LLM providers are configured / cooling down (no secrets)
router.get('/llm-status', (_req, res) => res.json(llmStatus()));

// GET /api/voice/voices — List available TTS voices
router.get('/voices', async (_req, res) => {
  try {
    const voices = await listVoices();
    res.json({ voices });
  } catch (error) {
    console.error('Voices route error:', error.message);
    res.status(500).json({ message: 'Failed to list voices' });
  }
});

export default router;
