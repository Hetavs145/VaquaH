import { toFile } from 'groq-sdk';
import { getGroq } from '../lib/llm.js';

const EXT = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a' };

/**
 * Server-side Whisper (Groq free tier). Groq detects the format from the file
 * name, so the upload must keep a real extension.
 */
export const transcribeAudio = async (buffer, mimetype = 'audio/wav') => {
  const groq = getGroq();
  if (!groq) throw new Error('GROQ_API_KEY not set (server STT unavailable)');
  const type = (mimetype || 'audio/wav').split(';')[0];
  const file = await toFile(buffer, `speech.${EXT[type] || 'wav'}`, { type });
  const transcription = await groq.audio.transcriptions.create({
    file,
    model: process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo',
    language: 'en',
    // Vocabulary hint so Whisper writes our brand and service names correctly
    prompt: 'VaquaH, AC, split AC, window AC, gas refilling, jet service, foam service, AMC, Daikin, Vadodara',
    response_format: 'json',
  });
  return transcription.text || '';
};
