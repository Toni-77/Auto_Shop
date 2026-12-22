// Customer cards (Firestore collection "customers"). Server only.
//
// Each card has a permanent id. Requests ("quotes") and "appointments" link to it with
// `customerId`, so changing a phone number never loses history.
//   name, nameLower, phone (main), phone2, previousPhones[], phones[] (all three, for
//   matching), email, address, tags[], notes, vehicles[{id, year, make, model, mileage,
//   plate, vin}], archived, archivedAt, createdAt, updatedAt
import 'server-only';
import { randomUUID } from 'crypto';
import { Timestamp, type DocumentData } from 'firebase-admin/firestore';
import { db } from '@/lib/firebase-admin';
import type { Customer, Vehicle } from '@/lib/admin-types';

export const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
export const newVehicleId = () => randomUUID().slice(0, 8);

export function cleanVehicle(v: unknown): Vehicle {
  const o = (v ?? {}) as Record<string, unknown>;
  return {
    id: str(o.id, 20) || newVehicleId(),
    year: str(o.year, 4),
    make: str(o.make, 40),
    model: str(o.model, 60),
    mileage: str(o.mileage, 12),
    plate: str(o.plate, 12).toUpperCase(),
    vin: str(o.vin, 17).toUpperCase(),
  };
}

export const sameCar = (a: Vehicle, b: Vehicle) =>
  (a.vin && b.vin && a.vin === b.vin) ||
  (a.year === b.year &&
    a.make.trim().toLowerCase() === b.make.trim().toLowerCase() &&
    a.model.trim().toLowerCase() === b.model.trim().toLowerCase());

export function toCustomer(id: string, d: DocumentData): Customer {
  return {
    id,
    name: d.name ?? '',
    phone: d.phone ?? '',
    phone2: d.phone2 ?? '',
    previousPhones: Array.isArray(d.previousPhones) ? d.previousPhones : [],
    email: d.email ?? '',
    address: d.address ?? '',
    tags: Array.isArray(d.tags) ? d.tags : [],
    notes: d.notes ?? '',
    vehicles: Array.isArray(d.vehicles) ? d.vehicles.map(cleanVehicle) : [],
    archived: Boolean(d.archived),
  };
}

export const phonesOf = (phone: string, phone2: string, previous: string[]) =>
  [...new Set([phone, phone2, ...previous].filter((p) => p && p.length === 10))];

/** The card (if any) that has this number as its main, second or previous phone. */
export async function findByPhone(phone: string) {
  if (phone.length !== 10) return null;
  const snap = await db().collection('customers').where('phones', 'array-contains', phone).limit(5).get();
  if (!snap.docs.length) return null;
  // Prefer a card where it's the current main number, then an active card.
  const docs = [...snap.docs].sort(
    (a, b) =>
      Number(b.get('phone') === phone) - Number(a.get('phone') === phone) ||
      Number(Boolean(a.get('archived'))) - Number(Boolean(b.get('archived'))),
  );
  return docs[0];
}

/**
 * Finds the customer for this phone number, or makes a new card. Used when a request
 * arrives from the website and when an appointment is booked for a new person.
 * An archived card is brought back. A new car or a missing email is added to the card.
 */
export async function findOrCreateCustomer(info: {
  name: string;
  phone: string;
  email?: string;
  vehicle?: Vehicle;
}): Promise<string> {
  const phone = digits(info.phone);
  const vehicle = info.vehicle && (info.vehicle.make || info.vehicle.model) ? cleanVehicle(info.vehicle) : null;
  const now = Timestamp.now();
  const found = await findByPhone(phone);
  if (found) {
    const c = toCustomer(found.id, found.data());
    const patch: Record<string, unknown> = { updatedAt: now };
    if (c.archived) {
      patch.archived = false;
      patch.archivedAt = null;
    }
    if (!c.email && info.email) patch.email = str(info.email, 120).toLowerCase();
    if (!c.name && info.name) {
      patch.name = str(info.name, 80);
      patch.nameLower = str(info.name, 80).toLowerCase();
    }
    if (vehicle) {
      const same = c.vehicles.find((v) => sameCar(v, vehicle));
      if (!same) patch.vehicles = [...c.vehicles, vehicle];
      else if (vehicle.mileage && vehicle.mileage !== same.mileage)
        patch.vehicles = c.vehicles.map((v) => (v === same ? { ...v, mileage: vehicle.mileage } : v));
    }
    await found.ref.update(patch);
    return found.id;
  }
  // Notes saved by the earlier version of the admin page (keyed by phone).
  const legacyNotes = phone ? await db().collection('customer_notes').doc(phone).get() : null;
  const name = str(info.name, 80);
  const ref = await db()
    .collection('customers')
    .add({
      name,
      nameLower: name.toLowerCase(),
      phone,
      phone2: '',
      previousPhones: [],
      phones: phonesOf(phone, '', []),
      email: str(info.email, 120).toLowerCase(),
      address: '',
      tags: [],
      notes: legacyNotes?.exists ? legacyNotes.get('notes') ?? '' : '',
      vehicles: vehicle ? [vehicle] : [],
      archived: false,
      createdAt: now,
      updatedAt: now,
    });
  return ref.id;
}

/**
 * One-time upgrade: requests and appointments saved before customer cards existed get
 * linked to a card (made from their phone number). A marker document records that it ran.
 */
let linking: Promise<void> | null = null;
export function linkLegacyRecords(): Promise<void> {
  linking ??= (async () => {
    const marker = db().collection('meta').doc('customers');
    const m = await marker.get();
    if (m.exists && m.get('linked')) return;
    const byPhone = new Map<string, string>();
    const idFor = async (name: string, phone: string, email: string, vehicle: Vehicle) => {
      const key = digits(phone);
      if (!byPhone.has(key)) byPhone.set(key, await findOrCreateCustomer({ name, phone: key, email, vehicle }));
      return byPhone.get(key)!;
    };
    const quotes = await db().collection('quotes').orderBy('createdAt', 'asc').limit(5000).get();
    for (const d of quotes.docs) {
      if (d.get('customerId') || !d.get('contact')?.phone) continue;
      const c = d.get('contact');
      const id = await idFor(c.name ?? '', c.phone, c.email ?? '', d.get('vehicle') ?? {});
      await d.ref.update({ customerId: id });
    }
    const appts = await db().collection('appointments').orderBy('start', 'asc').limit(5000).get();
    for (const d of appts.docs) {
      if (d.get('customerId') || !d.get('phone')) continue;
      const id = await idFor(d.get('name') ?? '', d.get('phone'), '', d.get('vehicle') ?? {});
      await d.ref.update({ customerId: id });
    }
    await marker.set({ linked: true, at: Timestamp.now() });
  })().catch((e) => {
    linking = null; // try again next time
    throw e;
  });
  return linking;
}
