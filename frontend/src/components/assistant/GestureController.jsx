import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAssistant } from '../../context/AssistantContext';
import {
    classifyHand, createPinchDetector, createPositionHistory, createStabilizer, createSwipeDetector,
    GESTURE_DEFAULTS, mapToScreen, OneEuroFilter2D, pinchProgress, scrollVelocity,
} from './gestureMath';
import {
    activateElement, createHoverHighlighter, ensureAirClickStyles, findInteractiveTarget, findScrollTarget,
    flashPressed, removeAirClickStyles, scrollTargetBy,
} from './gestureDom';

/*
 * Air Click: hands-free control with the webcam.
 *
 * Gestures
 *  - Point (move your index finger): moves the cursor. Only the central part of
 *    the camera view is used, so you don't need to reach its edges.
 *  - Pinch (thumb and index fingertips together, briefly): clicks the highlighted
 *    element. The cursor freezes where you aimed while you pinch.
 *  - Two fingers (index + middle up): enters scroll mode where you are; move your
 *    hand up or down from there to scroll, further = faster. Drop the fingers to stop.
 *  - Swipe (open hand or fist, quick sideways move): left = back, right = forward.
 *
 * MediaPipe Hands is loaded from jsDelivr at a pinned version so an upstream
 * release can't change behaviour underneath us.
 */

const HANDS_VERSION = '0.4.1675469240'; // @mediapipe/hands, latest stable on npm
const HANDS_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/hands@${HANDS_VERSION}/`;
const SCRIPT_TIMEOUT_MS = 20000;
const HINT_KEY = 'vaquah.airClick.hintDismissed.v1';

const INK = '#111A1F';
const PAPER = '#F2F4F3';
const ACCENT = '#0A7EA8';

const MIN_FRAME_MS = 30; // ~30 fps to MediaPipe at most
const HAND_LOST_MS = 350;
const SNAP_RADIUS = 24;
const HOVER_MOVE_PX = 4;
const POSE_STABLE_MS = 110;
const SCROLL_EXIT_MS = 200;
const FILTER = { minCutoff: 0.8, beta: 0.008, dCutoff: 1.0 }; // in screen px

/* ---------- script loading (once per page, retried after failures) ---------- */
const scriptPromises = new Map();
function loadScriptOnce(src) {
    if (scriptPromises.has(src)) return scriptPromises.get(src);
    const p = new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.async = true;
        el.crossOrigin = 'anonymous';
        const fail = (msg) => {
            clearTimeout(timer);
            el.remove();
            scriptPromises.delete(src);
            reject(new Error(msg));
        };
        const timer = setTimeout(() => fail(`Timed out loading ${src}`), SCRIPT_TIMEOUT_MS);
        el.onload = () => { clearTimeout(timer); resolve(); };
        el.onerror = () => fail(`Failed to load ${src}`);
        document.head.appendChild(el);
    });
    scriptPromises.set(src, p);
    return p;
}

const readHintDismissed = () => {
    try { return window.localStorage.getItem(HINT_KEY) === '1'; } catch { return false; }
};
const writeHintDismissed = () => {
    try { window.localStorage.setItem(HINT_KEY, '1'); } catch { /* storage blocked: hint just shows again next time */ }
};

const pickModelComplexity = () => {
    const cores = navigator.hardwareConcurrency || 8;
    const mem = navigator.deviceMemory || 8; // only Chromium reports this
    return cores <= 4 || mem <= 4 ? 0 : 1;
};

function describeCameraError(err) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        return { status: 'denied', text: 'Camera access is blocked. Allow the camera for this site in your browser settings, then try again.' };
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') {
        return { status: 'nocamera', text: 'No camera was found. Connect a webcam and try again.' };
    }
    if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
        return { status: 'nocamera', text: 'The camera is busy in another app or tab. Close it there and try again.' };
    }
    return { status: 'error', text: 'The camera could not be started. Try again.' };
}

const STATUS_TEXT = {
    loading: 'Starting Air Click',
    paused: 'Paused',
};

// Exported so the Voice & Air Click guide page shows the same gestures and pictures.
export const GestureGlyph = ({ kind }) => {
    const common = { width: 28, height: 28, viewBox: '0 0 28 28', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
    switch (kind) {
        case 'point':
            return (<svg {...common}><path d="M12 15V6.5a1.5 1.5 0 0 1 3 0V14" /><path d="M15 12.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a5 5 0 0 1-4.2-2.3L6 16.5a1.4 1.4 0 0 1 2.2-1.7L10 16.5" /></svg>);
        case 'pinch':
            return (<svg {...common}><circle cx="14" cy="14" r="8" /><circle cx="14" cy="14" r="3" fill="currentColor" stroke="none" /></svg>);
        case 'scroll':
            return (<svg {...common}><path d="M14 4v20" /><path d="M10 8l4-4 4 4" /><path d="M10 20l4 4 4-4" /></svg>);
        default:
            return (<svg {...common}><path d="M4 14h20" /><path d="M8 10l-4 4 4 4" /><path d="M20 10l4 4-4 4" /></svg>);
    }
};

export const GESTURES = [
    { kind: 'point', title: 'Point to move', body: 'Your index finger moves the cursor. Stay near the middle of the camera view.' },
    { kind: 'pinch', title: 'Pinch to click', body: 'Tap thumb and index finger together. The outlined item is what you click.' },
    { kind: 'scroll', title: 'Two fingers to scroll', body: 'Raise index and middle finger, then move your hand up or down. Further from where you started scrolls faster.' },
    { kind: 'swipe', title: 'Swipe to go back or forward', body: 'Open hand (or fist), one quick sideways sweep: to your left goes back, to your right goes forward. Sweeping out of view is fine.' },
];

const GestureController = () => {
    const { isGestureModeEnabled, toggleGestureMode, updatePermission } = useAssistant();
    const navigate = useNavigate();
    const navigateRef = useRef(navigate);
    navigateRef.current = navigate;
    const updatePermissionRef = useRef(updatePermission);
    updatePermissionRef.current = updatePermission;

    // loading | running | paused | error | denied | nocamera
    const [status, setStatus] = useState('loading');
    const [errorText, setErrorText] = useState('');
    const [handVisible, setHandVisible] = useState(false);
    const [scrolling, setScrolling] = useState(false);
    const [hintOpen, setHintOpen] = useState(() => !readHintDismissed());
    const [note, setNote] = useState('');
    const [attempt, setAttempt] = useState(0);

    const videoRef = useRef(null);
    const cursorRef = useRef(null);
    const ringRef = useRef(null);
    const flashRef = useRef(null);
    const scrollGlyphRef = useRef(null);
    const noteTimerRef = useRef(null);

    const showNote = useCallback((text) => {
        setNote(text);
        clearTimeout(noteTimerRef.current);
        noteTimerRef.current = setTimeout(() => setNote(''), 1400);
    }, []);

    useEffect(() => {
        ensureAirClickStyles();
        return () => {
            clearTimeout(noteTimerRef.current);
            removeAirClickStyles();
        };
    }, []);

    useEffect(() => {
        if (!isGestureModeEnabled) return undefined;
        const video = videoRef.current;
        if (!video) return undefined;

        let cancelled = false;
        let paused = false; // not feeding frames (tab hidden, or failed)
        let hiddenPause = false; // paused only because the tab is hidden
        let hands = null;
        let stream = null;
        let rafId = 0;
        let sending = false;
        let lastSend = 0;
        let sendErrors = 0;
        let lastTick = performance.now();

        const hover = createHoverHighlighter();
        const st = {
            handSeen: false,
            lastHandT: 0,
            filter: new OneEuroFilter2D(FILTER),
            history: createPositionHistory(600),
            pinch: createPinchDetector(),
            pose: createStabilizer(POSE_STABLE_MS),
            swipe: createSwipeDetector(),
            target: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
            display: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
            snapDisplay: true,
            frozen: null,
            approachT: null,
            progress: 0,
            pressed: false,
            suppressClickUntil: 0,
            mode: 'point',
            scroll: { anchorY: 0, scale: 1, target: null, velocity: 0, carry: 0, lostSince: null },
            lastHoverPos: { x: -1e9, y: -1e9 },
            lastHoverT: 0,
            hoverDirty: true,
        };

        setStatus('loading');
        setErrorText('');
        setHandVisible(false);
        setScrolling(false);

        /* ---------------- gesture actions ---------------- */
        const flashCursor = () => {
            const el = flashRef.current;
            if (!el) return;
            el.style.animation = 'none';
            void el.offsetWidth; // restart the animation
            el.style.animation = 'air-click-flash 380ms ease-out';
        };

        const performClick = () => {
            if (document.hidden || cancelled || paused) return;
            const p = st.frozen || st.target;
            const target = findInteractiveTarget(p.x, p.y, SNAP_RADIUS) || document.elementFromPoint(p.x, p.y);
            flashCursor();
            if (!target || target === document.documentElement || target === document.body) return;
            activateElement(target, p.x, p.y);
            flashPressed(target);
            st.hoverDirty = true;
        };

        const enterScroll = (info, t) => {
            const p = st.display;
            st.mode = 'scroll';
            st.frozen = { x: p.x, y: p.y };
            st.scroll = {
                anchorY: info.palm.y,
                scale: info.scale,
                target: findScrollTarget(document.elementFromPoint(p.x, p.y)),
                velocity: 0,
                carry: 0,
                lostSince: null,
            };
            st.pinch.reset();
            st.swipe.reset();
            st.approachT = null;
            st.pressed = false;
            st.target = st.frozen;
            hover.clear();
            setScrolling(true);
            void t;
        };

        const exitScroll = (t) => {
            st.mode = 'point';
            st.frozen = null;
            st.scroll.velocity = 0;
            st.scroll.target = null;
            st.suppressClickUntil = t + 300; // lowering fingers can look like a pinch
            st.hoverDirty = true;
            st.pose.reset();
            setScrolling(false);
        };

        // Hand to the left = back, to the right = forward, like the browser's arrows (owner's
        // choice, Nov 2026). Says so when there is nowhere to go.
        const doSwipe = (dir) => {
            if (!dir || document.hidden) return;
            st.hoverDirty = true;
            if (dir === 'left') {
                // React Router keeps the position in the history stack in history.state.idx.
                if ((window.history.state?.idx ?? 1) > 0) { navigateRef.current(-1); showNote('Back'); }
                else showNote('This is the first page');
            } else {
                const before = window.location.href;
                navigateRef.current(1);
                showNote('Forward');
                setTimeout(() => { if (window.location.href === before) showNote('Nothing to go forward to'); }, 400);
            }
        };

        const loseHand = () => {
            if (!st.handSeen) return;
            st.handSeen = false;
            if (st.mode === 'scroll') exitScroll(performance.now());
            st.pinch.reset();
            st.pose.reset();
            st.swipe.reset();
            st.filter.reset();
            st.history.reset();
            st.frozen = null;
            st.approachT = null;
            st.pressed = false;
            st.progress = 0;
            hover.clear();
            setHandVisible(false);
        };

        /* ---------------- per-frame landmark processing ---------------- */
        const onResults = (results) => {
            if (cancelled || paused) return;
            const t = performance.now();
            const lm = results?.multiHandLandmarks?.[0];
            if (!lm) {
                // A fast swipe often carries the hand out of view: judge it on the way out.
                if (st.handSeen && !st.swipeFlushed) { st.swipeFlushed = true; doSwipe(st.swipe.flush(t)); }
                if (st.handSeen && t - st.lastHandT > HAND_LOST_MS) loseHand();
                return;
            }
            st.swipeFlushed = false;
            const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3;
            st.lastHandT = t;
            if (!st.handSeen) {
                st.handSeen = true;
                st.snapDisplay = true;
                st.suppressClickUntil = t + 300; // first frames of a new detection are noisy
                setHandVisible(true);
            }

            const info = classifyHand(lm, aspect);
            const pose = st.pose.update(info.pose, t);

            // Cursor position from the index fingertip, smoothed.
            const m = mapToScreen(lm[8].x, lm[8].y);
            const f = st.filter.filter(m.x * window.innerWidth, m.y * window.innerHeight, t / 1000);
            st.history.push(f.x, f.y, t);

            // Scroll mode enter/exit.
            if (st.mode === 'point' && pose === 'scroll' && st.pinch.state === 'open') {
                enterScroll(info, t);
            } else if (st.mode === 'scroll') {
                if (info.pose === 'scroll') st.scroll.lostSince = null;
                else if (st.scroll.lostSince === null) st.scroll.lostSince = t;
                else if (t - st.scroll.lostSince > SCROLL_EXIT_MS) exitScroll(t);
            }

            if (st.mode === 'scroll') {
                const offset = (info.palm.y - st.scroll.anchorY) / Math.max(st.scroll.scale, 1e-3);
                st.scroll.velocity = info.pose === 'scroll' ? scrollVelocity(offset) : 0;
                st.progress = 0;
                return;
            }

            // Pinch to click. A fist curls the index onto the thumb, so it never clicks.
            const canClick = info.pose !== 'fist' && pose !== 'fist' && t >= st.suppressClickUntil;
            const ratio = canClick ? info.pinch : Infinity;
            if (ratio < GESTURE_DEFAULTS.pinchApproach) { if (st.approachT === null) st.approachT = t; } else st.approachT = null;
            const { event } = st.pinch.update(ratio, t);
            if (event === 'start') {
                // Freeze where the user was aiming before the fingers started closing.
                const aimT = Math.max(t - 300, (st.approachT ?? t) - 40);
                st.frozen = st.history.at(aimT) || { x: f.x, y: f.y };
            } else if (event === 'click') {
                st.pressed = true;
                performClick();
            } else if (event === 'cancel' || event === 'release') {
                st.frozen = null;
                st.pressed = false;
            }
            st.progress = canClick ? pinchProgress(info.pinch) : 0;

            // Swipe back/forward with an open hand or a fist (screen-space x, i.e. mirrored).
            // Judged on the raw per-frame pose (the stabilised pose lags behind a quick move),
            // and three extended fingers count as an open hand because blur hides the fourth.
            const swipePose = info.pose === 'palm' || info.pose === 'fist' || info.extendedCount >= 3;
            const swipeEligible = st.pinch.state === 'open' && swipePose;
            doSwipe(st.swipe.update(1 - info.palm.x, info.palm.y, t, swipeEligible));

            st.target = st.frozen || f;
        };

        /* ---------------- render + pump loop (one rAF) ---------------- */
        const updateHover = (now) => {
            const p = st.display;
            const moved = Math.hypot(p.x - st.lastHoverPos.x, p.y - st.lastHoverPos.y) > HOVER_MOVE_PX;
            const stale = now - st.lastHoverT > (st.hoverDirty ? 120 : 500);
            if (!moved && !stale) return;
            st.lastHoverPos = { x: p.x, y: p.y };
            st.lastHoverT = now;
            st.hoverDirty = false;
            hover.set(findInteractiveTarget(p.x, p.y, SNAP_RADIUS));
        };

        const tick = (now) => {
            rafId = requestAnimationFrame(tick);
            const dt = Math.min(0.05, Math.max(0, (now - lastTick) / 1000));
            lastTick = now;

            // Feed MediaPipe (never more than one frame in flight).
            if (hands && !sending && !paused && video.readyState >= 2 && now - lastSend >= MIN_FRAME_MS) {
                sending = true;
                lastSend = now;
                hands.send({ image: video })
                    .then(() => { sendErrors = 0; })
                    .catch((err) => {
                        sendErrors += 1;
                        if (sendErrors === 5 && !cancelled) {
                            console.error('Air Click: hand tracking failed', err);
                            fail('error', 'Hand tracking stopped working. Try again.');
                        }
                    })
                    .finally(() => { sending = false; });
            }

            const cursor = cursorRef.current;
            if (!cursor) return;
            if (!st.handSeen) {
                cursor.style.opacity = '0';
                return;
            }
            // Light extra interpolation so 30 fps tracking renders smoothly at 60 Hz.
            const k = st.snapDisplay ? 1 : 1 - Math.pow(1 - 0.55, dt * 60);
            st.snapDisplay = false;
            st.display.x += (st.target.x - st.display.x) * k;
            st.display.y += (st.target.y - st.display.y) * k;
            cursor.style.opacity = '1';
            cursor.style.transform = `translate3d(${st.display.x}px, ${st.display.y}px, 0)`;

            const ring = ringRef.current;
            if (ring) {
                const p = st.mode === 'scroll' ? 0 : st.progress;
                const scale = st.pressed ? 0.55 : 1 - 0.4 * p;
                ring.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
                ring.style.backgroundColor = st.pressed ? ACCENT : `rgba(10, 126, 168, ${(0.12 + 0.55 * p).toFixed(3)})`;
                ring.style.borderWidth = st.mode === 'scroll' ? '0px' : '2px';
                ring.style.opacity = st.mode === 'scroll' ? '0' : '1';
            }
            const glyph = scrollGlyphRef.current;
            if (glyph) {
                glyph.style.opacity = st.mode === 'scroll' ? '1' : '0';
                const v = st.scroll.velocity;
                glyph.dataset.dir = v < 0 ? 'up' : v > 0 ? 'down' : 'none';
            }

            if (st.mode === 'scroll') {
                const v = st.scroll.velocity;
                if (v && st.scroll.target && !document.hidden) {
                    const want = v * dt + st.scroll.carry;
                    const whole = Math.trunc(want);
                    st.scroll.carry = want - whole;
                    if (whole) scrollTargetBy(st.scroll.target, whole);
                }
            } else {
                updateHover(now);
            }
        };

        /* ---------------- setup / teardown ---------------- */
        const stopStream = () => {
            if (stream) stream.getTracks().forEach((tr) => { try { tr.stop(); } catch { /* ignore */ } });
            stream = null;
            try { video.pause(); } catch { /* ignore */ }
            video.srcObject = null;
        };

        const fail = (kind, text) => {
            if (cancelled) return;
            paused = true;
            hiddenPause = false;
            stopStream();
            loseHand();
            setStatus(kind);
            setErrorText(text);
            if (kind === 'denied') updatePermissionRef.current?.('camera', 'denied');
        };

        const startCamera = async () => {
            if (!navigator.mediaDevices?.getUserMedia) {
                const err = new Error('Camera API unavailable');
                err.name = window.isSecureContext ? 'NotFoundError' : 'SecurityError';
                throw err;
            }
            const s = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
            });
            if (cancelled) { s.getTracks().forEach((tr) => tr.stop()); return false; }
            stream = s;
            video.srcObject = s;
            video.muted = true;
            video.playsInline = true;
            await video.play();
            return true;
        };

        const loadHands = async () => {
            if (!window.Hands) await loadScriptOnce(`${HANDS_BASE}hands.js`);
            if (!window.Hands) throw new Error('MediaPipe Hands did not initialise');
            const h = new window.Hands({ locateFile: (file) => `${HANDS_BASE}${file}` });
            h.setOptions({
                maxNumHands: 1,
                modelComplexity: pickModelComplexity(),
                minDetectionConfidence: 0.6,
                minTrackingConfidence: 0.5,
                selfieMode: false, // we mirror ourselves in mapToScreen
            });
            h.onResults(onResults);
            await h.initialize();
            return h;
        };

        const start = async () => {
            const [handsRes, camRes] = await Promise.allSettled([loadHands(), startCamera()]);
            if (cancelled) {
                if (handsRes.status === 'fulfilled') handsRes.value.close().catch(() => {});
                stopStream();
                return;
            }
            if (handsRes.status === 'fulfilled') hands = handsRes.value;
            if (camRes.status === 'rejected') {
                console.warn('Air Click: camera failed', camRes.reason);
                const { status: kind, text } = describeCameraError(camRes.reason);
                fail(kind, text);
                return;
            }
            if (handsRes.status === 'rejected') {
                console.error('Air Click: could not load MediaPipe Hands', handsRes.reason);
                fail('error', 'Hand tracking could not be loaded. Check your connection and try again.');
                return;
            }
            updatePermissionRef.current?.('camera', 'granted');
            if (hiddenPause || document.hidden) {
                // Tab went to the background while we were starting up.
                stopStream();
                paused = true;
                hiddenPause = true;
                setStatus('paused');
                return;
            }
            setStatus('running');
        };

        const pauseForHidden = () => {
            if (paused) return;
            paused = true;
            hiddenPause = true;
            stopStream();
            loseHand();
            setStatus('paused');
        };

        let resuming = false;
        const resumeFromHidden = async () => {
            if (!hiddenPause || resuming || cancelled || !hands) return;
            resuming = true;
            setStatus('loading');
            try {
                const ok = await startCamera();
                if (!ok || cancelled) return;
                if (document.hidden) { stopStream(); setStatus('paused'); return; }
                try { hands.reset(); } catch { /* ignore */ }
                hiddenPause = false;
                paused = false;
                setStatus('running');
            } catch (err) {
                const { status: kind, text } = describeCameraError(err);
                fail(kind, text);
            } finally {
                resuming = false;
            }
        };

        // Pause tracking (and release the camera) while the tab is hidden.
        const onVisibility = () => {
            if (document.hidden) {
                if (hands && !paused) pauseForHidden();
                else if (!hands) hiddenPause = true; // still starting: start() will park itself
            } else if (hiddenPause) {
                if (hands) resumeFromHidden();
                else hiddenPause = false;
            }
        };

        // Navigating or resizing changes what's under the cursor.
        const markDirty = () => { st.hoverDirty = true; };

        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('resize', markDirty);
        window.addEventListener('scroll', markDirty, { passive: true, capture: true });
        rafId = requestAnimationFrame(tick);
        start();

        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('resize', markDirty);
            window.removeEventListener('scroll', markDirty, { capture: true });
            stopStream();
            hover.clear();
            if (hands) {
                const h = hands;
                hands = null;
                h.close().catch(() => {});
            }
        };
    }, [isGestureModeEnabled, attempt, showNote]);

    const dismissHint = () => {
        setHintOpen(false);
        writeHintDismissed();
    };
    const retry = () => setAttempt((a) => a + 1);
    const turnOff = () => toggleGestureMode?.();

    if (!isGestureModeEnabled) return null;

    const isError = status === 'error' || status === 'denied' || status === 'nocamera';
    let chipText;
    if (status === 'running') chipText = handVisible ? (scrolling ? 'Scrolling' : 'Hand detected') : 'Show your hand';
    else if (isError) chipText = status === 'denied' ? 'Camera blocked' : 'Air Click unavailable';
    else chipText = STATUS_TEXT[status] || 'Starting Air Click';
    const dotColor = status === 'running' && handVisible ? ACCENT : isError ? '#B4462F' : '#8A9499';

    // data-assistant-overlay: our controls count as assistant UI, so using them
    // doesn't dismiss an open dialog (see components/ui/dialog.jsx).
    return (
        <>
            <video
                ref={videoRef}
                aria-hidden="true"
                tabIndex={-1}
                muted
                playsInline
                className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0"
            />

            {/* Virtual cursor */}
            <div
                ref={cursorRef}
                aria-hidden="true"
                className="pointer-events-none fixed left-0 top-0"
                style={{ zIndex: 2147483647, opacity: 0, transform: 'translate3d(-100px,-100px,0)', willChange: 'transform' }}
            >
                <div
                    ref={flashRef}
                    className="absolute left-0 top-0 h-7 w-7 rounded-full"
                    style={{ border: `2px solid ${ACCENT}`, opacity: 0, transform: 'translate(-50%, -50%)' }}
                />
                <div
                    ref={ringRef}
                    className="absolute left-0 top-0 h-7 w-7 rounded-full"
                    style={{
                        border: `2px solid ${ACCENT}`,
                        backgroundColor: 'rgba(10, 126, 168, 0.12)',
                        boxShadow: `0 0 0 1px ${PAPER}, 0 2px 8px rgba(17, 26, 31, 0.35)`,
                        transform: 'translate(-50%, -50%)',
                        transition: 'background-color 80ms linear, transform 80ms ease-out, opacity 120ms',
                    }}
                />
                <div
                    className="absolute left-0 top-0 h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: INK, boxShadow: `0 0 0 1px ${PAPER}`, transform: 'translate(-50%, -50%)' }}
                />
                <div
                    ref={scrollGlyphRef}
                    data-dir="none"
                    className="air-scroll-glyph absolute left-0 top-0 flex h-12 w-7 flex-col items-center justify-between rounded-full py-1"
                    style={{ backgroundColor: INK, color: PAPER, opacity: 0, transform: 'translate(-50%, -50%)', transition: 'opacity 120ms' }}
                >
                    <svg width="12" height="8" viewBox="0 0 12 8" className="air-up"><path d="M1 7l5-5 5 5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /></svg>
                    <svg width="12" height="8" viewBox="0 0 12 8" className="air-down"><path d="M1 1l5 5 5-5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /></svg>
                </div>
            </div>

            {/* Helper card, status chip, error state (bottom-left) */}
            <div
                data-assistant-overlay
                data-air-click-ui
                className="fixed bottom-4 left-4 z-[95] flex max-w-[calc(100vw-2rem)] flex-col items-start gap-2 sm:bottom-6 sm:left-6"
                style={{ pointerEvents: 'none' }}
            >
                {isError && (
                    <div
                        role="alert"
                        className="w-[300px] max-w-full rounded-2xl p-4 shadow-lg"
                        style={{ backgroundColor: PAPER, color: INK, border: '1px solid rgba(17,26,31,0.12)', pointerEvents: 'auto' }}
                    >
                        <p className="text-sm font-semibold">
                            {status === 'denied' ? 'Camera access needed' : status === 'nocamera' ? 'Camera unavailable' : 'Air Click could not start'}
                        </p>
                        <p className="mt-1 text-[13px] leading-snug" style={{ color: 'rgba(17,26,31,0.75)' }}>{errorText}</p>
                        <div className="mt-3 flex gap-2">
                            <button
                                type="button"
                                onClick={retry}
                                className="rounded-full px-3.5 py-1.5 text-[13px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                                style={{ backgroundColor: ACCENT, color: '#fff' }}
                            >
                                Try again
                            </button>
                            <button
                                type="button"
                                onClick={turnOff}
                                className="rounded-full px-3.5 py-1.5 text-[13px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                                style={{ backgroundColor: 'transparent', color: INK, border: '1px solid rgba(17,26,31,0.25)' }}
                            >
                                Turn off Air Click
                            </button>
                        </div>
                    </div>
                )}

                {hintOpen && !isError && (
                    <section
                        aria-label="Air Click gestures"
                        className="w-[300px] max-w-full rounded-2xl p-4 shadow-lg"
                        style={{ backgroundColor: PAPER, color: INK, border: '1px solid rgba(17,26,31,0.12)', pointerEvents: 'auto' }}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <h2 className="text-sm font-semibold">Air Click gestures</h2>
                            <button
                                type="button"
                                onClick={dismissHint}
                                aria-label="Close gesture guide"
                                className="-mr-1 -mt-1 rounded-full p-1 focus:outline-none focus-visible:ring-2"
                                style={{ color: 'rgba(17,26,31,0.6)' }}
                            >
                                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                            </button>
                        </div>
                        <ul className="mt-3 space-y-3">
                            {GESTURES.map((g) => (
                                <li key={g.kind} className="flex gap-3">
                                    <span className="mt-0.5 shrink-0" style={{ color: ACCENT }}><GestureGlyph kind={g.kind} /></span>
                                    <span>
                                        <span className="block text-[13px] font-semibold leading-tight">{g.title}</span>
                                        <span className="block text-[12px] leading-snug" style={{ color: 'rgba(17,26,31,0.7)' }}>{g.body}</span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                        <button
                            type="button"
                            onClick={dismissHint}
                            className="mt-4 w-full rounded-full py-2 text-[13px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                            style={{ backgroundColor: INK, color: PAPER }}
                        >
                            Got it
                        </button>
                    </section>
                )}

                <div
                    className="flex items-center gap-1 rounded-full py-1 pl-3 pr-1 shadow-md"
                    style={{ backgroundColor: INK, color: PAPER, pointerEvents: 'auto' }}
                >
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dotColor }} aria-hidden="true" />
                    <span role="status" aria-live="polite" className="ml-1 whitespace-nowrap text-[12px] font-medium">
                        {note || chipText}
                    </span>
                    <button
                        type="button"
                        onClick={() => setHintOpen((o) => !o)}
                        aria-label={hintOpen ? 'Hide gesture guide' : 'Show gesture guide'}
                        aria-expanded={hintOpen}
                        className="ml-1 flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-semibold focus:outline-none focus-visible:ring-2"
                        style={{ backgroundColor: 'rgba(242,244,243,0.12)', color: PAPER }}
                    >
                        ?
                    </button>
                    <button
                        type="button"
                        onClick={turnOff}
                        aria-label="Turn off Air Click"
                        title="Turn off Air Click"
                        className="flex h-6 w-6 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2"
                        style={{ backgroundColor: 'rgba(242,244,243,0.12)', color: PAPER }}
                    >
                        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                    </button>
                </div>
            </div>
        </>
    );
};

export default GestureController;
