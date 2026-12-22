'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminGetQuote, adminUpdateQuote } from '@/actions/admin';
import {
  LOST_REASONS,
  NEXT_STATUS,
  QUOTE_STATUSES,
  STATUS_LABELS,
  carName,
  prettyPhone,
  type QuoteDetail,
  type QuoteStatus,
} from '@/lib/admin-types';
import {
  ErrorNote,
  Loading,
  PhoneIcon,
  StatusBadge,
  TextIcon,
  fmtDateTime,
  fmtMoney,
  quoteText,
  smsHref,
  telHref,
  timeAgo,
  useAdmin,
} from './shared';

export default function QuoteDetailView({ id, onBack, version }: { id: string; onBack: () => void; version: number }) {
  const { call, toast, schedule, openCustomer, refreshBadge } = useAdmin();
  const [q, setQ] = useState<QuoteDetail | null>(null);
  const [error, setError] = useState('');
  const [price, setPrice] = useState('');
  const [priceNote, setPriceNote] = useState('');
  const [notes, setNotes] = useState('');
  const [lostReason, setLostReason] = useState<string>(LOST_REASONS[0]);
  const [askLost, setAskLost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bigPhoto, setBigPhoto] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError('');
    const res = await call((t) => adminGetQuote(t, id));
    if (res.ok) {
      setQ(res.data);
      setPrice(res.data.price != null ? String(res.data.price) : '');
      setPriceNote(res.data.priceNote);
      setNotes(res.data.notes);
      if (res.data.lostReason) setLostReason(res.data.lostReason);
    } else setError(res.error);
  }, [call, id]);

  useEffect(() => {
    load();
  }, [load, version]);

  async function update(patch: Parameters<typeof adminUpdateQuote>[2], done: string) {
    setBusy(true);
    const res = await call((t) => adminUpdateQuote(t, id, patch));
    setBusy(false);
    if (res.ok) {
      toast(done);
      setAskLost(false);
      refreshBadge();
      load();
    } else toast(res.error, 'error');
  }

  const parsedPrice = price.trim() === '' ? null : Number(price.replace(/[$,]/g, ''));

  function setStatus(status: QuoteStatus) {
    if (status === 'lost') return setAskLost(true);
    update({ status }, `Marked as ${STATUS_LABELS[status].toLowerCase()}`);
  }

  function savePrice(alsoQuoted: boolean) {
    if (parsedPrice !== null && !Number.isFinite(parsedPrice)) return toast('Please enter a number for the price.', 'error');
    update(
      { price: parsedPrice, priceNote, ...(alsoQuoted && q && ['new', 'contacted'].includes(q.status) ? { status: 'quoted' as const } : {}) },
      'Price saved',
    );
  }

  if (error) return (<section><button type="button" className="a-link" onClick={onBack}>← All quotes</button><ErrorNote text={error} onRetry={load} /></section>);
  if (!q) return <Loading />;

  const next = NEXT_STATUS[q.status];
  const textBody = quoteText({ name: q.name, vehicle: q.vehicle, what: q.what, price: parsedPrice ?? q.price, priceNote });

  return (
    <section>
      <button type="button" className="a-link" onClick={onBack}>← All quotes</button>

      <div className="a-head">
        <div>
          <div className="a-row"><StatusBadge status={q.status} /><span className="a-muted a-small">Received {timeAgo(q.createdAt)}</span></div>
          <h1 className="a-h1">{q.name}</h1>
          <p className="a-big">{carName(q.vehicle)}{q.vehicle.mileage ? ` · ${q.vehicle.mileage} mi` : ''}</p>
        </div>
        <div className="a-row a-wrap">
          <a className="a-btn a-btn-red" href={smsHref(q.phone, textBody)}><TextIcon /> Text</a>
          <a className="a-btn" href={telHref(q.phone)}><PhoneIcon /> Call</a>
          {q.email && <a className="a-btn" href={`mailto:${q.email}`}>Email</a>}
        </div>
      </div>

      <div className="a-two">
        <div className="a-stack">
          <div className="a-card a-pad">
            <h2 className="a-h2">{q.kind === 'known' ? 'What they need' : 'What’s wrong'}</h2>
            <dl className="a-dl">
              <dt>{q.kind === 'known' ? 'Services' : 'Symptoms'}</dt><dd>{q.what}</dd>
              {q.when.length > 0 && (<><dt>Happens when</dt><dd>{q.when.join(', ')}</dd></>)}
              {q.description && (<><dt>Details</dt><dd className="a-pre">{q.description}</dd></>)}
              <dt>Safe to drive</dt><dd>{q.drivable || '—'}</dd>
              <dt>Needed</dt><dd>{q.timeline || '—'}</dd>
              <dt>Phone</dt><dd>{prettyPhone(q.phone)}</dd>
              {q.email && (<><dt>Email</dt><dd>{q.email}</dd></>)}
              <dt>Prefers</dt><dd>{q.preferred}{q.preferred === 'Text' ? (q.textConsent ? ' (agreed to texts)' : '') : ''}</dd>
            </dl>
            {q.customerId && (
              <button type="button" className="a-link" onClick={() => openCustomer(q.customerId!)}>Customer card →</button>
            )}
          </div>

          <div className="a-card a-pad">
            <h2 className="a-h2">Photos</h2>
            {q.photos.length > 0 ? (
              <div className="a-photos">
                {q.photos.map((src, i) => (
                  <button key={i} type="button" className="a-photo" onClick={() => setBigPhoto(src)} aria-label={`Open photo ${i + 1}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`Customer photo ${i + 1}`} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="a-muted">{q.photosDeleted ? 'Photos were removed 90 days after the job.' : 'No photos.'}</p>
            )}
          </div>

        </div>

        <div className="a-stack">
          <div className="a-card a-pad">
            <h2 className="a-h2">Status</h2>
            <div className="a-steps" role="group" aria-label="Change status">
              {QUOTE_STATUSES.map((s) => (
                <button key={s} type="button" disabled={busy} className={`a-step a-st-${s} ${q.status === s ? 'is-on' : ''}`} aria-pressed={q.status === s} onClick={() => s !== q.status && setStatus(s)}>
                  {STATUS_LABELS[s]}
                </button>
              ))}
            </div>
            {askLost && (
              <div className="a-inline-form">
                <label className="a-field">
                  <span>Why was it lost?</span>
                  <select value={lostReason} onChange={(e) => setLostReason(e.target.value)}>
                    {LOST_REASONS.map((r) => <option key={r}>{r}</option>)}
                  </select>
                </label>
                <div className="a-row">
                  <button type="button" className="a-btn a-btn-red a-btn-sm" disabled={busy} onClick={() => update({ status: 'lost', lostReason }, 'Marked as lost')}>Mark lost</button>
                  <button type="button" className="a-btn a-btn-sm" onClick={() => setAskLost(false)}>Cancel</button>
                </div>
              </div>
            )}
            {q.status === 'lost' && q.lostReason && <p className="a-muted">Reason: {q.lostReason}</p>}
            {next && !askLost && (
              <button type="button" className="a-btn a-btn-wide" disabled={busy} onClick={() => setStatus(next)}>
                Next: mark as {STATUS_LABELS[next]}
              </button>
            )}
          </div>

          <div className="a-card a-pad">
            <h2 className="a-h2">Price</h2>
            <div className="a-grid2">
              <label className="a-field">
                <span>Total ($)</span>
                <input inputMode="decimal" placeholder="e.g. 420" value={price} onChange={(e) => setPrice(e.target.value)} />
              </label>
              <label className="a-field">
                <span>Short note</span>
                <input placeholder="e.g. front pads & rotors, OEM" maxLength={300} value={priceNote} onChange={(e) => setPriceNote(e.target.value)} />
              </label>
            </div>
            <div className="a-row a-wrap">
              <button type="button" className="a-btn a-btn-sm" disabled={busy} onClick={() => savePrice(true)}>
                Save price{['new', 'contacted'].includes(q.status) ? ' & mark Quoted' : ''}
              </button>
              {parsedPrice != null && Number.isFinite(parsedPrice) && (
                <a className="a-btn a-btn-sm a-btn-red" href={smsHref(q.phone, textBody)}><TextIcon /> Text {fmtMoney(parsedPrice)} quote</a>
              )}
            </div>
          </div>

          <div className="a-card a-pad">
            <h2 className="a-h2">Appointment</h2>
            {q.appointmentId ? (
              <p className="a-muted">Scheduled. You’ll find it in the Calendar.</p>
            ) : (
              <p className="a-muted">Not scheduled yet.</p>
            )}
            <button
              type="button"
              className="a-btn a-btn-red a-btn-sm"
              onClick={() =>
                schedule({
                  quoteId: q.id,
                  customerId: q.customerId,
                  name: q.name,
                  phone: q.phone,
                  vehicle: q.vehicle,
                  service: q.what,
                  notes: q.priceNote ? `Quoted ${q.price != null ? fmtMoney(q.price) : ''} ${q.priceNote}`.trim() : '',
                })
              }
            >
              {q.appointmentId ? '+ Another appointment' : 'Schedule drop-off'}
            </button>
          </div>

          <div className="a-card a-pad">
            <h2 className="a-h2">Private notes</h2>
            <textarea className="a-textarea" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Only you can see these." />
            <button type="button" className="a-btn a-btn-sm" disabled={busy || notes === q.notes} onClick={() => update({ notes }, 'Notes saved')}>Save notes</button>
          </div>
          <div className="a-card a-pad">
            <h2 className="a-h2">History</h2>
            <ol className="a-history">
              {q.history.map((h, i) => (
                <li key={i}>
                  <StatusBadge status={(QUOTE_STATUSES as readonly string[]).includes(h.status) ? (h.status as QuoteStatus) : 'new'} />
                  <span>{fmtDateTime(h.at)}</span>
                  <span className="a-muted">{h.by === 'website' ? 'from the website' : `by ${h.by}`}{h.note ? ` · ${h.note}` : ''}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

      </div>

      {bigPhoto && (
        <div className="a-lightbox" role="dialog" aria-modal="true" aria-label="Photo" onClick={() => setBigPhoto(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={bigPhoto} alt="Customer photo, enlarged" />
          <button type="button" className="a-icon-btn" aria-label="Close photo">×</button>
        </div>
      )}
    </section>
  );
}
