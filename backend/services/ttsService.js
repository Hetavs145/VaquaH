import { webcrypto } from 'crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;

import pkg from 'msedge-tts';
const { MsEdgeTTS, OUTPUT_FORMAT } = pkg;

const DEFAULT_VOICE = 'en-IN-NeerjaNeural'; // Indian English female

// How brand/product words should be SPOKEN (the text shown on screen is unchanged).
// Override without a code change via the TTS_PRONUNCIATIONS env var, e.g.
//   TTS_PRONUNCIATIONS={"VaquaH":"Vay-kwah","AMC":"A M C"}
const DEFAULT_PRONUNCIATIONS = {
  // Owner's recording (Nov 2026): two syllables, stress on the first: "VAY-kwah".
  VaquaH: process.env.VAQUAH_PRONUNCIATION || 'Vay-kwah',
};
const pronunciations = () => {
  let custom = {};
  try { custom = JSON.parse(process.env.TTS_PRONUNCIATIONS || '{}'); } catch { /* ignore bad JSON */ }
  return { ...DEFAULT_PRONUNCIATIONS, ...custom };
};
export const applyPronunciations = (text) => {
  let out = String(text);
  for (const [word, spoken] of Object.entries(pronunciations())) {
    if (!word || spoken === word) continue;
    out = out.replace(new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), spoken);
  }
  return out;
};
export const getPronunciations = pronunciations;

export const synthesizeSpeech = async (text, voice = DEFAULT_VOICE) => {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);

  const { audioStream } = tts.toStream(applyPronunciations(text));

  const chunks = [];
  for await (const chunk of audioStream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};

export const listVoices = async () => {
  const tts = new MsEdgeTTS();
  const voices = await tts.getVoices();
  return voices
    .filter(v => v.Locale.startsWith('en-'))
    .map(v => ({ name: v.ShortName, locale: v.Locale, gender: v.Gender }));
};
