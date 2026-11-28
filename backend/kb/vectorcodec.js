// Compact vectors for a committed index: int8 per dimension + one float scale, base64.
export const encodeVector = (vec) => {
  let maxAbs = 0;
  for (const x of vec) maxAbs = Math.max(maxAbs, Math.abs(x));
  const scale = maxAbs / 127 || 1;
  const bytes = new Int8Array(vec.length);
  for (let i = 0; i < vec.length; i++) bytes[i] = Math.round(vec[i] / scale);
  return { v: Buffer.from(bytes.buffer).toString('base64'), s: scale };
};

export const decodeVector = (v, s) => {
  const buf = Buffer.from(v, 'base64');
  const bytes = new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const out = new Float32Array(bytes.length);
  let norm = 0;
  for (let i = 0; i < bytes.length; i++) { out[i] = bytes[i] * s; norm += out[i] * out[i]; }
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
};
