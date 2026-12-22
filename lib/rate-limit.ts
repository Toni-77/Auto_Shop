// Simple per-visitor limits, keyed by a hash of the IP address (never the raw IP).
import 'server-only';
import { createHash } from 'crypto';
import { headers } from 'next/headers';
import { Timestamp } from 'firebase-admin/firestore';
import { db } from '@/lib/firebase-admin';

async function visitorHash(): Promise<string> {
  const h = await headers();
  const ip =
    h.get('x-nf-client-connection-ip') ||
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    h.get('x-real-ip') ||
    'unknown';
  return createHash('sha256').update(ip).digest('hex').slice(0, 32);
}

/** False once this visitor has used `bucket` `max` times within `windowMs`. */
export async function underRateLimit(bucket: string, max: number, windowMs: number) {
  const ref = db().collection('rate_limits').doc(`${bucket}_${await visitorHash()}`);
  const now = Date.now();
  let allowed = true;
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const recent = ((snap.get('requests') as number[] | undefined) ?? []).filter(
      (t) => t > now - windowMs,
    );
    if (recent.length >= max) {
      allowed = false;
      return;
    }
    tx.set(ref, { requests: [...recent, now], updatedAt: Timestamp.now() });
  });
  return allowed;
}
