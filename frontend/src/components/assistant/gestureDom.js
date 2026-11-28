/**
 * DOM helpers for Air Click: finding what the virtual cursor points at,
 * highlighting it, "clicking" it with synthetic pointer/mouse events, and
 * scrolling the right container. No React in here.
 */

export const INTERACTIVE_SELECTOR = [
    'button',
    'a[href]',
    'input:not([type="hidden"])',
    'select',
    'textarea',
    'label',
    'summary',
    '[role="button"]',
    '[role="link"]',
    '[role="checkbox"]',
    '[role="radio"]',
    '[role="switch"]',
    '[role="tab"]',
    '[role="menuitem"]',
    '[role="menuitemcheckbox"]',
    '[role="menuitemradio"]',
    '[role="option"]',
    '[role="combobox"]',
    '[contenteditable=""]',
    '[contenteditable="true"]',
].join(',');

const STYLE_ID = 'air-click-styles';
const HOVER_ATTR = 'data-air-hover';
const PRESS_ATTR = 'data-air-press';
const ACCENT = '#0A7EA8';

/** Inject the few global rules Air Click needs (hover outline, click flash). */
export function ensureAirClickStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
[${HOVER_ATTR}] { outline: 2px solid ${ACCENT} !important; outline-offset: 2px !important; transition: outline-color 120ms ease; }
[${PRESS_ATTR}] { outline: 3px solid ${ACCENT} !important; outline-offset: 1px !important; }
@keyframes air-click-flash { 0% { transform: translate(-50%, -50%) scale(0.6); opacity: 0.9; } 100% { transform: translate(-50%, -50%) scale(2.4); opacity: 0; } }
.air-scroll-glyph .air-up, .air-scroll-glyph .air-down { opacity: .45; transition: opacity 100ms, color 100ms; }
.air-scroll-glyph[data-dir="up"] .air-up, .air-scroll-glyph[data-dir="down"] .air-down { opacity: 1; color: #7FD3EE; }
@media (prefers-reduced-motion: reduce) { [${HOVER_ATTR}] { transition: none; } }
`;
    document.head.appendChild(style);
}

export function removeAirClickStyles() {
    if (typeof document === 'undefined') return;
    document.getElementById(STYLE_ID)?.remove();
    document.querySelectorAll(`[${HOVER_ATTR}],[${PRESS_ATTR}]`).forEach((el) => {
        el.removeAttribute(HOVER_ATTR);
        el.removeAttribute(PRESS_ATTR);
    });
}

const isDisabled = (el) =>
    !!(el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('fieldset[disabled]'));

/** Interactive element owning `el` (itself or an ancestor), or null. */
export function interactiveAncestor(el, { usePointerCursor = false } = {}) {
    if (!el || el.nodeType !== 1) return null;
    const hit = el.closest(INTERACTIVE_SELECTOR);
    if (hit) return isDisabled(hit) ? null : hit;
    if (!usePointerCursor) return null;
    // React apps often make a <div onClick> clickable; cursor:pointer is the tell.
    let node = el;
    for (let depth = 0; node && depth < 4 && node !== document.body; depth++, node = node.parentElement) {
        if (getComputedStyle(node).cursor === 'pointer') return node;
    }
    return null;
}

const distToRect = (x, y, r) => {
    const dx = Math.max(r.left - x, 0, x - r.right);
    const dy = Math.max(r.top - y, 0, y - r.bottom);
    return Math.hypot(dx, dy);
};

const PROBE_DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);

/**
 * The interactive element the cursor at (x, y) would click: the one under the
 * cursor, or else the nearest one within `radius` px (snapping), so a slightly
 * shaky hand still hits small buttons. Uses elementFromPoint, so it respects
 * stacking, modals (pointer-events: none on the page behind a dialog) and the
 * assistant overlay.
 */
export function findInteractiveTarget(x, y, radius = 22) {
    const direct = interactiveAncestor(document.elementFromPoint(x, y), { usePointerCursor: true });
    if (direct) return direct;
    if (radius <= 0) return null;
    let best = null;
    let bestD = Infinity;
    const seen = new Set();
    for (const r of [radius * 0.5, radius]) {
        for (const [cx, cy] of PROBE_DIRS) {
            const px = x + cx * r;
            const py = y + cy * r;
            if (px < 0 || py < 0 || px >= window.innerWidth || py >= window.innerHeight) continue;
            const cand = interactiveAncestor(document.elementFromPoint(px, py));
            if (!cand || seen.has(cand)) continue;
            seen.add(cand);
            const d = distToRect(x, y, cand.getBoundingClientRect());
            if (d < bestD && d <= radius) { best = cand; bestD = d; }
        }
    }
    return best;
}

/** Keeps a single element highlighted as the hover target. */
export function createHoverHighlighter() {
    let current = null;
    return {
        get current() { return current; },
        set(el) {
            if (el === current) return;
            if (current) current.removeAttribute(HOVER_ATTR);
            current = el || null;
            if (current) current.setAttribute(HOVER_ATTR, '');
        },
        clear() { this.set(null); },
    };
}

export function flashPressed(el, ms = 220) {
    if (!el || el.nodeType !== 1) return;
    el.setAttribute(PRESS_ATTR, '');
    setTimeout(() => el.removeAttribute(PRESS_ATTR), ms);
}

const isTextEntry = (el) =>
    el.isContentEditable ||
    el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && !/^(button|submit|reset|checkbox|radio|file|image|range|color)$/i.test(el.type));

/**
 * Click `el` the way a real mouse would: pointerdown, mousedown, focus,
 * pointerup, mouseup, click, at a point inside the element. Works with React
 * handlers, Radix triggers (which open on pointerdown) and native activation
 * (links, checkboxes, labels).
 */
export function activateElement(el, x, y) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    const cx = r.width > 2 ? Math.min(Math.max(x, r.left + 1), r.right - 1) : r.left + r.width / 2;
    const cy = r.height > 2 ? Math.min(Math.max(y, r.top + 1), r.bottom - 1) : r.top + r.height / 2;
    const base = {
        bubbles: true, cancelable: true, composed: true, view: window,
        clientX: cx, clientY: cy, screenX: cx, screenY: cy, button: 0,
    };
    const Pointer = typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
    const ptr = { pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 };

    el.dispatchEvent(new Pointer('pointerdown', { ...base, ...ptr, buttons: 1, pressure: 0.5 }));
    const notPrevented = el.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1, detail: 1 }));
    if (notPrevented && el.isConnected && typeof el.focus === 'function') {
        try { el.focus({ preventScroll: true }); } catch { /* not focusable */ }
    }
    el.dispatchEvent(new Pointer('pointerup', { ...base, ...ptr, buttons: 0, pressure: 0 }));
    el.dispatchEvent(new MouseEvent('mouseup', { ...base, buttons: 0, detail: 1 }));
    el.dispatchEvent(new MouseEvent('click', { ...base, buttons: 0, detail: 1 }));

    if (el.tagName === 'SELECT' && typeof el.showPicker === 'function') {
        try { el.showPicker(); } catch { /* needs a real user gesture in some browsers; focus is enough */ }
    }
    if (isTextEntry(el) && document.activeElement !== el) {
        try { el.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
    return true;
}

const SCROLLABLE = /(auto|scroll|overlay)/;
const DIALOG_SELECTOR = '[role="dialog"]:not([data-assistant-overlay]), [role="alertdialog"]';

/**
 * Element to scroll for a gesture that starts over `el`: the nearest ancestor
 * that can actually scroll vertically, or the page. Inside a modal dialog only
 * the dialog's own scrollers are used, and the page is left alone while a
 * modal has locked page scrolling. Returns null when nothing should scroll.
 */
export function findScrollTarget(el) {
    const page = document.scrollingElement || document.documentElement;
    const boundary = el?.closest?.(DIALOG_SELECTOR) || null;
    let node = el && el.nodeType === 1 ? el : null;
    while (node && node !== document.body && node !== document.documentElement) {
        const s = getComputedStyle(node);
        if (SCROLLABLE.test(s.overflowY) && node.scrollHeight > node.clientHeight + 1) return node;
        if (node === boundary) return null;
        node = node.parentElement;
    }
    if (boundary) return null;
    if (document.body.hasAttribute('data-scroll-locked')) return null; // a modal is open
    const bodyStyle = getComputedStyle(document.body);
    if (bodyStyle.overflowY === 'hidden' && getComputedStyle(document.documentElement).overflowY === 'hidden') return null;
    return page;
}

/** Scroll by dy px immediately (ignores CSS scroll-behavior: smooth). */
export function scrollTargetBy(target, dy) {
    if (!target || !dy) return;
    try {
        target.scrollBy({ top: dy, left: 0, behavior: 'instant' });
    } catch {
        target.scrollTop += dy;
    }
}
