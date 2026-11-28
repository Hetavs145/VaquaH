// Server-Sent Events framing with a heartbeat; JSON fallback for clients that don't ask for SSE.
export const wantsStream = (req) => String(req.headers.accept || '').includes('text/event-stream');

export const openStream = (res) => {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  const send = (event, data) => { if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
  const ping = setInterval(() => { if (!res.writableEnded) res.write(': ping\n\n'); }, 15000);
  const end = () => { clearInterval(ping); if (!res.writableEnded) res.end(); };
  res.on('close', () => clearInterval(ping));
  return { send, end };
};
