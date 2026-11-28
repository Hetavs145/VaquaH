import React, { useEffect, useRef, useState } from 'react';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { STATES, citiesFor, cityInfo, pinLooksValid, lookupPin, SERVICE_AREA_LABEL } from '@/lib/serviceAreas';

const field = 'w-full rounded-md border border-input bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-200 focus:border-sky-400 disabled:bg-slate-50';
const label = 'block text-sm font-medium mb-1';

/**
 * State / City / PIN / Area for service-area addresses.
 * value: { state, city, zipCode, area }   onChange(patch)   onValidChange(bool)
 * The PIN is checked against India Post: it must exist and belong to the chosen city's district.
 * If India Post can't be reached, a correctly-shaped PIN for the area is accepted.
 */
const AddressFields = ({ value, onChange, onValidChange, idPrefix = 'addr' }) => {
  const [pin, setPin] = useState({ status: 'idle' }); // idle | checking | ok | not_found | outside | unavailable | bad
  const reqId = useRef(0);
  const cities = citiesFor(value.state);

  // only one state / city today: pick them so nobody has to
  useEffect(() => {
    const patch = {};
    if (!value.state && STATES.length === 1) patch.state = STATES[0];
    const st = patch.state || value.state;
    if (st && !citiesFor(st).some((c) => c.name === value.city)) {
      const list = citiesFor(st);
      patch.city = list.length === 1 ? list[0].name : '';
    }
    if (value.state && !STATES.includes(value.state)) { patch.state = STATES.length === 1 ? STATES[0] : ''; }
    if (Object.keys(patch).length) onChange(patch);
  }, [value.state, value.city]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const z = value.zipCode || '';
    if (z.length < 6) { setPin({ status: 'idle' }); return; }
    if (!pinLooksValid(value.state, value.city, z)) { setPin({ status: /^[1-9]\d{5}$/.test(z) ? 'outside' : 'bad' }); return; }
    const id = ++reqId.current;
    setPin({ status: 'checking' });
    lookupPin(z).then((r) => {
      if (id !== reqId.current) return;
      if (r.status === 'ok') {
        const want = cityInfo(value.state, value.city)?.district;
        if (want && r.district.toLowerCase() !== want.toLowerCase()) setPin({ status: 'outside', district: r.district });
        else setPin({ status: 'ok', areas: r.areas });
      } else setPin({ status: r.status });
    });
  }, [value.zipCode, value.state, value.city]);

  // keep the chosen area only if it belongs to this PIN
  useEffect(() => {
    if (pin.status === 'ok' && value.area && !pin.areas.includes(value.area)) onChange({ area: '' });
    if (pin.status === 'ok' && !value.area && pin.areas.length === 1) onChange({ area: pin.areas[0] });
  }, [pin]); // eslint-disable-line react-hooks/exhaustive-deps

  const valid = !!value.state && !!value.city && (
    (pin.status === 'ok' && !!value.area) || pin.status === 'unavailable'
  );
  useEffect(() => { onValidChange?.(valid); }, [valid]); // eslint-disable-line react-hooks/exhaustive-deps

  const hint = {
    checking: <span className="flex items-center gap-1 text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking PIN code…</span>,
    ok: <span className="flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Verified with India Post</span>,
    not_found: <span className="flex items-center gap-1 text-red-600"><AlertCircle className="h-3.5 w-3.5" /> This PIN code doesn't exist. Please check it.</span>,
    outside: <span className="flex items-center gap-1 text-red-600"><AlertCircle className="h-3.5 w-3.5" /> {pin.district ? `That PIN is in ${pin.district}. ` : 'That PIN is outside our service area. '}We currently serve {SERVICE_AREA_LABEL} only.</span>,
    bad: <span className="flex items-center gap-1 text-red-600"><AlertCircle className="h-3.5 w-3.5" /> Enter a valid 6-digit PIN code.</span>,
    unavailable: <span className="text-slate-500">Couldn't verify the PIN right now. We'll confirm it when we call.</span>,
  }[pin.status];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${idPrefix}-state`} className={label}>State *</label>
          <select id={`${idPrefix}-state`} name="state" required value={value.state || ''} onChange={(e) => onChange({ state: e.target.value, city: '', zipCode: '', area: '' })} className={field}>
            {STATES.length > 1 && <option value="">Select state</option>}
            {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-city`} className={label}>City *</label>
          <select id={`${idPrefix}-city`} name="city" required value={value.city || ''} disabled={!value.state} onChange={(e) => onChange({ city: e.target.value, zipCode: '', area: '' })} className={field}>
            {cities.length !== 1 && <option value="">Select city</option>}
            {cities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${idPrefix}-zip`} className={label}>PIN code *</label>
          <input
            id={`${idPrefix}-zip`}
            name="zipCode"
            required
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            placeholder="e.g. 390007"
            value={value.zipCode || ''}
            disabled={!value.city}
            onChange={(e) => onChange({ zipCode: e.target.value.replace(/\D/g, '').slice(0, 6) })}
            aria-invalid={['not_found', 'outside', 'bad'].includes(pin.status)}
            aria-describedby={`${idPrefix}-zip-hint`}
            className={field}
          />
          <p id={`${idPrefix}-zip-hint`} className="mt-1 min-h-[1rem] text-xs" aria-live="polite">{hint}</p>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-area`} className={label}>Area / locality *</label>
          {pin.status === 'unavailable' ? (
            <input id={`${idPrefix}-area`} name="area" value={value.area || ''} onChange={(e) => onChange({ area: e.target.value.slice(0, 80) })} placeholder="Area or locality" className={field} />
          ) : (
            <select id={`${idPrefix}-area`} name="area" required value={value.area || ''} disabled={pin.status !== 'ok'} onChange={(e) => onChange({ area: e.target.value })} className={field}>
              <option value="">{pin.status === 'ok' ? 'Select area' : 'Enter PIN code first'}</option>
              {pin.status === 'ok' && pin.areas.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          )}
        </div>
      </div>
    </div>
  );
};

export default AddressFields;
