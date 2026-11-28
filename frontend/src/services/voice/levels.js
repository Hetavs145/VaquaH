// Shared, render-free audio levels (0..1) for the voice orb.
// Written by the mic VAD (input) and the TTS player (output); read every frame.
export const levels = { input: 0, output: 0 };
export const setInputLevel = (v) => { levels.input = v; };
export const setOutputLevel = (v) => { levels.output = v; };
