'use server';

// Everything the admin page reads and changes. Every function checks the sign-in first.
//
// Firestore collections used:
//   quotes          requests from the website (see actions/quote.ts) plus admin fields:
//                   price, priceNote, lostReason, notes, appointmentId, completedAt
//   quote_photos    customer photos, deleted 90 days after the job is completed
//   appointments    calendar entries: start, durationMin, name, phone, vehicle, service,
//                   notes, quoteId, customerId, status (scheduled | done | cancelled)
//   blocked_days    days the shop is closed: id = YYYY-MM-DD, reason
//   customers       customer cards (see lib/customers.ts)
//   site/reviews    Google rating, count and reviews shown on the website

import { revalidatePath } from 'next/cache';
import { FieldValue, Timestamp, type DocumentData } from 'firebase-admin/firestore';
import { db } from '@/lib/firebase-admin';
import { AdminAuthError, requireAdmin } from '@/lib/admin-auth-server';
import {
  cleanVehicle,
  digits,
  findByPhone,
  findOrCreateCustomer,
  linkLegacyRecords,
  phonesOf,
  str,
  toCustomer,
} from '@/lib/customers';
import { STARTING_SETTINGS, reviewsRef } from '@/lib/reviews';
import {
  LOST_REASONS,
  MAX_REVIEWS,
  QUOTE_STATUSES,
  type Appointment,
  type AppointmentInput,
  type BlockedDay,
  type CustomerDetail,
  type CustomerInput,
  type CustomerSummary,
  type PhoneConflict,
  type HistoryEntry,
  type Overview,
  type QuoteDetail,
  type ReviewSettings,
  type ReviewSettingsView,
  type SavedReview,
  type QuoteSummary,
  type QuoteUpdate,
  type Result,
  type Vehicle,
  prettyPhone,
} from '@/lib/admin-types';

const PHOTO_KEEP_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- helpers ----------

async function run<T>(token: string, fn: (email: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const email = await requireAdmin(token);
    return await fn(email);
  } catch (error) {
    if (error instanceof AdminAuthError) return { ok: false, error: error.message, signedOut: true };
    console.error('[Admin]', error);
    return { ok: false, error: 'Something went wrong. Please try again.' };
  }
}

const iso = (v: unknown): string =>
  v instanceof Timestamp ? v.toDate().toISOString() : typeof v === 'string' ? v : new Date(0).toISOString();

function vehicleOf(v: unknown): Vehicle {
  const o = (v ?? {}) as Record<string, unknown>;
  return {
    year: str(o.year, 4),
    make: str(o.make, 40),
    model: str(o.model, 60),
    mileage: str(o.mileage, 12),
    ...(o.plate ? { plate: str(o.plate, 12) } : {}),
    ...(o.vin ? { vin: str(o.vin, 17) } : {}),
  };
}

function toSummary(id: string, d: DocumentData): QuoteSummary {
  const list: string[] = d.kind === 'known' ? d.services ?? [] : d.symptoms ?? [];
  return {
    id,
    createdAt: iso(d.createdAt),
    status: (QUOTE_STATUSES as readonly string[]).includes(d.status) ? d.status : 'new',
    kind: d.kind === 'problem' ? 'problem' : 'known',
    name: d.contact?.name ?? '',
    phone: d.contact?.phone ?? '',
    vehicle: vehicleOf(d.vehicle),
    what: list.join(', ') || (d.kind === 'problem' ? 'Something’s wrong' : 'Service'),
    price: typeof d.price === 'number' ? d.price : null,
    photoCount: Array.isArray(d.photos) ? d.photos.length : 0,
    appointmentId: d.appointmentId ?? null,
    customerId: d.customerId ?? null,
  };
}

function toAppointment(id: string, d: DocumentData): Appointment {
  return {
    id,
    start: iso(d.start),
    durationMin: typeof d.durationMin === 'number' ? d.durationMin : 60,
    name: d.name ?? '',
    phone: d.phone ?? '',
    vehicle: vehicleOf(d.vehicle),
    service: d.service ?? '',
    notes: d.notes ?? '',
    quoteId: d.quoteId ?? null,
    customerId: d.customerId ?? null,
    status: d.status === 'done' || d.status === 'cancelled' ? d.status : 'scheduled',
  };
}

const historyEntry = (status: string, by: string, note?: string) => ({
  status,
  at: Timestamp.now(),
  by,
  ...(note ? { note } : {}),
});

/** Deletes photos of jobs completed more than 90 days ago. Runs a few at a time. */
async function cleanupOldPhotos() {
  const cutoff = Timestamp.fromMillis(Date.now() - PHOTO_KEEP_DAYS * DAY_MS);
  const snap = await db().collection('quotes').where('completedAt', '<=', cutoff).limit(25).get();
  for (const doc of snap.docs) {
    const photos: string[] = doc.get('photos') ?? [];
    if (!photos.length) continue;
    const batch = db().batch();
    photos.forEach((p) => batch.delete(db().collection('quote_photos').doc(p)));
    batch.update(doc.ref, { photos: [], photosDeletedAt: Timestamp.now() });
    await batch.commit();
  }
}

// ---------- overview ----------

/** dayStart/dayEnd and monthStart come from the browser so "today" matches the shop's time zone. */
export async function adminOverview(
  token: string,
  range: { dayStart: string; dayEnd: string; monthStart: string },
): Promise<Result<Overview>> {
  return run(token, async () => {
    cleanupOldPhotos().catch((e) => console.error('[Admin] Photo cleanup failed:', e));
    linkLegacyRecords().catch((e) => console.error('[Admin] Linking customers failed:', e));
    const [quotes, today] = await Promise.all([
      db().collection('quotes').orderBy('createdAt', 'desc').limit(300).get(),
      db()
        .collection('appointments')
        .where('start', '>=', Timestamp.fromDate(new Date(range.dayStart)))
        .where('start', '<', Timestamp.fromDate(new Date(range.dayEnd)))
        .get(),
    ]);
    const all = quotes.docs.map((d) => ({ s: toSummary(d.id, d.data()), raw: d.data() }));
    const monthStart = new Date(range.monthStart).getTime();
    const wonThisMonth = all.filter(({ s, raw }) => {
      if (s.status !== 'won' && s.status !== 'completed') return false;
      const wonAt = (raw.history as { status: string; at: Timestamp }[] | undefined)?.find((h) => h.status === 'won')?.at;
      return (wonAt ? wonAt.toMillis() : new Date(s.createdAt).getTime()) >= monthStart;
    });
    return {
      ok: true,
      data: {
        newCount: all.filter(({ s }) => s.status === 'new').length,
        openCount: all.filter(({ s }) => ['new', 'contacted', 'quoted'].includes(s.status)).length,
        wonThisMonth: wonThisMonth.length,
        wonThisMonthTotal: wonThisMonth.reduce((sum, { s }) => sum + (s.price ?? 0), 0),
        today: today.docs
          .map((d) => toAppointment(d.id, d.data()))
          .filter((a) => a.status !== 'cancelled')
          .sort((a, b) => a.start.localeCompare(b.start)),
        recentNew: all.filter(({ s }) => s.status === 'new').slice(0, 5).map(({ s }) => s),
      },
    };
  });
}

// ---------- quotes ----------

export async function adminListQuotes(token: string): Promise<Result<QuoteSummary[]>> {
  return run(token, async () => {
    const snap = await db().collection('quotes').orderBy('createdAt', 'desc').limit(300).get();
    return { ok: true, data: snap.docs.map((d) => toSummary(d.id, d.data())) };
  });
}

export async function adminGetQuote(token: string, id: string): Promise<Result<QuoteDetail>> {
  return run(token, async () => {
    const doc = await db().collection('quotes').doc(str(id, 100)).get();
    if (!doc.exists) return { ok: false, error: 'That request no longer exists.' };
    const d = doc.data()!;
    const photoIds: string[] = Array.isArray(d.photos) ? d.photos : [];
    const photoDocs = photoIds.length
      ? await db().getAll(...photoIds.map((p) => db().collection('quote_photos').doc(p)))
      : [];
    const photos = photoDocs
      .filter((p) => p.exists)
      .map((p) => {
        const data = p.get('data') as Buffer | Uint8Array;
        return `data:${p.get('contentType') || 'image/jpeg'};base64,${Buffer.from(data).toString('base64')}`;
      });
    const history: HistoryEntry[] = (d.history ?? []).map((h: { status: string; at: unknown; by: string; note?: string }) => ({
      status: h.status,
      at: iso(h.at),
      by: h.by,
      ...(h.note ? { note: h.note } : {}),
    }));
    return {
      ok: true,
      data: {
        ...toSummary(doc.id, d),
        email: d.contact?.email ?? '',
        preferred: d.contact?.preferred ?? '',
        drivable: d.drivable ?? '',
        timeline: d.timeline ?? '',
        when: d.when ?? [],
        description: d.description ?? '',
        textConsent: Boolean(d.textConsent),
        priceNote: d.priceNote ?? '',
        lostReason: d.lostReason ?? '',
        notes: d.notes ?? '',
        photos,
        photosDeleted: Boolean(d.photosDeletedAt),
        history,
        completedAt: d.completedAt ? iso(d.completedAt) : null,
      },
    };
  });
}

export async function adminUpdateQuote(token: string, id: string, update: QuoteUpdate): Promise<Result> {
  return run(token, async (by) => {
    const ref = db().collection('quotes').doc(str(id, 100));
    const snap = await ref.get();
    if (!snap.exists) return { ok: false, error: 'That request no longer exists.' };
    const patch: Record<string, unknown> = { updatedAt: Timestamp.now() };

    if (update.price !== undefined) {
      if (update.price !== null && (!Number.isFinite(update.price) || update.price < 0 || update.price > 100000))
        return { ok: false, error: 'Please enter a price between $0 and $100,000.' };
      patch.price = update.price === null ? null : Math.round(update.price * 100) / 100;
    }
    if (update.priceNote !== undefined) patch.priceNote = str(update.priceNote, 300);
    if (update.notes !== undefined) patch.notes = str(update.notes, 4000);
    if (update.lostReason !== undefined) {
      const reason = str(update.lostReason, 60);
      patch.lostReason = (LOST_REASONS as readonly string[]).includes(reason) ? reason : 'Other';
    }

    if (update.status && update.status !== snap.get('status')) {
      if (!(QUOTE_STATUSES as readonly string[]).includes(update.status))
        return { ok: false, error: 'Unknown status.' };
      patch.status = update.status;
      const note =
        update.status === 'quoted' && (patch.price ?? snap.get('price')) != null
          ? `$${patch.price ?? snap.get('price')}`
          : update.status === 'lost'
            ? String(patch.lostReason ?? snap.get('lostReason') ?? '')
            : undefined;
      patch.history = FieldValue.arrayUnion(historyEntry(update.status, by, note || undefined));
      if (update.status === 'completed') patch.completedAt = Timestamp.now();
      else patch.completedAt = null;
    }
    await ref.update(patch);
    return { ok: true, data: null };
  });
}

// ---------- calendar ----------

export async function adminListCalendar(
  token: string,
  range: { from: string; to: string; fromDay: string; toDay: string },
): Promise<Result<{ appointments: Appointment[]; blocked: BlockedDay[] }>> {
  return run(token, async () => {
    const [appts, blocks] = await Promise.all([
      db()
        .collection('appointments')
        .where('start', '>=', Timestamp.fromDate(new Date(range.from)))
        .where('start', '<', Timestamp.fromDate(new Date(range.to)))
        .get(),
      db().collection('blocked_days').where('date', '>=', range.fromDay).where('date', '<=', range.toDay).get(),
    ]);
    return {
      ok: true,
      data: {
        appointments: appts.docs
          .map((d) => toAppointment(d.id, d.data()))
          .sort((a, b) => a.start.localeCompare(b.start)),
        blocked: blocks.docs.map((d) => ({ date: d.get('date'), reason: d.get('reason') ?? '' })),
      },
    };
  });
}

/**
 * Creates or updates an appointment. Unless `force` is set, it stops with a warning when
 * the day is blocked. There's no limit on how many jobs overlap; the calendar shows the count.
 * `dayKey` (YYYY-MM-DD, the shop's local date) is used for the blocked-day check.
 */
export async function adminSaveAppointment(
  token: string,
  input: AppointmentInput,
  dayKey: string,
): Promise<Result<{ id: string }>> {
  return run(token, async (by) => {
    const start = new Date(input.start);
    const duration = Math.round(Number(input.durationMin));
    if (Number.isNaN(start.getTime())) return { ok: false, error: 'Please pick a date and time.' };
    if (!(duration >= 15 && duration <= 60 * 24 * 14))
      return { ok: false, error: 'The end time must be after the start (up to 14 days).' };
    const name = str(input.name, 80);
    const phone = digits(input.phone);
    if (!name) return { ok: false, error: 'Please enter the customer’s name.' };
    if (phone.length !== 10) return { ok: false, error: 'Please enter a 10-digit phone number.' };

    if (!input.force) {
      const blocked = await db().collection('blocked_days').doc(str(dayKey, 10)).get();
      if (blocked.exists) {
        return {
          ok: false,
          error: `That day is blocked${blocked.get('reason') ? ` (${blocked.get('reason')})` : ''}.`,
          warning: 'blocked',
        };
      }
    }

    // Link to the chosen customer card, or find/make one from the phone number.
    let customerId = input.customerId ? str(input.customerId, 100) : '';
    if (customerId && !(await db().collection('customers').doc(customerId).get()).exists) customerId = '';
    if (!customerId) customerId = await findOrCreateCustomer({ name, phone, vehicle: input.vehicle });

    const quoteId = input.quoteId ? str(input.quoteId, 100) : null;
    const data = {
      start: Timestamp.fromDate(start),
      durationMin: duration,
      name,
      phone,
      vehicle: vehicleOf(input.vehicle),
      service: str(input.service, 300),
      notes: str(input.notes, 2000),
      quoteId,
      customerId,
      updatedAt: Timestamp.now(),
      updatedBy: by,
    };
    let id = input.id ? str(input.id, 100) : '';
    if (id) {
      await db().collection('appointments').doc(id).update(data);
    } else {
      const ref = await db()
        .collection('appointments')
        .add({ ...data, status: 'scheduled', createdAt: Timestamp.now(), createdBy: by });
      id = ref.id;
    }
    if (quoteId) {
      const qref = db().collection('quotes').doc(quoteId);
      const q = await qref.get();
      if (q.exists) {
        const patch: Record<string, unknown> = { appointmentId: id, updatedAt: Timestamp.now() };
        if (['new', 'contacted', 'quoted'].includes(q.get('status'))) {
          patch.status = 'won';
          patch.history = FieldValue.arrayUnion(historyEntry('won', by, 'Scheduled'));
        }
        await qref.update(patch);
      }
    }
    return { ok: true, data: { id } };
  });
}

export async function adminSetAppointmentStatus(
  token: string,
  id: string,
  status: 'scheduled' | 'done' | 'cancelled',
): Promise<Result> {
  return run(token, async (by) => {
    const ref = db().collection('appointments').doc(str(id, 100));
    const snap = await ref.get();
    if (!snap.exists) return { ok: false, error: 'That appointment no longer exists.' };
    await ref.update({ status, updatedAt: Timestamp.now(), updatedBy: by });
    // Finishing the job completes its quote (which starts the 90-day photo clock).
    const quoteId = snap.get('quoteId');
    if (quoteId && status === 'done') {
      const qref = db().collection('quotes').doc(quoteId);
      const q = await qref.get();
      if (q.exists && q.get('status') !== 'completed') {
        await qref.update({
          status: 'completed',
          completedAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
          history: FieldValue.arrayUnion(historyEntry('completed', by)),
        });
      }
    }
    return { ok: true, data: null };
  });
}

export async function adminBlockDay(token: string, date: string, reason: string): Promise<Result> {
  return run(token, async (by) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: 'Please pick a day.' };
    await db()
      .collection('blocked_days')
      .doc(date)
      .set({ date, reason: str(reason, 100), createdAt: Timestamp.now(), createdBy: by });
    return { ok: true, data: null };
  });
}

export async function adminUnblockDay(token: string, date: string): Promise<Result> {
  return run(token, async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: 'Please pick a day.' };
    await db().collection('blocked_days').doc(date).delete();
    return { ok: true, data: null };
  });
}

// ---------- customers ----------

/** Request and visit counts per customer, plus their latest activity. */
async function activityByCustomer() {
  const [quotes, appts] = await Promise.all([
    db().collection('quotes').orderBy('createdAt', 'desc').limit(3000).get(),
    db().collection('appointments').orderBy('start', 'desc').limit(3000).get(),
  ]);
  const map = new Map<string, { quotes: number; visits: number; last: string }>();
  const entry = (id: string) => {
    let e = map.get(id);
    if (!e) map.set(id, (e = { quotes: 0, visits: 0, last: new Date(0).toISOString() }));
    return e;
  };
  for (const d of quotes.docs) {
    const id = d.get('customerId');
    if (!id) continue;
    const e = entry(id);
    e.quotes++;
    const at = iso(d.get('createdAt'));
    if (at > e.last) e.last = at;
  }
  for (const d of appts.docs) {
    const id = d.get('customerId');
    if (!id) continue;
    const e = entry(id);
    if (d.get('status') === 'done') e.visits++;
    const at = iso(d.get('start'));
    if (at > e.last) e.last = at;
  }
  return map;
}

export async function adminListCustomers(token: string): Promise<Result<CustomerSummary[]>> {
  return run(token, async () => {
    await linkLegacyRecords();
    const [cards, activity] = await Promise.all([
      db().collection('customers').limit(5000).get(),
      activityByCustomer(),
    ]);
    const list = cards.docs.map((d) => {
      const { notes: _notes, ...c } = toCustomer(d.id, d.data());
      const a = activity.get(d.id);
      return {
        ...c,
        quoteCount: a?.quotes ?? 0,
        visitCount: a?.visits ?? 0,
        lastActivity: a?.last ?? iso(d.get('createdAt')),
      };
    });
    return { ok: true, data: list };
  });
}

export async function adminGetCustomer(token: string, id: string): Promise<Result<CustomerDetail>> {
  return run(token, async () => {
    await linkLegacyRecords();
    const doc = await db().collection('customers').doc(str(id, 100)).get();
    if (!doc.exists) return { ok: false, error: 'That customer no longer exists.' };
    const [quotes, appts] = await Promise.all([
      db().collection('quotes').where('customerId', '==', doc.id).get(),
      db().collection('appointments').where('customerId', '==', doc.id).get(),
    ]);
    const qs = quotes.docs.map((d) => toSummary(d.id, d.data())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const as = appts.docs.map((d) => toAppointment(d.id, d.data())).sort((a, b) => b.start.localeCompare(a.start));
    const last = [qs[0]?.createdAt, as[0]?.start, iso(doc.get('createdAt'))].filter(Boolean).sort().pop()!;
    return {
      ok: true,
      data: {
        ...toCustomer(doc.id, doc.data()!),
        quotes: qs,
        appointments: as,
        quoteCount: qs.length,
        visitCount: as.filter((a) => a.status === 'done').length,
        lastActivity: last,
      },
    };
  });
}

async function countsFor(customerId: string) {
  const [q, a] = await Promise.all([
    db().collection('quotes').where('customerId', '==', customerId).get(),
    db().collection('appointments').where('customerId', '==', customerId).get(),
  ]);
  return { quotes: q.docs.length, visits: a.docs.filter((d) => d.get('status') === 'done').length };
}

/** Another card that already uses one of these numbers (ignoring the card being edited). */
async function phoneConflict(numbers: string[], selfId?: string): Promise<PhoneConflict | null> {
  for (const n of numbers) {
    const other = await findByPhone(n);
    if (other && other.id !== selfId) {
      const counts = await countsFor(other.id);
      return { customerId: other.id, name: other.get('name') ?? '', phone: n, ...counts };
    }
  }
  return null;
}

/**
 * Adds or edits a customer's main details. Changing the main phone keeps the old number
 * under "previous numbers", so search and website matching still find this card.
 * If a number is already on another card, it stops and returns that card as `conflict`.
 */
export async function adminSaveCustomer(token: string, input: CustomerInput): Promise<Result<{ id: string }>> {
  return run(token, async (by) => {
    const name = str(input.name, 80);
    const phone = digits(input.phone);
    const phone2 = digits(input.phone2);
    const email = str(input.email, 120).toLowerCase();
    if (!name) return { ok: false, error: 'Please enter the customer’s name.' };
    if (phone.length !== 10) return { ok: false, error: 'Please enter a 10-digit main phone number.' };
    if (phone2 && phone2.length !== 10) return { ok: false, error: 'The second phone needs 10 digits (or leave it empty).' };
    if (phone2 && phone2 === phone) return { ok: false, error: 'The second phone is the same as the main phone.' };
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: 'Please check the email address.' };
    const tags = [...new Set((input.tags ?? []).map((t) => str(t, 30)).filter(Boolean))].slice(0, 12);

    const id = input.id ? str(input.id, 100) : '';
    const ref = id ? db().collection('customers').doc(id) : null;
    const current = ref ? await ref.get() : null;
    if (ref && !current?.exists) return { ok: false, error: 'That customer no longer exists.' };

    let previous: string[] = current ? toCustomer(current.id, current.data()!).previousPhones : [];
    const oldMain: string = current?.get('phone') ?? '';
    if (oldMain && oldMain !== phone && oldMain !== phone2) previous = [oldMain, ...previous];
    previous = previous.filter((p) => p !== phone && p !== phone2).slice(0, 10);

    const conflict = await phoneConflict([phone, phone2].filter(Boolean), id || undefined);
    if (conflict) {
      return {
        ok: false,
        error: `${prettyPhone(conflict.phone)} is already on ${conflict.name || 'another customer'}’s card.`,
        warning: 'phone-conflict',
        conflict,
      };
    }

    const data = {
      name,
      nameLower: name.toLowerCase(),
      phone,
      phone2,
      previousPhones: previous,
      phones: phonesOf(phone, phone2, previous),
      email,
      address: str(input.address, 200),
      tags,
      updatedAt: Timestamp.now(),
      updatedBy: by,
    };
    if (ref) {
      await ref.update(data);
      return { ok: true, data: { id: ref.id } };
    }
    const created = await db()
      .collection('customers')
      .add({ ...data, notes: '', vehicles: [], archived: false, createdAt: Timestamp.now(), createdBy: by });
    return { ok: true, data: { id: created.id } };
  });
}

/**
 * Moves everything from one card to another (used when a number turns out to be on a
 * second card): requests, appointments, numbers, cars, tags and notes. Then removes the
 * now-empty card.
 */
export async function adminMoveCustomer(token: string, fromId: string, intoId: string): Promise<Result> {
  return run(token, async (by) => {
    const fromRef = db().collection('customers').doc(str(fromId, 100));
    const intoRef = db().collection('customers').doc(str(intoId, 100));
    const [from, into] = await Promise.all([fromRef.get(), intoRef.get()]);
    if (!from.exists || !into.exists || from.id === into.id) return { ok: false, error: 'Those customers can’t be combined.' };
    const a = toCustomer(from.id, from.data()!);
    const b = toCustomer(into.id, into.data()!);

    const [quotes, appts] = await Promise.all([
      db().collection('quotes').where('customerId', '==', a.id).get(),
      db().collection('appointments').where('customerId', '==', a.id).get(),
    ]);
    const refs = [...quotes.docs, ...appts.docs].map((d) => d.ref);
    for (let i = 0; i < refs.length; i += 400) {
      const batch = db().batch();
      refs.slice(i, i + 400).forEach((r) => batch.update(r, { customerId: b.id }));
      await batch.commit();
    }

    const vehicles = [...b.vehicles];
    for (const v of a.vehicles) {
      if (!vehicles.some((x) => (x.vin && x.vin === v.vin) || (x.year === v.year && x.make.toLowerCase() === v.make.toLowerCase() && x.model.toLowerCase() === v.model.toLowerCase())))
        vehicles.push(v);
    }
    // The moved card's numbers become previous numbers, so they keep matching.
    const previous = [...new Set([...b.previousPhones, a.phone, a.phone2, ...a.previousPhones])]
      .filter((p) => p && p !== b.phone && p !== b.phone2)
      .slice(0, 10);
    await intoRef.update({
      previousPhones: previous,
      phones: phonesOf(b.phone, b.phone2, previous),
      email: b.email || a.email,
      address: b.address || a.address,
      tags: [...new Set([...b.tags, ...a.tags])].slice(0, 12),
      notes: [b.notes, a.notes].filter(Boolean).join('\n\n'),
      vehicles,
      archived: false,
      updatedAt: Timestamp.now(),
      updatedBy: by,
    });
    await fromRef.delete();
    return { ok: true, data: null };
  });
}

export async function adminSaveCustomerNotes(token: string, id: string, notes: string): Promise<Result> {
  return run(token, async (by) => {
    const ref = db().collection('customers').doc(str(id, 100));
    if (!(await ref.get()).exists) return { ok: false, error: 'That customer no longer exists.' };
    await ref.update({ notes: str(notes, 4000), updatedAt: Timestamp.now(), updatedBy: by });
    return { ok: true, data: null };
  });
}

/** Replaces the customer's list of cars (add, edit and remove all go through here). */
export async function adminSaveVehicles(token: string, id: string, vehicles: Vehicle[]): Promise<Result<Vehicle[]>> {
  return run(token, async (by) => {
    const ref = db().collection('customers').doc(str(id, 100));
    if (!(await ref.get()).exists) return { ok: false, error: 'That customer no longer exists.' };
    const clean = (Array.isArray(vehicles) ? vehicles : []).slice(0, 30).map(cleanVehicle);
    for (const v of clean) {
      if (!v.make && !v.model) return { ok: false, error: 'Each car needs at least a make or model.' };
      if (v.year && !/^(19|20)\d{2}$/.test(v.year)) return { ok: false, error: `Please check the year for the ${v.make} ${v.model}.` };
      if (v.vin && !/^[A-HJ-NPR-Z0-9]{11,17}$/.test(v.vin))
        return { ok: false, error: 'A VIN has 17 letters and numbers (no I, O or Q).' };
    }
    await ref.update({ vehicles: clean, updatedAt: Timestamp.now(), updatedBy: by });
    return { ok: true, data: clean };
  });
}

export async function adminArchiveCustomer(token: string, id: string, archived: boolean): Promise<Result> {
  return run(token, async (by) => {
    const ref = db().collection('customers').doc(str(id, 100));
    if (!(await ref.get()).exists) return { ok: false, error: 'That customer no longer exists.' };
    await ref.update({ archived, archivedAt: archived ? Timestamp.now() : null, updatedAt: Timestamp.now(), updatedBy: by });
    return { ok: true, data: null };
  });
}

/**
 * Deletes a customer for good: their card, website requests (with photos) and
 * appointments. For privacy requests. Can't be undone.
 */
export async function adminDeleteCustomerForever(token: string, id: string): Promise<Result<{ quotes: number; appointments: number }>> {
  return run(token, async (by) => {
    const ref = db().collection('customers').doc(str(id, 100));
    const card = await ref.get();
    if (!card.exists) return { ok: false, error: 'That customer no longer exists.' };
    const c = toCustomer(card.id, card.data()!);
    const [quotes, appts] = await Promise.all([
      db().collection('quotes').where('customerId', '==', c.id).get(),
      db().collection('appointments').where('customerId', '==', c.id).get(),
    ]);
    const toDelete = [
      ...quotes.docs.flatMap((d) => (d.get('photos') ?? []).map((p: string) => db().collection('quote_photos').doc(p))),
      ...quotes.docs.map((d) => d.ref),
      ...appts.docs.map((d) => d.ref),
      ...[c.phone, c.phone2, ...c.previousPhones].filter(Boolean).map((p) => db().collection('customer_notes').doc(p)),
    ];
    for (let i = 0; i < toDelete.length; i += 400) {
      const batch = db().batch();
      toDelete.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }
    await ref.delete();
    console.log(`[Admin] Customer ${c.id} deleted forever by ${by}`);
    return { ok: true, data: { quotes: quotes.docs.length, appointments: appts.docs.length } };
  });
}

/** How many requests are waiting (status New), for the badge on the Quotes tab. */
export async function adminCountNew(token: string): Promise<Result<number>> {
  return run(token, async () => {
    const snap = await db().collection('quotes').where('status', '==', 'new').count().get();
    return { ok: true, data: snap.data().count };
  });
}


// ---------- website reviews ----------

function toReviewView(d: DocumentData | undefined): ReviewSettingsView {
  const s = (d ?? STARTING_SETTINGS) as ReviewSettings;
  return {
    rating: s.rating,
    count: s.count,
    reviews: s.reviews,
    version: d?.version ?? '',
    updatedAt: d?.updatedAt ? iso(d.updatedAt) : null,
    updatedBy: d?.updatedBy ?? '',
  };
}

export async function adminGetReviews(token: string): Promise<Result<ReviewSettingsView>> {
  return run(token, async () => ({ ok: true, data: toReviewView((await reviewsRef().get()).data()) }));
}

/** Saves the rating, count and whole review list, then refreshes the website. */
export async function adminSaveReviews(token: string, input: ReviewSettings, version: string): Promise<Result<ReviewSettingsView>> {
  return run<ReviewSettingsView>(token, async (by) => {
    const rating = Math.round(Number(input?.rating) * 10) / 10;
    const count = Number(input?.count);
    if (!(rating >= 1 && rating <= 5)) return { ok: false, error: 'The rating should be between 1.0 and 5.0.' };
    if (!Number.isInteger(count) || count < 0 || count > 100000) return { ok: false, error: 'Please check the number of reviews.' };
    const list = Array.isArray(input.reviews) ? input.reviews : [];
    if (list.length > MAX_REVIEWS) return { ok: false, error: `You can save up to ${MAX_REVIEWS} reviews. Delete an old one first.` };

    const reviews: SavedReview[] = [];
    for (const r of list) {
      const text = typeof r?.text === 'string' ? r.text.trim() : '';
      const author = str(r?.author, 80).trim();
      const stars = Number(r?.rating);
      if (!author) return { ok: false, error: 'Each review needs the reviewer’s name.' };
      if (!text) return { ok: false, error: `Please paste ${author}’s review.` };
      if (text.length > 4000) return { ok: false, error: `${author}’s review is too long to save.` };
      if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { ok: false, error: `Please pick the stars for ${author}.` };
      if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(r.posted)) return { ok: false, error: `Please pick when ${author} posted.` };
      reviews.push({ id: str(r.id, 60), author, rating: stars, posted: r.posted, text, hidden: r.hidden === true });
    }

    const doc = { rating, count, reviews, version: crypto.randomUUID(), updatedAt: Timestamp.now(), updatedBy: by };
    const saved = await db().runTransaction(async (tx) => {
      const current = await tx.get(reviewsRef());
      if ((current.get('version') ?? '') !== version) return false;
      tx.set(reviewsRef(), doc);
      return true;
    });
    if (!saved) return { ok: false, error: 'Someone else just changed the reviews. Load their version first, then make your change.' };
    revalidatePath('/');
    return { ok: true, data: toReviewView(doc) };
  });
}
