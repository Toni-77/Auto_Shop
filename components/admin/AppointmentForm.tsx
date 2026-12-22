'use client';

// Add or edit an appointment. Opens as a panel over any screen.
// Start and end can be any time of day, and the job can run over several days.

import { useEffect, useMemo, useRef, useState } from 'react';
import { adminListCustomers, adminSaveAppointment } from '@/actions/admin';
import { allPhones, carName, prettyPhone, type CustomerSummary, type Vehicle } from '@/lib/admin-types';
import {
  confirmText,
  dayKey,
  durationLabel,
  fmtDayLong,
  fmtTime,
  fromDayKey,
  pad,
  smsHref,
  useAdmin,
  type AppointmentDraft,
} from './shared';

/** Every 15 minutes, all day. */
const TIMES = Array.from({ length: 96 }, (_, i) => `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}`);
const timeLabel = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
};
const toClock = (d: Date) => `${pad(d.getHours())}:${pad(Math.floor(d.getMinutes() / 15) * 15)}`;
const at = (day: string, clock: string) => {
  const d = fromDayKey(day);
  const [h, m] = clock.split(':').map(Number);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
};

function nextHalfHour(): Date {
  const d = new Date();
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  return d;
}

export default function AppointmentForm({
  draft,
  onClose,
  onSaved,
}: {
  draft: AppointmentDraft;
  onClose: () => void;
  onSaved: (startIso: string) => void;
}) {
  const { call, toast } = useAdmin();
  const startDate = draft.start ? new Date(draft.start) : nextHalfHour();
  const endDate = draft.end
    ? new Date(draft.end)
    : new Date(startDate.getTime() + (draft.durationMin ?? 60) * 60000);

  const [startDay, setStartDay] = useState(dayKey(startDate));
  const [startClock, setStartClock] = useState(toClock(startDate));
  const [endDay, setEndDay] = useState(dayKey(endDate));
  const [endClock, setEndClock] = useState(toClock(endDate));
  const [customerId, setCustomerId] = useState<string | null>(draft.customerId ?? null);
  const [name, setName] = useState(draft.name ?? '');
  const [phone, setPhone] = useState(draft.phone ?? '');
  const [year, setYear] = useState(draft.vehicle?.year ?? '');
  const [make, setMake] = useState(draft.vehicle?.make ?? '');
  const [model, setModel] = useState(draft.vehicle?.model ?? '');
  const [service, setService] = useState(draft.service ?? '');
  const [notes, setNotes] = useState(draft.notes ?? '');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [customers, setCustomers] = useState<CustomerSummary[] | null>(null);
  const [find, setFind] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>('h2')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  // Customers for the "Find customer" box.
  useEffect(() => {
    call(adminListCustomers).then((r) => r.ok && setCustomers(r.data.filter((c) => !c.archived)));
  }, [call]);

  const linked = customers?.find((c) => c.id === customerId) ?? null;
  const matches = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (!customers || q.length < 2) return [];
    const qd = q.replace(/\D/g, '');
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (qd.length >= 3 && allPhones(c).some((p) => p.includes(qd))) ||
          c.vehicles.some((v) => (v.plate ?? '').toLowerCase().includes(q)),
      )
      .slice(0, 6);
  }, [customers, find]);

  function pickCustomer(c: CustomerSummary) {
    setCustomerId(c.id);
    setName(c.name);
    setPhone(c.phone);
    if (c.vehicles.length === 1 || (!make && !model && c.vehicles[0])) pickVehicle(c.vehicles[0]);
    setFind('');
  }

  function pickVehicle(v: Vehicle) {
    setYear(v.year);
    setMake(v.make);
    setModel(v.model);
  }

  const start = at(startDay, startClock);
  const end = at(endDay, endClock);
  const minutes = Math.round((end.getTime() - start.getTime()) / 60000);

  async function save(force = false) {
    setError('');
    if (minutes < 15) return setError('The end must be at least 15 minutes after the start.');
    setBusy(true);
    const res = await call((t) =>
      adminSaveAppointment(
        t,
        {
          id: draft.id,
          quoteId: draft.quoteId ?? null,
          customerId,
          start: start.toISOString(),
          durationMin: minutes,
          name,
          phone,
          vehicle: { year, make, model },
          service,
          notes,
          force,
        },
        startDay,
      ),
    );
    setBusy(false);
    if (res.ok) {
      setWarning('');
      setSaved(start.toISOString());
      toast(draft.id ? 'Appointment updated' : 'Appointment added');
    } else if (res.warning) setWarning(res.error);
    else setError(res.error);
  }

  const phoneDigits = phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  const close = () => (saved ? onSaved(saved) : onClose());

  return (
    <div className="a-modal">
      <div className="a-modal-bg" onClick={close} aria-hidden="true" />
      <div className="a-modal-panel" role="dialog" aria-modal="true" aria-labelledby="appt-title" ref={panelRef}>
        <div className="a-modal-head">
          <h2 id="appt-title" tabIndex={-1}>{saved ? 'Appointment saved' : draft.id ? 'Edit appointment' : 'New appointment'}</h2>
          <button type="button" className="a-icon-btn" aria-label="Close" onClick={close}>×</button>
        </div>

        {saved ? (
          <div className="a-modal-body">
            <p className="a-big">{name} · {fmtDayLong(saved)} at {fmtTime(saved)}</p>
            <p className="a-muted">{carName({ year, make, model })}{service ? ` · ${service}` : ''} · {durationLabel(minutes)}</p>
            <a className="a-btn a-btn-red a-btn-wide" href={smsHref(phoneDigits, confirmText({ name, start: saved, vehicle: { year, make, model }, service }))}>
              Text confirmation to {name.split(' ')[0] || 'customer'}
            </a>
            <button type="button" className="a-btn a-btn-wide" onClick={() => onSaved(saved)}>Done</button>
          </div>
        ) : (
          <form className="a-modal-body" onSubmit={(e) => { e.preventDefault(); save(false); }}>
            <div className="a-when">
              <div className="a-grid2">
                <label className="a-field"><span>Start day</span>
                  <input type="date" value={startDay} required onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    // Keep the same length when the start day moves.
                    const shift = fromDayKey(v).getTime() - fromDayKey(startDay).getTime();
                    setStartDay(v);
                    setEndDay(dayKey(new Date(fromDayKey(endDay).getTime() + shift)));
                  }} />
                </label>
                <label className="a-field"><span>Start time</span>
                  <select value={startClock} onChange={(e) => setStartClock(e.target.value)}>
                    {TIMES.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
                  </select>
                </label>
                <label className="a-field"><span>End day</span>
                  <input type="date" value={endDay} min={startDay} required onChange={(e) => e.target.value && setEndDay(e.target.value)} />
                </label>
                <label className="a-field"><span>End time</span>
                  <select value={endClock} onChange={(e) => setEndClock(e.target.value)}>
                    {TIMES.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
                  </select>
                </label>
              </div>
              <p className={minutes >= 15 ? 'a-muted a-small' : 'a-alert'}>
                {minutes >= 15 ? `Length: ${durationLabel(minutes)}` : 'The end is before the start.'}
              </p>
            </div>

            <div className="a-field">
              <span>Customer</span>
              {linked ? (
                <div className="a-linked">
                  <div>
                    <strong>{linked.name}</strong> · {prettyPhone(linked.phone)}
                    {linked.tags.length > 0 && <span className="a-muted"> · {linked.tags.join(', ')}</span>}
                  </div>
                  <button type="button" className="a-link" onClick={() => setCustomerId(null)}>Change</button>
                </div>
              ) : (
                <>
                  <input type="search" placeholder="Find by name, phone or plate — or type a new customer below" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find customer" />
                  {matches.length > 0 && (
                    <ul className="a-suggest">
                      {matches.map((c) => (
                        <li key={c.id}>
                          <button type="button" onClick={() => pickCustomer(c)}>
                            <strong>{c.name}</strong> · {prettyPhone(c.phone)}
                            <span className="a-muted"> {c.vehicles.map(carName).join(' · ')}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>

            {!linked && (
              <div className="a-grid2">
                <label className="a-field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} required /></label>
                <label className="a-field"><span>Phone</span><input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required /></label>
              </div>
            )}

            {linked && linked.vehicles.length > 1 && (
              <div className="a-field">
                <span>Which car?</span>
                <div className="a-row a-wrap">
                  {linked.vehicles.map((v) => {
                    const on = v.make === make && v.model === model && v.year === year;
                    return (
                      <button key={v.id ?? carName(v)} type="button" className={`a-btn a-btn-sm ${on ? 'a-btn-red' : ''}`} aria-pressed={on} onClick={() => pickVehicle(v)}>
                        {carName(v)}{v.plate ? ` · ${v.plate}` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="a-grid3">
              <label className="a-field"><span>Year</span><input inputMode="numeric" maxLength={4} value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} /></label>
              <label className="a-field"><span>Make</span><input value={make} onChange={(e) => setMake(e.target.value)} /></label>
              <label className="a-field"><span>Model</span><input value={model} onChange={(e) => setModel(e.target.value)} /></label>
            </div>
            <label className="a-field"><span>Service</span><input value={service} onChange={(e) => setService(e.target.value)} placeholder="e.g. Front brakes, oil change" /></label>
            <label className="a-field"><span>Notes</span><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>

            {warning && (
              <div className="a-alert a-alert-warn" role="alert">
                <span>{warning} Save anyway?</span>
                <div className="a-row">
                  <button type="button" className="a-btn a-btn-sm a-btn-red" disabled={busy} onClick={() => save(true)}>Save anyway</button>
                  <button type="button" className="a-btn a-btn-sm" onClick={() => setWarning('')}>Change day</button>
                </div>
              </div>
            )}
            {error && <p className="a-alert" role="alert">{error}</p>}

            <div className="a-modal-foot">
              <button type="button" className="a-btn" onClick={onClose}>Cancel</button>
              <button className="a-btn a-btn-red" disabled={busy}>{busy ? 'Saving…' : 'Save appointment'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
