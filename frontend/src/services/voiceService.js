import { useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAssistant } from '../context/AssistantContext';
import { useAuth } from '../context/AuthContext';
import api from './api';
import { createMicVad } from './voice/micVad';
import { transcribe, onSttStatus } from './voice/stt';
import { collectPageContext, executeActions, waitForPageToSettle } from './voice/pageActions';
import { setInputLevel, setOutputLevel } from './voice/levels';

// ---------------------------------------------------------------------------
// TTS: free Microsoft Edge neural voices via the backend (/api/voice/tts),
// falling back to the browser's built-in speechSynthesis.
// ---------------------------------------------------------------------------
let currentAudio = null;
let serverTtsFailures = 0;
let meterCtx = null;
let meterRaf = 0;

// Measure how loud the assistant's voice is so the orb can move with it.
const meterAudio = (audio) => {
  try {
    meterCtx = meterCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (meterCtx.state !== 'running') meterCtx.resume();
    if (meterCtx.state !== 'running') return false; // would play silently; skip metering
    const src = meterCtx.createMediaElementSource(audio);
    const analyser = meterCtx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    analyser.connect(meterCtx.destination);
    const buf = new Uint8Array(analyser.fftSize);
    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
      setOutputLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
      meterRaf = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(meterRaf);
    tick();
    return true;
  } catch {
    return false;
  }
};

const stopMeter = () => {
  cancelAnimationFrame(meterRaf);
  setOutputLevel(0);
};

// For the browser voice we can't measure audio, so give the orb a gentle speaking rhythm.
const fakeMeter = () => {
  const start = performance.now();
  const tick = (t) => {
    const x = (t - start) / 1000;
    setOutputLevel(0.25 + 0.2 * Math.abs(Math.sin(x * 7.3)) * Math.abs(Math.sin(x * 2.1)));
    meterRaf = requestAnimationFrame(tick);
  };
  cancelAnimationFrame(meterRaf);
  meterRaf = requestAnimationFrame(tick);
};

const speakWithBrowser = (text) =>
  new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    window.speechSynthesis.cancel();
    // say the brand name the way the owner does (same respelling as the server voice)
    const u = new SpeechSynthesisUtterance(String(text).replace(/\bvaquah\b/gi, 'Vay-kwah'));
    const voices = window.speechSynthesis.getVoices();
    u.voice = voices.find((v) => /en-IN/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang)) || null;
    u.rate = 1.05;
    u.onstart = fakeMeter;
    u.onend = () => { stopMeter(); resolve(); };
    u.onerror = () => { stopMeter(); resolve(); };
    window.speechSynthesis.speak(u);
  });

const toSpeakable = (text) =>
  String(text || '')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '') // emojis
    .replace(/[*_#`>]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .trim();

export const speakResponse = async (text) => {
  stopSpeaking();
  const speakable = toSpeakable(text);
  if (!speakable) return;

  // After 2 server failures, stop waiting on it for the rest of the page session.
  if (serverTtsFailures < 2) {
    try {
      const response = await api.post('/voice/tts', { text: speakable.slice(0, 1900) }, { responseType: 'blob', timeout: 10000 });
      if (!response.data?.size) throw new Error('empty audio');
      serverTtsFailures = 0;
      const audioUrl = URL.createObjectURL(response.data);
      const audio = new Audio(audioUrl);
      currentAudio = audio;
      if (!meterAudio(audio)) fakeMeter();
      return await new Promise((resolve) => {
        const done = () => {
          stopMeter();
          URL.revokeObjectURL(audioUrl);
          if (currentAudio === audio) currentAudio = null;
          resolve();
        };
        audio.onended = done;
        audio.onerror = done;
        audio.onpause = done; // stopSpeaking() pauses
        audio.play().catch(() => { done(); });
      });
    } catch {
      serverTtsFailures += 1;
    }
  }
  return speakWithBrowser(speakable);
};

export const stopSpeaking = () => {
  stopMeter();
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
};

// ---------------------------------------------------------------------------
// Live voice conversation: mic + VAD -> Whisper -> AI agent -> actions + TTS
// ---------------------------------------------------------------------------
export const useVoiceRecognition = () => {
  const assistant = useAssistant();
  const {
    isAssistantOpen,
    openAssistant,
    closeAssistant,
    isListening,
    isWakeWordListening,
    updatePermission,
    setAssistantState,
    setLastTranscript,
    setLastResponse,
    setConversation,
    setSttStatus,
    setVoiceError,
  } = assistant;
  const { user } = useAuth() || {};
  const navigate = useNavigate();
  const location = useLocation();

  // Refs so long-lived callbacks always see fresh values
  const latest = useRef({});
  latest.current = { ...assistant, user, navigate, pathname: location.pathname };

  const micRef = useRef(null);
  const busyRef = useRef(false);
  const historyRef = useRef([]);

  useEffect(() => onSttStatus(setSttStatus), [setSttStatus]);

  const resumeListening = () => {
    const { isAssistantOpen: open, isListening: listening } = latest.current;
    if (!open) return;
    if (listening) {
      micRef.current?.resume();
      setAssistantState('listening');
    } else {
      setAssistantState('idle');
    }
  };

  const say = async (text) => {
    if (!text) return;
    micRef.current?.pause(); // don't let the assistant hear itself
    setAssistantState('speaking');
    if (!latest.current.isMuted) await speakResponse(text);
  };

  const handleUtterance = async (audio) => {
    if (busyRef.current) return;
    busyRef.current = true;
    micRef.current?.pause();
    setAssistantState('processing');

    try {
      let text;
      try {
        text = await transcribe(audio);
      } catch (sttErr) {
        console.error('[Assistant] speech recognition failed', sttErr);
        await say("Sorry, I didn't catch that. Could you say it again?");
        return;
      }
      if (!text) return; // silence / noise

      setLastTranscript(text);
      setConversation((c) => [...c, { role: 'user', content: text }]);

      // Ask the agent. After it acts (e.g. opens the booking form) it can ask to
      // look at the updated page ("observe") so it can continue, e.g. ask the first question.
      const ask = async (payload) => {
        const ctx = collectPageContext();
        const { user: u, sessionId } = latest.current;
        const now = new Date();
        const { data } = await api.post('/voice/agent', {
          ...payload,
          history: historyRef.current.slice(-10),
          page: window.location.pathname + window.location.search,
          pageElements: ctx.elements,
          formFields: ctx.form,
          dialog: ctx.dialog,
          today: `${now.toLocaleDateString('en-CA')} (${now.toLocaleDateString('en-US', { weekday: 'long' })})`,
          sessionId,
          user: u ? { id: u.uid, name: u.name || u.displayName, email: u.email } : null,
        }, { timeout: 30000 });
        return data || {};
      };

      historyRef.current.push({ role: 'user', content: text });
      let data = await ask({ message: text });

      for (let step = 0; step < 4; step++) {
        const reply = data.reply || '';
        const actions = data.actions || [];
        const did = actions.length
          ? ` [actions: ${actions.map((a) => [a.type, a.path || a.query || a.text || a.field, a.value].filter(Boolean).join(' ')).join('; ')}]`
          : '';
        historyRef.current.push({ role: 'assistant', content: reply + did });
        setLastResponse(reply);
        if (reply || actions.length) setConversation((c) => [...c, { role: 'assistant', content: reply, actions }]);

        // Say it first, then do it — like a person would ("Opening your cart." -> opens it).
        const willPay = actions.some((a) => a.type === 'click' && /\b(pay|place order|razorpay)\b/i.test(a.text || ''));
        if (reply) await say(reply);
        else if (willPay) await say('Opening the secure payment page. Please complete your payment there.');

        micRef.current?.pause();
        if (actions.length) setAssistantState('acting');
        const { closeRequested, handoff, failed } = await executeActions(actions, { navigate: latest.current.navigate });

        if (handoff) {
          // Payment gateway is open: hand over to the user and stay out of the way.
          closeAssistant();
          return;
        }
        if (failed.length) {
          historyRef.current.push({ role: 'user', content: `(System: these actions failed: ${failed.join(', ')})` });
          setAssistantState('processing');
          data = await ask({ event: 'action_failed', failed });
          continue;
        }
        if (closeRequested) { closeAssistant(); return; }
        // Look at the page again after acting, unless the agent is now waiting for the user's answer.
        const changedPage = actions.some((a) => ['navigate', 'search', 'click', 'back'].includes(a.type));
        if (!data.observe && !(changedPage && !/\?\s*$/.test(reply))) break;

        micRef.current?.pause();
        setAssistantState('processing');
        await waitForPageToSettle(); // let data load / the dialog render
        data = await ask({ event: 'page_updated' });
      }
    } catch (e) {
      console.error('[Assistant] turn failed', e);
      const msg = e?.response
        ? 'Sorry, I had trouble answering that. Please try again.'
        : "I can't reach the server right now. Please check your connection.";
      setLastResponse(msg);
      setConversation((c) => [...c, { role: 'assistant', content: msg }]);
      await say(msg);
    } finally {
      busyRef.current = false;
      resumeListening();
    }
  };

  // Start / stop the live session with the overlay
  useEffect(() => {
    if (!isAssistantOpen) return undefined;
    let cancelled = false;
    historyRef.current = [];
    setAssistantState('connecting');

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
        setVoiceError('Voice is not supported in this browser.');
        setAssistantState('error');
        return;
      }
      try {
        const mic = await createMicVad({
          onUtterance: handleUtterance,
          onSpeechChange: (speaking) => { if (speaking) { stopSpeaking(); setAssistantState('listening'); } },
          onLevel: setInputLevel,
        });
        if (cancelled) { mic.stop(); return; }
        micRef.current = mic;
        updatePermission('microphone', 'granted');
        const greeting = 'Hi, I am VaquaH. How can I help you today?';
        setConversation((c) => [...c, { role: 'assistant', content: greeting }]);
        await say(greeting);
        if (!cancelled) resumeListening();
      } catch (e) {
        console.error('[Assistant] mic error', e);
        const denied = e?.name === 'NotAllowedError';
        if (denied) updatePermission('microphone', 'denied');
        setVoiceError(denied ? 'Microphone access was blocked. Allow it in your browser settings.' : 'Could not start the microphone.');
        setAssistantState('error');
      }
    })();

    return () => {
      cancelled = true;
      stopSpeaking();
      micRef.current?.stop();
      micRef.current = null;
      setInputLevel(0);
      busyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAssistantOpen]);

  // Mic button: pause / resume listening
  useEffect(() => {
    if (!micRef.current || busyRef.current) return;
    if (isListening) {
      stopSpeaking();
      micRef.current.resume();
      setAssistantState('listening');
    } else {
      micRef.current.pause();
      setAssistantState('idle');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isListening]);

  // Optional wake word ("VaquaH") using the browser's speech recognition where available
  useEffect(() => {
    if (!isWakeWordListening || isAssistantOpen) return undefined;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return undefined;

    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-IN';
    let active = true;

    rec.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const t = event.results[i][0].transcript.toLowerCase();
        if (/\b(vaquah|va qua|aqua|hey assistant|start assistant)\b/.test(t)) {
          active = false;
          rec.stop();
          openAssistant();
        }
      }
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') active = false;
    };
    rec.onend = () => {
      if (active) { try { rec.start(); } catch { /* ignore */ } }
    };
    try { rec.start(); } catch { /* ignore */ }

    return () => {
      active = false;
      try { rec.stop(); } catch { /* ignore */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWakeWordListening, isAssistantOpen]);

  return null;
};
