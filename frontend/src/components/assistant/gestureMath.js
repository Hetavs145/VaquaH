/**
 * Pure math for Air Click (webcam hand-gesture control).
 *
 * No DOM, no React: everything here works on plain numbers and MediaPipe-style
 * landmark arrays, so it can be unit tested in Node with synthetic data.
 *
 * Landmarks are the 21 points MediaPipe Hands returns, in normalised image
 * coordinates (x, y in 0..1, origin top-left of the *unmirrored* camera frame).
 * Because x is relative to the frame width and y to the frame height, distances
 * are computed with x scaled by the frame aspect ratio (width / height).
 */

export const LM = Object.freeze({
    WRIST: 0,
    THUMB_CMC: 1, THUMB_MCP: 2, THUMB_IP: 3, THUMB_TIP: 4,
    INDEX_MCP: 5, INDEX_PIP: 6, INDEX_DIP: 7, INDEX_TIP: 8,
    MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_DIP: 11, MIDDLE_TIP: 12,
    RING_MCP: 13, RING_PIP: 14, RING_DIP: 15, RING_TIP: 16,
    PINKY_MCP: 17, PINKY_PIP: 18, PINKY_DIP: 19, PINKY_TIP: 20,
});

const FINGERS = Object.freeze({
    index: [5, 6, 7, 8],
    middle: [9, 10, 11, 12],
    ring: [13, 14, 15, 16],
    pinky: [17, 18, 19, 20],
});

export const DEFAULT_ASPECT = 4 / 3; // 640x480 camera frame

/**
 * Gesture thresholds. Distances are in "hand lengths" (see handScale), so they
 * do not change with how far the hand is from the camera.
 */
export const GESTURE_DEFAULTS = Object.freeze({
    pinchPress: 0.28, // thumb tip to index tip below this starts a pinch
    pinchRelease: 0.42, // ...and it only ends once above this (hysteresis)
    pinchApproach: 0.55, // fingers closing in: used to find where the user aimed
    pinchOpen: 0.75, // fully open, for the visual progress ring
    pinchHoldMs: 70, // a pinch must be held this long to count as a click
    clickCooldownMs: 450, // minimum time between two clicks
    fistTipToPalm: 0.85, // every fingertip within this of the palm centre = fist
});

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v) => clamp(v, 0, 1);

/** 2D distance between two landmarks, correcting for the frame aspect ratio. */
export function dist(a, b, aspect = DEFAULT_ASPECT) {
    return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

/**
 * Size of the hand in the frame. Wrist to middle-finger knuckle is the classic
 * reference; palm width (index to pinky knuckle) is used as well because one of
 * the two shrinks when the hand tilts (towards/away from the camera, or sideways).
 */
export function handScale(lm, aspect = DEFAULT_ASPECT) {
    const length = dist(lm[LM.WRIST], lm[LM.MIDDLE_MCP], aspect);
    const width = dist(lm[LM.INDEX_MCP], lm[LM.PINKY_MCP], aspect) * 1.3;
    return Math.max(length, width, 1e-4);
}

/** Thumb tip to index tip distance, in hand lengths. */
export function pinchRatio(lm, aspect = DEFAULT_ASPECT, scale = handScale(lm, aspect)) {
    return dist(lm[LM.THUMB_TIP], lm[LM.INDEX_TIP], aspect) / scale;
}

export function palmCenter(lm) {
    const ids = [LM.WRIST, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP];
    let x = 0;
    let y = 0;
    for (const i of ids) { x += lm[i].x; y += lm[i].y; }
    return { x: x / ids.length, y: y / ids.length };
}

/**
 * Is a finger (index/middle/ring/pinky) extended? Rotation-independent: the tip
 * has to be clearly further from the wrist than the middle joint, and the finger
 * has to be roughly straight (angle at the middle joint).
 */
export function isFingerExtended(lm, finger, aspect = DEFAULT_ASPECT) {
    const [mcpI, pipI, , tipI] = FINGERS[finger];
    const wrist = lm[LM.WRIST];
    const mcp = lm[mcpI];
    const pip = lm[pipI];
    const tip = lm[tipI];
    if (dist(wrist, tip, aspect) <= dist(wrist, pip, aspect) * 1.08) return false;
    const v1x = (pip.x - mcp.x) * aspect;
    const v1y = pip.y - mcp.y;
    const v2x = (tip.x - pip.x) * aspect;
    const v2y = tip.y - pip.y;
    const n = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
    if (n < 1e-9) return false;
    return (v1x * v2x + v1y * v2y) / n > 0.5; // bend under ~60 degrees
}

/** Thumb sticking out: its tip is well away from the index knuckle. */
export function isThumbExtended(lm, aspect = DEFAULT_ASPECT, scale = handScale(lm, aspect)) {
    return dist(lm[LM.THUMB_TIP], lm[LM.INDEX_MCP], aspect) / scale > 0.5;
}

/**
 * Classify the hand into one of the poses Air Click uses:
 *  - 'scroll': index + middle extended, ring + pinky curled ("two fingers")
 *  - 'palm':   all four fingers extended (open hand)
 *  - 'fist':   all four fingers curled onto the palm
 *  - 'point':  only the index finger extended
 *  - 'other':  anything else (including a pinch in progress)
 */
export function classifyHand(lm, aspect = DEFAULT_ASPECT, opts = GESTURE_DEFAULTS) {
    const scale = handScale(lm, aspect);
    const fingers = {
        thumb: isThumbExtended(lm, aspect, scale),
        index: isFingerExtended(lm, 'index', aspect),
        middle: isFingerExtended(lm, 'middle', aspect),
        ring: isFingerExtended(lm, 'ring', aspect),
        pinky: isFingerExtended(lm, 'pinky', aspect),
    };
    const extendedCount = [fingers.index, fingers.middle, fingers.ring, fingers.pinky].filter(Boolean).length;
    const pinch = pinchRatio(lm, aspect, scale);
    const palm = palmCenter(lm);

    let pose = 'other';
    if (fingers.index && fingers.middle && !fingers.ring && !fingers.pinky && pinch > opts.pinchRelease) {
        pose = 'scroll';
    } else if (extendedCount === 4) {
        pose = 'palm';
    } else if (extendedCount === 0) {
        const tight = [LM.INDEX_TIP, LM.MIDDLE_TIP, LM.RING_TIP, LM.PINKY_TIP]
            .every((i) => dist(lm[i], palm, aspect) / scale < opts.fistTipToPalm);
        if (tight) pose = 'fist';
    } else if (fingers.index && extendedCount === 1) {
        pose = 'point';
    }
    return { pose, fingers, extendedCount, pinch, scale, palm };
}

/** 0 (fingers open) .. 1 (pinched), for the visual ring. */
export function pinchProgress(ratio, opts = GESTURE_DEFAULTS) {
    return clamp01((opts.pinchOpen - ratio) / (opts.pinchOpen - opts.pinchPress));
}

/**
 * Map a point of the camera frame to the screen (both normalised 0..1).
 * Only a central region of the frame is used, so the user never has to reach
 * the edges of the camera's view. The frame is mirrored so moving the hand to
 * the right moves the cursor to the right.
 */
export const DEFAULT_REGION = Object.freeze({ left: 0.2, right: 0.8, top: 0.12, bottom: 0.68 });

export function mapToScreen(x, y, { region = DEFAULT_REGION, mirror = true } = {}) {
    const mx = mirror ? 1 - x : x;
    return {
        x: clamp01((mx - region.left) / (region.right - region.left)),
        y: clamp01((y - region.top) / (region.bottom - region.top)),
    };
}

/* ------------------------------------------------------------------ */
/* One Euro filter (Casiez, Roussel, Vogel, CHI 2012)                  */
/* Low cutoff when the signal is still (kills jitter), higher cutoff   */
/* as it speeds up (kills lag).                                        */
/* ------------------------------------------------------------------ */

const smoothingFactor = (cutoff, dt) => {
    const r = 2 * Math.PI * cutoff * dt;
    return r / (r + 1);
};

export class OneEuroFilter {
    constructor({ minCutoff = 1.0, beta = 0.0, dCutoff = 1.0 } = {}) {
        this.minCutoff = minCutoff;
        this.beta = beta;
        this.dCutoff = dCutoff;
        this.reset();
    }

    reset() {
        this.xPrev = null;
        this.dxPrev = 0;
        this.tPrev = null;
    }

    /** @param x value  @param t timestamp in seconds */
    filter(x, t) {
        if (this.xPrev === null || this.tPrev === null) {
            this.xPrev = x;
            this.dxPrev = 0;
            this.tPrev = t;
            return x;
        }
        let dt = t - this.tPrev;
        if (!(dt > 0)) dt = 1 / 60;
        if (dt > 0.5) dt = 0.5; // after a long gap, don't let one sample count for too much
        const aD = smoothingFactor(this.dCutoff, dt);
        const dx = (x - this.xPrev) / dt;
        const dxHat = aD * dx + (1 - aD) * this.dxPrev;
        const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
        const a = smoothingFactor(cutoff, dt);
        const xHat = a * x + (1 - a) * this.xPrev;
        this.xPrev = xHat;
        this.dxPrev = dxHat;
        this.tPrev = t;
        return xHat;
    }
}

export class OneEuroFilter2D {
    constructor(opts) {
        this.fx = new OneEuroFilter(opts);
        this.fy = new OneEuroFilter(opts);
    }

    reset() {
        this.fx.reset();
        this.fy.reset();
    }

    filter(x, y, t) {
        return { x: this.fx.filter(x, t), y: this.fy.filter(y, t) };
    }
}

/* ------------------------------------------------------------------ */
/* State machines                                                      */
/* ------------------------------------------------------------------ */

/**
 * Pinch -> click detector with hysteresis, a short hold and a cooldown.
 * update(ratio, tMs) returns { state, event } where event is one of
 * null | 'start' | 'cancel' | 'click' | 'release'.
 *   open    --ratio < press-->              pending ('start')
 *   pending --ratio > release-->            open    ('cancel')
 *   pending --held >= holdMs, cooled down--> pressed ('click')
 *   pressed --ratio > release-->            open    ('release')
 * Values between press and release keep the current state (no flicker).
 */
export function createPinchDetector({
    press = GESTURE_DEFAULTS.pinchPress,
    release = GESTURE_DEFAULTS.pinchRelease,
    holdMs = GESTURE_DEFAULTS.pinchHoldMs,
    cooldownMs = GESTURE_DEFAULTS.clickCooldownMs,
} = {}) {
    let state = 'open';
    let since = 0;
    let lastClick = -Infinity;
    return {
        get state() { return state; },
        update(ratio, t) {
            let event = null;
            if (state === 'open') {
                if (ratio < press) { state = 'pending'; since = t; event = 'start'; }
            } else if (state === 'pending') {
                if (ratio > release) { state = 'open'; event = 'cancel'; }
                else if (t - since >= holdMs && t - lastClick >= cooldownMs) {
                    state = 'pressed'; lastClick = t; event = 'click';
                }
            } else if (state === 'pressed') {
                if (ratio > release) { state = 'open'; event = 'release'; }
            }
            return { state, event };
        },
        reset() { state = 'open'; since = 0; },
    };
}

/** A value only becomes "stable" once it has been seen continuously for minMs. */
export function createStabilizer(minMs = 100) {
    let candidate = null;
    let since = 0;
    let stable = null;
    return {
        get value() { return stable; },
        update(v, t) {
            if (v !== candidate) { candidate = v; since = t; }
            if (t - since >= minMs) stable = candidate;
            return stable;
        },
        reset() { candidate = null; since = 0; stable = null; },
    };
}

/**
 * Horizontal swipe detector. Feed it the hand position (normalised, already
 * mirrored to screen space) every frame, with eligible=false whenever the hand is
 * not in a swipe pose. Fires 'left' | 'right' once the hand has travelled at
 * least minDist (fraction of frame width) fast enough (minSpeed widths per second)
 * and mostly sideways, then waits cooldownMs.
 *
 * A fast-moving hand blurs, so the pose often flickers for a frame or two and the
 * hand may leave the frame at the end of the swipe. So: a short ineligible blip
 * (under graceMs) doesn't wipe the samples, and flush() (call it when the hand is
 * lost) accepts a slightly shorter swipe that was still moving fast when it left.
 */
export function createSwipeDetector({
    minDist = 0.16,
    minSpeed = 0.6,
    maxDurationMs = 700,
    maxOffAxis = 0.8,
    cooldownMs = 1000,
    graceMs = 180,
    flushMinDist = 0.11,
} = {}) {
    let samples = [];
    let lastFire = -Infinity;
    let lastEligible = -Infinity;

    const check = (t, need) => {
        if (samples.length < 2 || t - lastFire < cooldownMs) return null;
        const last = samples[samples.length - 1];
        for (const s of samples) {
            const dt = (last.t - s.t) / 1000;
            if (dt <= 0) break;
            const dx = last.x - s.x;
            const adx = Math.abs(dx);
            if (adx >= need && adx / dt >= minSpeed && Math.abs(last.y - s.y) <= adx * maxOffAxis) {
                lastFire = t;
                samples = [];
                return dx > 0 ? 'right' : 'left';
            }
        }
        return null;
    };

    return {
        update(x, y, t, eligible) {
            if (!eligible) {
                if (t - lastEligible > graceMs) samples = [];
                return null;
            }
            lastEligible = t;
            samples.push({ x, y, t });
            while (samples.length && t - samples[0].t > maxDurationMs) samples.shift();
            return check(t, minDist);
        },
        /** The hand just disappeared: count a fast swipe that carried it out of view. */
        flush(t) {
            const last = samples[samples.length - 1];
            const fired = last && t - last.t < 250 ? check(t, flushMinDist) : null;
            samples = [];
            return fired;
        },
        reset() { samples = []; },
    };
}

/**
 * Scroll speed (px/s) for a vertical hand offset from where the scroll gesture
 * started, measured in hand lengths. Positive offset = hand moved down = scroll
 * down. A dead zone keeps small wobbles from scrolling; beyond it, speed grows
 * smoothly up to maxSpeed.
 */
export function scrollVelocity(offset, { deadZone = 0.18, range = 1.1, maxSpeed = 2200, exponent = 1.6 } = {}) {
    const m = Math.abs(offset) - deadZone;
    if (m <= 0) return 0;
    return Math.sign(offset) * maxSpeed * Math.pow(Math.min(1, m / range), exponent);
}

/** Short history of cursor positions, to look up where the cursor was a moment ago. */
export function createPositionHistory(maxMs = 600) {
    let buf = [];
    return {
        push(x, y, t) {
            buf.push({ x, y, t });
            while (buf.length > 2 && t - buf[0].t > maxMs) buf.shift();
        },
        /** Latest sample at or before t (or the oldest one we have). */
        at(t) {
            if (!buf.length) return null;
            for (let i = buf.length - 1; i >= 0; i--) {
                if (buf[i].t <= t) return { x: buf[i].x, y: buf[i].y };
            }
            return { x: buf[0].x, y: buf[0].y };
        },
        reset() { buf = []; },
    };
}
