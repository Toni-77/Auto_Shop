'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  adminArchiveCustomer,
  adminDeleteCustomerForever,
  adminGetCustomer,
  adminListCustomers,
  adminMoveCustomer,
  adminSaveCustomer,
  adminSaveCustomerNotes,
  adminSaveVehicles,
} from '@/actions/admin';
import {
  TAG_PRESETS,
  allPhones,
  carName,
  prettyPhone,
  type Customer,
  type CustomerDetail,
  type CustomerSummary,
  type PhoneConflict,
  type Vehicle,
} from '@/lib/admin-types';
import {
  Empty,
  ErrorNote,
  Loading,
  PhoneIcon,
  StatusBadge,
  TextIcon,
  durationLabel,
  firstName,
  fmtDateTime,
  fmtDay,
  fmtMoney,
  smsHref,
  telHref,
  timeAgo,
  useAdmin,
} from './shared';

type Sort = 'az' | 'recent';

function matches(c: CustomerSummary, q: string) {
  if (!q) return true;
  const qd = q.replace(/\D/g, '');
  const ql = q.toLowerCase();
  return (
    c.name.toLowerCase().includes(ql) ||
    (qd.length >= 3 && allPhones(c).some((p) => p.includes(qd))) ||
    c.email.toLowerCase().includes(ql) ||
    c.tags.some((t) => t.toLowerCase().includes(ql)) ||
    c.vehicles.some(
      (v) =>
        (v.plate ?? '').toLowerCase().replace(/\s/g, '').includes(ql.replace(/\s/g, '')) ||
        (ql.length >= 4 && (v.vin ?? '').toLowerCase().includes(ql)) ||
        carName(v).toLowerCase().includes(ql),
    )
  );
}

export default function CustomersScreen({
  openKey,
  setOpenKey,
  version,
}: {
  openKey: string | null;
  setOpenKey: (k: string | null) => void;
  version: number;
}) {
  const { call } = useAdmin();
  const [list, setList] = useState<CustomerSummary[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>(() => {
    try {
      return (localStorage.getItem('dna-customer-sort') as Sort) || 'az';
    } catch {
      return 'az';
    }
  });
  const [showArchived, setShowArchived] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setError('');
    const res = await call(adminListCustomers);
    if (res.ok) setList(res.data);
    else setError(res.error);
  }, [call]);

  useEffect(() => {
    if (!openKey) load();
  }, [load, openKey, version]);

  function changeSort(s: Sort) {
    setSort(s);
    try {
      localStorage.setItem('dna-customer-sort', s);
    } catch {
      /* not saved; fine */
    }
  }

  const archivedCount = list?.filter((c) => c.archived).length ?? 0;
  const shown = useMemo(() => {
    if (!list) return [];
    const q = search.trim();
    return list
      .filter((c) => c.archived === showArchived && matches(c, q))
      .sort((a, b) =>
        sort === 'az'
          ? (a.name || '~').localeCompare(b.name || '~', 'en', { sensitivity: 'base' })
          : b.lastActivity.localeCompare(a.lastActivity),
      );
  }, [list, search, sort, showArchived]);

  if (openKey) return <CustomerView id={openKey} onBack={() => setOpenKey(null)} version={version} />;

  // Letter headings for the A–Z list.
  let lastLetter = '';

  return (
    <section>
      <div className="a-head">
        <h1 className="a-h1">{showArchived ? 'Archived customers' : 'Customers'}</h1>
        <div className="a-row a-wrap">
          <input
            className="a-search"
            type="search"
            placeholder="Name, phone, plate, VIN or tag"
            aria-label="Search customers"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="button" className="a-btn a-btn-red" onClick={() => setAdding(true)}>+ Customer</button>
        </div>
      </div>

      <div className="a-calbar">
        <div className="a-seg" role="group" aria-label="Sort customers">
          <button type="button" className={sort === 'az' ? 'is-on' : ''} aria-pressed={sort === 'az'} onClick={() => changeSort('az')}>A–Z</button>
          <button type="button" className={sort === 'recent' ? 'is-on' : ''} aria-pressed={sort === 'recent'} onClick={() => changeSort('recent')}>Most recent</button>
        </div>
        {(archivedCount > 0 || showArchived) && (
          <button type="button" className="a-link" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? '← Back to customers' : `Archived (${archivedCount})`}
          </button>
        )}
      </div>

      {error && <ErrorNote text={error} onRetry={load} />}
      {!list && !error && <Loading />}
      {list && shown.length === 0 && (
        <Empty>
          {search ? 'No customers match your search.' : showArchived ? 'No archived customers.' : 'No customers yet. Add one, or they’ll appear after their first request or appointment.'}
        </Empty>
      )}

      <ul className="a-list a-cards">
        {shown.map((c) => {
          const letter = (c.name[0] ?? '#').toUpperCase();
          const heading = sort === 'az' && letter !== lastLetter;
          lastLetter = letter;
          return (
            <li key={c.id} className={heading ? 'a-letter-start' : ''} data-letter={heading ? letter : undefined}>
              <button type="button" className="a-card a-qcard" onClick={() => setOpenKey(c.id)}>
                <div className="a-qcard-top">
                  <strong className="a-qcard-name">{c.name || 'No name'}</strong>
                  {c.tags.length > 0 && (
                    <span className="a-tags">{c.tags.slice(0, 3).map((t) => <span key={t} className="a-tag">{t}</span>)}</span>
                  )}
                </div>
                <span className="a-muted">{prettyPhone(c.phone)}{c.phone2 ? ` · ${prettyPhone(c.phone2)}` : ''}</span>
                <span>{c.vehicles.map((v) => `${carName(v)}${v.plate ? ` (${v.plate})` : ''}`).join(' · ') || '—'}</span>
                <div className="a-qcard-foot">
                  <span className="a-muted a-small">
                    {c.quoteCount} request{c.quoteCount === 1 ? '' : 's'} · {c.visitCount} visit{c.visitCount === 1 ? '' : 's'}
                  </span>
                  <span className="a-muted a-small">
                    {new Date(c.lastActivity) > new Date() ? `Next: ${fmtDay(c.lastActivity)}` : timeAgo(c.lastActivity)}
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      {adding && (
        <CustomerForm
          onClose={() => setAdding(false)}
          onSaved={(id) => {
            setAdding(false);
            setOpenKey(id);
          }}
          onOpenOther={(id) => {
            setAdding(false);
            setOpenKey(id);
          }}
        />
      )}
    </section>
  );
}

// ---------- add / edit form ----------

function CustomerForm({
  customer,
  onClose,
  onSaved,
  onOpenOther,
}: {
  customer?: Customer;
  onClose: () => void;
  onSaved: (id: string) => void;
  onOpenOther: (id: string) => void;
}) {
  const { call, toast } = useAdmin();
  const [name, setName] = useState(customer?.name ?? '');
  const [phone, setPhone] = useState(customer ? prettyPhone(customer.phone) : '');
  const [phone2, setPhone2] = useState(customer?.phone2 ? prettyPhone(customer.phone2) : '');
  const [email, setEmail] = useState(customer?.email ?? '');
  const [address, setAddress] = useState(customer?.address ?? '');
  const [tags, setTags] = useState<string[]>(customer?.tags ?? []);
  const [newTag, setNewTag] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<PhoneConflict | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const digitsOf = (v: string) => v.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  const mainChanged = customer && digitsOf(phone) !== customer.phone && digitsOf(phone).length === 10;

  const toggleTag = (t: string) => setTags((list) => (list.includes(t) ? list.filter((x) => x !== t) : [...list, t]));
  function addTag() {
    const t = newTag.trim().slice(0, 30);
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setNewTag('');
  }

  async function save() {
    setError('');
    setConflict(null);
    setBusy(true);
    const res = await call((t) =>
      adminSaveCustomer(t, { id: customer?.id, name, phone, phone2, email, address, tags }),
    );
    setBusy(false);
    if (res.ok) {
      toast(customer ? 'Customer saved' : 'Customer added');
      onSaved(res.data.id);
    } else if (res.conflict) {
      setConflict(res.conflict);
      setError(res.error);
    } else setError(res.error);
  }

  async function moveHere() {
    if (!customer || !conflict) return;
    setBusy(true);
    const res = await call((t) => adminMoveCustomer(t, conflict.customerId, customer.id));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    toast(`Moved ${conflict.name || 'the other card'}’s history here`);
    await save();
  }

  return (
    <div className="a-modal">
      <div className="a-modal-bg" onClick={onClose} aria-hidden="true" />
      <form className="a-modal-panel" role="dialog" aria-modal="true" aria-labelledby="cust-title" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="a-modal-head">
          <h2 id="cust-title">{customer ? 'Edit customer' : 'New customer'}</h2>
          <button type="button" className="a-icon-btn" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="a-modal-body">
          <label className="a-field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></label>
          <div className="a-grid2">
            <label className="a-field"><span>Main phone</span><input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required /></label>
            <label className="a-field"><span>Second phone (optional)</span><input type="tel" inputMode="tel" value={phone2} onChange={(e) => setPhone2(e.target.value)} /></label>
          </div>
          {mainChanged && (
            <p className="a-note">
              {prettyPhone(customer!.phone)} will be kept under “Previous numbers”, so searching it and requests from it still find this customer.
            </p>
          )}
          <label className="a-field"><span>Email (optional)</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="a-field"><span>Address (optional)</span><input value={address} autoComplete="street-address" onChange={(e) => setAddress(e.target.value)} /></label>

          <div className="a-field">
            <span>Tags</span>
            <div className="a-row a-wrap">
              {[...new Set([...TAG_PRESETS, ...tags])].map((t) => (
                <button key={t} type="button" className={`a-tagbtn ${tags.includes(t) ? 'is-on' : ''}`} aria-pressed={tags.includes(t)} onClick={() => toggleTag(t)}>
                  {t}
                </button>
              ))}
            </div>
            <div className="a-row" style={{ marginTop: 8 }}>
              <input className="a-input" placeholder="Other tag" maxLength={30} value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())} aria-label="New tag" />
              <button type="button" className="a-btn a-btn-sm" onClick={addTag} disabled={!newTag.trim()}>Add</button>
            </div>
          </div>

          {error && (
            <div className="a-alert" role="alert">
              <span>
                {error}
                {conflict && ` (${conflict.quotes} request${conflict.quotes === 1 ? '' : 's'}, ${conflict.visits} visit${conflict.visits === 1 ? '' : 's'})`}
              </span>
              {conflict && (
                <div className="a-row a-wrap">
                  {customer ? (
                    <button type="button" className="a-btn a-btn-sm a-btn-red" disabled={busy} onClick={moveHere}>
                      Move it to this card
                    </button>
                  ) : null}
                  <button type="button" className="a-btn a-btn-sm" onClick={() => onOpenOther(conflict.customerId)}>
                    Open {conflict.name ? `${firstName(conflict.name)}’s` : 'that'} card
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="a-modal-foot">
            <button type="button" className="a-btn" onClick={onClose}>Cancel</button>
            <button className="a-btn a-btn-red" disabled={busy}>{busy ? 'Saving…' : customer ? 'Save changes' : 'Add customer'}</button>
          </div>
        </div>
      </form>
    </div>
  );
}

// ---------- vehicles ----------

const EMPTY_CAR: Vehicle = { year: '', make: '', model: '', mileage: '', plate: '', vin: '' };

function Vehicles({ customer, onChange }: { customer: Customer; onChange: (v: Vehicle[]) => void }) {
  const { call, toast } = useAdmin();
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [car, setCar] = useState<Vehicle>(EMPTY_CAR);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k: keyof Vehicle, v: string) => setCar((c) => ({ ...c, [k]: v }));

  async function save(list: Vehicle[], done: string) {
    setBusy(true);
    setError('');
    const res = await call((t) => adminSaveVehicles(t, customer.id, list));
    setBusy(false);
    if (res.ok) {
      onChange(res.data);
      setEditing(null);
      toast(done);
    } else setError(res.error);
  }

  function submit() {
    const list = editing === 'new' ? [...customer.vehicles, car] : customer.vehicles.map((v, i) => (i === editing ? car : v));
    save(list, editing === 'new' ? 'Car added' : 'Car saved');
  }

  function remove(i: number) {
    const v = customer.vehicles[i];
    if (!window.confirm(`Remove the ${carName(v) || 'car'} from ${customer.name}’s card? Past requests and visits keep their car details.`)) return;
    save(customer.vehicles.filter((_, j) => j !== i), 'Car removed');
  }

  return (
    <div className="a-card a-pad">
      <div className="a-card-head">
        <h2 className="a-h2">Vehicles</h2>
        {editing === null && (
          <button type="button" className="a-link" onClick={() => { setCar(EMPTY_CAR); setEditing('new'); }}>+ Add car</button>
        )}
      </div>
      {customer.vehicles.length === 0 && editing === null && <p className="a-muted">None recorded.</p>}
      <ul className="a-list">
        {customer.vehicles.map((v, i) =>
          editing === i ? null : (
            <li key={v.id ?? i} className="a-item">
              <div className="a-item-main">
                <strong>{carName(v) || '—'}</strong>
                <div className="a-muted a-small">
                  {[v.plate && `Plate ${v.plate}`, v.vin && `VIN ${v.vin}`, v.mileage && `${v.mileage} mi`].filter(Boolean).join(' · ') || 'No plate or VIN yet'}
                </div>
              </div>
              {editing === null && (
                <div className="a-row">
                  <button type="button" className="a-btn a-btn-sm" onClick={() => { setCar({ ...EMPTY_CAR, ...v }); setEditing(i); }}>Edit</button>
                  <button type="button" className="a-btn a-btn-sm a-btn-quiet" onClick={() => remove(i)} aria-label={`Remove ${carName(v)}`}>Remove</button>
                </div>
              )}
            </li>
          ),
        )}
      </ul>
      {editing !== null && (
        <form className="a-inline-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="a-grid3">
            <label className="a-field"><span>Year</span><input inputMode="numeric" maxLength={4} value={car.year} onChange={(e) => set('year', e.target.value.replace(/\D/g, ''))} /></label>
            <label className="a-field"><span>Make</span><input value={car.make} onChange={(e) => set('make', e.target.value)} autoFocus /></label>
            <label className="a-field"><span>Model</span><input value={car.model} onChange={(e) => set('model', e.target.value)} /></label>
          </div>
          <div className="a-grid3">
            <label className="a-field"><span>Plate</span><input value={car.plate ?? ''} maxLength={12} onChange={(e) => set('plate', e.target.value.toUpperCase())} /></label>
            <label className="a-field"><span>Mileage</span><input inputMode="numeric" value={car.mileage ?? ''} onChange={(e) => set('mileage', e.target.value.replace(/[^\d,]/g, ''))} /></label>
            <label className="a-field"><span>VIN</span><input value={car.vin ?? ''} maxLength={17} onChange={(e) => set('vin', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></label>
          </div>
          {error && <p className="a-alert" role="alert">{error}</p>}
          <div className="a-row">
            <button className="a-btn a-btn-sm a-btn-red" disabled={busy}>{editing === 'new' ? 'Add car' : 'Save car'}</button>
            <button type="button" className="a-btn a-btn-sm" onClick={() => { setEditing(null); setError(''); }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

// ---------- customer card ----------

function CustomerView({ id, onBack, version }: { id: string; onBack: () => void; version: number }) {
  const { call, toast, openQuote, schedule, openCustomer } = useAdmin();
  const [c, setC] = useState<CustomerDetail | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const load = useCallback(async () => {
    setError('');
    const res = await call((t) => adminGetCustomer(t, id));
    if (res.ok) {
      setC(res.data);
      setNotes(res.data.notes);
    } else setError(res.error);
  }, [call, id]);

  useEffect(() => {
    load();
  }, [load, version]);

  async function saveNotes() {
    setBusy(true);
    const res = await call((t) => adminSaveCustomerNotes(t, id, notes));
    setBusy(false);
    if (res.ok) {
      toast('Notes saved');
      setC((x) => (x ? { ...x, notes } : x));
    } else toast(res.error, 'error');
  }

  async function archive(on: boolean) {
    const res = await call((t) => adminArchiveCustomer(t, id, on));
    if (res.ok) {
      toast(on ? `${c?.name || 'Customer'} archived` : `${c?.name || 'Customer'} restored`);
      if (on) onBack();
      else load();
    } else toast(res.error, 'error');
  }

  async function deleteForever() {
    setBusy(true);
    const res = await call((t) => adminDeleteCustomerForever(t, id));
    setBusy(false);
    if (res.ok) {
      toast(`Deleted ${c?.name || 'customer'} and ${res.data.quotes} request(s), ${res.data.appointments} appointment(s)`);
      onBack();
    } else toast(res.error, 'error');
  }

  if (error) return (<section><button type="button" className="a-link" onClick={onBack}>← All customers</button><ErrorNote text={error} onRetry={load} /></section>);
  if (!c) return <Loading />;

  const upcoming = c.appointments.filter((a) => a.status === 'scheduled' && new Date(a.start) >= new Date(new Date().toDateString()));

  return (
    <section>
      <button type="button" className="a-link" onClick={onBack}>← All customers</button>
      {c.archived && (
        <div className="a-alert a-alert-warn">
          <span>This customer is archived and hidden from the list.</span>
          <button type="button" className="a-btn a-btn-sm" onClick={() => archive(false)}>Restore</button>
        </div>
      )}
      <div className="a-head">
        <div>
          <h1 className="a-h1">{c.name || 'Customer'}</h1>
          <p className="a-big">{prettyPhone(c.phone)}{c.email ? ` · ${c.email}` : ''}</p>
          {c.tags.length > 0 && <div className="a-tags" style={{ marginTop: 6 }}>{c.tags.map((t) => <span key={t} className="a-tag">{t}</span>)}</div>}
        </div>
        <div className="a-row a-wrap">
          <a className="a-btn a-btn-red" href={smsHref(c.phone, `Hi ${firstName(c.name)}, this is DNA Motor Works. `)}><TextIcon /> Text</a>
          <a className="a-btn" href={telHref(c.phone)}><PhoneIcon /> Call</a>
          <button type="button" className="a-btn" onClick={() => schedule({ customerId: c.id, name: c.name, phone: c.phone, vehicle: c.vehicles[0] })}>+ Appointment</button>
          <button type="button" className="a-btn" onClick={() => setEditing(true)}>Edit</button>
        </div>
      </div>

      <div className="a-two">
        <div className="a-stack">
          <div className="a-card a-pad">
            <h2 className="a-h2">Contact</h2>
            <dl className="a-dl">
              <dt>Main phone</dt><dd><a href={telHref(c.phone)}>{prettyPhone(c.phone)}</a></dd>
              {c.phone2 && (<><dt>Second phone</dt><dd><a href={telHref(c.phone2)}>{prettyPhone(c.phone2)}</a></dd></>)}
              {c.previousPhones.length > 0 && (<><dt>Previous numbers</dt><dd className="a-muted">{c.previousPhones.map(prettyPhone).join(', ')}</dd></>)}
              <dt>Email</dt><dd>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : '—'}</dd>
              <dt>Address</dt><dd>{c.address || '—'}</dd>
            </dl>
          </div>
          <Vehicles customer={c} onChange={(v) => setC((x) => (x ? { ...x, vehicles: v } : x))} />
          <div className="a-card a-pad">
            <h2 className="a-h2">Private notes</h2>
            <textarea className="a-textarea" rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. prefers synthetic oil, pays cash, second car is his wife’s CR-V" />
            <button type="button" className="a-btn a-btn-sm" disabled={busy || notes === c.notes} onClick={saveNotes}>Save notes</button>
          </div>
        </div>

        <div className="a-stack">
          {upcoming.length > 0 && (
            <div className="a-card a-pad">
              <h2 className="a-h2">Coming up</h2>
              <ul className="a-plain">
                {upcoming.map((a) => (
                  <li key={a.id}><strong>{fmtDateTime(a.start)}</strong> · {carName(a.vehicle)}{a.service ? ` · ${a.service}` : ''}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="a-card a-pad">
            <h2 className="a-h2">Requests</h2>
            {c.quotes.length === 0 ? (
              <p className="a-muted">No website requests.</p>
            ) : (
              <ul className="a-list">
                {c.quotes.map((q) => (
                  <li key={q.id}>
                    <button type="button" className="a-item a-item-btn" onClick={() => openQuote(q.id)}>
                      <div className="a-item-main">
                        <strong>{carName(q.vehicle)}</strong>
                        <div className="a-muted">{q.what}</div>
                      </div>
                      <div className="a-item-side">
                        <StatusBadge status={q.status} />
                        <span className="a-muted a-small">{fmtDay(q.createdAt)}{q.price != null ? ` · ${fmtMoney(q.price)}` : ''}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="a-card a-pad">
            <h2 className="a-h2">Visits</h2>
            {c.appointments.length === 0 ? (
              <p className="a-muted">No appointments yet.</p>
            ) : (
              <ul className="a-plain">
                {c.appointments.map((a) => (
                  <li key={a.id} className={a.status === 'cancelled' ? 'a-strike' : ''}>
                    <strong>{fmtDateTime(a.start)}</strong> · {carName(a.vehicle)}{a.service ? ` · ${a.service}` : ''} · {durationLabel(a.durationMin)}
                    {a.status !== 'scheduled' && <span className="a-muted"> ({a.status === 'done' ? 'done' : 'cancelled'})</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="a-card a-pad a-danger">
            <h2 className="a-h2">Archive or delete</h2>
            {!c.archived ? (
              <>
                <p className="a-muted">Archiving hides {firstName(c.name)} from the list but keeps everything. If they send a new request, they come back automatically.</p>
                <button type="button" className="a-btn a-btn-sm" onClick={() => archive(true)}>Archive customer</button>
              </>
            ) : (
              <button type="button" className="a-btn a-btn-sm" onClick={() => archive(false)}>Restore customer</button>
            )}
            {!askDelete ? (
              <p style={{ marginTop: 14 }}>
                <button type="button" className="a-link a-link-danger" onClick={() => setAskDelete(true)}>Delete forever…</button>
              </p>
            ) : (
              <div className="a-inline-form a-delete">
                <p>
                  This permanently deletes {c.name || 'this customer'}, their {c.quoteCount} request{c.quoteCount === 1 ? '' : 's'} (with photos),{' '}
                  {c.appointments.length} appointment{c.appointments.length === 1 ? '' : 's'} and notes. It can’t be undone. Use it for privacy requests.
                </p>
                <label className="a-field">
                  <span>Type DELETE to confirm</span>
                  <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoCapitalize="characters" />
                </label>
                <div className="a-row">
                  <button type="button" className="a-btn a-btn-sm a-btn-red" disabled={busy || confirmText.trim().toUpperCase() !== 'DELETE'} onClick={deleteForever}>
                    Delete forever
                  </button>
                  <button type="button" className="a-btn a-btn-sm" onClick={() => { setAskDelete(false); setConfirmText(''); }}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {editing && (
        <CustomerForm
          customer={c}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            load();
          }}
          onOpenOther={(other) => {
            setEditing(false);
            openCustomer(other);
          }}
        />
      )}
    </section>
  );
}
