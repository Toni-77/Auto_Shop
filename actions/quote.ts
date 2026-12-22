'use server';

// Saves a Get a Quote request, stores its photos, and emails the shop.
//
// Firestore collection "quotes", one document per request:
//   status   "new" when it arrives. The admin page moves it through
//            contacted → quoted → won → completed (or lost).
//   kind     "known" (they picked a service) or "problem" (something's wrong)
//   vehicle, services, symptoms, when, description, drivable, contact, timeline
//   photos   ids of documents in "quote_photos" (deleted 90 days after the job)
//   history  every status change: { status, at, by }
//   customerId  the customer's card in "customers" (see lib/customers.ts)
//
// Firestore collection "quote_photos", one small JPEG per document (free plan, no Storage):
//   quoteId, index, contentType, size, data (the image bytes), createdAt

import { Resend } from 'resend';
import { Timestamp } from 'firebase-admin/firestore';
import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { underRateLimit } from '@/lib/rate-limit';
import { findOrCreateCustomer } from '@/lib/customers';
import { SHOP } from '@/lib/shop-info';
import {
  CONTACT_PREF,
  DRIVABLE,
  KNOWN_SERVICES,
  MAX_PHOTOS,
  SYMPTOMS,
  TIMELINE,
  WHEN_IT_HAPPENS,
} from '@/lib/quote-options';

const text = (max: number) => z.string().trim().max(max);

const QuoteSchema = z
  .object({
    kind: z.enum(['known', 'problem']),
    vehicle: z.object({
      year: z
        .string()
        .trim()
        .regex(/^(19[5-9]\d|20[0-4]\d)$/, 'Please enter the vehicle year (e.g. 2018).'),
      make: text(40).min(1, 'Please enter the make (e.g. Ford).'),
      model: text(60).min(1, 'Please enter the model (e.g. F-150).'),
      mileage: text(12),
    }),
    drivable: z.enum(DRIVABLE),
    services: z.array(z.enum(KNOWN_SERVICES)).max(KNOWN_SERVICES.length),
    symptoms: z.array(z.enum(SYMPTOMS)).max(SYMPTOMS.length),
    when: z.array(z.enum(WHEN_IT_HAPPENS)).max(WHEN_IT_HAPPENS.length),
    description: text(2000),
    contact: z.object({
      name: text(80).min(1, 'Please enter your name.'),
      phone: z
        .string()
        .transform((v) => v.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''))
        .refine((v) => v.length === 10, 'Please enter a 10-digit phone number.'),
      email: z.union([z.literal(''), z.string().trim().toLowerCase().email('Please check your email address.').max(120)]),
      preferred: z.enum(CONTACT_PREF),
    }),
    timeline: z.enum(TIMELINE),
    textConsent: z.boolean(),
  })
  .superRefine((q, ctx) => {
    if (q.kind === 'known' && q.services.length === 0)
      ctx.addIssue({ code: 'custom', message: 'Please pick at least one service.' });
    if (q.kind === 'problem' && q.symptoms.length === 0 && q.description.trim().length < 5)
      ctx.addIssue({ code: 'custom', message: 'Please pick what’s happening or describe it briefly.' });
    if (q.contact.preferred === 'Email' && !q.contact.email)
      ctx.addIssue({ code: 'custom', message: 'Please add your email, or choose text or call.' });
  });

export type QuoteResult = { ok: true } | { ok: false; error: string };

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
// The form shrinks photos to ~180 KB; Firestore allows up to 1 MB per document.
const MAX_PHOTO_BYTES = 600 * 1024;

const esc = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const prettyPhone = (d: string) => `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;

export async function submitQuote(form: FormData): Promise<QuoteResult> {
  try {
    // Bots fill the hidden "website" field or submit within a couple of seconds.
    const elapsed = Number(form.get('elapsedMs') ?? 0);
    if (String(form.get('website') ?? '').trim() !== '' || elapsed < 3000) return { ok: true };

    let raw: unknown;
    try {
      raw = JSON.parse(String(form.get('data') ?? ''));
    } catch {
      return { ok: false, error: 'Something went wrong. Please try again.' };
    }
    const parsed = QuoteSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? 'Please check the form.' };
    }
    const q = parsed.data;

    const files = form
      .getAll('photos')
      .filter((f): f is File => f instanceof File && f.size > 0)
      .slice(0, MAX_PHOTOS);
    for (const f of files) {
      if (!PHOTO_TYPES.includes(f.type) || f.size > MAX_PHOTO_BYTES)
        return { ok: false, error: 'One of the photos is too large. Please try a different photo.' };
    }

    if (!(await underRateLimit('quote', 5, 60 * 60 * 1000))) {
      return {
        ok: false,
        error: `Too many requests from this device. Please call us at ${SHOP.phoneDisplay}.`,
      };
    }

    const ref = db().collection('quotes').doc();

    // A photo that fails to save never loses the request itself.
    const photos: string[] = [];
    const attachments: { filename: string; content: Buffer }[] = [];
    let photoUploadFailed = false;
    for (const [i, f] of files.entries()) {
      try {
        const data = Buffer.from(await f.arrayBuffer());
        const photoRef = await db().collection('quote_photos').add({
          quoteId: ref.id,
          index: i + 1,
          contentType: f.type,
          size: data.length,
          data,
          createdAt: Timestamp.now(),
        });
        photos.push(photoRef.id);
        const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg';
        attachments.push({ filename: `photo-${i + 1}.${ext}`, content: data });
      } catch (error) {
        photoUploadFailed = true;
        console.error('[Quote] Photo save failed:', error);
      }
    }

    // Link the request to the customer's card (found by any of their phone numbers).
    let customerId: string | null = null;
    try {
      customerId = await findOrCreateCustomer({
        name: q.contact.name,
        phone: q.contact.phone,
        email: q.contact.email,
        vehicle: q.vehicle,
      });
    } catch (error) {
      console.error('[Quote] Could not link customer:', error);
    }

    const now = Timestamp.now();
    await ref.set({
      ...q,
      customerId,
      photos,
      photoUploadFailed,
      status: 'new',
      history: [{ status: 'new', at: now, by: 'website' }],
      source: 'website',
      createdAt: now,
      updatedAt: now,
    });

    await alertShop(ref.id, q, attachments, photoUploadFailed);
    return { ok: true };
  } catch (error) {
    console.error('[Quote] Could not save request:', error);
    return {
      ok: false,
      error: `Sorry, that didn’t go through. Please try again or call ${SHOP.phoneDisplay}.`,
    };
  }
}

/** Emails the shop about a new request. Never blocks the customer if it fails. */
async function alertShop(
  id: string,
  q: z.infer<typeof QuoteSchema>,
  attachments: { filename: string; content: Buffer }[],
  photoUploadFailed: boolean,
) {
  const key = process.env.RESEND_API_KEY;
  const to = (process.env.ALERT_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!key || to.length === 0) return;
  try {
    const v = q.vehicle;
    const car = `${v.year} ${v.make} ${v.model}`;
    const what = q.kind === 'known' ? q.services.join(', ') : q.symptoms.join(', ') || 'Something’s wrong';
    const phone = prettyPhone(q.contact.phone);
    const site = process.env.SITE_URL || SHOP.siteUrl;
    const row = (label: string, value: string) =>
      value ? `<tr><td style="padding:4px 12px 4px 0;color:#64748b;vertical-align:top">${label}</td><td style="padding:4px 0">${esc(value)}</td></tr>` : '';
    const btn = (href: string, label: string, bg: string) =>
      `<a href="${href}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 16px;background:${bg};color:#fff;text-decoration:none;font-weight:bold;border-radius:4px">${label}</a>`;

    await new Resend(key).emails.send({
      from: `${SHOP.name} Website <onboarding@resend.dev>`,
      to,
      ...(q.contact.email ? { replyTo: q.contact.email } : {}),
      subject: `New quote request: ${car} · ${what}`,
      ...(attachments.length ? { attachments } : {}),
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1e293b;max-width:560px">
        <h2 style="margin:0 0 4px;color:#b52a1d">New quote request</h2>
        <p style="margin:0 0 16px;color:#64748b">${q.kind === 'known' ? 'Knows what they need' : 'Something’s wrong — inspection quote'}</p>
        <div>${btn(`sms:+1${q.contact.phone}`, 'Text customer', '#b52a1d')}${btn(`tel:+1${q.contact.phone}`, 'Call customer', '#334155')}</div>
        <table style="border-collapse:collapse;margin-top:8px">
          ${row('Name', q.contact.name)}
          ${row('Phone', phone)}
          ${row('Email', q.contact.email)}
          ${row('Prefers', q.contact.preferred)}
          ${row('Vehicle', car)}
          ${row('Mileage', v.mileage)}
          ${row('Drivable', q.drivable)}
          ${row(q.kind === 'known' ? 'Services' : 'Symptoms', what)}
          ${row('Happens when', q.when.join(', '))}
          ${row('Details', q.description)}
          ${row('Needed', q.timeline)}
        </table>
        ${attachments.length ? `<p style="margin-top:16px"><strong>${attachments.length} photo${attachments.length > 1 ? 's' : ''} attached.</strong></p>` : ''}
        ${photoUploadFailed ? '<p style="margin-top:12px;color:#b45309">The customer added photos, but they couldn’t be saved. Ask them to text the photos.</p>' : ''}
        <p style="margin-top:16px">${btn(`${site}/admin`, 'Open in admin', '#334155')}</p>
        <p style="margin-top:8px;font-size:13px;color:#64748b">Request ID ${id} · sent from <a href="${site}">${site.replace(/^https?:\/\//, '')}</a></p>
      </div>`,
    });
  } catch (error) {
    console.error('[Quote] Shop alert email failed:', error);
  }
}
