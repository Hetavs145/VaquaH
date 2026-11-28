import React, { useEffect, useRef } from 'react';
import { levels } from '../../services/voice/levels';

/**
 * Audio-reactive voice orb (in the spirit of ElevenLabs / ChatGPT voice).
 * Three soft gradient blobs swirl inside a sphere; a "heartbeat" ring pulses with
 * the user's mic level while listening and with the assistant's voice while speaking.
 * Everything is driven from one requestAnimationFrame loop — no React re-renders.
 */
const BLOBS = [
  { color: '#6FCBEA', size: 0.95, radius: 0.22, speed: 0.35, phase: 0 },   // cool on dark
  { color: '#0A7EA8', size: 1.05, radius: 0.26, speed: -0.27, phase: 2.1 }, // cool (brand accent)
  { color: '#1B4E66', size: 0.85, radius: 0.3, speed: 0.22, phase: 4.2 },   // deep cool
];

const VoiceOrb = ({ state = 'idle', size = 132 }) => {
  const orbRef = useRef(null);
  const ringRef = useRef(null);
  const ring2Ref = useRef(null);
  const blobRefs = useRef([]);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let last = performance.now();
    let level = 0;
    let angle = 0;

    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const s = stateRef.current;

      let target;
      let spin;
      if (s === 'listening') { target = levels.input * 1.6; spin = 0.6; }
      else if (s === 'speaking') { target = levels.output * 1.2; spin = 0.9; }
      else if (s === 'processing' || s === 'acting') { target = 0.18 + 0.08 * Math.sin(t * 6); spin = 2.6; }
      else if (s === 'connecting') { target = 0.12 + 0.12 * Math.sin(t * 2.4); spin = 0.5; }
      else { target = 0.05 + 0.04 * Math.sin(t * 1.6); spin = 0.25; } // idle / paused / error
      target = Math.min(1, Math.max(0, target));

      // fast attack, slow release — feels like a heartbeat
      level += (target - level) * (target > level ? 0.35 : 0.08);
      angle += spin * dt;

      const amp = reduce ? 0.3 : 1;
      const orbScale = 1 + 0.1 * level * amp;
      if (orbRef.current) orbRef.current.style.transform = `translateZ(0) scale(${orbScale})`;
      if (ringRef.current) {
        ringRef.current.style.transform = `scale(${1.04 + 0.32 * level * amp})`;
        ringRef.current.style.opacity = String(0.15 + 0.45 * level);
      }
      if (ring2Ref.current) {
        ring2Ref.current.style.transform = `scale(${1.1 + 0.55 * level * amp})`;
        ring2Ref.current.style.opacity = String(0.08 + 0.25 * level);
      }
      blobRefs.current.forEach((el, i) => {
        if (!el) return;
        const b = BLOBS[i];
        const a = angle * (b.speed > 0 ? 1 : -1) * Math.abs(b.speed) * 3 + b.phase;
        const r = (b.radius + 0.08 * level) * size;
        const x = Math.cos(a) * r;
        const y = Math.sin(a * 1.3) * r;
        el.style.transform = `translate(${x}px, ${y}px) scale(${b.size + 0.25 * level})`;
      });

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  const muted = state === 'idle' || state === 'error';

  return (
    <div className="relative flex items-center justify-center" style={{ width: size * 1.7, height: size * 1.7 }} aria-hidden="true">
      {/* heartbeat rings */}
      <div ref={ring2Ref} className="absolute rounded-full bg-cool/25 blur-md" style={{ width: size, height: size }} />
      <div ref={ringRef} className="absolute rounded-full border-2 border-cool-on-dark/70" style={{ width: size, height: size }} />

      {/* soft glow under the sphere (outside the clip so it isn't cut off) */}
      <div className="absolute rounded-full shadow-[0_18px_50px_-12px_rgba(10,126,168,0.45)]" style={{ width: size, height: size }} />

      {/* sphere */}
      <div
        ref={orbRef}
        className="relative overflow-hidden rounded-full transition-[filter] duration-500"
        style={{
          width: size,
          height: size,
          background: 'radial-gradient(circle at 50% 60%, #E8F3F7 0%, #CFE7F0 45%, #9FD3E6 100%)',
          filter: muted ? 'saturate(0.35) brightness(1.05)' : 'none',
          // overflow:hidden + border-radius stops clipping blurred/blended children while the
          // parent is scaled (Chrome/Safari), which made the orb look square mid-pulse.
          // A real circular clip + mask + isolation keeps it round in every browser.
          clipPath: 'circle(50% at 50% 50%)',
          WebkitClipPath: 'circle(50% at 50% 50%)',
          WebkitMaskImage: '-webkit-radial-gradient(white, black)',
          maskImage: 'radial-gradient(circle, #000 99%, transparent 100%)',
          isolation: 'isolate',
          willChange: 'transform',
          transform: 'translateZ(0)',
        }}
      >
        {BLOBS.map((b, i) => (
          <div
            key={b.color}
            ref={(el) => { blobRefs.current[i] = el; }}
            className="absolute rounded-full"
            style={{
              width: size * 0.78,
              height: size * 0.78,
              left: size * 0.11,
              top: size * 0.11,
              background: `radial-gradient(circle, ${b.color} 0%, ${b.color}cc 35%, transparent 70%)`,
              filter: `blur(${size * 0.09}px)`,
              mixBlendMode: 'multiply',
            }}
          />
        ))}
        {/* glass highlight */}
        <div
          className="absolute inset-0 rounded-full"
          style={{
            background: 'radial-gradient(circle at 32% 26%, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.15) 28%, transparent 50%)',
          }}
        />
        <div className="absolute inset-0 rounded-full ring-1 ring-inset ring-white/50" />
      </div>
    </div>
  );
};

export default VoiceOrb;
