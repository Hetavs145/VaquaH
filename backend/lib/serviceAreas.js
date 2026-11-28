// Where VaquaH delivers and services. Mirrors frontend/src/lib/serviceAreas.js (keep in sync).
// The checkout rejects addresses outside these areas, so nobody can send made-up places
// around the dropdowns in the UI.
export const SERVICE_AREAS = [
  { state: 'Gujarat', cities: [{ name: 'Vadodara', pinPrefixes: ['390', '391'] }] },
];

const norm = (s) => String(s || '').trim().toLowerCase();

/** @returns {string|null} a customer-facing problem, or null when the address is serviceable */
export const serviceAreaProblem = (a = {}) => {
  const st = SERVICE_AREAS.find((s) => norm(s.state) === norm(a.state));
  const city = st?.cities.find((c) => norm(c.name) === norm(a.city));
  const where = SERVICE_AREAS.flatMap((s) => s.cities.map((c) => c.name)).join(', ');
  if (!st || !city) return `We currently serve ${where} only. Please choose a city from the list.`;
  const pin = String(a.zipCode || '').trim();
  if (!/^[1-9]\d{5}$/.test(pin)) return 'Please enter a valid 6-digit PIN code.';
  if (!city.pinPrefixes.some((p) => pin.startsWith(p))) return `PIN code ${pin} is outside our service area (${where}).`;
  if (!String(a.address || '').trim()) return 'Please enter the street address.';
  return null;
};
