// Where VaquaH delivers and services. Address forms only offer these places, and the backend
// rejects anything else (backend/lib/serviceAreas.js holds the same list - keep them in sync).
// To expand: add a city (with its India Post district and PIN prefixes) or a new state.
export const SERVICE_AREAS = [
  {
    state: 'Gujarat',
    cities: [{ name: 'Vadodara', district: 'Vadodara', pinPrefixes: ['390', '391'] }],
  },
];

export const STATES = SERVICE_AREAS.map((s) => s.state);
export const citiesFor = (state) => SERVICE_AREAS.find((s) => s.state === state)?.cities || [];
export const cityInfo = (state, city) => citiesFor(state).find((c) => c.name === city) || null;
export const SERVICE_AREA_LABEL = SERVICE_AREAS.flatMap((s) => s.cities.map((c) => c.name)).join(', ');

const PIN_RE = /^[1-9]\d{5}$/;
export const pinLooksValid = (state, city, pin) => {
  const c = cityInfo(state, city);
  return !!c && PIN_RE.test(pin) && c.pinPrefixes.some((p) => pin.startsWith(p));
};

// India Post's free public PIN directory: confirms the PIN exists and which district it belongs to,
// and lists its post-office localities (shown as the "Area" dropdown).
const cache = new Map();
/**
 * @returns {Promise<{status:'ok', district:string, state:string, areas:string[]} | {status:'not_found'} | {status:'unavailable'}>}
 */
export const lookupPin = async (pin) => {
  if (cache.has(pin)) return cache.get(pin);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, { signal: controller.signal });
    if (!res.ok) return { status: 'unavailable' };
    const [d] = await res.json();
    let out;
    if (d?.Status === 'Success' && Array.isArray(d.PostOffice) && d.PostOffice.length) {
      const po = d.PostOffice;
      out = {
        status: 'ok',
        district: po[0].District,
        state: po[0].State,
        areas: [...new Set(po.map((p) => String(p.Name).replace(/\s*\(.*?\)\s*/g, ' ').trim()))].sort(),
      };
    } else out = { status: 'not_found' };
    cache.set(pin, out);
    return out;
  } catch {
    return { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
};
