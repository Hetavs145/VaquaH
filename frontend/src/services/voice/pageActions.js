// Lets the voice agent "see" and operate the current page: buttons and links (with
// the product/service card they belong to), and every form field with its label,
// whether it is required, its current value and its options.

// Never let the agent do these, even if asked.
const BLOCKED = /\b(delete|remove account|deactivate|log ?out|sign ?out)\b/i;
// Clicking one of these opens the payment gateway: the agent hands over and steps back.
const PAYMENT = /\b(pay\b|pay now|razorpay|place order)/i;
const OVERLAY_SELECTOR = '[data-assistant-overlay]';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const norm = (s) => clean(s).toLowerCase().replace(/[*:]/g, '').replace(/[^a-z0-9₹@. ]/g, '').trim();

const isVisible = (el) => {
  if (!el || el.closest(OVERLAY_SELECTOR)) return false;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return false;
  const s = window.getComputedStyle(el);
  return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
};

/** When a dialog (e.g. the booking form) is open, only it is interactive. */
const getRoot = () => {
  const dialogs = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].filter(isVisible);
  return dialogs[dialogs.length - 1] || document.body;
};

const labelOf = (el) =>
  clean(el.innerText || el.textContent) ||
  clean(el.getAttribute('aria-label')) ||
  clean(el.getAttribute('title')) ||
  clean(el.querySelector('img')?.getAttribute('alt')) ||
  '';

/** Heading of the card/section an element sits in, e.g. the product or service name. */
const contextOf = (el) => {
  let node = el.parentElement;
  for (let depth = 0; node && depth < 7; depth++, node = node.parentElement) {
    const h = [...node.querySelectorAll('h1, h2, h3, h4, h5, [class*="title" i]')]
      .find((x) => !el.contains(x) && !x.contains(el) && clean(x.innerText));
    if (h) return clean(h.innerText).slice(0, 60);
  }
  return '';
};

// ---------------------------------------------------------------------------
// Form fields
// ---------------------------------------------------------------------------
const labelForField = (el) => {
  const byFor = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
  const labelledBy = el.getAttribute('aria-labelledby');
  const byAria = labelledBy ? document.getElementById(labelledBy.split(' ')[0]) : null;
  const wrap = el.closest('label');
  // shadcn layout: <div><Label/><Input/></div>
  const sibling = el.parentElement?.querySelector(':scope > label') || el.parentElement?.parentElement?.querySelector(':scope > label');
  return clean(
    el.getAttribute('aria-label') ||
    byFor?.innerText ||
    byAria?.innerText ||
    (wrap && wrap.innerText) ||
    sibling?.innerText ||
    el.getAttribute('placeholder') ||
    el.getAttribute('name') ||
    el.id,
  ).slice(0, 60);
};

const radixSelectInfo = (trigger) => {
  const hidden = trigger.parentElement?.querySelector('select[aria-hidden="true"]') ||
    (trigger.nextElementSibling?.tagName === 'SELECT' ? trigger.nextElementSibling : null);
  const options = hidden ? [...hidden.options].map((o) => clean(o.textContent) || o.value).filter(Boolean) : [];
  const placeholder = trigger.querySelector('[data-placeholder]') || trigger.hasAttribute('data-placeholder');
  const value = placeholder ? '' : clean(trigger.innerText);
  return { options, value, name: hidden?.name || '' };
};

/** All fillable fields in the active form/dialog. */
const getFields = () => {
  const root = getRoot();
  const fields = [];
  const radioGroups = new Map();

  root.querySelectorAll('input, textarea, select, button[role="combobox"]').forEach((el) => {
    if (el.matches('select[aria-hidden="true"]')) return; // Radix's hidden mirror select
    if (el.tagName === 'INPUT' && /^(hidden|password|file|submit|button|image|reset|search)$/i.test(el.type)) return;
    if (el.disabled) return;

    if (el.type === 'radio') {
      if (!radioGroups.has(el.name)) radioGroups.set(el.name, []);
      radioGroups.get(el.name).push(el);
      return;
    }
    if (!isVisible(el)) return;

    const label = labelForField(el);
    const required = el.required || /\*/.test(label) || el.getAttribute('aria-required') === 'true';
    const base = { el, label: label.replace(/\s*\*\s*$/, ''), required };

    if (el.matches('button[role="combobox"]')) {
      const info = radixSelectInfo(el);
      fields.push({ ...base, kind: 'select', key: info.name || label, value: info.value, options: info.options, radix: true });
    } else if (el.tagName === 'SELECT') {
      const opts = [...el.options].filter((o) => o.value !== '').map((o) => clean(o.textContent));
      const sel = el.selectedOptions[0];
      fields.push({ ...base, kind: 'select', key: el.name || el.id || label, value: sel && sel.value ? clean(sel.textContent) : '', options: opts });
    } else if (el.type === 'checkbox') {
      fields.push({ ...base, kind: 'checkbox', key: el.name || el.id || label, value: el.checked ? 'checked' : '' });
    } else {
      fields.push({ ...base, kind: el.tagName === 'TEXTAREA' ? 'textarea' : (el.type || 'text'), key: el.name || el.id || label, value: el.value });
    }
  });

  radioGroups.forEach((radios, name) => {
    const visible = radios.filter((r) => isVisible(r.closest('label') || r));
    if (!visible.length) return;
    const optionLabel = (r) => clean(r.closest('label')?.innerText || labelForField(r)).split(/(?<=[a-z)])\s{1,}(?=[A-Z])/)[0].slice(0, 50);
    const checked = radios.find((r) => r.checked);
    fields.push({
      el: radios[0], kind: 'radio', key: name, label: name, required: radios.some((r) => r.required),
      value: checked ? optionLabel(checked) : '',
      options: radios.filter((r) => !r.disabled).map(optionLabel),
      radios,
    });
  });
  return fields;
};

const describeField = (f) => {
  const opts = f.options?.length ? ` options: ${f.options.join(' | ')}` : '';
  const val = f.value ? JSON.stringify(String(f.value).slice(0, 80)) : 'EMPTY';
  return `field "${f.key}" — ${f.label}${f.required ? ' (required)' : ''} [${f.kind}] = ${val}${opts}`;
};

// ---------------------------------------------------------------------------
// Page context sent to the agent
// ---------------------------------------------------------------------------
export const collectPageContext = () => {
  const root = getRoot();
  // Footer links (policies, socials) are noise for the agent: skip them to keep requests small.
  const clickables = [...root.querySelectorAll('a[href], button:not([role="combobox"]), [role="button"]')]
    .filter((el) => isVisible(el) && !el.disabled && !el.closest('footer'));

  const counts = new Map();
  clickables.forEach((el) => { const l = norm(labelOf(el)); counts.set(l, (counts.get(l) || 0) + 1); });

  const seen = new Set();
  const elements = [];
  for (const el of clickables) {
    if (elements.length >= 40) break;
    const label = labelOf(el).slice(0, 70);
    if (!label || label.length < 2) continue;
    // Repeated buttons ("Book Now", "Add to Cart") get the card they belong to.
    const ctx = counts.get(norm(label)) > 1 ? contextOf(el) : '';
    const line = `${el.tagName === 'A' ? 'link' : 'button'}: ${label}${ctx ? ` (in "${ctx}")` : ''}`;
    if (!seen.has(line)) { seen.add(line); elements.push(line); }
  }

  const dialog = root === document.body ? null
    : clean(root.querySelector('h1, h2, h3, [class*="title" i]')?.innerText || 'Dialog').slice(0, 60);

  return { elements, form: getFields().map(describeField), dialog };
};

// Back-compat for older callers.
export const collectPageElements = () => collectPageContext().elements;

// ---------------------------------------------------------------------------
// Acting on the page
// ---------------------------------------------------------------------------
const findClickable = (text, within) => {
  const root = getRoot();
  const target = norm(text);
  let candidates = [...root.querySelectorAll('a[href], button, [role="button"]')].filter((el) => isVisible(el) && !el.disabled);
  if (within) {
    const w = norm(within);
    const inCtx = candidates.filter((el) => norm(contextOf(el)).includes(w) || w.includes(norm(contextOf(el)) || '\u0000'));
    if (inCtx.length) candidates = inCtx;
  }
  return (
    candidates.find((el) => norm(labelOf(el)) === target) ||
    candidates.find((el) => norm(labelOf(el)).startsWith(target)) ||
    candidates.find((el) => norm(labelOf(el)).includes(target)) ||
    candidates.find((el) => target.includes(norm(labelOf(el))) && norm(labelOf(el)).length > 3)
  );
};

const findField = (key) => {
  const fields = getFields();
  const k = norm(key);
  return (
    fields.find((f) => norm(f.key) === k) ||
    fields.find((f) => norm(f.label) === k) ||
    fields.find((f) => norm(f.label).includes(k) || k.includes(norm(f.label))) ||
    fields.find((f) => norm(f.key).includes(k))
  );
};

const setNativeValue = (el, value) => {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype
    : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value); // works with React-controlled inputs
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
};

const pickOption = (options, value) => {
  const v = norm(value);
  return options.find((o) => norm(o.text) === v) ||
    options.find((o) => norm(o.text).startsWith(v)) ||
    options.find((o) => norm(o.text).includes(v)) ||
    options.find((o) => v.includes(norm(o.text)) && norm(o.text).length > 1);
};

const pointer = (el, type) => el.dispatchEvent(new PointerEvent(type, {
  bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, pointerType: 'mouse', isPrimary: true,
}));

// Radix (shadcn) Select: opens on pointerdown, selects on pointerup. Right after opening
// it swallows one pointerup that hasn't moved (to avoid accidental picks), so we spend
// that one first. Falls back to the keyboard, and verifies the value really changed.
const openRadix = async (trigger) => {
  trigger.focus();
  pointer(trigger, 'pointerdown');
  await wait(200);
  let items = [...document.querySelectorAll('[role="option"]')];
  if (!items.length) {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await wait(200);
    items = [...document.querySelectorAll('[role="option"]')];
  }
  return items;
};

const closeRadix = async () => {
  const listbox = document.querySelector('[role="listbox"]');
  (listbox || document.activeElement)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(150);
};

const fillRadixSelect = async (trigger, value) => {
  const before = radixSelectInfo(trigger).value;
  const changed = () => {
    const now = radixSelectInfo(trigger).value;
    return now && (now !== before || norm(now).includes(norm(value)));
  };

  // 1) pointer
  let items = await openRadix(trigger);
  let match = pickOption(items.map((el) => ({ el, text: el.innerText })), value);
  if (!match) { await closeRadix(); return false; }
  if (norm(before) === norm(match.el.innerText)) { await closeRadix(); return true; } // already set
  document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse' })); // spend the guard
  pointer(match.el, 'pointerdown');
  pointer(match.el, 'pointerup');
  await wait(200);
  if (changed()) return true;

  // 2) keyboard
  if (!document.querySelector('[role="option"]')) items = await openRadix(trigger);
  else items = [...document.querySelectorAll('[role="option"]')];
  match = pickOption(items.map((el) => ({ el, text: el.innerText })), value);
  if (match) {
    match.el.focus();
    match.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await wait(200);
  }
  if (document.querySelector('[role="option"]')) await closeRadix();
  return changed();
};

const fillField = async (f, value) => {
  const el = f.el;
  if (f.kind === 'radio') {
    const r = pickOption(f.radios.filter((x) => !x.disabled).map((x) => ({ el: x, text: x.closest('label')?.innerText || labelForField(x) })), value);
    if (!r) return false;
    r.el.click();
    return true;
  }
  if (f.kind === 'checkbox') {
    const want = !/^(no|false|off|unchecked|uncheck)$/i.test(String(value));
    if (el.checked !== want) el.click();
    return true;
  }
  if (f.kind === 'select' && f.radix) return fillRadixSelect(el, value);
  if (f.kind === 'select') {
    const opt = pickOption([...el.options].map((o) => ({ el: o, text: o.textContent })), value);
    if (!opt) return false;
    setNativeValue(el, opt.el.value);
    return true;
  }
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.focus();
  setNativeValue(el, value);
  el.dispatchEvent(new Event('blur', { bubbles: true }));
  return true;
};

/**
 * Execute agent actions in order.
 * @returns {Promise<{closeRequested: boolean, handoff: boolean, failed: string[]}>}
 *   handoff = the payment gateway was opened; the assistant should step back.
 */
export const executeActions = async (actions = [], { navigate }) => {
  let closeRequested = false;
  let handoff = false;
  const failed = [];

  for (const a of actions) {
    try {
      switch (a.type) {
        case 'navigate':
          navigate(a.path);
          await wait(600); // let the new page render before any follow-up action
          break;
        case 'search':
          navigate(`/search?q=${encodeURIComponent(a.query)}`);
          await wait(600);
          break;
        case 'back':
          navigate(-1);
          await wait(600);
          break;
        case 'scroll': {
          const amount = window.innerHeight * 0.8;
          if (a.direction === 'down') window.scrollBy({ top: amount, behavior: 'smooth' });
          if (a.direction === 'up') window.scrollBy({ top: -amount, behavior: 'smooth' });
          if (a.direction === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
          if (a.direction === 'bottom') window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
          break;
        }
        case 'click': {
          if (BLOCKED.test(a.text)) { failed.push(a.text); break; }
          const times = Math.min(Math.max(1, a.times || 1), 10);
          for (let i = 0; i < times; i++) {
            const el = findClickable(a.text, a.within);
            if (!el || BLOCKED.test(labelOf(el))) { failed.push(a.text); break; }
            const isPayment = PAYMENT.test(labelOf(el));
            // Don't submit a form with empty required fields: tell the agent what's missing instead.
            if (el.type === 'submit' || el.closest('form')?.contains(el) && /submit|add to cart|book|confirm|save|send/i.test(labelOf(el))) {
              const missing = getFields().filter((f) => f.required && !String(f.value || '').trim()).map((f) => f.key);
              if (missing.length) { failed.push(`${a.text} (required fields still empty: ${missing.join(', ')})`); break; }
            }
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
            await wait(times > 1 ? 120 : 300);
            el.click();
            await wait(times > 1 ? 150 : 500);
            if (isPayment) { handoff = true; break; }
          }
          break;
        }
        case 'fill': {
          const f = findField(a.field);
          if (!f || !(await fillField(f, a.value))) failed.push(a.field);
          await wait(120);
          break;
        }
        case 'close':
          closeRequested = true;
          break;
        default:
          break;
      }
    } catch (e) {
      console.warn('[Assistant] action failed', a, e);
      failed.push(a.type);
    }
    if (handoff) break;
  }
  return { closeRequested, handoff, failed };
};

/** Wait until the page stops changing (data loaded, dialog animated in), up to `max` ms. */
export const waitForPageToSettle = async (max = 4000) => {
  const start = performance.now();
  let lastSig = '';
  let stableSince = performance.now();
  await wait(250);
  while (performance.now() - start < max) {
    const root = getRoot();
    const sig = `${root === document.body ? 'page' : 'dialog'}:${document.body.innerText.length}:${document.querySelectorAll('button, input, a').length}`;
    if (sig !== lastSig) { lastSig = sig; stableSince = performance.now(); }
    else if (performance.now() - stableSince > 500) return;
    await wait(100);
  }
};
